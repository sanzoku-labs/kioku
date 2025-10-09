import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { SQLiteAdapter } from "@infrastructure/storage/sqlite-adapter";
import type { Session } from "@domain/models/Session";
import type { Discovery } from "@domain/models/Discovery";
import type { ContextItem } from "@domain/models/ContextItem";
import { mkdtempSync, rmSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";

describe("SQLiteAdapter", () => {
  let adapter: SQLiteAdapter;
  let tempDir: string;
  let dbPath: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "context-tool-test-"));
    dbPath = join(tempDir, "test.db");
    adapter = new SQLiteAdapter(dbPath);
  });

  afterEach(() => {
    adapter.close();
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe("saveSession", () => {
    it("should save session to database", () => {
      const session: Session = {
        id: "session-123",
        projectId: "project-1",
        startedAt: new Date(),
        status: "active",
        filesAccessed: [],
        topics: ["auth", "testing"],
        metadata: {
          toolCallsCount: 5,
          discoveryCount: 0,
        },
      };

      adapter.saveSession(session);
      const retrieved = adapter.getSession("session-123");

      expect(retrieved).toBeDefined();
      expect(retrieved?.id).toBe("session-123");
      expect(retrieved?.projectId).toBe("project-1");
      expect(retrieved?.status).toBe("active");
      expect(retrieved?.topics).toEqual(["auth", "testing"]);
    });

    it("should update existing session", () => {
      const session: Session = {
        id: "session-123",
        projectId: "project-1",
        startedAt: new Date(),
        status: "active",
        filesAccessed: [],
        topics: [],
        metadata: {
          toolCallsCount: 0,
          discoveryCount: 0,
        },
      };

      adapter.saveSession(session);

      // Update session
      session.status = "completed";
      session.endedAt = new Date();
      adapter.saveSession(session);

      const retrieved = adapter.getSession("session-123");
      expect(retrieved?.status).toBe("completed");
      expect(retrieved?.endedAt).toBeDefined();
    });
  });

  describe("getSession", () => {
    it("should return undefined for non-existent session", () => {
      const retrieved = adapter.getSession("non-existent");
      expect(retrieved).toBeUndefined();
    });
  });

  describe("getActiveSession", () => {
    it("should return active session for project", () => {
      const session: Session = {
        id: "session-123",
        projectId: "project-1",
        startedAt: new Date(),
        status: "active",
        filesAccessed: [],
        topics: [],
        metadata: {
          toolCallsCount: 0,
          discoveryCount: 0,
        },
      };

      adapter.saveSession(session);
      const retrieved = adapter.getActiveSession("project-1");

      expect(retrieved).toBeDefined();
      expect(retrieved?.id).toBe("session-123");
      expect(retrieved?.status).toBe("active");
    });

    it("should return undefined when no active session", () => {
      const retrieved = adapter.getActiveSession("project-1");
      expect(retrieved).toBeUndefined();
    });
  });

  describe("saveDiscovery", () => {
    it("should save discovery with session FK", () => {
      // First create a session
      const session: Session = {
        id: "session-123",
        projectId: "project-1",
        startedAt: new Date(),
        status: "active",
        filesAccessed: [],
        topics: [],
        metadata: {
          toolCallsCount: 0,
          discoveryCount: 0,
        },
      };
      adapter.saveSession(session);

      // Then create discovery
      const discovery: Discovery = {
        id: "discovery-1",
        sessionId: "session-123",
        type: "pattern",
        content: "Use JWT tokens in httpOnly cookies",
        context: {
          extractedFrom: "session conversation",
          confidence: 1.0,
        },
        createdAt: new Date(),
      };

      adapter.saveDiscovery(discovery);
      const discoveries = adapter.getDiscoveriesBySession("session-123");

      expect(discoveries).toHaveLength(1);
      expect(discoveries[0]?.id).toBe("discovery-1");
      expect(discoveries[0]?.type).toBe("pattern");
      expect(discoveries[0]?.content).toBe(
        "Use JWT tokens in httpOnly cookies",
      );
    });

    it("should reject discovery with invalid session ID", () => {
      const discovery: Discovery = {
        id: "discovery-1",
        sessionId: "non-existent",
        type: "pattern",
        content: "Some pattern",
        context: {
          extractedFrom: "test",
          confidence: 1.0,
        },
        createdAt: new Date(),
      };

      expect(() => adapter.saveDiscovery(discovery)).toThrow();
    });
  });

  describe("saveContextItem", () => {
    it("should save context item", () => {
      const item: ContextItem = {
        id: "item-1",
        type: "file",
        content: "file content here",
        metadata: {
          source: "src/auth/AuthService.ts",
        },
        scoring: {
          score: 0.85,
          recencyFactor: 0.9,
          accessFactor: 0.8,
          lastAccessedAt: new Date(),
          accessCount: 5,
        },
        tokens: 100,
        status: "active",
      };

      adapter.saveContextItem(item);
      const items = adapter.getContextItemsByStatus("active");

      expect(items).toHaveLength(1);
      expect(items[0]?.id).toBe("item-1");
      expect(items[0]?.scoring.score).toBe(0.85);
    });
  });

  describe("getContextItemsByStatus", () => {
    it("should return items sorted by score descending", () => {
      const item1: ContextItem = {
        id: "item-1",
        type: "file",
        content: "content 1",
        metadata: { source: "file1.ts" },
        scoring: {
          score: 0.5,
          recencyFactor: 0.5,
          accessFactor: 0.5,
          lastAccessedAt: new Date(),
          accessCount: 1,
        },
        tokens: 100,
        status: "active",
      };

      const item2: ContextItem = {
        id: "item-2",
        type: "file",
        content: "content 2",
        metadata: { source: "file2.ts" },
        scoring: {
          score: 0.9,
          recencyFactor: 0.9,
          accessFactor: 0.9,
          lastAccessedAt: new Date(),
          accessCount: 10,
        },
        tokens: 100,
        status: "active",
      };

      adapter.saveContextItem(item1);
      adapter.saveContextItem(item2);

      const items = adapter.getContextItemsByStatus("active");
      expect(items).toHaveLength(2);
      expect(items[0]?.id).toBe("item-2"); // Higher score first
      expect(items[1]?.id).toBe("item-1");
    });
  });
});
