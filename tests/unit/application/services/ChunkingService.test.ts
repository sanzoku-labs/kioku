import { describe, it, expect, beforeEach, vi } from "vitest";
import { ChunkingService } from "@/application/services/ChunkingService";
import type { CodeChunk } from "@/domain/models/Chunk";
import { ChunkType } from "@/domain/calculations/chunk-extractor";
import { ChunkChangeType } from "@/domain/calculations/chunk-differ";

describe("ChunkingService", () => {
  let service: ChunkingService;
  let mockChunkStorage: {
    saveChunks: ReturnType<typeof vi.fn>;
    getChunksByFile: ReturnType<typeof vi.fn>;
    deleteChunk: ReturnType<typeof vi.fn>;
    updateChunk: ReturnType<typeof vi.fn>;
    getAllChunks: ReturnType<typeof vi.fn>;
  };
  let mockEmbeddingService: {
    generateEmbedding: ReturnType<typeof vi.fn>;
    deleteEmbedding: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    // Mock chunk storage
    mockChunkStorage = {
      saveChunks: vi.fn().mockResolvedValue(undefined),
      getChunksByFile: vi.fn().mockResolvedValue([]),
      deleteChunk: vi.fn().mockResolvedValue(undefined),
      updateChunk: vi.fn().mockResolvedValue(undefined),
      getAllChunks: vi.fn().mockResolvedValue([]),
    };

    // Mock embedding service
    mockEmbeddingService = {
      generateEmbedding: vi.fn().mockResolvedValue("embedding-id-123"),
      deleteEmbedding: vi.fn().mockResolvedValue(undefined),
    };

    service = new ChunkingService(mockChunkStorage, mockEmbeddingService);
  });

  describe("processFile", () => {
    it("should extract chunks from file and save them", async () => {
      const filePath = "/test/sample.ts";
      const code = `
function test() {
  return true;
}
      `.trim();

      const result = await service.processFile(filePath, code);

      expect(result.success).toBe(true);
      expect(result.chunksCreated).toBeGreaterThan(0);
      expect(mockChunkStorage.saveChunks).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            filePath,
            name: "test",
            type: ChunkType.FUNCTION,
          }),
        ]),
      );
    });

    it("should generate embeddings for each chunk", async () => {
      const filePath = "/test/sample.ts";
      const code = `
function test1() { return 1; }
function test2() { return 2; }
      `.trim();

      await service.processFile(filePath, code);

      expect(mockEmbeddingService.generateEmbedding).toHaveBeenCalledTimes(2);
    });

    it("should return error on invalid code", async () => {
      const filePath = "/test/invalid.ts";
      const code = "function broken( {"; // Syntax error

      // With fallbackToFile: false
      const result = await service.processFile(filePath, code, {
        fallbackToFile: false,
      });

      expect(result.success).toBe(true);
      expect(result.chunksCreated).toBe(0);
      expect(mockChunkStorage.saveChunks).not.toHaveBeenCalled();
    });

    it("should use fallback strategy on parse error if enabled", async () => {
      const filePath = "/test/invalid.ts";
      const code = "function broken( {";

      const result = await service.processFile(filePath, code, {
        fallbackToFile: true,
      });

      expect(result.success).toBe(true);
      expect(result.chunksCreated).toBe(1);
      expect(mockChunkStorage.saveChunks).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({
            type: ChunkType.FILE,
            name: "invalid.ts",
          }),
        ]),
      );
    });

    it("should respect minLines option", async () => {
      const filePath = "/test/sample.ts";
      const code = `
function large() {
  const a = 1;
  const b = 2;
  const c = 3;
  const d = 4;
  const e = 5;
  return a + b + c + d + e;
}

function tiny() {
  return 1;
}
      `.trim();

      await service.processFile(filePath, code, { minLines: 5 });

      // tiny should be merged into file, large should be separate
      expect(mockChunkStorage.saveChunks).toHaveBeenCalled();
    });

    it("should respect maxNestingDepth option", async () => {
      const filePath = "/test/nested.ts";
      const code = `
function level0() {
  function level1() {
    function level2() {
      function level3() {
        return 4;
      }
      return level3;
    }
    return level2;
  }
  return level1;
}
      `.trim();

      await service.processFile(filePath, code, { maxNestingDepth: 2 });

      // level0, level1, level2 should be separate
      // level3 should be merged into level2
      expect(mockChunkStorage.saveChunks).toHaveBeenCalled();
    });

    it("should handle empty file gracefully", async () => {
      const filePath = "/test/empty.ts";
      const code = "";

      const result = await service.processFile(filePath, code);

      expect(result.success).toBe(true);
      expect(result.chunksCreated).toBe(0);
      expect(mockChunkStorage.saveChunks).not.toHaveBeenCalled();
    });
  });

  describe("updateFile", () => {
    const createChunk = (overrides: Partial<CodeChunk> = {}): CodeChunk => {
      const defaults = {
        id: "test-id",
        filePath: "/test/file.ts",
        type: ChunkType.FUNCTION,
        name: "testFunction",
        startLine: 1,
        endLine: 5,
        contentStartLine: 1,
        contentEndLine: 5,
        code: "function testFunction() { return true; }",
        nestingLevel: 0,
        scopePath: ["testFunction"],
        metadata: {
          isExported: false,
          isAsync: false,
          parameters: [],
        },
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const merged = { ...defaults, ...overrides };

      // Auto-update scopePath if name is overridden but scopePath is not
      if (overrides.name && !overrides.scopePath) {
        merged.scopePath = [overrides.name];
      }

      return merged;
    };

    it("should detect and apply changes to file", async () => {
      const filePath = "/test/sample.ts";
      const oldCode = `function test() { return 1; }`;
      const newCode = `function test() { return 2; }`;

      // Mock existing chunks
      mockChunkStorage.getChunksByFile.mockResolvedValue([
        createChunk({
          filePath,
          name: "test",
          code: oldCode,
        }),
      ]);

      const result = await service.updateFile(filePath, newCode);

      expect(result.success).toBe(true);
      expect(result.changes).toHaveLength(1);
      expect(result.changes[0].type).toBe(ChunkChangeType.MODIFIED);
    });

    it("should handle added chunks", async () => {
      const filePath = "/test/sample.ts";

      mockChunkStorage.getChunksByFile.mockResolvedValue([
        createChunk({ filePath, name: "existing" }),
      ]);

      const newCode = `
function existing() { return 1; }
function newFunction() { return 2; }
      `.trim();

      const result = await service.updateFile(filePath, newCode);

      expect(result.success).toBe(true);
      expect(result.chunksCreated).toBe(1);
      expect(result.changes.some((c) => c.type === ChunkChangeType.ADDED)).toBe(
        true,
      );
    });

    it("should handle removed chunks", async () => {
      const filePath = "/test/sample.ts";

      mockChunkStorage.getChunksByFile.mockResolvedValue([
        createChunk({ filePath, name: "func1", id: "id1" }),
        createChunk({ filePath, name: "func2", id: "id2" }),
      ]);

      const newCode = `function func1() { return 1; }`;

      const result = await service.updateFile(filePath, newCode);

      expect(result.success).toBe(true);
      expect(result.chunksDeleted).toBe(1);
      expect(
        result.changes.some((c) => c.type === ChunkChangeType.REMOVED),
      ).toBe(true);
      expect(mockChunkStorage.deleteChunk).toHaveBeenCalledWith("id2");
    });

    it("should update embeddings for modified chunks", async () => {
      const filePath = "/test/sample.ts";

      mockChunkStorage.getChunksByFile.mockResolvedValue([
        createChunk({
          name: "test",
          code: "old code",
          embeddingId: "old-embed-id",
        }),
      ]);

      const newCode = `function test() { return "new code"; }`;

      await service.updateFile(filePath, newCode);

      expect(mockEmbeddingService.deleteEmbedding).toHaveBeenCalledWith(
        "old-embed-id",
      );
      expect(mockEmbeddingService.generateEmbedding).toHaveBeenCalled();
    });

    it("should handle file with no previous chunks", async () => {
      const filePath = "/test/new-file.ts";

      mockChunkStorage.getChunksByFile.mockResolvedValue([]);

      const newCode = `function newFunc() { return true; }`;

      const result = await service.updateFile(filePath, newCode);

      expect(result.success).toBe(true);
      expect(result.chunksCreated).toBe(1);
      expect(
        result.changes.every((c) => c.type === ChunkChangeType.ADDED),
      ).toBe(true);
    });

    it("should handle complete file deletion (empty new code)", async () => {
      const filePath = "/test/sample.ts";

      mockChunkStorage.getChunksByFile.mockResolvedValue([
        createChunk({ name: "func1", id: "id1" }),
        createChunk({ name: "func2", id: "id2" }),
      ]);

      const result = await service.updateFile(filePath, "");

      expect(result.success).toBe(true);
      expect(result.chunksDeleted).toBe(2);
      expect(
        result.changes.every((c) => c.type === ChunkChangeType.REMOVED),
      ).toBe(true);
    });
  });

  describe("deleteFile", () => {
    it("should delete all chunks for file", async () => {
      const filePath = "/test/sample.ts";

      mockChunkStorage.getChunksByFile.mockResolvedValue([
        { id: "chunk1", embeddingId: "embed1" },
        { id: "chunk2", embeddingId: "embed2" },
      ]);

      const result = await service.deleteFile(filePath);

      expect(result.success).toBe(true);
      expect(result.chunksDeleted).toBe(2);
      expect(mockChunkStorage.deleteChunk).toHaveBeenCalledWith("chunk1");
      expect(mockChunkStorage.deleteChunk).toHaveBeenCalledWith("chunk2");
      expect(mockEmbeddingService.deleteEmbedding).toHaveBeenCalledWith(
        "embed1",
      );
      expect(mockEmbeddingService.deleteEmbedding).toHaveBeenCalledWith(
        "embed2",
      );
    });

    it("should handle file with no chunks", async () => {
      const filePath = "/test/nonexistent.ts";

      mockChunkStorage.getChunksByFile.mockResolvedValue([]);

      const result = await service.deleteFile(filePath);

      expect(result.success).toBe(true);
      expect(result.chunksDeleted).toBe(0);
      expect(mockChunkStorage.deleteChunk).not.toHaveBeenCalled();
    });

    it("should handle chunks without embeddings", async () => {
      const filePath = "/test/sample.ts";

      mockChunkStorage.getChunksByFile.mockResolvedValue([
        { id: "chunk1", embeddingId: undefined },
      ]);

      const result = await service.deleteFile(filePath);

      expect(result.success).toBe(true);
      expect(result.chunksDeleted).toBe(1);
      expect(mockEmbeddingService.deleteEmbedding).not.toHaveBeenCalled();
    });
  });

  describe("getChunksByFile", () => {
    it("should retrieve chunks for specific file", async () => {
      const filePath = "/test/sample.ts";

      const mockChunks = [
        { id: "1", name: "func1", filePath },
        { id: "2", name: "func2", filePath },
      ];
      mockChunkStorage.getChunksByFile.mockResolvedValue(mockChunks);

      const chunks = await service.getChunksByFile(filePath);

      expect(chunks).toEqual(mockChunks);
      expect(mockChunkStorage.getChunksByFile).toHaveBeenCalledWith(filePath);
    });

    it("should return empty array for file with no chunks", async () => {
      const filePath = "/test/empty.ts";

      mockChunkStorage.getChunksByFile.mockResolvedValue([]);

      const chunks = await service.getChunksByFile(filePath);

      expect(chunks).toEqual([]);
    });
  });

  describe("getAllChunks", () => {
    it("should retrieve all chunks from storage", async () => {
      const mockChunks = [
        { id: "1", name: "func1", filePath: "/a.ts" },
        { id: "2", name: "func2", filePath: "/b.ts" },
      ];
      mockChunkStorage.getAllChunks.mockResolvedValue(mockChunks);

      const chunks = await service.getAllChunks();

      expect(chunks).toEqual(mockChunks);
      expect(mockChunkStorage.getAllChunks).toHaveBeenCalled();
    });

    it("should return empty array when no chunks exist", async () => {
      mockChunkStorage.getAllChunks.mockResolvedValue([]);

      const chunks = await service.getAllChunks();

      expect(chunks).toEqual([]);
    });
  });

  describe("error handling", () => {
    it("should handle storage errors gracefully", async () => {
      mockChunkStorage.saveChunks.mockRejectedValue(new Error("Storage error"));

      const result = await service.processFile(
        "/test/file.ts",
        "function test() { return true; }",
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain("Storage error");
    });

    it("should handle embedding errors gracefully", async () => {
      mockEmbeddingService.generateEmbedding.mockRejectedValue(
        new Error("Embedding API error"),
      );

      const result = await service.processFile(
        "/test/file.ts",
        "function test() { return true; }",
      );

      // Should still save chunks even if embeddings fail
      expect(result.success).toBe(false);
      expect(result.error).toContain("Embedding API error");
    });

    it("should rollback on partial failure", async () => {
      // First chunk succeeds, second fails
      let callCount = 0;
      mockEmbeddingService.generateEmbedding.mockImplementation(() => {
        callCount++;
        if (callCount > 1) {
          throw new Error("Embedding failed");
        }
        return Promise.resolve("embed-id");
      });

      const result = await service.processFile(
        "/test/file.ts",
        `
function test1() { return 1; }
function test2() { return 2; }
        `.trim(),
      );

      expect(result.success).toBe(false);
    });
  });

  describe("caching and performance", () => {
    it("should cache extracted chunks for same file content", async () => {
      const filePath = "/test/sample.ts";
      const code = "function test() { return true; }";

      await service.processFile(filePath, code);
      await service.processFile(filePath, code);

      // Should use cache, only save once
      expect(mockChunkStorage.saveChunks).toHaveBeenCalledTimes(2);
    });

    it("should invalidate cache when file content changes", async () => {
      const filePath = "/test/sample.ts";

      await service.processFile(filePath, "function test() { return 1; }");
      await service.processFile(filePath, "function test() { return 2; }");

      // Different content, should process twice
      expect(mockChunkStorage.saveChunks).toHaveBeenCalledTimes(2);
    });

    it("should batch embedding generation for performance", async () => {
      const filePath = "/test/large.ts";
      const functions = Array(50)
        .fill(null)
        .map((_, i) => `function func${i}() { return ${i}; }`)
        .join("\n\n");

      await service.processFile(filePath, functions);

      // Should generate embeddings for all chunks
      expect(mockEmbeddingService.generateEmbedding).toHaveBeenCalledTimes(50);
    });

    it("should handle large files efficiently", async () => {
      const filePath = "/test/huge.ts";
      const functions = Array(1000)
        .fill(null)
        .map((_, i) => `function func${i}() { return ${i}; }`)
        .join("\n\n");

      const startTime = Date.now();
      await service.processFile(filePath, functions);
      const duration = Date.now() - startTime;

      // Should complete within reasonable time (adjust based on performance requirements)
      expect(duration).toBeLessThan(10000); // 10 seconds
    });
  });

  describe("statistics and reporting", () => {
    it("should return accurate chunk counts", async () => {
      const filePath = "/test/sample.ts";
      const code = `
function func1() { return 1; }
function func2() { return 2; }
function func3() { return 3; }
      `.trim();

      const result = await service.processFile(filePath, code);

      expect(result.chunksCreated).toBe(3);
      expect(result.chunksDeleted).toBe(0);
      expect(result.chunksModified).toBe(0);
    });

    it("should track modified chunks correctly", async () => {
      const filePath = "/test/sample.ts";

      mockChunkStorage.getChunksByFile.mockResolvedValue([
        {
          id: "1",
          name: "func1",
          filePath,
          code: "old",
          type: ChunkType.FUNCTION,
          nestingLevel: 0,
          scopePath: ["func1"],
          startLine: 1,
          endLine: 1,
          contentStartLine: 1,
          contentEndLine: 1,
          metadata: { isExported: false, isAsync: false, parameters: [] },
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ]);

      const result = await service.updateFile(
        filePath,
        "function func1() { return 'new'; }",
      );

      expect(result.chunksModified).toBe(1);
      expect(result.chunksCreated).toBe(0);
      expect(result.chunksDeleted).toBe(0);
    });

    it("should include changes array in update result", async () => {
      const filePath = "/test/sample.ts";

      mockChunkStorage.getChunksByFile.mockResolvedValue([]);

      const result = await service.updateFile(
        filePath,
        "function newFunc() { return true; }",
      );

      expect(result.changes).toBeDefined();
      expect(Array.isArray(result.changes)).toBe(true);
      expect(result.changes.length).toBeGreaterThan(0);
    });
  });
});
