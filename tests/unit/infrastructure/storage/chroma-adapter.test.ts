import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { ChromaAdapter } from "@infrastructure/storage/chroma-adapter";
import type { Discovery } from "@domain/models/Discovery";
// Unused imports kept for potential future use
// import { mkdtempSync, rmSync } from "fs";
// import { join } from "path";
// import { tmpdir } from "os";

// NOTE: These tests require a running Chroma server
// Skip for now in CI/local development
// TODO: Set up Chroma server for integration tests
describe.skip("ChromaAdapter", () => {
  let adapter: ChromaAdapter;

  beforeEach(async () => {
    adapter = new ChromaAdapter();
    await adapter.initializeCollection();
  });

  afterEach(async () => {
    await adapter.deleteCollection();
  });

  describe("initializeCollection", () => {
    it("should create collection with HNSW parameters", async () => {
      // Collection already initialized in beforeEach
      const count = await adapter.count();
      expect(count).toBe(0);
    });
  });

  describe("addEmbeddings", () => {
    it("should batch insert embeddings", async () => {
      const discoveries: Discovery[] = [
        {
          id: "disc-1",
          sessionId: "session-1",
          type: "pattern",
          content: "Use JWT tokens in httpOnly cookies",
          context: {
            extractedFrom: "session",
            confidence: 1.0,
          },
          embedding: {
            id: "emb-1",
            model: "text-embedding-3-small",
            dimensions: 1536,
          },
          createdAt: new Date(),
        },
      ];

      const embeddings = [new Array(1536).fill(0.1)];

      await adapter.addEmbeddings(discoveries, embeddings, "test-project");

      const count = await adapter.count();
      expect(count).toBe(1);
    });

    it("should reject mismatched discoveries and embeddings", async () => {
      const discoveries: Discovery[] = [
        {
          id: "disc-1",
          sessionId: "session-1",
          type: "pattern",
          content: "Test",
          context: { extractedFrom: "session", confidence: 1.0 },
          createdAt: new Date(),
        },
      ];

      const embeddings = [new Array(1536).fill(0.1), new Array(1536).fill(0.2)];

      await expect(
        adapter.addEmbeddings(discoveries, embeddings, "test-project"),
      ).rejects.toThrow();
    });
  });

  describe("search", () => {
    beforeEach(async () => {
      // Add some test data
      const discoveries: Discovery[] = [
        {
          id: "disc-1",
          sessionId: "session-1",
          type: "pattern",
          content: "Use JWT tokens",
          module: "auth",
          context: { extractedFrom: "session", confidence: 1.0 },
          embedding: { id: "emb-1", model: "test", dimensions: 1536 },
          createdAt: new Date(),
        },
        {
          id: "disc-2",
          sessionId: "session-2",
          type: "rule",
          content: "Sessions expire after 7 days",
          module: "auth",
          context: { extractedFrom: "session", confidence: 1.0 },
          embedding: { id: "emb-2", model: "test", dimensions: 1536 },
          createdAt: new Date(),
        },
      ];

      const embeddings = [new Array(1536).fill(0.1), new Array(1536).fill(0.2)];

      await adapter.addEmbeddings(discoveries, embeddings, "test-project");
    });

    it("should search with metadata filters", async () => {
      const queryEmbedding = new Array(1536).fill(0.1);

      const results = await adapter.search(queryEmbedding, {
        nResults: 5,
        where: { type: "pattern" },
      });

      expect(results.length).toBeGreaterThan(0);
      expect(results[0]?.metadata.type).toBe("pattern");
    });

    it("should return top N results", async () => {
      const queryEmbedding = new Array(1536).fill(0.1);

      const results = await adapter.search(queryEmbedding, {
        nResults: 1,
      });

      expect(results.length).toBeLessThanOrEqual(1);
    });

    it("should include content and metadata", async () => {
      const queryEmbedding = new Array(1536).fill(0.1);

      const results = await adapter.search(queryEmbedding, {
        nResults: 5,
      });

      expect(results.length).toBeGreaterThan(0);
      expect(results[0]?.content).toBeDefined();
      expect(results[0]?.metadata).toBeDefined();
      expect(results[0]?.metadata.type).toBeDefined();
    });
  });

  describe("count", () => {
    it("should return collection count", async () => {
      const initialCount = await adapter.count();
      expect(initialCount).toBe(0);

      const discoveries: Discovery[] = [
        {
          id: "disc-1",
          sessionId: "session-1",
          type: "pattern",
          content: "Test",
          context: { extractedFrom: "session", confidence: 1.0 },
          embedding: { id: "emb-1", model: "test", dimensions: 1536 },
          createdAt: new Date(),
        },
      ];

      const embeddings = [new Array(1536).fill(0.1)];
      await adapter.addEmbeddings(discoveries, embeddings, "test-project");

      const newCount = await adapter.count();
      expect(newCount).toBe(1);
    });
  });
});
