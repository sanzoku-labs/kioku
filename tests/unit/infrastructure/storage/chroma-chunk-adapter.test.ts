import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { ChromaChunkAdapter } from "@/infrastructure/storage/chroma-chunk-adapter";
import type { EmbeddingMetadata } from "@/application/ports/IEmbeddingService";

/**
 * Test ChromaDB adapter for code chunks
 *
 * Note: These tests require a running ChromaDB server
 * They are skipped by default and should be run manually with:
 * CHROMA_TESTS=true bun test chroma-chunk-adapter.test.ts
 */
describe.skipIf(!process.env.CHROMA_TESTS)("ChromaChunkAdapter", () => {
  let adapter: ChromaChunkAdapter;

  beforeEach(async () => {
    adapter = new ChromaChunkAdapter();
    await adapter.initialize();
  });

  afterEach(async () => {
    await adapter.deleteCollection();
  });

  describe("initialize", () => {
    it("should initialize code_chunks collection", async () => {
      const count = await adapter.count();
      expect(count).toBe(0);
    });

    it("should be idempotent", async () => {
      await adapter.initialize();
      await adapter.initialize();
      const count = await adapter.count();
      expect(count).toBe(0);
    });
  });

  describe("addEmbeddings", () => {
    it("should add single embedding", async () => {
      const embedding = Array(1536).fill(0.1);
      const metadata: EmbeddingMetadata = {
        chunkId: "chunk-1",
        filePath: "/test/math.ts",
        chunkName: "add",
        chunkType: "function",
      };
      const document = "function add(a: number, b: number) { return a + b; }";

      await adapter.addEmbeddings({
        ids: ["chunk-1"],
        embeddings: [embedding],
        metadatas: [metadata],
        documents: [document],
      });

      const count = await adapter.count();
      expect(count).toBe(1);
    });

    it("should add multiple embeddings in batch", async () => {
      const embeddings = [
        Array(1536).fill(0.1),
        Array(1536).fill(0.2),
        Array(1536).fill(0.3),
      ];
      const metadatas: EmbeddingMetadata[] = [
        {
          chunkId: "chunk-1",
          filePath: "/test/math.ts",
          chunkName: "add",
          chunkType: "function",
        },
        {
          chunkId: "chunk-2",
          filePath: "/test/math.ts",
          chunkName: "subtract",
          chunkType: "function",
        },
        {
          chunkId: "chunk-3",
          filePath: "/test/utils.ts",
          chunkName: "format",
          chunkType: "function",
        },
      ];
      const documents = [
        "function add() {}",
        "function subtract() {}",
        "function format() {}",
      ];

      await adapter.addEmbeddings({
        ids: metadatas.map((m) => m.chunkId),
        embeddings,
        metadatas,
        documents,
      });

      const count = await adapter.count();
      expect(count).toBe(3);
    });

    it("should throw error if ids and embeddings length mismatch", async () => {
      await expect(
        adapter.addEmbeddings({
          ids: ["chunk-1"],
          embeddings: [Array(1536).fill(0.1), Array(1536).fill(0.2)],
          metadatas: [
            {
              chunkId: "chunk-1",
              filePath: "/test/math.ts",
              chunkName: "add",
              chunkType: "function",
            },
          ],
          documents: ["function add() {}"],
        }),
      ).rejects.toThrow();
    });
  });

  describe("queryEmbeddings", () => {
    beforeEach(async () => {
      // Add test embeddings
      const embeddings = [
        Array(1536).fill(0.1), // Similar to query
        Array(1536).fill(0.9), // Different from query
        Array(1536).fill(0.15), // Similar to query
      ];
      const metadatas: EmbeddingMetadata[] = [
        {
          chunkId: "chunk-1",
          filePath: "/test/math.ts",
          chunkName: "add",
          chunkType: "function",
        },
        {
          chunkId: "chunk-2",
          filePath: "/test/math.ts",
          chunkName: "Calculator",
          chunkType: "class",
        },
        {
          chunkId: "chunk-3",
          filePath: "/test/utils.ts",
          chunkName: "sum",
          chunkType: "function",
        },
      ];
      const documents = [
        "function add(a: number, b: number): number { return a + b; }",
        "class Calculator { add(a: number, b: number): number { return a + b; } }",
        "function sum(...nums: number[]): number { return nums.reduce((a, b) => a + b, 0); }",
      ];

      await adapter.addEmbeddings({
        ids: metadatas.map((m) => m.chunkId),
        embeddings,
        metadatas,
        documents,
      });
    });

    it("should query and return similar chunks", async () => {
      const queryEmbedding = Array(1536).fill(0.1);

      const results = await adapter.queryEmbeddings(queryEmbedding, 3);

      expect(results).toHaveLength(3);
      expect(results[0]?.id).toBe("chunk-1"); // Most similar
      expect(results[0]?.metadata.chunkName).toBe("add");
      expect(results[0]?.document).toContain("function add");
      expect(results[0]?.distance).toBeDefined();
    });

    it("should limit results with nResults parameter", async () => {
      const queryEmbedding = Array(1536).fill(0.1);

      const results = await adapter.queryEmbeddings(queryEmbedding, 1);

      expect(results).toHaveLength(1);
    });

    it("should filter by file path", async () => {
      const queryEmbedding = Array(1536).fill(0.1);

      const results = await adapter.queryEmbeddings(queryEmbedding, 10, {
        filePath: "/test/math.ts",
      });

      expect(results.length).toBeGreaterThan(0);
      for (const result of results) {
        expect(result.metadata.filePath).toBe("/test/math.ts");
      }
    });

    it("should filter by chunk type", async () => {
      const queryEmbedding = Array(1536).fill(0.1);

      const results = await adapter.queryEmbeddings(queryEmbedding, 10, {
        chunkType: "function",
      });

      expect(results.length).toBeGreaterThan(0);
      for (const result of results) {
        expect(result.metadata.chunkType).toBe("function");
      }
    });

    it("should return empty array if no matches", async () => {
      await adapter.deleteCollection();
      await adapter.initialize();

      const queryEmbedding = Array(1536).fill(0.1);
      const results = await adapter.queryEmbeddings(queryEmbedding, 5);

      expect(results).toEqual([]);
    });
  });

  describe("deleteEmbedding", () => {
    it("should delete embedding by ID", async () => {
      const embedding = Array(1536).fill(0.1);
      const metadata: EmbeddingMetadata = {
        chunkId: "chunk-to-delete",
        filePath: "/test/delete.ts",
        chunkName: "toDelete",
        chunkType: "function",
      };

      await adapter.addEmbeddings({
        ids: ["chunk-to-delete"],
        embeddings: [embedding],
        metadatas: [metadata],
        documents: ["function toDelete() {}"],
      });

      expect(await adapter.count()).toBe(1);

      await adapter.deleteEmbedding("chunk-to-delete");

      expect(await adapter.count()).toBe(0);
    });

    it("should not throw error if embedding does not exist", async () => {
      await expect(
        adapter.deleteEmbedding("non-existent-id"),
      ).resolves.not.toThrow();
    });
  });

  describe("deleteEmbeddingsByFilePath", () => {
    beforeEach(async () => {
      const embeddings = [
        Array(1536).fill(0.1),
        Array(1536).fill(0.2),
        Array(1536).fill(0.3),
      ];
      const metadatas: EmbeddingMetadata[] = [
        {
          chunkId: "chunk-1",
          filePath: "/test/file1.ts",
          chunkName: "fn1",
          chunkType: "function",
        },
        {
          chunkId: "chunk-2",
          filePath: "/test/file1.ts",
          chunkName: "fn2",
          chunkType: "function",
        },
        {
          chunkId: "chunk-3",
          filePath: "/test/file2.ts",
          chunkName: "fn3",
          chunkType: "function",
        },
      ];
      const documents = [
        "function fn1() {}",
        "function fn2() {}",
        "function fn3() {}",
      ];

      await adapter.addEmbeddings({
        ids: metadatas.map((m) => m.chunkId),
        embeddings,
        metadatas,
        documents,
      });
    });

    it("should delete all embeddings for a file", async () => {
      expect(await adapter.count()).toBe(3);

      await adapter.deleteEmbeddingsByFilePath("/test/file1.ts");

      expect(await adapter.count()).toBe(1);

      // Verify only file2 chunks remain
      const queryEmbedding = Array(1536).fill(0.1);
      const results = await adapter.queryEmbeddings(queryEmbedding, 10);

      expect(results).toHaveLength(1);
      expect(results[0]?.metadata.filePath).toBe("/test/file2.ts");
    });

    it("should not throw error if file has no embeddings", async () => {
      await expect(
        adapter.deleteEmbeddingsByFilePath("/non/existent/file.ts"),
      ).resolves.not.toThrow();
    });
  });

  describe("count", () => {
    it("should return 0 for empty collection", async () => {
      const count = await adapter.count();
      expect(count).toBe(0);
    });

    it("should return correct count after adding embeddings", async () => {
      const embeddings = Array.from({ length: 5 }, () => Array(1536).fill(0.1));
      const metadatas: EmbeddingMetadata[] = Array.from(
        { length: 5 },
        (_, i) => ({
          chunkId: `chunk-${i}`,
          filePath: `/test/file${i}.ts`,
          chunkName: `fn${i}`,
          chunkType: "function",
        }),
      );
      const documents = Array.from(
        { length: 5 },
        (_, i) => `function fn${i}() {}`,
      );

      await adapter.addEmbeddings({
        ids: metadatas.map((m) => m.chunkId),
        embeddings,
        metadatas,
        documents,
      });

      const count = await adapter.count();
      expect(count).toBe(5);
    });
  });
});
