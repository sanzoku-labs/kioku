/**
 * IChunkStorage - Interface for chunk persistence operations
 *
 * Purpose: Define contract for storing and retrieving code chunks.
 * Implementation: SQLiteAdapter will implement this interface.
 * Used by: ChunkingService, SearchService
 *
 * @module application/ports
 */

import type { CodeChunk } from '@domain/models/CodeChunk';

export interface IChunkStorage {
  /**
   * Store a single code chunk
   */
  saveChunk(chunk: CodeChunk): Promise<void>;

  /**
   * Store multiple code chunks (batch operation)
   */
  saveChunks(chunks: CodeChunk[]): Promise<void>;

  /**
   * Get chunk by ID
   */
  getChunkById(id: string): Promise<CodeChunk | null>;

  /**
   * Get all chunks for a file
   */
  getChunksByFilePath(filePath: string): Promise<CodeChunk[]>;

  /**
   * Get chunks by type (e.g., all functions)
   */
  getChunksByType(type: string): Promise<CodeChunk[]>;

  /**
   * Delete all chunks for a file (when file is deleted or renamed)
   */
  deleteChunksByFilePath(filePath: string): Promise<void>;

  /**
   * Update chunk metadata (e.g., embedding ID)
   */
  updateChunk(chunk: CodeChunk): Promise<void>;

  /**
   * Get chunks that need embeddings (embeddingId is null)
   */
  getChunksNeedingEmbeddings(limit: number): Promise<CodeChunk[]>;

  /**
   * Get total chunk count
   */
  getChunkCount(): Promise<number>;

  /**
   * Get chunks statistics (for monitoring)
   */
  getChunkStats(): Promise<{
    totalChunks: number;
    chunksByType: Record<string, number>;
    avgChunksPerFile: number;
    chunksWithEmbeddings: number;
  }>;
}
