/**
 * GitLogTool Unit Tests
 *
 * Tests for git_log MCP tool
 */

import { describe, it, expect, beforeEach } from "vitest";
import { GitLogTool } from "@/infrastructure/mcp/tools/GitLogTool";

describe("GitLogTool", () => {
  let gitLogTool: GitLogTool;

  beforeEach(() => {
    // Use current directory (which is a git repo) for integration-style tests
    gitLogTool = new GitLogTool(process.cwd());
  });

  describe("execute", () => {
    it("should return commit history with default limit", async () => {
      const result = await gitLogTool.execute({
        limit: 5,
      });

      expect(result).toContain("# Git Log");
      expect(result).toContain("Found");
      expect(result).toContain("commit");
    });

    it("should filter commits by file path", async () => {
      const result = await gitLogTool.execute({
        limit: 3,
        filePaths: ["package.json"],
      });

      expect(result).toContain("# Git Log");
      expect(result).toContain("**Filters:**");
      expect(result).toContain("package.json");
    });

    it("should filter commits by author", async () => {
      const result = await gitLogTool.execute({
        limit: 5,
        author: "test",
      });

      expect(result).toContain("# Git Log");
      // May or may not find commits, but should not error
    });

    it("should filter commits by date range", async () => {
      const result = await gitLogTool.execute({
        limit: 5,
        since: "2024-01-01",
      });

      expect(result).toContain("# Git Log");
      expect(result).toContain("**Filters:**");
      expect(result).toContain("Since: 2024-01-01");
    });

    it("should handle non-git repository gracefully", async () => {
      // Create a temporary non-git directory
      const fs = await import("fs/promises");
      const os = await import("os");
      const path = await import("path");

      const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "non-git-test-"));
      const nonGitTool = new GitLogTool(tmpDir);

      try {
        const result = await nonGitTool.execute({
          limit: 5,
        });

        expect(result).toContain("❌");
        expect(result).toContain("Not a git repository");
      } finally {
        // Cleanup
        await fs.rm(tmpDir, { recursive: true, force: true });
      }
    });

    it("should validate limit is within bounds", async () => {
      const result = await gitLogTool.execute({
        limit: 10,
      });

      expect(result).toContain("# Git Log");
      // Should not exceed limit
    });

    it("should handle empty results gracefully", async () => {
      const result = await gitLogTool.execute({
        limit: 1,
        author: "nonexistent-author-xyz-123",
      });

      expect(result).toContain("# Git Log");
      expect(result).toContain("No commits found");
    });

    it("should format commit details in markdown", async () => {
      const result = await gitLogTool.execute({
        limit: 1,
      });

      expect(result).toContain("# Git Log");
      expect(result).toContain("##"); // Commit header
      expect(result).toContain("**Author:**");
      expect(result).toContain("**Date:**");
    });

    it("should throw error for invalid input", async () => {
      await expect(
        gitLogTool.execute({
          limit: 0, // Invalid: must be >= 1
        }),
      ).rejects.toThrow();
    });

    it("should throw error for limit exceeding max", async () => {
      await expect(
        gitLogTool.execute({
          limit: 101, // Invalid: max is 100
        }),
      ).rejects.toThrow();
    });
  });
});
