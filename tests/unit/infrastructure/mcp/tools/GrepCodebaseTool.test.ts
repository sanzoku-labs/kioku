/**
 * GrepCodebaseTool Tests
 *
 * Tests for the grep codebase MCP tool.
 */

import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { GrepCodebaseTool } from "@/infrastructure/mcp/tools/GrepCodebaseTool";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";

describe("GrepCodebaseTool", () => {
  let testDir: string;
  let tool: GrepCodebaseTool;

  beforeEach(() => {
    testDir = mkdtempSync(join(tmpdir(), "grep-tool-test-"));

    // Create test file structure
    mkdirSync(join(testDir, "src"), { recursive: true });
    mkdirSync(join(testDir, "tests"), { recursive: true });
    mkdirSync(join(testDir, "node_modules"), { recursive: true });

    writeFileSync(
      join(testDir, "src/auth.ts"),
      "export function login() {\n  // TODO: implement\n}\n",
    );
    writeFileSync(
      join(testDir, "src/user.ts"),
      "export class User {\n  login() {}\n}\n",
    );
    writeFileSync(
      join(testDir, "tests/auth.test.ts"),
      'test("login", () => {});\n',
    );
    writeFileSync(join(testDir, "README.md"), "# Project\n\nLogin feature\n");
    writeFileSync(
      join(testDir, "node_modules/lib.js"),
      "export function login() {}\n",
    );

    tool = new GrepCodebaseTool(testDir);
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  describe("execute", () => {
    it("should search for pattern across files", async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = await tool.execute({ pattern: "login" } as any);

      expect(result).toContain("src/auth.ts");
      expect(result).toContain("src/user.ts");
    });

    it("should return formatted markdown output", async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = await tool.execute({ pattern: "login" } as any);

      expect(result).toContain("# Grep Results");
      expect(result).toContain("**Pattern:**");
      expect(result).toContain("**Files Found:**");
    });

    it("should filter by file type", async () => {
      const result = await tool.execute({
        pattern: "login",
        fileTypes: ["ts"],
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any);

      expect(result).toContain("src/auth.ts");
      expect(result).toContain("src/user.ts");
      expect(result).not.toContain("README.md");
    });

    it("should filter by glob pattern", async () => {
      const result = await tool.execute({
        pattern: "login",
        glob: "src/**/*.ts",
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any);

      expect(result).toContain("src/auth.ts");
      expect(result).toContain("src/user.ts");
      expect(result).not.toContain("tests/auth.test.ts");
    });

    it("should exclude node_modules by default", async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = await tool.execute({ pattern: "login" } as any);

      expect(result).not.toContain("node_modules");
    });

    it("should support case-insensitive search", async () => {
      const result = await tool.execute({
        pattern: "LOGIN",
        caseSensitive: false,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any);

      expect(result).toContain("src/auth.ts");
    });

    it("should show context lines around matches", async () => {
      const result = await tool.execute({
        pattern: "TODO",
        contextLines: 1,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any);

      expect(result).toContain("export function login()");
      expect(result).toContain("// TODO: implement");
    });

    it("should limit number of results", async () => {
      const result = await tool.execute({
        pattern: "login",
        maxResults: 2,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any);

      // Count occurrences of file paths (should be <= 2)
      const fileCount = (result.match(/`[^`]+\.(ts|md)`/g) || []).length;
      expect(fileCount).toBeLessThanOrEqual(2);
    });

    it("should handle no matches found", async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = await tool.execute({ pattern: "nonexistent" } as any);

      expect(result).toContain("No matches found");
    });

    it("should handle regex patterns", async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = await tool.execute({ pattern: "function \\w+\\(" } as any);

      expect(result).toContain("src/auth.ts");
    });

    it("should return match counts", async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = await tool.execute({ pattern: "login" } as any);

      expect(result).toContain("Total Matches:");
      expect(result).toContain("Files Found:");
    });
  });
});
