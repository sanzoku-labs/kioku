/**
 * Chunk Differ - Delta detection for code chunks
 * Compares old and new chunks to detect changes
 */

import type { CodeChunk } from "@/domain/models/Chunk";

/**
 * Type of chunk change
 */
export enum ChunkChangeType {
  ADDED = "added",
  REMOVED = "removed",
  MODIFIED = "modified",
}

/**
 * Represents a detected change in a chunk
 */
export interface ChunkChange {
  type: ChunkChangeType;
  chunkName: string;
  filePath: string;
  oldChunk?: CodeChunk;
  newChunk?: CodeChunk;
}

/**
 * Detect changes between old and new chunk arrays
 *
 * @param oldChunks - Previous chunks
 * @param newChunks - Current chunks
 * @returns Array of detected changes
 */
export function detectChunkChanges(
  oldChunks: CodeChunk[],
  newChunks: CodeChunk[],
): ChunkChange[] {
  // Handle null/undefined inputs
  if (!oldChunks) oldChunks = [];
  if (!newChunks) newChunks = [];

  const changes: ChunkChange[] = [];

  // Create maps for efficient lookup
  // Key: filePath + scopePath (unique identifier)
  const oldChunkMap = new Map<string, CodeChunk>();
  const newChunkMap = new Map<string, CodeChunk>();

  for (const chunk of oldChunks) {
    const key = createChunkKey(chunk);
    oldChunkMap.set(key, chunk);
  }

  for (const chunk of newChunks) {
    const key = createChunkKey(chunk);
    newChunkMap.set(key, chunk);
  }

  // Detect removed and modified chunks
  for (const [key, oldChunk] of oldChunkMap.entries()) {
    const newChunk = newChunkMap.get(key);

    if (!newChunk) {
      // Chunk was removed
      changes.push({
        type: ChunkChangeType.REMOVED,
        chunkName: oldChunk.name,
        filePath: oldChunk.filePath,
        oldChunk,
      });
    } else if (isChunkModified(oldChunk, newChunk)) {
      // Chunk was modified
      changes.push({
        type: ChunkChangeType.MODIFIED,
        chunkName: oldChunk.name,
        filePath: oldChunk.filePath,
        oldChunk,
        newChunk,
      });
    }
  }

  // Detect added chunks
  for (const [key, newChunk] of newChunkMap.entries()) {
    const oldChunk = oldChunkMap.get(key);

    if (!oldChunk) {
      // Chunk was added
      changes.push({
        type: ChunkChangeType.ADDED,
        chunkName: newChunk.name,
        filePath: newChunk.filePath,
        newChunk,
      });
    }
  }

  return changes;
}

/**
 * Create unique key for chunk identification
 */
function createChunkKey(chunk: CodeChunk): string {
  return `${chunk.filePath}::${chunk.scopePath.join("::")}`;
}

/**
 * Extract core code from chunk (without context lines)
 * This ensures we only compare the actual function/class content,
 * not the surrounding context which can change when other code moves
 */
function extractCoreCode(chunk: CodeChunk): string {
  const lines = chunk.code.split("\n");

  // Calculate offset from start of chunk.code to contentStartLine
  const contextOffset = chunk.contentStartLine - chunk.startLine;
  const contentLength = chunk.contentEndLine - chunk.contentStartLine + 1;

  // Extract only the core content lines
  return lines.slice(contextOffset, contextOffset + contentLength).join("\n");
}

/**
 * Check if chunk was modified (content-based comparison)
 */
function isChunkModified(oldChunk: CodeChunk, newChunk: CodeChunk): boolean {
  // Extract core content (without context lines) for comparison
  // The full code includes context which can change when other functions move
  const oldCoreCode = extractCoreCode(oldChunk);
  const newCoreCode = extractCoreCode(newChunk);

  if (oldCoreCode !== newCoreCode) {
    return true;
  }

  // Compare content line numbers (not context lines - those can shift)
  // startLine/endLine include context and can change when other functions move
  if (
    oldChunk.contentStartLine !== newChunk.contentStartLine ||
    oldChunk.contentEndLine !== newChunk.contentEndLine
  ) {
    return true;
  }

  // Compare metadata
  const oldMeta = oldChunk.metadata;
  const newMeta = newChunk.metadata;

  if (oldMeta.signature !== newMeta.signature) {
    return true;
  }

  if (oldMeta.jsDoc !== newMeta.jsDoc) {
    return true;
  }

  if (oldMeta.isExported !== newMeta.isExported) {
    return true;
  }

  if (oldMeta.isAsync !== newMeta.isAsync) {
    return true;
  }

  if (oldMeta.returnType !== newMeta.returnType) {
    return true;
  }

  // Compare parameters
  const oldParams = oldMeta.parameters || [];
  const newParams = newMeta.parameters || [];

  if (oldParams.length !== newParams.length) {
    return true;
  }

  for (let i = 0; i < oldParams.length; i++) {
    if (oldParams[i] !== newParams[i]) {
      return true;
    }
  }

  // No changes detected
  return false;
}
