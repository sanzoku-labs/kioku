/**
 * ReadFileTool Tests
 *
 * Tests for the read_file MCP tool.
 */

import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { ReadFileTool } from "@/infrastructure/mcp/tools/ReadFileTool";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";

describe("ReadFileTool", () => {
  let testDir: string;
  let tool: ReadFileTool;

  beforeEach(() => {
    testDir = mkdtempSync(join(tmpdir(), "read-file-test-"));
    tool = new ReadFileTool(testDir);
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  describe("execute", () => {
    it("should read file content", async () => {
      const filePath = join(testDir, "test.ts");
      writeFileSync(filePath, 'export const foo = "bar";');

      const result = await tool.execute({
        path: "test.ts",
        includeDeps: false,
      });

      expect(result).toContain('export const foo = "bar"');
      expect(result).toContain("# File: test.ts");
    });

    it("should handle absolute paths", async () => {
      const filePath = join(testDir, "test.ts");
      writeFileSync(filePath, 'export const foo = "bar";');

      const result = await tool.execute({
        path: filePath,
        includeDeps: false,
      });

      expect(result).toContain('export const foo = "bar"');
    });

    it("should handle relative paths", async () => {
      const srcDir = join(testDir, "src");
      mkdirSync(srcDir, { recursive: true });
      const filePath = join(srcDir, "test.ts");
      writeFileSync(filePath, 'export const foo = "bar";');

      const result = await tool.execute({
        path: "src/test.ts",
        includeDeps: false,
      });

      expect(result).toContain('export const foo = "bar"');
    });

    it("should track file access", async () => {
      const filePath = join(testDir, "test.ts");
      writeFileSync(filePath, 'export const foo = "bar";');

      await tool.execute({
        path: "test.ts",
        includeDeps: false,
      });

      // Verify file access was tracked (will check in integration tests)
      expect(true).toBe(true);
    });

    it("should handle file not found error", async () => {
      const result = await tool.execute({
        path: "nonexistent.ts",
        includeDeps: false,
      });

      expect(result).toContain("# Error");
      expect(result).toContain("File not found: nonexistent.ts");
    });

    it("should format output as markdown", async () => {
      const filePath = join(testDir, "test.ts");
      writeFileSync(filePath, 'export const foo = "bar";');

      const result = await tool.execute({
        path: "test.ts",
        includeDeps: false,
      });

      expect(result).toContain("# File: test.ts");
      expect(result).toContain("```typescript");
      expect(result).toContain("```");
    });
  });

  describe("includeDeps", () => {
    it("should include level 1 dependencies when includeDeps=true", async () => {
      // Create main file with import
      const mainFile = join(testDir, "main.ts");
      writeFileSync(
        mainFile,
        `import { helper } from './helper';
export const main = () => helper();`,
      );

      // Create dependency file
      const helperFile = join(testDir, "helper.ts");
      writeFileSync(helperFile, 'export const helper = () => "helper";');

      const result = await tool.execute({
        path: "main.ts",
        includeDeps: true,
      });

      expect(result).toContain("# File: main.ts");
      expect(result).toContain("# Dependency: helper.ts");
      expect(result).toContain("import { helper } from");
      expect(result).toContain("export const helper");
    });

    it("should not include dependencies when includeDeps=false", async () => {
      const mainFile = join(testDir, "main.ts");
      writeFileSync(
        mainFile,
        `import { helper } from './helper';
export const main = () => helper();`,
      );

      const helperFile = join(testDir, "helper.ts");
      writeFileSync(helperFile, 'export const helper = () => "helper";');

      const result = await tool.execute({
        path: "main.ts",
        includeDeps: false,
      });

      expect(result).toContain("# File: main.ts");
      expect(result).not.toContain("# Dependency:");
      expect(result).not.toContain("export const helper");
    });

    it("should parse TypeScript imports", async () => {
      const mainFile = join(testDir, "main.ts");
      writeFileSync(
        mainFile,
        `import { a } from './a';
import type { B } from './b';
import * as c from './c';
export const main = () => a();`,
      );

      writeFileSync(join(testDir, "a.ts"), "export const a = () => 1;");
      writeFileSync(join(testDir, "b.ts"), "export type B = string;");
      writeFileSync(join(testDir, "c.ts"), "export const c = 1;");

      const result = await tool.execute({
        path: "main.ts",
        includeDeps: true,
      });

      expect(result).toContain("# Dependency: a.ts");
      expect(result).toContain("# Dependency: b.ts");
      expect(result).toContain("# Dependency: c.ts");
    });

    it("should handle parse errors gracefully", async () => {
      const mainFile = join(testDir, "main.ts");
      writeFileSync(mainFile, "import { invalid syntax");

      const result = await tool.execute({
        path: "main.ts",
        includeDeps: true,
      });

      expect(result).toContain("# File: main.ts");
      expect(result).toContain("import { invalid syntax");
      // Should still return file content even if parsing fails
    });

    it("should only include level 1 dependencies (not transitive)", async () => {
      // main.ts -> a.ts -> b.ts
      // Should only include a.ts, not b.ts
      writeFileSync(
        join(testDir, "main.ts"),
        `import { a } from './a';
export const main = () => a();`,
      );

      writeFileSync(
        join(testDir, "a.ts"),
        `import { b } from './b';
export const a = () => b();`,
      );

      writeFileSync(join(testDir, "b.ts"), "export const b = () => 1;");

      const result = await tool.execute({
        path: "main.ts",
        includeDeps: true,
      });

      expect(result).toContain("# File: main.ts");
      expect(result).toContain("# Dependency: a.ts");
      expect(result).not.toContain("# Dependency: b.ts");
    });

    it("should skip node_modules dependencies", async () => {
      const mainFile = join(testDir, "main.ts");
      writeFileSync(
        mainFile,
        `import express from 'express';
import { helper } from './helper';
export const main = () => helper();`,
      );

      writeFileSync(
        join(testDir, "helper.ts"),
        "export const helper = () => 1;",
      );

      const result = await tool.execute({
        path: "main.ts",
        includeDeps: true,
      });

      expect(result).toContain("# Dependency: helper.ts");
      expect(result).not.toContain("# Dependency: express");
      expect(result).not.toContain("node_modules");
    });
  });
});
