/**
 * Context Search Tool
 *
 * MCP tool for searching project context.
 */

import { z } from "zod";
import {
  SearchContext,
  type ContextSearchResult,
} from "@/application/use-cases/SearchContext";
import { logger } from "@infrastructure/cli/logger";
import type { SessionManager } from "@application/use-cases/SessionManager";

// Zod schema for input validation
export const ContextSearchSchema = z.object({
  query: z.string().min(1).describe("Search query text"),
  type: z
    .enum(["module", "pattern", "rule", "issue", "discovery"])
    .optional()
    .describe("Filter by result type"),
  module: z.string().optional().describe("Filter by specific module name"),
  limit: z
    .number()
    .min(1)
    .max(20)
    .optional()
    .default(5)
    .describe("Maximum number of results (default: 5)"),
});

export type ContextSearchInput = z.infer<typeof ContextSearchSchema>;

export class ContextSearchTool {
  private projectPath: string;
  // Reserved for future use when tracking search queries
  // @ts-expect-error - Reserved for future use
  private _sessionManager: SessionManager | undefined;

  constructor(projectPath: string, sessionManager?: SessionManager) {
    this.projectPath = projectPath;
    this._sessionManager = sessionManager;
  }

  async execute(input: ContextSearchInput): Promise<string> {
    logger.info("Context search tool called", {
      query: input.query,
      type: input.type,
    });

    try {
      // Validate input
      const validated = ContextSearchSchema.parse(input);

      // Execute search with properly typed options
      const searchContext = new SearchContext(this.projectPath);
      const searchOptions = {
        query: validated.query,
        limit: validated.limit,
        ...(validated.type !== undefined && { type: validated.type }),
        ...(validated.module !== undefined && { module: validated.module }),
      };
      const results = await searchContext.execute(searchOptions);

      // Format results as markdown
      return this.formatResults(results, validated.query);
    } catch (error) {
      logger.error("Context search failed", { error });
      throw error;
    }
  }

  private formatResults(results: ContextSearchResult[], query: string): string {
    if (results.length === 0) {
      return `# Search Results for "${query}"

No results found. Try:
- Using different keywords
- Removing type/module filters
- Checking if context has been initialized (\`kioku init\`)
`;
    }

    let markdown = `# Search Results for "${query}"\n\nFound ${results.length} result${results.length === 1 ? "" : "s"}:\n\n`;

    for (let i = 0; i < results.length; i++) {
      const result = results[i];
      if (!result) continue;

      markdown += `## ${i + 1}. ${this.formatType(result.type)}\n\n`;
      markdown += `**Relevance**: ${Math.round(result.relevanceScore * 100)}%\n`;
      markdown += `**Source**: ${result.source}\n`;

      if (result.metadata.module) {
        markdown += `**Module**: ${result.metadata.module}\n`;
      }

      if (result.metadata.sessionId) {
        markdown += `**Session**: ${result.metadata.sessionId}\n`;
      }

      if (result.metadata.discoveredAt) {
        markdown += `**Discovered**: ${result.metadata.discoveredAt.toISOString()}\n`;
      }

      markdown += `\n${result.content}\n\n`;
      markdown += "---\n\n";
    }

    return markdown;
  }

  private formatType(type: string): string {
    const typeMap: Record<string, string> = {
      module: "Module",
      pattern: "Pattern",
      rule: "Business Rule",
      issue: "Common Issue",
      discovery: "Discovery",
    };
    return typeMap[type] ?? type;
  }
}
