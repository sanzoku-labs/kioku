/**
 * SearchResult - Enhanced search result with ranking metadata
 *
 * Purpose: Represent search results with intelligent ranking boosts.
 * Used by: Search and Ranking features (User Stories 2, 5)
 *
 * @module domain/models
 */

export interface SearchResult {
  // Identity
  id: string;                      // Chunk ID or file ID
  type: 'chunk' | 'file';

  // Content
  filePath: string;
  content: string;                 // Chunk content or file excerpt

  // Location (for chunks)
  chunkName?: string;              // Function/class name
  startLine?: number;
  endLine?: number;

  // Scoring
  semanticScore: number;           // Base similarity score (0-1)
  recencyBoost: number;            // 1.0, 1.2, or 1.5
  moduleBoost: number;             // 1.0 or 1.3
  frequencyBoost: number;          // 1.0 to 1.5
  finalScore: number;              // Combined score

  // Metadata
  projectName?: string;            // For multi-project search
  lastAccessed?: Date;
  accessCount: number;

  // Context
  surroundingContext?: string;     // 3 lines before/after
}
