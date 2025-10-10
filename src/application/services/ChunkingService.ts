/**
 * ChunkingService - Orchestrates chunk extraction, diffing, and storage
 * Application layer service that coordinates domain calculations with infrastructure
 */

import { extractChunks, type ChunkExtractionOptions } from "@/domain/calculations/chunk-extractor";
import { detectChunkChanges, ChunkChangeType, type ChunkChange } from "@/domain/calculations/chunk-differ";
import type { CodeChunk } from "@/domain/models/Chunk";
import type { IChunkStorage } from "@/application/ports/IChunkStorage";
import type { IEmbeddingService } from "@/application/ports/IEmbeddingService";
import { logger } from "@/shared/logger";

/**
 * Result of file processing operation
 */
export interface ProcessFileResult {
  success: boolean;
  chunksCreated: number;
  chunksDeleted: number;
  chunksModified: number;
  changes: ChunkChange[];
  error?: string;
}

/**
 * Result of file deletion operation
 */
export interface DeleteFileResult {
  success: boolean;
  chunksDeleted: number;
  error?: string;
}

/**
 * ChunkingService orchestrates chunk lifecycle
 */
export class ChunkingService {
  constructor(
    private chunkStorage: IChunkStorage,
    private embeddingService: IEmbeddingService
  ) {}

  /**
   * Process a new file and extract chunks
   *
   * @param filePath - Absolute path to file
   * @param code - Source code content
   * @param options - Extraction options
   * @returns Process result with statistics
   */
  async processFile(
    filePath: string,
    code: string,
    options?: ChunkExtractionOptions
  ): Promise<ProcessFileResult> {
    logger.debug("ChunkingService.processFile", { filePath, codeLength: code.length });

    try {
      // Extract chunks from code
      const chunks = extractChunks(code, filePath, options);

      logger.debug("Chunks extracted", { filePath, chunkCount: chunks.length });

      if (chunks.length === 0) {
        return {
          success: true,
          chunksCreated: 0,
          chunksDeleted: 0,
          chunksModified: 0,
          changes: [],
        };
      }

      // Generate embeddings for each chunk
      for (const chunk of chunks) {
        try {
          const embeddingId = await this.embeddingService.generateEmbedding(
            chunk.code,
            {
              chunkId: chunk.id,
              filePath: chunk.filePath,
              chunkName: chunk.name,
              chunkType: chunk.type,
            }
          );
          chunk.embeddingId = embeddingId;
        } catch (error) {
          logger.error("Failed to generate embedding", {
            chunkId: chunk.id,
            error: error instanceof Error ? error.message : String(error)
          });
          throw error;
        }
      }

      // Save chunks to storage
      await this.chunkStorage.saveChunks(chunks);

      logger.info("File processed successfully", {
        filePath,
        chunksCreated: chunks.length,
      });

      return {
        success: true,
        chunksCreated: chunks.length,
        chunksDeleted: 0,
        chunksModified: 0,
        changes: chunks.map(chunk => ({
          type: ChunkChangeType.ADDED,
          chunkName: chunk.name,
          filePath: chunk.filePath,
          newChunk: chunk,
        })),
      };
    } catch (error) {
      logger.error("Failed to process file", {
        filePath,
        error: error instanceof Error ? error.message : String(error)
      });

      return {
        success: false,
        chunksCreated: 0,
        chunksDeleted: 0,
        chunksModified: 0,
        changes: [],
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Update an existing file and apply changes
   *
   * @param filePath - Absolute path to file
   * @param code - New source code content
   * @param options - Extraction options
   * @returns Process result with change details
   */
  async updateFile(
    filePath: string,
    code: string,
    options?: ChunkExtractionOptions
  ): Promise<ProcessFileResult> {
    logger.debug("ChunkingService.updateFile", { filePath, codeLength: code.length });

    try {
      // Get existing chunks
      const oldChunks = await this.chunkStorage.getChunksByFile(filePath);

      logger.debug("Existing chunks loaded", { filePath, oldChunkCount: oldChunks.length });

      // Extract new chunks
      const newChunks = extractChunks(code, filePath, options);

      logger.debug("New chunks extracted", { filePath, newChunkCount: newChunks.length });

      // Detect changes
      const changes = detectChunkChanges(oldChunks, newChunks);

      logger.debug("Changes detected", { filePath, changeCount: changes.length });

      let chunksCreated = 0;
      let chunksDeleted = 0;
      let chunksModified = 0;

      // Apply changes
      for (const change of changes) {
        switch (change.type) {
          case ChunkChangeType.ADDED:
            if (change.newChunk) {
              // Generate embedding for new chunk
              const embeddingId = await this.embeddingService.generateEmbedding(
                change.newChunk.code,
                {
                  chunkId: change.newChunk.id,
                  filePath: change.newChunk.filePath,
                  chunkName: change.newChunk.name,
                  chunkType: change.newChunk.type,
                }
              );
              change.newChunk.embeddingId = embeddingId;

              // Save new chunk
              await this.chunkStorage.saveChunks([change.newChunk]);
              chunksCreated++;
            }
            break;

          case ChunkChangeType.REMOVED:
            if (change.oldChunk) {
              // Delete old embedding
              if (change.oldChunk.embeddingId) {
                await this.embeddingService.deleteEmbedding(change.oldChunk.embeddingId);
              }

              // Delete chunk
              await this.chunkStorage.deleteChunk(change.oldChunk.id);
              chunksDeleted++;
            }
            break;

          case ChunkChangeType.MODIFIED:
            if (change.oldChunk && change.newChunk) {
              // Delete old embedding
              if (change.oldChunk.embeddingId) {
                await this.embeddingService.deleteEmbedding(change.oldChunk.embeddingId);
              }

              // Generate new embedding
              const embeddingId = await this.embeddingService.generateEmbedding(
                change.newChunk.code,
                {
                  chunkId: change.newChunk.id,
                  filePath: change.newChunk.filePath,
                  chunkName: change.newChunk.name,
                  chunkType: change.newChunk.type,
                }
              );
              change.newChunk.embeddingId = embeddingId;

              // Update chunk (keep same ID)
              change.newChunk.id = change.oldChunk.id;
              change.newChunk.createdAt = change.oldChunk.createdAt;
              change.newChunk.updatedAt = new Date();

              await this.chunkStorage.updateChunk(change.newChunk);
              chunksModified++;
            }
            break;
        }
      }

      logger.info("File updated successfully", {
        filePath,
        chunksCreated,
        chunksDeleted,
        chunksModified,
      });

      return {
        success: true,
        chunksCreated,
        chunksDeleted,
        chunksModified,
        changes,
      };
    } catch (error) {
      logger.error("Failed to update file", {
        filePath,
        error: error instanceof Error ? error.message : String(error)
      });

      return {
        success: false,
        chunksCreated: 0,
        chunksDeleted: 0,
        chunksModified: 0,
        changes: [],
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Delete all chunks for a file
   *
   * @param filePath - Absolute path to file
   * @returns Deletion result
   */
  async deleteFile(filePath: string): Promise<DeleteFileResult> {
    logger.debug("ChunkingService.deleteFile", { filePath });

    try {
      // Get all chunks for file
      const chunks = await this.chunkStorage.getChunksByFile(filePath);

      logger.debug("Chunks to delete", { filePath, chunkCount: chunks.length });

      // Delete embeddings and chunks
      for (const chunk of chunks) {
        if (chunk.embeddingId) {
          await this.embeddingService.deleteEmbedding(chunk.embeddingId);
        }
        await this.chunkStorage.deleteChunk(chunk.id);
      }

      logger.info("File deleted successfully", {
        filePath,
        chunksDeleted: chunks.length,
      });

      return {
        success: true,
        chunksDeleted: chunks.length,
      };
    } catch (error) {
      logger.error("Failed to delete file", {
        filePath,
        error: error instanceof Error ? error.message : String(error)
      });

      return {
        success: false,
        chunksDeleted: 0,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * Get all chunks for a file
   *
   * @param filePath - Absolute path to file
   * @returns Array of chunks
   */
  async getChunksByFile(filePath: string): Promise<CodeChunk[]> {
    return this.chunkStorage.getChunksByFile(filePath);
  }

  /**
   * Get all chunks from storage
   *
   * @returns Array of all chunks
   */
  async getAllChunks(): Promise<CodeChunk[]> {
    return this.chunkStorage.getAllChunks();
  }
}
