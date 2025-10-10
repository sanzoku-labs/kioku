/**
 * IChunkStorage - Port for chunk persistence
 * Defines the interface for storing and retrieving code chunks
 */

import type { CodeChunk } from "@/domain/models/Chunk";

/**
 * Interface for chunk storage operations
 */
export interface IChunkStorage {
  /**
   * Save multiple chunks
   */
  saveChunks(chunks: CodeChunk[]): Promise<void>;

  /**
   * Get all chunks for a specific file
   */
  getChunksByFile(filePath: string): Promise<CodeChunk[]>;

  /**
   * Delete a chunk by ID
   */
  deleteChunk(chunkId: string): Promise<void>;

  /**
   * Update an existing chunk
   */
  updateChunk(chunk: CodeChunk): Promise<void>;

  /**
   * Get all chunks
   */
  getAllChunks(): Promise<CodeChunk[]>;
}
