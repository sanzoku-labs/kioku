/**
 * WorkspaceStorage Unit Tests
 *
 * Tests for workspace.yaml CRUD operations
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { WorkspaceStorage } from "@/infrastructure/storage/workspace-storage";
import { mkdtempSync, rmSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import {
  ProjectStatus,
  LinkType,
  type LinkedProject,
} from "@domain/models/LinkedProject";

describe("WorkspaceStorage", () => {
  let testDir: string;
  let storage: WorkspaceStorage;

  beforeEach(() => {
    testDir = mkdtempSync(join(tmpdir(), "workspace-test-"));
    storage = new WorkspaceStorage(testDir);
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  describe("initialize", () => {
    it("should create workspace with primary project", () => {
      const workspace = storage.initialize("/test/project", "TestProject");

      expect(workspace.version).toBe("2.0.0");
      expect(workspace.primary_project.path).toBe("/test/project");
      expect(workspace.primary_project.name).toBe("TestProject");
      expect(workspace.linked_projects).toEqual([]);
      expect(workspace.last_updated).toBeDefined();
    });

    it("should save workspace to file", () => {
      storage.initialize("/test/project", "TestProject");

      expect(storage.exists()).toBe(true);
    });
  });

  describe("load", () => {
    it("should return null if workspace does not exist", () => {
      const workspace = storage.load();

      expect(workspace).toBeNull();
    });

    it("should load existing workspace", () => {
      storage.initialize("/test/project", "TestProject");

      const workspace = storage.load();

      expect(workspace).not.toBeNull();
      expect(workspace?.primary_project.name).toBe("TestProject");
    });
  });

  describe("addLinkedProject", () => {
    beforeEach(() => {
      storage.initialize("/test/primary", "PrimaryProject");
    });

    it("should add linked project to workspace", () => {
      const linkedProject: LinkedProject = {
        path: "/test/linked",
        name: "LinkedProject",
        linkType: LinkType.WORKSPACE,
        status: ProjectStatus.AVAILABLE,
        lastAccessed: new Date(),
      };

      storage.addLinkedProject(linkedProject);

      const workspace = storage.load();
      expect(workspace?.linked_projects).toHaveLength(1);
      expect(workspace?.linked_projects[0]?.path).toBe("/test/linked");
    });

    it("should not add duplicate linked project", () => {
      const linkedProject: LinkedProject = {
        path: "/test/linked",
        name: "LinkedProject",
        linkType: LinkType.WORKSPACE,
        status: ProjectStatus.AVAILABLE,
        lastAccessed: new Date(),
      };

      storage.addLinkedProject(linkedProject);
      storage.addLinkedProject(linkedProject); // Duplicate

      const workspace = storage.load();
      expect(workspace?.linked_projects).toHaveLength(1);
    });

    it("should throw error if workspace not initialized", () => {
      const newStorage = new WorkspaceStorage(
        mkdtempSync(join(tmpdir(), "workspace-test-new-")),
      );
      const linkedProject: LinkedProject = {
        path: "/test/linked",
        name: "LinkedProject",
        linkType: LinkType.WORKSPACE,
        status: ProjectStatus.AVAILABLE,
        lastAccessed: new Date(),
      };

      expect(() => newStorage.addLinkedProject(linkedProject)).toThrow(
        "Workspace not initialized",
      );
    });
  });

  describe("removeLinkedProject", () => {
    beforeEach(() => {
      storage.initialize("/test/primary", "PrimaryProject");
      storage.addLinkedProject({
        path: "/test/linked",
        name: "LinkedProject",
        linkType: LinkType.WORKSPACE,
        status: ProjectStatus.AVAILABLE,
        lastAccessed: new Date(),
      });
    });

    it("should remove linked project from workspace", () => {
      storage.removeLinkedProject("/test/linked");

      const workspace = storage.load();
      expect(workspace?.linked_projects).toHaveLength(0);
    });

    it("should handle removing non-existent project", () => {
      storage.removeLinkedProject("/test/nonexistent");

      const workspace = storage.load();
      expect(workspace?.linked_projects).toHaveLength(1); // Original still there
    });
  });

  describe("getLinkedProjects", () => {
    it("should return empty array if workspace not initialized", () => {
      const projects = storage.getLinkedProjects();

      expect(projects).toEqual([]);
    });

    it("should return all linked projects", () => {
      storage.initialize("/test/primary", "PrimaryProject");
      storage.addLinkedProject({
        path: "/test/linked1",
        name: "Linked1",
        linkType: LinkType.WORKSPACE,
        status: ProjectStatus.AVAILABLE,
        lastAccessed: new Date(),
      });
      storage.addLinkedProject({
        path: "/test/linked2",
        name: "Linked2",
        linkType: LinkType.DEPENDENCY,
        status: ProjectStatus.AVAILABLE,
        lastAccessed: new Date(),
      });

      const projects = storage.getLinkedProjects();

      expect(projects).toHaveLength(2);
      expect(projects[0]?.name).toBe("Linked1");
      expect(projects[1]?.name).toBe("Linked2");
    });
  });

  describe("updateProjectStatus", () => {
    beforeEach(() => {
      storage.initialize("/test/primary", "PrimaryProject");
      storage.addLinkedProject({
        path: "/test/linked",
        name: "LinkedProject",
        linkType: LinkType.WORKSPACE,
        status: ProjectStatus.AVAILABLE,
        lastAccessed: new Date(),
      });
    });

    it("should update project status", () => {
      storage.updateProjectStatus("/test/linked", ProjectStatus.UNAVAILABLE);

      const workspace = storage.load();
      expect(workspace?.linked_projects[0]?.status).toBe(
        ProjectStatus.UNAVAILABLE,
      );
    });

    it("should handle updating non-existent project", () => {
      storage.updateProjectStatus(
        "/test/nonexistent",
        ProjectStatus.UNAVAILABLE,
      );

      const workspace = storage.load();
      expect(workspace?.linked_projects[0]?.status).toBe(
        ProjectStatus.AVAILABLE,
      ); // Unchanged
    });
  });

  describe("exists", () => {
    it("should return false if workspace does not exist", () => {
      expect(storage.exists()).toBe(false);
    });

    it("should return true if workspace exists", () => {
      storage.initialize("/test/project", "TestProject");

      expect(storage.exists()).toBe(true);
    });
  });

  describe("save", () => {
    it("should update last_updated timestamp", async () => {
      const workspace = storage.initialize("/test/project", "TestProject");
      const originalTimestamp = workspace.last_updated;

      // Wait a bit to ensure timestamp changes
      await new Promise((resolve) => setTimeout(resolve, 10));

      storage.save(workspace);

      const loaded = storage.load();
      expect(loaded?.last_updated).not.toBe(originalTimestamp);
    });
  });
});
