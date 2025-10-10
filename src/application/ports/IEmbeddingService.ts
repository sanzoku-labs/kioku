/**
 * IEmbeddingService - Port for embedding generation
 * Defines the interface for generating and managing embeddings
 */

/**
 * Metadata for embedding generation
 */
export interface EmbeddingMetadata {
  chunkId: string;
  filePath: string;
  chunkName: string;
  chunkType: string;
  [key: string]: string;
}

/**
 * Interface for embedding service operations
 */
export interface IEmbeddingService {
  /**
   * Generate embedding for text content
   *
   * @param content - Text content to embed
   * @param metadata - Metadata for the embedding
   * @returns Embedding ID
   */
  generateEmbedding(
    content: string,
    metadata: EmbeddingMetadata,
  ): Promise<string>;

  /**
   * Delete an embedding by ID
   *
   * @param embeddingId - ID of embedding to delete
   */
  deleteEmbedding(embeddingId: string): Promise<void>;
}
