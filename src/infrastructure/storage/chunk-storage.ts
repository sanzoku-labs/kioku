/**
 * ChunkStorage - SQLite adapter for code chunk persistence
 *
 * Purpose: Implement IChunkStorage interface using Bun's SQLite.
 * Used by: ChunkingService, SearchService
 *
 * @module infrastructure/storage
 */

import { Database } from 'bun:sqlite';
import type { IChunkStorage } from '@application/ports/IChunkStorage';
import type { CodeChunk } from '@domain/models/CodeChunk';
import { logger } from '@infrastructure/cli/logger';

export class ChunkStorage implements IChunkStorage {
  private db: Database;

  constructor(db: Database) {
    this.db = db;
  }

  async saveChunk(chunk: CodeChunk): Promise<void> {
    try {
      this.db.query(`
        INSERT INTO chunks (
          id, file_path, type, name, start_line, end_line,
          content_start_line, content_end_line, code, parent_chunk_id,
          nesting_level, scope_path, signature, js_doc, is_exported,
          is_async, parameters, return_type, complexity, embedding_id,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        chunk.id,
        chunk.filePath,
        chunk.type,
        chunk.name,
        chunk.startLine,
        chunk.endLine,
        chunk.contentStartLine,
        chunk.contentEndLine,
        chunk.code,
        chunk.parentChunkId || null,
        chunk.nestingLevel,
        JSON.stringify(chunk.scopePath),
        chunk.metadata.signature || null,
        chunk.metadata.jsDoc || null,
        chunk.metadata.isExported ? 1 : 0,
        chunk.metadata.isAsync ? 1 : 0,
        JSON.stringify(chunk.metadata.parameters || []),
        chunk.metadata.returnType || null,
        chunk.metadata.complexity || null,
        chunk.embeddingId || null,
        chunk.createdAt.getTime(),
        chunk.updatedAt.getTime()
      );

      logger.debug('Chunk saved', { id: chunk.id, filePath: chunk.filePath });
    } catch (error) {
      logger.error('Failed to save chunk', { error, chunkId: chunk.id });
      throw error;
    }
  }

  async saveChunks(chunks: CodeChunk[]): Promise<void> {
    const transaction = this.db.transaction((chunks: CodeChunk[]) => {
      for (const chunk of chunks) {
        this.db.query(`
          INSERT INTO chunks (
            id, file_path, type, name, start_line, end_line,
            content_start_line, content_end_line, code, parent_chunk_id,
            nesting_level, scope_path, signature, js_doc, is_exported,
            is_async, parameters, return_type, complexity, embedding_id,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          chunk.id,
          chunk.filePath,
          chunk.type,
          chunk.name,
          chunk.startLine,
          chunk.endLine,
          chunk.contentStartLine,
          chunk.contentEndLine,
          chunk.code,
          chunk.parentChunkId || null,
          chunk.nestingLevel,
          JSON.stringify(chunk.scopePath),
          chunk.metadata.signature || null,
          chunk.metadata.jsDoc || null,
          chunk.metadata.isExported ? 1 : 0,
          chunk.metadata.isAsync ? 1 : 0,
          JSON.stringify(chunk.metadata.parameters || []),
          chunk.metadata.returnType || null,
          chunk.metadata.complexity || null,
          chunk.embeddingId || null,
          chunk.createdAt.getTime(),
          chunk.updatedAt.getTime()
        );
      }
    });

    try {
      transaction(chunks);
      logger.debug('Chunks saved (batch)', { count: chunks.length });
    } catch (error) {
      logger.error('Failed to save chunks', { error, count: chunks.length });
      throw error;
    }
  }

  async getChunkById(id: string): Promise<CodeChunk | null> {
    const row = this.db.query('SELECT * FROM chunks WHERE id = ?').get(id) as any;
    return row ? this.rowToChunk(row) : null;
  }

  async getChunksByFilePath(filePath: string): Promise<CodeChunk[]> {
    const rows = this.db.query('SELECT * FROM chunks WHERE file_path = ?').all(filePath) as any[];
    return rows.map(row => this.rowToChunk(row));
  }

  async getChunksByType(type: string): Promise<CodeChunk[]> {
    const rows = this.db.query('SELECT * FROM chunks WHERE type = ?').all(type) as any[];
    return rows.map(row => this.rowToChunk(row));
  }

  async deleteChunksByFilePath(filePath: string): Promise<void> {
    this.db.query('DELETE FROM chunks WHERE file_path = ?').run(filePath);
    logger.debug('Chunks deleted', { filePath });
  }

  async updateChunk(chunk: CodeChunk): Promise<void> {
    this.db.query(`
      UPDATE chunks SET
        file_path = ?, type = ?, name = ?, start_line = ?, end_line = ?,
        content_start_line = ?, content_end_line = ?, code = ?, parent_chunk_id = ?,
        nesting_level = ?, scope_path = ?, signature = ?, js_doc = ?, is_exported = ?,
        is_async = ?, parameters = ?, return_type = ?, complexity = ?, embedding_id = ?,
        updated_at = ?
      WHERE id = ?
    `).run(
      chunk.filePath,
      chunk.type,
      chunk.name,
      chunk.startLine,
      chunk.endLine,
      chunk.contentStartLine,
      chunk.contentEndLine,
      chunk.code,
      chunk.parentChunkId || null,
      chunk.nestingLevel,
      JSON.stringify(chunk.scopePath),
      chunk.metadata.signature || null,
      chunk.metadata.jsDoc || null,
      chunk.metadata.isExported ? 1 : 0,
      chunk.metadata.isAsync ? 1 : 0,
      JSON.stringify(chunk.metadata.parameters || []),
      chunk.metadata.returnType || null,
      chunk.metadata.complexity || null,
      chunk.embeddingId || null,
      chunk.updatedAt.getTime(),
      chunk.id
    );
  }

  async getChunksNeedingEmbeddings(limit: number): Promise<CodeChunk[]> {
    const rows = this.db.query('SELECT * FROM chunks WHERE embedding_id IS NULL LIMIT ?').all(limit) as any[];
    return rows.map(row => this.rowToChunk(row));
  }

  async getChunkCount(): Promise<number> {
    const result = this.db.query('SELECT COUNT(*) as count FROM chunks').get() as { count: number };
    return result.count;
  }

  async getChunkStats(): Promise<{
    totalChunks: number;
    chunksByType: Record<string, number>;
    avgChunksPerFile: number;
    chunksWithEmbeddings: number;
  }> {
    const total = await this.getChunkCount();

    const typeRows = this.db.query('SELECT type, COUNT(*) as count FROM chunks GROUP BY type').all() as Array<{ type: string; count: number }>;
    const chunksByType: Record<string, number> = {};
    for (const row of typeRows) {
      chunksByType[row.type] = row.count;
    }

    const avgResult = this.db.query('SELECT COUNT(DISTINCT file_path) as fileCount FROM chunks').get() as { fileCount: number };
    const avgChunksPerFile = avgResult.fileCount > 0 ? total / avgResult.fileCount : 0;

    const embeddedResult = this.db.query('SELECT COUNT(*) as count FROM chunks WHERE embedding_id IS NOT NULL').get() as { count: number };
    const chunksWithEmbeddings = embeddedResult.count;

    return {
      totalChunks: total,
      chunksByType,
      avgChunksPerFile,
      chunksWithEmbeddings,
    };
  }

  private rowToChunk(row: any): CodeChunk {
    return {
      id: row.id,
      filePath: row.file_path,
      type: row.type,
      name: row.name,
      startLine: row.start_line,
      endLine: row.end_line,
      contentStartLine: row.content_start_line,
      contentEndLine: row.content_end_line,
      code: row.code,
      parentChunkId: row.parent_chunk_id || undefined,
      nestingLevel: row.nesting_level,
      scopePath: JSON.parse(row.scope_path),
      metadata: {
        signature: row.signature || undefined,
        jsDoc: row.js_doc || undefined,
        isExported: row.is_exported === 1,
        isAsync: row.is_async === 1,
        parameters: JSON.parse(row.parameters || '[]'),
        returnType: row.return_type || undefined,
        complexity: row.complexity || undefined,
      },
      embeddingId: row.embedding_id || undefined,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }
}
