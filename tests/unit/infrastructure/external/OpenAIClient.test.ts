import { describe, it, expect, beforeEach, vi } from "vitest";
import { OpenAIClient } from "@/infrastructure/external/OpenAIClient";

describe("OpenAIClient", () => {
  let client: OpenAIClient;

  beforeEach(() => {
    // Set API key for tests
    process.env.OPENAI_API_KEY = "test-api-key";
    client = new OpenAIClient();
  });

  describe("constructor", () => {
    it("should throw error if API key is missing", () => {
      delete process.env.OPENAI_API_KEY;

      expect(() => new OpenAIClient()).toThrow(
        "OPENAI_API_KEY environment variable is required",
      );
    });

    it("should initialize with API key from environment", () => {
      expect(client).toBeDefined();
    });
  });

  describe("generateEmbedding", () => {
    it("should return embedding vector", async () => {
      // Mock the OpenAI API response
      const mockCreate = vi.fn().mockResolvedValue({
        data: [
          {
            embedding: new Array(1536).fill(0.1),
          },
        ],
      });

      // Mocking private property
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (client as any)["openai"].embeddings.create = mockCreate;

      const result = await client.generateEmbedding("test text");

      expect(result).toHaveLength(1536);
      expect(mockCreate).toHaveBeenCalled();
      expect(mockCreate).toHaveBeenCalledTimes(1);
    });

    it("should handle empty text", async () => {
      await expect(client.generateEmbedding("")).rejects.toThrow();
    });
  });

  describe("generateEmbeddings", () => {
    it("should batch process multiple texts", async () => {
      const texts = ["text1", "text2", "text3"];

      const mockCreate = vi.fn().mockResolvedValue({
        data: texts.map(() => ({
          embedding: new Array(1536).fill(0.1),
        })),
      });

      // Mocking private property
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (client as any)["openai"].embeddings.create = mockCreate;

      const results = await client.generateEmbeddings(texts);

      expect(results).toHaveLength(3);
      expect(results[0]).toHaveLength(1536);
      expect(mockCreate).toHaveBeenCalledWith({
        model: "text-embedding-3-small",
        input: texts,
      });
    });

    it("should process in batches of 100", async () => {
      const texts = new Array(250).fill("test");

      const mockCreate = vi.fn().mockResolvedValue({
        data: new Array(100).fill({
          embedding: new Array(1536).fill(0.1),
        }),
      });

      // Mocking private property
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (client as any)["openai"].embeddings.create = mockCreate;

      await client.generateEmbeddings(texts);

      // Should be called 3 times (100 + 100 + 50)
      expect(mockCreate).toHaveBeenCalledTimes(3);
    });

    it("should handle empty array", async () => {
      const results = await client.generateEmbeddings([]);
      expect(results).toEqual([]);
    });
  });

  describe("error handling", () => {
    it("should retry on rate limit error", async () => {
      const mockCreate = vi
        .fn()
        .mockRejectedValueOnce(new Error("Rate limit exceeded"))
        .mockResolvedValueOnce({
          data: [
            {
              embedding: new Array(1536).fill(0.1),
            },
          ],
        });

      // Mocking private property
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (client as any)["openai"].embeddings.create = mockCreate;

      const result = await client.generateEmbedding("test");

      expect(result).toHaveLength(1536);
      expect(mockCreate).toHaveBeenCalledTimes(2);
    });

    it("should throw after max retries", async () => {
      const mockCreate = vi
        .fn()
        .mockRejectedValue(new Error("Rate limit exceeded"));

      // Mocking private property
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (client as any)["openai"].embeddings.create = mockCreate;

      await expect(client.generateEmbedding("test")).rejects.toThrow(
        "Rate limit exceeded",
      );
      expect(mockCreate).toHaveBeenCalledTimes(3); // Initial + 2 retries
    });
  });
});
