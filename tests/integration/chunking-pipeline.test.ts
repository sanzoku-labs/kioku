import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { ChunkingService } from "@/application/services/ChunkingService";
import { ChunkStorage } from "@/infrastructure/storage/chunk-storage";
import { EmbeddingService } from "@/application/services/EmbeddingService";
import { ChunkType } from "@/domain/calculations/chunk-extractor";
import { ChunkChangeType } from "@/domain/calculations/chunk-differ";
import { Database } from "bun:sqlite";
import * as path from "path";
import * as fs from "fs/promises";
import * as os from "os";

describe("Chunking Pipeline Integration", () => {
  let testDbPath: string;
  let testContextDir: string;
  let db: Database;
  let chunkStorage: ChunkStorage;
  let embeddingService: EmbeddingService;
  let chunkingService: ChunkingService;

  beforeEach(async () => {
    // Create temporary database and context directory
    testContextDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "kioku-chunking-test-"),
    );
    testDbPath = path.join(testContextDir, "test.db");

    // Initialize database with schema
    db = new Database(testDbPath);
    db.exec(`
      CREATE TABLE IF NOT EXISTS chunks (
        id TEXT PRIMARY KEY,
        file_path TEXT NOT NULL,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        start_line INTEGER NOT NULL,
        end_line INTEGER NOT NULL,
        content_start_line INTEGER NOT NULL,
        content_end_line INTEGER NOT NULL,
        code TEXT NOT NULL,
        parent_chunk_id TEXT,
        nesting_level INTEGER NOT NULL,
        scope_path TEXT NOT NULL,
        metadata TEXT NOT NULL,
        embedding_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_chunks_file_path ON chunks(file_path);
      CREATE INDEX IF NOT EXISTS idx_chunks_parent_chunk_id ON chunks(parent_chunk_id);
    `);

    // Initialize services
    chunkStorage = new ChunkStorage(testDbPath);
    embeddingService = new EmbeddingService(); // Uses mock or real ChromaDB
    chunkingService = new ChunkingService(chunkStorage, embeddingService);
  });

  afterEach(async () => {
    // Cleanup
    if (db) {
      db.close();
    }
    await fs.rm(testContextDir, { recursive: true, force: true });
  });

  describe("end-to-end file processing", () => {
    it("should process TypeScript file with multiple functions", async () => {
      const filePath = "/test/calculator.ts";
      const code = `
/**
 * Adds two numbers together
 */
export function add(a: number, b: number): number {
  return a + b;
}

/**
 * Subtracts b from a
 */
export function subtract(a: number, b: number): number {
  return a - b;
}

/**
 * Multiplies two numbers
 */
function multiply(a: number, b: number): number {
  return a * b;
}
      `.trim();

      // Process file
      const result = await chunkingService.processFile(filePath, code);

      // Verify results
      expect(result.success).toBe(true);
      expect(result.chunksCreated).toBe(3);

      // Verify chunks are in database
      const chunks = await chunkStorage.getChunksByFile(filePath);
      expect(chunks).toHaveLength(3);

      // Verify function metadata
      const addChunk = chunks.find((c) => c.name === "add");
      expect(addChunk).toBeDefined();
      expect(addChunk?.metadata.isExported).toBe(true);
      expect(addChunk?.metadata.parameters).toEqual(["a", "b"]);
      expect(addChunk?.metadata.jsDoc).toContain("Adds two numbers");

      const multiplyChunk = chunks.find((c) => c.name === "multiply");
      expect(multiplyChunk?.metadata.isExported).toBe(false);

      // Verify embeddings were generated
      expect(chunks.every((c) => c.embeddingId !== undefined)).toBe(true);
    });

    it("should process class with methods and nested functions", async () => {
      const filePath = "/test/service.ts";
      const code = `
export class DataProcessor {
  constructor(private config: Config) {}

  async process(data: string[]): Promise<Result> {
    const validate = (item: string): boolean => {
      const trimmed = item.trim();
      const isValid = trimmed.length > 0;
      return isValid;
    };

    const validItems = data.filter(validate);
    return { items: validItems };
  }

  reset(): void {
    this.config = getDefaultConfig();
  }
}
      `.trim();

      const result = await chunkingService.processFile(filePath, code);

      expect(result.success).toBe(true);
      expect(result.chunksCreated).toBeGreaterThanOrEqual(4); // class + constructor + process + reset (+ maybe validate)

      const chunks = await chunkStorage.getChunksByFile(filePath);

      // Verify class chunk
      const classChunk = chunks.find((c) => c.type === ChunkType.CLASS);
      expect(classChunk?.name).toBe("DataProcessor");
      expect(classChunk?.metadata.isExported).toBe(true);

      // Verify method chunks
      const processMethod = chunks.find((c) => c.name === "process");
      expect(processMethod?.type).toBe(ChunkType.METHOD);
      expect(processMethod?.parentChunkId).toBe(classChunk?.id);
      expect(processMethod?.metadata.isAsync).toBe(true);
      expect(processMethod?.scopePath).toEqual(["DataProcessor", "process"]);

      // Verify constructor
      const constructorMethod = chunks.find((c) => c.name === "constructor");
      expect(constructorMethod?.type).toBe(ChunkType.METHOD);
      expect(constructorMethod?.parentChunkId).toBe(classChunk?.id);
    });

    it("should handle deeply nested functions with depth limits", async () => {
      const filePath = "/test/nested.ts";
      const code = `
function level0() {
  function level1() {
    const a = 1;
    const b = 2;
    const c = 3;
    function level2() {
      const x = 4;
      const y = 5;
      const z = 6;
      function level3() {
        const m = 7;
        const n = 8;
        const o = 9;
        function level4() {
          return 10;
        }
        return level4;
      }
      return level3;
    }
    return level2;
  }
  return level1;
}
      `.trim();

      // maxNestingDepth: 3 means levels 0-3 are separate, level4 merged into level3
      const result = await chunkingService.processFile(filePath, code, {
        maxNestingDepth: 3,
      });

      expect(result.success).toBe(true);
      const chunks = await chunkStorage.getChunksByFile(filePath);

      // Should have level0, level1, level2, level3 (level4 merged into level3)
      expect(chunks).toHaveLength(4);

      const level3Chunk = chunks.find((c) => c.name === "level3");
      expect(level3Chunk?.code).toContain("function level4");
    });

    it("should process file with syntax error using fallback", async () => {
      const filePath = "/test/broken.ts";
      const code = `
function validFunction() {
  return true;
}

function brokenFunction( {
  return "missing closing param";
}
      `.trim();

      const result = await chunkingService.processFile(filePath, code, {
        fallbackToFile: true,
      });

      expect(result.success).toBe(true);
      expect(result.chunksCreated).toBe(1);

      const chunks = await chunkStorage.getChunksByFile(filePath);
      expect(chunks[0].type).toBe(ChunkType.FILE);
      expect(chunks[0].name).toBe("broken.ts");
      expect(chunks[0].code).toBe(code);
    });
  });

  describe("file update workflow", () => {
    it("should detect and apply modifications to existing chunks", async () => {
      const filePath = "/test/evolving.ts";

      // Initial version
      const v1Code = `
function calculate(x: number): number {
  return x * 2;
}
      `.trim();

      await chunkingService.processFile(filePath, v1Code);

      // Modified version
      const v2Code = `
function calculate(x: number, y: number): number {
  return x * y;
}
      `.trim();

      const updateResult = await chunkingService.updateFile(filePath, v2Code);

      expect(updateResult.success).toBe(true);
      expect(updateResult.chunksModified).toBe(1);
      expect(updateResult.changes).toHaveLength(1);
      expect(updateResult.changes[0].type).toBe(ChunkChangeType.MODIFIED);

      // Verify database reflects changes
      const chunks = await chunkStorage.getChunksByFile(filePath);
      expect(chunks).toHaveLength(1);
      expect(chunks[0].code).toContain("x * y");
      expect(chunks[0].metadata.parameters).toEqual(["x", "y"]);
    });

    it("should handle adding new functions to existing file", async () => {
      const filePath = "/test/growing.ts";

      // Initial: one function
      const v1Code = `function first() { return 1; }`;
      await chunkingService.processFile(filePath, v1Code);

      // Updated: three functions
      const v2Code = `
function first() { return 1; }
function second() { return 2; }
function third() { return 3; }
      `.trim();

      const updateResult = await chunkingService.updateFile(filePath, v2Code);

      expect(updateResult.success).toBe(true);
      expect(updateResult.chunksCreated).toBe(2); // second and third
      expect(updateResult.chunksModified).toBe(0);
      expect(
        updateResult.changes.filter((c) => c.type === ChunkChangeType.ADDED),
      ).toHaveLength(2);

      const chunks = await chunkStorage.getChunksByFile(filePath);
      expect(chunks).toHaveLength(3);
    });

    it("should handle removing functions from file", async () => {
      const filePath = "/test/shrinking.ts";

      // Initial: three functions
      const v1Code = `
function keep() { return 1; }
function remove1() { return 2; }
function remove2() { return 3; }
      `.trim();
      await chunkingService.processFile(filePath, v1Code);

      // Updated: one function
      const v2Code = `function keep() { return 1; }`;

      const updateResult = await chunkingService.updateFile(filePath, v2Code);

      expect(updateResult.success).toBe(true);
      expect(updateResult.chunksDeleted).toBe(2);
      expect(
        updateResult.changes.filter((c) => c.type === ChunkChangeType.REMOVED),
      ).toHaveLength(2);

      const chunks = await chunkStorage.getChunksByFile(filePath);
      expect(chunks).toHaveLength(1);
      expect(chunks[0].name).toBe("keep");
    });

    it("should handle complex update with add, modify, and remove", async () => {
      const filePath = "/test/complex.ts";

      // Initial state
      const v1Code = `
function unchanged() { return 1; }
function toModify() { return 2; }
function toRemove() { return 3; }
      `.trim();
      await chunkingService.processFile(filePath, v1Code);

      // Updated state
      const v2Code = `
function unchanged() { return 1; }
function toModify() { return 222; }
function newFunction() { return 4; }
      `.trim();

      const updateResult = await chunkingService.updateFile(filePath, v2Code);

      expect(updateResult.success).toBe(true);
      expect(updateResult.chunksCreated).toBe(1); // newFunction
      expect(updateResult.chunksModified).toBe(1); // toModify
      expect(updateResult.chunksDeleted).toBe(1); // toRemove

      const changes = updateResult.changes;
      expect(changes.some((c) => c.type === ChunkChangeType.ADDED)).toBe(true);
      expect(changes.some((c) => c.type === ChunkChangeType.MODIFIED)).toBe(
        true,
      );
      expect(changes.some((c) => c.type === ChunkChangeType.REMOVED)).toBe(
        true,
      );

      const chunks = await chunkStorage.getChunksByFile(filePath);
      expect(chunks).toHaveLength(3);
      expect(chunks.map((c) => c.name)).toEqual(
        expect.arrayContaining(["unchanged", "toModify", "newFunction"]),
      );
    });

    it("should update embeddings when chunk content changes", async () => {
      const filePath = "/test/embed-update.ts";

      // Initial version
      const v1Code = `function test() { return "v1"; }`;
      await chunkingService.processFile(filePath, v1Code);

      const oldChunks = await chunkStorage.getChunksByFile(filePath);
      const oldEmbeddingId = oldChunks[0].embeddingId;

      // Modified version
      const v2Code = `function test() { return "v2 with different content"; }`;
      await chunkingService.updateFile(filePath, v2Code);

      const newChunks = await chunkStorage.getChunksByFile(filePath);
      const newEmbeddingId = newChunks[0].embeddingId;

      // Embedding should be regenerated
      expect(newEmbeddingId).toBeDefined();
      expect(newEmbeddingId).not.toBe(oldEmbeddingId);
    });
  });

  describe("file deletion workflow", () => {
    it("should delete all chunks and embeddings for file", async () => {
      const filePath = "/test/to-delete.ts";

      // Create file with chunks
      const code = `
function func1() { return 1; }
function func2() { return 2; }
function func3() { return 3; }
      `.trim();
      await chunkingService.processFile(filePath, code);

      // Verify chunks exist
      let chunks = await chunkStorage.getChunksByFile(filePath);
      expect(chunks).toHaveLength(3);

      // Delete file
      const deleteResult = await chunkingService.deleteFile(filePath);

      expect(deleteResult.success).toBe(true);
      expect(deleteResult.chunksDeleted).toBe(3);

      // Verify chunks are gone
      chunks = await chunkStorage.getChunksByFile(filePath);
      expect(chunks).toHaveLength(0);
    });

    it("should not affect chunks from other files", async () => {
      const file1 = "/test/file1.ts";
      const file2 = "/test/file2.ts";

      await chunkingService.processFile(file1, "function f1() {}");
      await chunkingService.processFile(file2, "function f2() {}");

      // Delete file1
      await chunkingService.deleteFile(file1);

      // file2 chunks should remain
      const file2Chunks = await chunkStorage.getChunksByFile(file2);
      expect(file2Chunks).toHaveLength(1);
      expect(file2Chunks[0].name).toBe("f2");
    });
  });

  describe("performance and scalability", () => {
    it("should handle large file with many functions efficiently", async () => {
      const filePath = "/test/large-file.ts";

      // Generate 100 functions
      const functions = Array(100)
        .fill(null)
        .map(
          (_, i) => `function func${i}(x: number): number { return x + ${i}; }`,
        )
        .join("\n\n");

      const startTime = Date.now();
      const result = await chunkingService.processFile(filePath, functions);
      const duration = Date.now() - startTime;

      expect(result.success).toBe(true);
      expect(result.chunksCreated).toBe(100);
      expect(duration).toBeLessThan(5000); // Should complete within 5 seconds

      const chunks = await chunkStorage.getChunksByFile(filePath);
      expect(chunks).toHaveLength(100);
    });

    it("should handle multiple files in sequence", async () => {
      const files = [
        { path: "/test/file1.ts", code: "function f1() {}" },
        { path: "/test/file2.ts", code: "function f2() {}" },
        { path: "/test/file3.ts", code: "function f3() {}" },
        { path: "/test/file4.ts", code: "function f4() {}" },
        { path: "/test/file5.ts", code: "function f5() {}" },
      ];

      for (const file of files) {
        const result = await chunkingService.processFile(file.path, file.code);
        expect(result.success).toBe(true);
      }

      // Verify all files were processed
      const allChunks = await chunkStorage.getAllChunks();
      expect(allChunks).toHaveLength(5);
    });

    it("should handle rapid updates to same file", async () => {
      const filePath = "/test/rapid-updates.ts";

      // Initial version
      await chunkingService.processFile(
        filePath,
        "function v1() { return 1; }",
      );

      // Multiple rapid updates
      for (let i = 2; i <= 10; i++) {
        await chunkingService.updateFile(
          filePath,
          `function v${i}() { return ${i}; }`,
        );
      }

      // Verify final state
      const chunks = await chunkStorage.getChunksByFile(filePath);
      expect(chunks).toHaveLength(1);
      expect(chunks[0].name).toBe("v10");
      expect(chunks[0].code).toContain("return 10");
    });
  });

  describe("edge cases and error handling", () => {
    it("should handle empty file gracefully", async () => {
      const result = await chunkingService.processFile("/test/empty.ts", "");

      expect(result.success).toBe(true);
      expect(result.chunksCreated).toBe(0);
    });

    it("should handle file with only comments", async () => {
      const code = `
// Just a comment
/* Block comment */
/**
 * JSDoc comment
 */
      `.trim();

      const result = await chunkingService.processFile(
        "/test/comments.ts",
        code,
      );

      expect(result.success).toBe(true);
      expect(result.chunksCreated).toBe(0);
    });

    it("should handle file with only imports and types", async () => {
      const code = `
import { something } from './module';
import type { Type } from './types';

type MyType = string | number;

interface Config {
  key: string;
}
      `.trim();

      const result = await chunkingService.processFile(
        "/test/types-only.ts",
        code,
      );

      expect(result.success).toBe(true);
      // No functions/classes, so no chunks created
      expect(result.chunksCreated).toBe(0);
    });

    it("should handle concurrent operations on different files", async () => {
      const files = [
        { path: "/test/concurrent1.ts", code: "function f1() {}" },
        { path: "/test/concurrent2.ts", code: "function f2() {}" },
        { path: "/test/concurrent3.ts", code: "function f3() {}" },
      ];

      // Process files concurrently
      const results = await Promise.all(
        files.map((file) => chunkingService.processFile(file.path, file.code)),
      );

      expect(results.every((r) => r.success)).toBe(true);

      // Verify all chunks were created
      const allChunks = await chunkStorage.getAllChunks();
      expect(allChunks).toHaveLength(3);
    });
  });

  describe("data integrity", () => {
    it("should preserve chunk hierarchy relationships", async () => {
      const filePath = "/test/hierarchy.ts";
      const code = `
class Parent {
  method() {
    const closure = () => {
      return true;
    };
    return closure;
  }
}
      `.trim();

      await chunkingService.processFile(filePath, code);

      const chunks = await chunkStorage.getChunksByFile(filePath);

      const classChunk = chunks.find((c) => c.type === ChunkType.CLASS);
      const methodChunk = chunks.find((c) => c.name === "method");
      const closureChunk = chunks.find((c) => c.name === "closure");

      if (closureChunk) {
        // If closure was extracted separately
        expect(closureChunk.parentChunkId).toBe(methodChunk?.id);
      }
      expect(methodChunk?.parentChunkId).toBe(classChunk?.id);
    });

    it("should maintain accurate line numbers after updates", async () => {
      const filePath = "/test/line-numbers.ts";

      // Initial: function at lines 1-3
      const v1Code = `function test() {
  return true;
}`;
      await chunkingService.processFile(filePath, v1Code);

      // Updated: same function now at lines 5-7 (added blank lines)
      const v2Code = `

function test() {
  return true;
}`;
      await chunkingService.updateFile(filePath, v2Code);

      const chunks = await chunkStorage.getChunksByFile(filePath);
      expect(chunks[0].contentStartLine).toBeGreaterThan(1);
    });

    it("should preserve metadata through updates", async () => {
      const filePath = "/test/metadata.ts";

      // Initial
      const v1Code = `
/**
 * Important function
 * @param x - Input value
 */
export async function important(x: number): Promise<number> {
  return x * 2;
}
      `.trim();
      await chunkingService.processFile(filePath, v1Code);

      // Update implementation but keep signature
      const v2Code = `
/**
 * Important function
 * @param x - Input value
 */
export async function important(x: number): Promise<number> {
  return x * 3; // Changed implementation
}
      `.trim();
      await chunkingService.updateFile(filePath, v2Code);

      const chunks = await chunkStorage.getChunksByFile(filePath);
      const chunk = chunks[0];

      expect(chunk.metadata.isExported).toBe(true);
      expect(chunk.metadata.isAsync).toBe(true);
      expect(chunk.metadata.jsDoc).toContain("Important function");
      expect(chunk.metadata.parameters).toEqual(["x"]);
    });
  });
});
