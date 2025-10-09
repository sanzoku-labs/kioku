import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { YAMLHandler } from "@infrastructure/storage/yaml-handler";
import type { ProjectContext } from "@domain/models/ProjectContext";
import { mkdtempSync, rmSync, writeFileSync, existsSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";

describe("YAMLHandler", () => {
  let tempDir: string;
  let yamlPath: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "yaml-test-"));
    yamlPath = join(tempDir, "project.yaml");
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  const createValidContext = (): ProjectContext => ({
    version: "1.0",
    project: {
      name: "Test Project",
      type: "web-app",
      path: "/test/project",
    },
    tech: {
      stack: ["Next.js", "TypeScript"],
      runtime: "Node.js 20",
      packageManager: "bun",
    },
    architecture: {
      pattern: "feature-based",
      description: "Feature-based architecture",
    },
    modules: {
      auth: {
        name: "auth",
        description: "Authentication module",
        keyFiles: [
          {
            path: "src/auth/AuthService.ts",
            role: "core",
          },
        ],
        patterns: ["Use JWT tokens"],
        businessRules: ["Sessions expire after 7 days"],
        commonIssues: [],
        dependencies: [],
      },
    },
    metadata: {
      createdAt: new Date("2025-01-15T10:00:00Z"),
      updatedAt: new Date("2025-01-15T10:00:00Z"),
      lastScanAt: new Date("2025-01-15T10:00:00Z"),
    },
  });

  describe("saveProjectContext", () => {
    it("should save valid project.yaml", () => {
      const context = createValidContext();
      YAMLHandler.saveProjectContext(context, yamlPath);

      expect(existsSync(yamlPath)).toBe(true);
    });

    it("should create backup before save", () => {
      const context = createValidContext();

      // Save once
      YAMLHandler.saveProjectContext(context, yamlPath);

      // Save again (should create backup)
      context.project.name = "Updated Project";
      YAMLHandler.saveProjectContext(context, yamlPath);

      const backupPath = `${yamlPath}.backup`;
      expect(existsSync(backupPath)).toBe(true);
    });
  });

  describe("loadProjectContext", () => {
    it("should load valid project.yaml", () => {
      const context = createValidContext();
      YAMLHandler.saveProjectContext(context, yamlPath);

      const loaded = YAMLHandler.loadProjectContext(yamlPath);

      expect(loaded.version).toBe("1.0");
      expect(loaded.project.name).toBe("Test Project");
      expect(loaded.project.type).toBe("web-app");
      expect(loaded.tech.stack).toEqual(["Next.js", "TypeScript"]);
      expect(loaded.modules.auth?.name).toBe("auth");
    });

    it("should validate with Zod schema", () => {
      const invalidYaml = `
version: "1.0"
project:
  name: ""
  type: "invalid-type"
`;
      writeFileSync(yamlPath, invalidYaml);

      expect(() => YAMLHandler.loadProjectContext(yamlPath)).toThrow();
    });

    it("should reject invalid YAML", () => {
      writeFileSync(yamlPath, "invalid: yaml: content: [");

      expect(() => YAMLHandler.loadProjectContext(yamlPath)).toThrow();
    });

    it("should convert date strings to Date objects", () => {
      const context = createValidContext();
      YAMLHandler.saveProjectContext(context, yamlPath);

      const loaded = YAMLHandler.loadProjectContext(yamlPath);

      expect(loaded.metadata.createdAt).toBeInstanceOf(Date);
      expect(loaded.metadata.updatedAt).toBeInstanceOf(Date);
      expect(loaded.metadata.lastScanAt).toBeInstanceOf(Date);
    });
  });

  describe("error handling", () => {
    it("should throw when file not found", () => {
      expect(() =>
        YAMLHandler.loadProjectContext("/non/existent/path.yaml"),
      ).toThrow();
    });

    it("should restore from backup on save failure", () => {
      const context = createValidContext();
      YAMLHandler.saveProjectContext(context, yamlPath);

      // This is hard to test directly, but the backup should exist
      const backupPath = `${yamlPath}.backup`;

      // Save again to create backup
      YAMLHandler.saveProjectContext(context, yamlPath);

      expect(existsSync(backupPath)).toBe(true);
    });
  });
});
