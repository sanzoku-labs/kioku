/**
 * GitClient - Git operations wrapper using simple-git
 *
 * Purpose: Implement IGitClient interface for git history queries.
 * Used by: Git MCP tools (git_log, git_blame, git_diff)
 *
 * @module infrastructure/external
 */

import simpleGit, { SimpleGit } from "simple-git";
import type {
  IGitClient,
  GitLogOptions,
  GitBlameOptions,
  GitDiffOptions,
} from "@application/ports/IGitClient";
import type { GitCommit } from "@domain/models/GitCommit";
import type { GitBlame } from "@domain/models/GitBlame";
import type { GitDiff } from "@domain/models/GitDiff";
import { logger } from "@infrastructure/cli/logger";

export class GitClient implements IGitClient {
  private git: SimpleGit;

  constructor(repoPath: string = process.cwd()) {
    this.git = simpleGit(repoPath);
    logger.debug("GitClient initialized", { repoPath });
  }

  async isGitRepository(): Promise<boolean> {
    try {
      await this.git.checkIsRepo();
      return true;
    } catch {
      return false;
    }
  }

  async log(options: GitLogOptions): Promise<GitCommit[]> {
    try {
      // TODO: Implement git log with options
      logger.debug("Git log requested", options);
      return [];
    } catch (error) {
      logger.error("Git log failed", { error, options });
      throw error;
    }
  }

  async blame(options: GitBlameOptions): Promise<GitBlame> {
    try {
      // TODO: Implement git blame
      logger.debug("Git blame requested", options);
      return {
        filePath: options.filePath,
        lines: [],
        totalLines: 0,
      };
    } catch (error) {
      logger.error("Git blame failed", { error, options });
      throw error;
    }
  }

  async diff(options: GitDiffOptions): Promise<GitDiff> {
    try {
      // TODO: Implement git diff
      logger.debug("Git diff requested", options);

      const result: GitDiff = {
        ref1: options.ref1,
        files: [],
        summary: {
          filesChanged: 0,
          insertions: 0,
          deletions: 0,
        },
      };

      if (options.ref2) {
        result.ref2 = options.ref2;
      }

      return result;
    } catch (error) {
      logger.error("Git diff failed", { error, options });
      throw error;
    }
  }

  async getCurrentBranch(): Promise<string> {
    try {
      const branch = await this.git.revparse(["--abbrev-ref", "HEAD"]);
      return branch.trim();
    } catch (error) {
      logger.error("Failed to get current branch", { error });
      throw error;
    }
  }

  async getRepositoryRoot(): Promise<string> {
    try {
      const root = await this.git.revparse(["--show-toplevel"]);
      return root.trim();
    } catch (error) {
      logger.error("Failed to get repository root", { error });
      throw error;
    }
  }
}
