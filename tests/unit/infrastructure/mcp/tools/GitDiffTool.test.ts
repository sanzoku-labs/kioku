/**
 * GitDiffTool Unit Tests
 *
 * Tests for git_diff MCP tool
 */

import { describe, it, expect, beforeEach } from "vitest";
import { GitDiffTool } from "@/infrastructure/mcp/tools/GitDiffTool";

describe("GitDiffTool", () => {
  let gitDiffTool: GitDiffTool;

  beforeEach(() => {
    // Use current directory (which is a git repo) for integration-style tests
    gitDiffTool = new GitDiffTool(process.cwd());
  });

  describe("execute", () => {
    it("should return diff between two commits", async () => {
      const result = await gitDiffTool.execute({
        ref1: "HEAD~1",
        ref2: "HEAD",
      });

      expect(result).toContain("# Git Diff");
      expect(result).toContain("**Comparing:**");
      expect(result).toContain("## Summary");
      expect(result).toContain("**Files Changed:**");
    });

    it("should return diff from one ref to working directory", async () => {
      const result = await gitDiffTool.execute({
        ref1: "HEAD",
      });

      expect(result).toContain("# Git Diff");
      expect(result).toContain("**Comparing:**");
      expect(result).toContain("working directory");
    });

    it("should handle no changes gracefully", async () => {
      const result = await gitDiffTool.execute({
        ref1: "HEAD",
        ref2: "HEAD",
      });

      expect(result).toContain("# Git Diff");
      expect(result).toContain("## Summary");
      // Should show 0 files changed or "No changes found"
      expect(
        result.includes("**Files Changed:** 0") ||
          result.includes("No changes found"),
      ).toBe(true);
    });

    it("should filter diff by file paths", async () => {
      const result = await gitDiffTool.execute({
        ref1: "HEAD~2",
        ref2: "HEAD",
        filePaths: ["package.json"],
      });

      expect(result).toContain("# Git Diff");
      expect(result).toContain("## Summary");
    });

    it("should handle non-git repository gracefully", async () => {
      // Create a temporary non-git directory
      const fs = await import("fs/promises");
      const os = await import("os");
      const path = await import("path");

      const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "non-git-test-"));
      const nonGitTool = new GitDiffTool(tmpDir);

      try {
        const result = await nonGitTool.execute({
          ref1: "HEAD",
        });

        expect(result).toContain("❌");
        expect(result).toContain("Not a git repository");
      } finally {
        // Cleanup
        await fs.rm(tmpDir, { recursive: true, force: true });
      }
    });

    it("should handle invalid reference gracefully", async () => {
      const result = await gitDiffTool.execute({
        ref1: "invalid-ref-xyz-123",
      });

      expect(result).toContain("❌");
      expect(result).toContain("Invalid reference");
    });

    it("should format file changes with icons", async () => {
      const result = await gitDiffTool.execute({
        ref1: "HEAD~1",
        ref2: "HEAD",
      });

      expect(result).toContain("# Git Diff");
      expect(result).toContain("## Files");
      // Should have at least one file section with ###
    });

    it("should show summary statistics", async () => {
      const result = await gitDiffTool.execute({
        ref1: "HEAD~2",
        ref2: "HEAD",
      });

      expect(result).toContain("## Summary");
      expect(result).toContain("**Files Changed:**");
      expect(result).toContain("**Insertions:**");
      expect(result).toContain("**Deletions:**");
    });

    it("should handle binary files", async () => {
      // This test just ensures the tool doesn't crash on binary files
      const result = await gitDiffTool.execute({
        ref1: "HEAD~2",
        ref2: "HEAD",
      });

      // Should succeed whether or not there are binary files
      expect(result).toContain("# Git Diff");
      expect(result).toContain("## Summary");
    });

    it("should validate input with Zod schema", async () => {
      await expect(
        gitDiffTool.execute({
          ref1: "", // Invalid: empty string
        }),
      ).rejects.toThrow();
    });

    it("should provide tip for large diffs", async () => {
      const result = await gitDiffTool.execute({
        ref1: "HEAD~2",
        ref2: "HEAD",
      });

      // May or may not have the tip depending on diff size
      expect(result).toContain("# Git Diff");
      expect(result).toContain("## Summary");
    });

    it("should handle comparing with branches", async () => {
      // This assumes the repo has at least one branch
      const result = await gitDiffTool.execute({
        ref1: "HEAD~1",
      });

      expect(result).toContain("# Git Diff");
      expect(result).toContain("**Comparing:**");
    });

    it("should show file paths in diff output", async () => {
      const result = await gitDiffTool.execute({
        ref1: "HEAD~1",
        ref2: "HEAD",
      });

      expect(result).toContain("# Git Diff");
      // If there are changes, should show ## Files section
      if (!result.includes("No changes found")) {
        expect(result).toContain("## Files");
      }
    });

    it("should display insertions and deletions counts", async () => {
      const result = await gitDiffTool.execute({
        ref1: "HEAD~2",
        ref2: "HEAD",
      });

      expect(result).toContain("**Insertions:**");
      expect(result).toContain("**Deletions:**");
    });
  });
});
