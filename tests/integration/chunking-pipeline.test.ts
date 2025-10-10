import { describe, it, expect, beforeEach } from "vitest";
import { ChunkingService } from "@/application/services/ChunkingService";
import { ChunkStorage } from "@/infrastructure/storage/chunk-storage";
import { EmbeddingService } from "@/infrastructure/external/embedding-service";
import { Database } from "better-sqlite3";
import path from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";

/**
 * Integration test for full chunking pipeline:
 * File code → Extract chunks → Detect changes → Save to DB → Queue embeddings
 *
 * Tests the real implementation without mocks.
 */
describe("Chunking Pipeline Integration", () => {
  let tempDir: string;
  let dbPath: string;
  let db: Database;
  let chunkStorage: ChunkStorage;
  let embeddingService: EmbeddingService;
  let chunkingService: ChunkingService;

  beforeEach(async () => {
    // Create temp directory for test database
    tempDir = await mkdtemp(path.join(tmpdir(), "kioku-test-"));
    dbPath = path.join(tempDir, "test.db");

    // Initialize real storage adapter
    db = new Database(dbPath);
    chunkStorage = new ChunkStorage(db);
    await chunkStorage.initialize();

    // Initialize real embedding service (will queue, not actually call API in tests)
    embeddingService = new EmbeddingService({
      provider: "openai",
      apiKey: "test-key", // Not used in queueing
      model: "text-embedding-3-small",
      dimensions: 1536,
    });

    // Initialize chunking service with real dependencies
    chunkingService = new ChunkingService(chunkStorage, embeddingService);
  });

  afterEach(async () => {
    // Clean up
    db?.close();
    await rm(tempDir, { recursive: true, force: true });
  });

  describe("First-time file processing", () => {
    it("should extract chunks, save to storage, and queue embeddings", async () => {
      const code = `
/**
 * Calculates factorial of n
 */
export function factorial(n: number): number {
  if (n <= 1) return 1;
  return n * factorial(n - 1);
}

export class Calculator {
  /**
   * Adds two numbers
   */
  add(a: number, b: number): number {
    return a + b;
  }
}
`;

      const filePath = "/test/math.ts";
      const result = await chunkingService.processFile(filePath, code);

      // Verify extraction results
      expect(result.chunksExtracted).toBe(3); // factorial, Calculator, add
      expect(result.chunksAdded).toBe(3);
      expect(result.chunksModified).toBe(0);
      expect(result.chunksDeleted).toBe(0);
      expect(result.needsReembedding).toBe(3);
      expect(result.processingTimeMs).toBeGreaterThanOrEqual(0);

      // Verify chunks saved to storage
      const savedChunks = await chunkStorage.getChunksByFilePath(filePath);
      expect(savedChunks).toHaveLength(3);

      const factorialChunk = savedChunks.find((c) => c.name === "factorial");
      expect(factorialChunk).toBeDefined();
      expect(factorialChunk?.type).toBe("function");
      expect(factorialChunk?.code).toContain("Calculates factorial");
      expect(factorialChunk?.code).toContain("if (n <= 1) return 1");
      expect(factorialChunk?.contentHash).toBeDefined();
      expect(factorialChunk?.scopePath).toEqual(["factorial"]);
      expect(factorialChunk?.nestingLevel).toBe(0);
      expect(factorialChunk?.parentChunkId).toBeNull();

      const calculatorChunk = savedChunks.find((c) => c.name === "Calculator");
      expect(calculatorChunk).toBeDefined();
      expect(calculatorChunk?.type).toBe("class");

      const addChunk = savedChunks.find((c) => c.name === "add");
      expect(addChunk).toBeDefined();
      expect(addChunk?.type).toBe("method");
      expect(addChunk?.parentChunkId).toBe(calculatorChunk?.id);
      expect(addChunk?.scopePath).toEqual(["Calculator", "add"]);
      expect(addChunk?.nestingLevel).toBe(1);
    });

    it("should handle files with no extractable chunks", async () => {
      const code = `
// Just a comment
const x = 42;
`;

      const filePath = "/test/simple.ts";
      const result = await chunkingService.processFile(filePath, code);

      expect(result.chunksExtracted).toBe(0);
      expect(result.chunksAdded).toBe(0);
      expect(result.needsReembedding).toBe(0);

      const savedChunks = await chunkStorage.getChunksByFilePath(filePath);
      expect(savedChunks).toHaveLength(0);
    });
  });

  describe("File modification detection", () => {
    it("should detect added chunks", async () => {
      const originalCode = `
export function foo() {
  return 1;
}
`;

      const filePath = "/test/modified.ts";

      // First processing
      await chunkingService.processFile(filePath, originalCode);

      // Modify file (add new function)
      const modifiedCode = `
export function foo() {
  return 1;
}

export function bar() {
  return 2;
}
`;

      const result = await chunkingService.processFile(filePath, modifiedCode);

      expect(result.chunksExtracted).toBe(2);
      expect(result.chunksAdded).toBe(1); // bar added
      expect(result.chunksModified).toBe(0);
      expect(result.chunksDeleted).toBe(0);
      expect(result.needsReembedding).toBe(1); // Only bar needs embedding

      const savedChunks = await chunkStorage.getChunksByFilePath(filePath);
      expect(savedChunks).toHaveLength(2);
    });

    it("should detect modified chunks", async () => {
      const originalCode = `
export function calculate(x: number): number {
  return x * 2;
}
`;

      const filePath = "/test/changed.ts";

      // First processing
      const firstResult = await chunkingService.processFile(
        filePath,
        originalCode,
      );
      const originalChunks = await chunkStorage.getChunksByFilePath(filePath);
      const originalChunk = originalChunks[0];

      expect(originalChunk).toBeDefined();
      const originalId = originalChunk!.id;

      // Modify function implementation
      const modifiedCode = `
export function calculate(x: number): number {
  return x * 3; // Changed from x * 2
}
`;

      const result = await chunkingService.processFile(filePath, modifiedCode);

      expect(result.chunksExtracted).toBe(1);
      expect(result.chunksAdded).toBe(0);
      expect(result.chunksModified).toBe(1);
      expect(result.chunksDeleted).toBe(0);
      expect(result.needsReembedding).toBe(1);

      // Verify chunk ID preserved
      const modifiedChunks = await chunkStorage.getChunksByFilePath(filePath);
      expect(modifiedChunks).toHaveLength(1);
      expect(modifiedChunks[0]?.id).toBe(originalId); // Same ID!

      // Verify content changed
      expect(modifiedChunks[0]?.code).toContain("x * 3");
      expect(modifiedChunks[0]?.contentHash).not.toBe(
        originalChunk!.contentHash,
      );
    });

    it("should detect deleted chunks", async () => {
      const originalCode = `
export function keep() {
  return 1;
}

export function remove() {
  return 2;
}
`;

      const filePath = "/test/deleted.ts";

      // First processing
      await chunkingService.processFile(filePath, originalCode);

      // Remove one function
      const modifiedCode = `
export function keep() {
  return 1;
}
`;

      const result = await chunkingService.processFile(filePath, modifiedCode);

      expect(result.chunksExtracted).toBe(1);
      expect(result.chunksAdded).toBe(0);
      expect(result.chunksModified).toBe(0);
      expect(result.chunksDeleted).toBe(1);
      expect(result.needsReembedding).toBe(0); // Deleted chunks don't need embedding

      const savedChunks = await chunkStorage.getChunksByFilePath(filePath);
      expect(savedChunks).toHaveLength(1);
      expect(savedChunks[0]?.name).toBe("keep");
    });

    it("should handle no changes (idempotent)", async () => {
      const code = `
export function stable() {
  return 42;
}
`;

      const filePath = "/test/stable.ts";

      // First processing
      await chunkingService.processFile(filePath, code);

      // Process again with same code
      const result = await chunkingService.processFile(filePath, code);

      expect(result.chunksExtracted).toBe(1);
      expect(result.chunksAdded).toBe(0);
      expect(result.chunksModified).toBe(0);
      expect(result.chunksDeleted).toBe(0);
      expect(result.needsReembedding).toBe(0); // Nothing changed!

      const savedChunks = await chunkStorage.getChunksByFilePath(filePath);
      expect(savedChunks).toHaveLength(1);
    });
  });

  describe("Complex scenarios", () => {
    it("should handle nested functions with parent tracking", async () => {
      const code = `
export function outer() {
  function inner() {
    return 1;
  }
  return inner();
}
`;

      const filePath = "/test/nested.ts";
      await chunkingService.processFile(filePath, code);

      const chunks = await chunkStorage.getChunksByFilePath(filePath);
      expect(chunks).toHaveLength(2);

      const outerChunk = chunks.find((c) => c.name === "outer");
      const innerChunk = chunks.find((c) => c.name === "inner");

      expect(outerChunk).toBeDefined();
      expect(innerChunk).toBeDefined();
      expect(innerChunk?.parentChunkId).toBe(outerChunk?.id);
      expect(innerChunk?.scopePath).toEqual(["outer", "inner"]);
      expect(innerChunk?.nestingLevel).toBe(1);
    });

    it("should handle TypeScript interfaces and types", async () => {
      const code = `
export interface User {
  id: string;
  name: string;
}

export type Result = User | null;

export enum Status {
  Active,
  Inactive
}
`;

      const filePath = "/test/types.ts";
      const result = await chunkingService.processFile(filePath, code);

      expect(result.chunksExtracted).toBe(3); // User, Result, Status

      const chunks = await chunkStorage.getChunksByFilePath(filePath);
      expect(chunks).toHaveLength(3);

      const userInterface = chunks.find((c) => c.name === "User");
      expect(userInterface?.type).toBe("interface");

      const resultType = chunks.find((c) => c.name === "Result");
      expect(resultType?.type).toBe("type");

      const statusEnum = chunks.find((c) => c.name === "Status");
      expect(statusEnum?.type).toBe("enum");
    });

    it("should handle parse errors gracefully", async () => {
      const invalidCode = `
export function broken(
  // Syntax error - missing closing paren
`;

      const filePath = "/test/broken.ts";
      const result = await chunkingService.processFile(filePath, invalidCode);

      // Should fallback to empty chunks on parse error
      expect(result.chunksExtracted).toBe(0);
      expect(result.chunksAdded).toBe(0);

      const chunks = await chunkStorage.getChunksByFilePath(filePath);
      expect(chunks).toHaveLength(0);
    });
  });

  describe("Batch processing", () => {
    it("should process multiple files", async () => {
      const files = [
        {
          path: "/test/file1.ts",
          code: "export function fn1() { return 1; }",
        },
        {
          path: "/test/file2.ts",
          code: "export function fn2() { return 2; }",
        },
        {
          path: "/test/file3.ts",
          code: "export function fn3() { return 3; }",
        },
      ];

      const results = await chunkingService.processFiles(files);

      expect(results).toHaveLength(3);
      expect(results[0]?.chunksExtracted).toBe(1);
      expect(results[1]?.chunksExtracted).toBe(1);
      expect(results[2]?.chunksExtracted).toBe(1);

      // Verify all chunks saved
      for (const file of files) {
        const chunks = await chunkStorage.getChunksByFilePath(file.path);
        expect(chunks).toHaveLength(1);
      }
    });
  });

  describe("Performance", () => {
    it("should process large files efficiently", async () => {
      // Generate large file with 100 functions
      const functions = Array.from(
        { length: 100 },
        (_, i) => `
export function fn${i}(x: number): number {
  return x * ${i};
}
`,
      ).join("\n");

      const filePath = "/test/large.ts";
      const startTime = Date.now();

      const result = await chunkingService.processFile(filePath, functions);

      const elapsed = Date.now() - startTime;

      expect(result.chunksExtracted).toBe(100);
      expect(result.chunksAdded).toBe(100);
      expect(elapsed).toBeLessThan(1000); // Should complete within 1 second

      const chunks = await chunkStorage.getChunksByFilePath(filePath);
      expect(chunks).toHaveLength(100);
    });
  });
});
