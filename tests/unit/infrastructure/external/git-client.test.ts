/**
 * GitClient Tests
 *
 * Purpose: Test git operations wrapper (log, blame, diff)
 * Strategy: Test basic functionality and error handling
 *
 * @module tests/unit/infrastructure/external
 */

import { describe, it, expect, beforeEach } from "vitest";
import { GitClient } from "@infrastructure/external/git-client";
import type {
  GitLogOptions,
  GitBlameOptions,
  GitDiffOptions,
} from "@application/ports/IGitClient";

describe("GitClient", () => {
  let gitClient: GitClient;

  beforeEach(() => {
    gitClient = new GitClient(process.cwd());
  });

  describe("isGitRepository", () => {
    it("should return true for valid git repository", async () => {
      const result = await gitClient.isGitRepository();
      expect(result).toBe(true);
    });
  });

  describe("getCurrentBranch", () => {
    it("should return current branch name", async () => {
      const result = await gitClient.getCurrentBranch();
      expect(typeof result).toBe("string");
      expect(result.length).toBeGreaterThan(0);
    });
  });

  describe("getRepositoryRoot", () => {
    it("should return repository root path", async () => {
      const result = await gitClient.getRepositoryRoot();
      expect(typeof result).toBe("string");
      expect(result.length).toBeGreaterThan(0);
    });
  });

  describe("log", () => {
    it("should return commit history", async () => {
      const options: GitLogOptions = { limit: 5 };
      const result = await gitClient.log(options);

      expect(Array.isArray(result)).toBe(true);
      if (result.length > 0) {
        expect(result[0]).toHaveProperty("sha");
        expect(result[0]).toHaveProperty("shortSha");
        expect(result[0]).toHaveProperty("author");
        expect(result[0]).toHaveProperty("message");
        expect(result[0]).toHaveProperty("date");
      }
    });
  });

  describe("blame", () => {
    it("should return line-by-line authorship", async () => {
      const options: GitBlameOptions = {
        filePath: "package.json",
      };
      const result = await gitClient.blame(options);

      expect(result.filePath).toBe("package.json");
      expect(Array.isArray(result.lines)).toBe(true);
      expect(result.totalLines).toBeGreaterThan(0);
    });
  });

  describe("diff", () => {
    it("should return diff for HEAD", async () => {
      const options: GitDiffOptions = {
        ref1: "HEAD",
      };
      const result = await gitClient.diff(options);

      expect(result.ref1).toBe("HEAD");
      expect(Array.isArray(result.files)).toBe(true);
      expect(result.summary).toHaveProperty("filesChanged");
    });
  });
});
