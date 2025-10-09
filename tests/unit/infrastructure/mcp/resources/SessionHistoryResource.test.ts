import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { SessionHistoryResource } from "@/infrastructure/mcp/resources/SessionHistoryResource";
import { SQLiteAdapter } from "@/infrastructure/storage/sqlite-adapter";
import { mkdtempSync, rmSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import type { Session } from "@/domain/models/Session";
import { randomUUID } from "crypto";

describe("SessionHistoryResource", () => {
  let testDir: string;
  let dbPath: string;
  let sqliteAdapter: SQLiteAdapter;
  let resource: SessionHistoryResource;

  beforeEach(() => {
    testDir = mkdtempSync(join(tmpdir(), "session-history-test-"));
    dbPath = join(testDir, "test.db");
    sqliteAdapter = new SQLiteAdapter(dbPath);
    resource = new SessionHistoryResource(sqliteAdapter);
  });

  afterEach(() => {
    sqliteAdapter.close();
    rmSync(testDir, { recursive: true, force: true });
  });

  describe("getUri", () => {
    it("should return session history URI", () => {
      const uri = resource.getUri();
      expect(uri).toBe("context://sessions/history");
    });
  });

  describe("getName", () => {
    it("should return resource name", () => {
      const name = resource.getName();
      expect(name).toBe("Session History");
    });
  });

  describe("getDescription", () => {
    it("should return resource description", () => {
      const description = resource.getDescription();
      expect(description).toContain("Recent coding sessions");
    });
  });

  describe("getMimeType", () => {
    it("should return text/markdown mime type", () => {
      const mimeType = resource.getMimeType();
      expect(mimeType).toBe("text/markdown");
    });
  });

  describe("read", () => {
    it("should return message when no sessions exist", async () => {
      const content = await resource.read();

      expect(content).toContain("Session History");
      expect(content).toContain("No sessions found");
    });

    it("should list sessions with metadata", async () => {
      // Create test sessions using saveSession
      const session1: Session = {
        id: randomUUID(),
        projectId: "test-project",
        startedAt: new Date("2025-10-09T10:00:00Z"),
        endedAt: new Date("2025-10-09T10:30:00Z"),
        status: "completed",
        filesAccessed: [],
        topics: ["auth", "testing"],
        metadata: {
          toolCallsCount: 5,
          discoveryCount: 2,
          duration: 1800000, // 30 minutes in ms
        },
      };

      sqliteAdapter.saveSession(session1);

      const content = await resource.read();

      expect(content).toContain("Session History");
      expect(content).toContain("test-project");
      expect(content).toContain(session1.id);
      expect(content).toContain("completed");
    });

    it("should show session duration", async () => {
      const session: Session = {
        id: randomUUID(),
        projectId: "test-project",
        startedAt: new Date("2025-10-09T10:00:00Z"),
        endedAt: new Date("2025-10-09T10:45:00Z"),
        status: "completed",
        filesAccessed: [],
        topics: [],
        metadata: {
          toolCallsCount: 0,
          discoveryCount: 0,
          duration: 2700000, // 45 minutes
        },
      };

      sqliteAdapter.saveSession(session);

      const content = await resource.read();

      expect(content).toContain("45 minutes");
    });

    it("should show multiple sessions sorted by most recent first", async () => {
      const session1: Session = {
        id: randomUUID(),
        projectId: "test-project",
        startedAt: new Date("2025-10-07T10:00:00Z"),
        endedAt: new Date("2025-10-07T11:00:00Z"),
        status: "completed",
        filesAccessed: [],
        topics: [],
        metadata: {
          toolCallsCount: 0,
          discoveryCount: 0,
        },
      };

      const session2: Session = {
        id: randomUUID(),
        projectId: "test-project",
        startedAt: new Date("2025-10-08T10:00:00Z"),
        endedAt: new Date("2025-10-08T11:00:00Z"),
        status: "completed",
        filesAccessed: [],
        topics: [],
        metadata: {
          toolCallsCount: 0,
          discoveryCount: 0,
        },
      };

      const session3: Session = {
        id: randomUUID(),
        projectId: "test-project",
        startedAt: new Date("2025-10-09T10:00:00Z"),
        status: "active",
        filesAccessed: [],
        topics: [],
        metadata: {
          toolCallsCount: 0,
          discoveryCount: 0,
        },
      };

      sqliteAdapter.saveSession(session1);
      sqliteAdapter.saveSession(session2);
      sqliteAdapter.saveSession(session3);

      const content = await resource.read();

      // Most recent (session3) should appear before older sessions
      const session3Index = content.indexOf(session3.id);
      const session2Index = content.indexOf(session2.id);
      const session1Index = content.indexOf(session1.id);

      expect(session3Index).toBeGreaterThan(0);
      expect(session2Index).toBeGreaterThan(0);
      expect(session1Index).toBeGreaterThan(0);
      expect(session3Index).toBeLessThan(session2Index);
      expect(session2Index).toBeLessThan(session1Index);
    });

    it("should include discovery count from metadata", async () => {
      const session: Session = {
        id: randomUUID(),
        projectId: "test-project",
        startedAt: new Date("2025-10-09T10:00:00Z"),
        endedAt: new Date("2025-10-09T10:30:00Z"),
        status: "completed",
        filesAccessed: [],
        topics: [],
        metadata: {
          toolCallsCount: 10,
          discoveryCount: 3,
        },
      };

      sqliteAdapter.saveSession(session);

      const content = await resource.read();

      expect(content).toContain("3 discoveries");
    });

    it("should format dates in readable format", async () => {
      const session: Session = {
        id: randomUUID(),
        projectId: "test-project",
        startedAt: new Date("2025-10-09T14:30:00Z"),
        status: "active",
        filesAccessed: [],
        topics: [],
        metadata: {
          toolCallsCount: 0,
          discoveryCount: 0,
        },
      };

      sqliteAdapter.saveSession(session);

      const content = await resource.read();

      expect(content).toContain("2025-10-09");
    });

    it("should show topics when available", async () => {
      const session: Session = {
        id: randomUUID(),
        projectId: "test-project",
        startedAt: new Date("2025-10-09T10:00:00Z"),
        status: "active",
        filesAccessed: [],
        topics: ["authentication", "database"],
        metadata: {
          toolCallsCount: 0,
          discoveryCount: 0,
        },
      };

      sqliteAdapter.saveSession(session);

      const content = await resource.read();

      expect(content).toContain("authentication");
      expect(content).toContain("database");
    });

    it("should handle sessions with no topics", async () => {
      const session: Session = {
        id: randomUUID(),
        projectId: "test-project",
        startedAt: new Date("2025-10-09T10:00:00Z"),
        status: "active",
        filesAccessed: [],
        topics: [],
        metadata: {
          toolCallsCount: 0,
          discoveryCount: 0,
        },
      };

      sqliteAdapter.saveSession(session);

      const content = await resource.read();

      expect(content).toContain("Session History");
      expect(content).toContain(session.id);
    });

    it("should handle active sessions without endedAt", async () => {
      const session: Session = {
        id: randomUUID(),
        projectId: "test-project",
        startedAt: new Date("2025-10-09T10:00:00Z"),
        status: "active",
        filesAccessed: [],
        topics: [],
        metadata: {
          toolCallsCount: 5,
          discoveryCount: 0,
        },
      };

      sqliteAdapter.saveSession(session);

      const content = await resource.read();

      expect(content).toContain("active");
      expect(content).toContain("in progress");
    });
  });
});
