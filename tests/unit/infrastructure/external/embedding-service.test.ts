import { describe, it, expect, beforeEach, vi } from "vitest";
import { EmbeddingService } from "@/infrastructure/external/embedding-service";
import type { EmbeddingMetadata } from "@/application/ports/IEmbeddingService";

describe("EmbeddingService", () => {
  let embeddingService: EmbeddingService;
  let mockOpenAIClient: any;
  let mockChromaAdapter: any;

  beforeEach(() => {
    // Mock OpenAI client
    mockOpenAIClient = {
      generateEmbedding: vi.fn(),
      generateEmbeddings: vi.fn(),
    };

    // Mock Chroma adapter
    mockChromaAdapter = {
      addEmbeddings: vi.fn(),
      deleteEmbedding: vi.fn(),
      queryEmbeddings: vi.fn(),
    };

    embeddingService = new EmbeddingService(
      mockOpenAIClient,
      mockChromaAdapter
    );
  });

  describe("generateEmbedding", () => {
    it("should generate single embedding and store in vector DB", async () => {
      const content = "function add(a: number, b: number) { return a + b; }";
      const metadata: EmbeddingMetadata = {
        chunkId: "chunk-1",
        filePath: "/test/math.ts",
        chunkName: "add",
        chunkType: "function",
      };

      const mockVector = Array(1536).fill(0.1);
      (mockOpenAIClient.generateEmbedding as any).mockResolvedValue(
        mockVector
      );
      (mockChromaAdapter.addEmbeddings as any).mockResolvedValue(undefined);

      const embeddingId = await embeddingService.generateEmbedding(
        content,
        metadata
      );

      expect(embeddingId).toBe("chunk-1"); // Uses chunkId as embedding ID
      expect(mockOpenAIClient.generateEmbedding).toHaveBeenCalledWith(content);
      expect(mockChromaAdapter.addEmbeddings).toHaveBeenCalledWith({
        ids: ["chunk-1"],
        embeddings: [mockVector],
        metadatas: [metadata],
        documents: [content],
      });
    });

    it("should throw error if content is empty", async () => {
      const metadata: EmbeddingMetadata = {
        chunkId: "chunk-1",
        filePath: "/test/math.ts",
        chunkName: "add",
        chunkType: "function",
      };

      await expect(
        embeddingService.generateEmbedding("", metadata)
      ).rejects.toThrow("Content cannot be empty");
    });

    it("should propagate OpenAI errors", async () => {
      const content = "function foo() {}";
      const metadata: EmbeddingMetadata = {
        chunkId: "chunk-1",
        filePath: "/test/foo.ts",
        chunkName: "foo",
        chunkType: "function",
      };

      (mockOpenAIClient.generateEmbedding as any).mockRejectedValue(
        new Error("API rate limit exceeded")
      );

      await expect(
        embeddingService.generateEmbedding(content, metadata)
      ).rejects.toThrow("API rate limit exceeded");
    });
  });

  describe("generateEmbeddings", () => {
    it("should generate multiple embeddings in batch", async () => {
      const items = [
        {
          content: "function add() {}",
          metadata: {
            chunkId: "chunk-1",
            filePath: "/test/math.ts",
            chunkName: "add",
            chunkType: "function",
          },
        },
        {
          content: "function subtract() {}",
          metadata: {
            chunkId: "chunk-2",
            filePath: "/test/math.ts",
            chunkName: "subtract",
            chunkType: "function",
          },
        },
      ];

      const mockVectors = [
        Array(1536).fill(0.1),
        Array(1536).fill(0.2),
      ];
      (mockOpenAIClient.generateEmbeddings as any).mockResolvedValue(
        mockVectors
      );
      (mockChromaAdapter.addEmbeddings as any).mockResolvedValue(undefined);

      const embeddingIds = await embeddingService.generateEmbeddings(items);

      expect(embeddingIds).toEqual(["chunk-1", "chunk-2"]);
      expect(mockOpenAIClient.generateEmbeddings).toHaveBeenCalledWith([
        "function add() {}",
        "function subtract() {}",
      ]);
      expect(mockChromaAdapter.addEmbeddings).toHaveBeenCalledWith({
        ids: ["chunk-1", "chunk-2"],
        embeddings: mockVectors,
        metadatas: [items[0]?.metadata, items[1]?.metadata],
        documents: ["function add() {}", "function subtract() {}"],
      });
    });

    it("should handle empty items array", async () => {
      const embeddingIds = await embeddingService.generateEmbeddings([]);

      expect(embeddingIds).toEqual([]);
      expect(mockOpenAIClient.generateEmbeddings).not.toHaveBeenCalled();
      expect(mockChromaAdapter.addEmbeddings).not.toHaveBeenCalled();
    });

    it("should handle partial failures gracefully", async () => {
      const items = [
        {
          content: "function add() {}",
          metadata: {
            chunkId: "chunk-1",
            filePath: "/test/math.ts",
            chunkName: "add",
            chunkType: "function",
          },
        },
      ];

      (mockOpenAIClient.generateEmbeddings as any).mockResolvedValue([
        Array(1536).fill(0.1),
      ]);
      (mockChromaAdapter.addEmbeddings as any).mockRejectedValue(
        new Error("ChromaDB connection failed")
      );

      await expect(
        embeddingService.generateEmbeddings(items)
      ).rejects.toThrow("ChromaDB connection failed");
    });
  });

  describe("queueEmbedding", () => {
    it("should queue embedding for async processing", async () => {
      const content = "function async() {}";
      const metadata: EmbeddingMetadata = {
        chunkId: "chunk-async",
        filePath: "/test/async.ts",
        chunkName: "async",
        chunkType: "function",
      };

      await embeddingService.queueEmbedding(content, metadata);

      // Should not generate immediately
      expect(mockOpenAIClient.generateEmbedding).not.toHaveBeenCalled();

      // Should be in queue
      const queueSize = embeddingService.getQueueSize();
      expect(queueSize).toBe(1);
    });

    it("should process queued embeddings when processQueue is called", async () => {
      const content = "function queued() {}";
      const metadata: EmbeddingMetadata = {
        chunkId: "chunk-queued",
        filePath: "/test/queued.ts",
        chunkName: "queued",
        chunkType: "function",
      };

      const mockVector = Array(1536).fill(0.5);
      (mockOpenAIClient.generateEmbeddings as any).mockResolvedValue([
        mockVector,
      ]);
      (mockChromaAdapter.addEmbeddings as any).mockResolvedValue(undefined);

      await embeddingService.queueEmbedding(content, metadata);

      // Process queue
      await embeddingService.processQueue();

      expect(mockOpenAIClient.generateEmbeddings).toHaveBeenCalledWith([
        content,
      ]);
      expect(embeddingService.getQueueSize()).toBe(0);
    });

    it("should batch process multiple queued embeddings", async () => {
      const items = Array.from({ length: 5 }, (_, i) => ({
        content: `function fn${i}() {}`,
        metadata: {
          chunkId: `chunk-${i}`,
          filePath: `/test/fn${i}.ts`,
          chunkName: `fn${i}`,
          chunkType: "function",
        },
      }));

      const mockVectors = items.map(() => Array(1536).fill(0.1));
      (mockOpenAIClient.generateEmbeddings as any).mockResolvedValue(
        mockVectors
      );
      (mockChromaAdapter.addEmbeddings as any).mockResolvedValue(undefined);

      // Queue all items
      for (const item of items) {
        await embeddingService.queueEmbedding(item.content, item.metadata);
      }

      expect(embeddingService.getQueueSize()).toBe(5);

      // Process queue
      await embeddingService.processQueue();

      expect(mockOpenAIClient.generateEmbeddings).toHaveBeenCalledTimes(1);
      expect(mockOpenAIClient.generateEmbeddings).toHaveBeenCalledWith(
        items.map((i) => i.content)
      );
      expect(embeddingService.getQueueSize()).toBe(0);
    });
  });

  describe("deleteEmbedding", () => {
    it("should delete embedding from vector DB", async () => {
      (mockChromaAdapter.deleteEmbedding as any).mockResolvedValue(undefined);

      await embeddingService.deleteEmbedding("chunk-to-delete");

      expect(mockChromaAdapter.deleteEmbedding).toHaveBeenCalledWith(
        "chunk-to-delete"
      );
    });

    it("should handle deletion errors", async () => {
      (mockChromaAdapter.deleteEmbedding as any).mockRejectedValue(
        new Error("Embedding not found")
      );

      await expect(
        embeddingService.deleteEmbedding("non-existent")
      ).rejects.toThrow("Embedding not found");
    });
  });

  describe("Auto-processing", () => {
    it("should auto-process queue when size reaches batchSize", async () => {
      const batchSize = 10;
      const serviceWithSmallBatch = new EmbeddingService(
        mockOpenAIClient,
        mockChromaAdapter,
        { batchSize }
      );

      const mockVectors = Array.from({ length: 10 }, () =>
        Array(1536).fill(0.1)
      );
      (mockOpenAIClient.generateEmbeddings as any).mockResolvedValue(
        mockVectors
      );
      (mockChromaAdapter.addEmbeddings as any).mockResolvedValue(undefined);

      // Queue exactly batchSize items
      for (let i = 0; i < batchSize; i++) {
        await serviceWithSmallBatch.queueEmbedding(`content ${i}`, {
          chunkId: `chunk-${i}`,
          filePath: `/test/file${i}.ts`,
          chunkName: `fn${i}`,
          chunkType: "function",
        });
      }

      // Should auto-process
      await new Promise((resolve) => setTimeout(resolve, 100)); // Wait for async processing

      expect(mockOpenAIClient.generateEmbeddings).toHaveBeenCalled();
    });
  });
});
