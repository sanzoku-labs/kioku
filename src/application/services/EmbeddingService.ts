/**
 * EmbeddingService - Manages embeddings for code chunks
 * Application layer service that interfaces with ChromaDB
 */

import type { IEmbeddingService, EmbeddingMetadata } from "@/application/ports/IEmbeddingService";
import { logger } from "@/shared/logger";
import { v4 as uuidv4 } from "uuid";

/**
 * Mock implementation for testing
 * TODO: Replace with real ChromaDB integration in production
 */
export class EmbeddingService implements IEmbeddingService {
  private embeddings: Map<string, { content: string; metadata: EmbeddingMetadata }>;

  constructor() {
    this.embeddings = new Map();
  }

  /**
   * Generate embedding for content
   */
  async generateEmbedding(
    content: string,
    metadata: EmbeddingMetadata
  ): Promise<string> {
    logger.debug("EmbeddingService.generateEmbedding", {
      chunkId: metadata.chunkId,
      contentLength: content.length,
    });

    try {
      // Generate unique embedding ID
      const embeddingId = uuidv4();

      // Store embedding (mock implementation)
      this.embeddings.set(embeddingId, { content, metadata });

      logger.debug("Embedding generated", {
        embeddingId,
        chunkId: metadata.chunkId,
      });

      return embeddingId;
    } catch (error) {
      logger.error("Failed to generate embedding", {
        error: error instanceof Error ? error.message : String(error),
        chunkId: metadata.chunkId,
      });
      throw error;
    }
  }

  /**
   * Delete an embedding
   */
  async deleteEmbedding(embeddingId: string): Promise<void> {
    logger.debug("EmbeddingService.deleteEmbedding", { embeddingId });

    try {
      this.embeddings.delete(embeddingId);

      logger.debug("Embedding deleted", { embeddingId });
    } catch (error) {
      logger.error("Failed to delete embedding", {
        error: error instanceof Error ? error.message : String(error),
        embeddingId,
      });
      throw error;
    }
  }

  /**
   * Get embedding by ID (for testing)
   */
  getEmbedding(embeddingId: string): { content: string; metadata: EmbeddingMetadata } | undefined {
    return this.embeddings.get(embeddingId);
  }

  /**
   * Clear all embeddings (for testing)
   */
  clear(): void {
    this.embeddings.clear();
  }
}
