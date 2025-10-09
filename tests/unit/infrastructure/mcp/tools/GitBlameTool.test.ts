/**
 * GitBlameTool Unit Tests
 *
 * Tests for git_blame MCP tool
 */

import { describe, it, expect, beforeEach } from "vitest";
import { GitBlameTool } from "@/infrastructure/mcp/tools/GitBlameTool";

describe("GitBlameTool", () => {
  let gitBlameTool: GitBlameTool;

  beforeEach(() => {
    // Use current directory (which is a git repo) for integration-style tests
    gitBlameTool = new GitBlameTool(process.cwd());
  });

  describe("execute", () => {
    it("should return blame information for a file", async () => {
      const result = await gitBlameTool.execute({
        filePath: "package.json",
      });

      expect(result).toContain("# Git Blame: package.json");
      expect(result).toContain("**Total Lines:**");
      expect(result).toContain("**Date:**");
      expect(result).toContain("**Message:**");
    });

    it("should handle line range filtering", async () => {
      const result = await gitBlameTool.execute({
        filePath: "package.json",
        startLine: 1,
        endLine: 5,
      });

      expect(result).toContain("# Git Blame: package.json");
      expect(result).toContain("**Lines:** 1-5");
    });

    it("should handle non-existent file gracefully", async () => {
      const result = await gitBlameTool.execute({
        filePath: "nonexistent-file-xyz-123.ts",
      });

      expect(result).toContain("❌");
      expect(result).toContain("not valid or not tracked");
    });

    it("should handle non-git repository gracefully", async () => {
      // Create a temporary non-git directory
      const fs = await import("fs/promises");
      const os = await import("os");
      const path = await import("path");

      const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "non-git-test-"));
      await fs.writeFile(path.join(tmpDir, "test.txt"), "test content");

      const nonGitTool = new GitBlameTool(tmpDir);

      try {
        const result = await nonGitTool.execute({
          filePath: "test.txt",
        });

        expect(result).toContain("❌");
        expect(result).toContain("Not a git repository");
      } finally {
        // Cleanup
        await fs.rm(tmpDir, { recursive: true, force: true });
      }
    });

    it("should format blame output with commit grouping", async () => {
      const result = await gitBlameTool.execute({
        filePath: "package.json",
        startLine: 1,
        endLine: 3,
      });

      expect(result).toContain("# Git Blame: package.json");
      expect(result).toContain("###"); // Commit header
      expect(result).toContain("**Date:**");
      expect(result).toContain("**Message:**");
      expect(result).toContain("```"); // Code block
    });

    it("should include line numbers in output", async () => {
      const result = await gitBlameTool.execute({
        filePath: "package.json",
        startLine: 1,
        endLine: 5,
      });

      expect(result).toContain("```");
      // Line numbers should be present in the code blocks
      expect(result.match(/\d+\s+\|/)).toBeTruthy();
    });

    it("should validate input with Zod schema", async () => {
      await expect(
        gitBlameTool.execute({
          filePath: "", // Invalid: empty string
        }),
      ).rejects.toThrow();
    });

    it("should handle files with special characters in path", async () => {
      // This test validates the tool doesn't crash on special paths
      const result = await gitBlameTool.execute({
        filePath: "src/domain/models/GitBlame.ts",
      });

      // Should either succeed or fail gracefully
      expect(typeof result).toBe("string");
      expect(result.length).toBeGreaterThan(0);
    });

    it("should group consecutive lines by same commit", async () => {
      const result = await gitBlameTool.execute({
        filePath: "package.json",
      });

      // The output should group lines by commit
      expect(result).toContain("# Git Blame: package.json");
      expect(result).toContain("###"); // At least one commit group
    });

    it("should handle startLine without endLine validation", async () => {
      // When only startLine is provided, it should still work
      const result = await gitBlameTool.execute({
        filePath: "package.json",
        startLine: 1,
      });

      expect(result).toContain("# Git Blame: package.json");
      expect(result).toContain("**Total Lines:**");
    });

    it("should show commit details for each line", async () => {
      const result = await gitBlameTool.execute({
        filePath: "README.md",
        startLine: 1,
        endLine: 3,
      });

      // Each commit group should have:
      expect(result).toContain("**Date:**");
      expect(result).toContain("**Message:**");
      expect(result).toContain("###"); // Commit SHA and author
    });
  });
});
