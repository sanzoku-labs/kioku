/**
 * Migration Tests: v1.0 → v2.0
 *
 * Tests database migration from v1.0 to v2.0 schema
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { Database } from "bun:sqlite";
import { migrateToV2 } from "@/infrastructure/storage/migrations/migrate-v2";
import { mkdtempSync, rmSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";

describe("migrateToV2", () => {
  let testDir: string;
  let testDbPath: string;

  beforeEach(() => {
    // Create temporary directory for test database
    testDir = mkdtempSync(join(tmpdir(), "migrate-v2-test-"));
    testDbPath = join(testDir, "test.db");
  });

  afterEach(() => {
    // Cleanup
    try {
      rmSync(testDir, { recursive: true, force: true });
    } catch (error) {
      console.error("Failed to cleanup test directory:", error);
    }
  });

  it("should create all v2.0 tables on fresh database", async () => {
    // Initialize fresh database with v1.0 schema (sessions table only)
    const db = new Database(testDbPath);
    db.exec(`
      CREATE TABLE sessions (
        id TEXT PRIMARY KEY,
        project_path TEXT NOT NULL,
        started_at TEXT NOT NULL,
        ended_at TEXT,
        message_count INTEGER DEFAULT 0,
        discoveries_count INTEGER DEFAULT 0,
        context_accessed TEXT
      );
    `);
    db.close();

    // Run migration
    const result = await migrateToV2(testDbPath);

    // Verify result
    expect(result.success).toBe(true);
    expect(result.version).toBe("2.0.0");
    expect(result.migrationsApplied).toHaveLength(5);
    expect(result.errors).toHaveLength(0);

    // Verify tables exist
    const db2 = new Database(testDbPath);
    const tables = db2
      .query(
        "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name",
      )
      .all() as { name: string }[];

    const tableNames = tables.map((t) => t.name);
    expect(tableNames).toContain("chunks");
    expect(tableNames).toContain("change_events");
    expect(tableNames).toContain("refined_discoveries");
    expect(tableNames).toContain("linked_projects");
    expect(tableNames).toContain("cross_references");
    expect(tableNames).toContain("sessions");
    expect(tableNames).toContain("metadata");

    db2.close();
  });

  it("should preserve existing sessions data during migration", async () => {
    // Create v1.0 database with sample data
    const db = new Database(testDbPath);
    db.exec(`
      CREATE TABLE sessions (
        id TEXT PRIMARY KEY,
        project_path TEXT NOT NULL,
        started_at TEXT NOT NULL,
        ended_at TEXT,
        message_count INTEGER DEFAULT 0,
        discoveries_count INTEGER DEFAULT 0,
        context_accessed TEXT
      );

      INSERT INTO sessions (id, project_path, started_at, ended_at, message_count, discoveries_count)
      VALUES ('session-1', '/test/project', '2025-01-01T00:00:00Z', '2025-01-01T01:00:00Z', 10, 5);
    `);
    db.close();

    // Run migration
    const result = await migrateToV2(testDbPath);
    expect(result.success).toBe(true);

    // Verify data preserved
    const db2 = new Database(testDbPath);
    const session = db2
      .query("SELECT * FROM sessions WHERE id = ?")
      .get("session-1") as Record<string, unknown>;

    expect(session).toBeDefined();
    expect(session.project_path).toBe("/test/project");
    expect(session.message_count).toBe(10);
    expect(session.discoveries_count).toBe(5);

    db2.close();
  });

  it("should add new columns to sessions table", async () => {
    // Create v1.0 database
    const db = new Database(testDbPath);
    db.exec(`
      CREATE TABLE sessions (
        id TEXT PRIMARY KEY,
        project_path TEXT NOT NULL,
        started_at TEXT NOT NULL
      );
    `);
    db.close();

    // Run migration
    await migrateToV2(testDbPath);

    // Verify new columns exist
    const db2 = new Database(testDbPath);
    const columns = db2
      .query("PRAGMA table_info(sessions)")
      .all() as { name: string }[];

    const columnNames = columns.map((c) => c.name);
    expect(columnNames).toContain("git_tools_used");
    expect(columnNames).toContain("git_commits_queried");
    expect(columnNames).toContain("ai_discoveries_count");
    expect(columnNames).toContain("files_watched_changed");

    db2.close();
  });

  it("should set schema_version to 2.0.0 in metadata table", async () => {
    // Create v1.0 database
    const db = new Database(testDbPath);
    db.exec(`
      CREATE TABLE sessions (
        id TEXT PRIMARY KEY,
        project_path TEXT NOT NULL,
        started_at TEXT NOT NULL
      );
    `);
    db.close();

    // Run migration
    await migrateToV2(testDbPath);

    // Verify schema version
    const db2 = new Database(testDbPath);
    const version = db2
      .query("SELECT value FROM metadata WHERE key = ?")
      .get("schema_version") as { value: string };

    expect(version.value).toBe("2.0.0");

    db2.close();
  });

  it("should skip migration if already at v2.0.0", async () => {
    // Create v2.0 database
    const db = new Database(testDbPath);
    db.exec(`
      CREATE TABLE metadata (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      INSERT INTO metadata (key, value) VALUES ('schema_version', '2.0.0');
    `);
    db.close();

    // Run migration
    const result = await migrateToV2(testDbPath);

    expect(result.success).toBe(true);
    expect(result.migrationsApplied).toHaveLength(0);
  });

  it("should rollback on migration failure", async () => {
    // Create invalid database (will cause migration to fail)
    const db = new Database(testDbPath);
    db.exec(`
      CREATE TABLE sessions (
        id TEXT PRIMARY KEY
      );
      -- Create a conflicting table to cause migration failure
      CREATE TABLE chunks (
        id INTEGER PRIMARY KEY,
        invalid_schema TEXT
      );
    `);
    db.close();

    // Run migration (should fail)
    const result = await migrateToV2(testDbPath);

    expect(result.success).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);

    // Verify rollback - chunks table should still have invalid schema
    const db2 = new Database(testDbPath);
    const columns = db2
      .query("PRAGMA table_info(chunks)")
      .all() as { name: string }[];

    const columnNames = columns.map((c) => c.name);
    expect(columnNames).toContain("invalid_schema");
    expect(columnNames).not.toContain("file_path");

    db2.close();
  });

  it("should apply migrations in correct order", async () => {
    // Create v1.0 database
    const db = new Database(testDbPath);
    db.exec(`
      CREATE TABLE sessions (
        id TEXT PRIMARY KEY,
        project_path TEXT NOT NULL,
        started_at TEXT NOT NULL
      );
    `);
    db.close();

    // Run migration
    const result = await migrateToV2(testDbPath);

    expect(result.success).toBe(true);
    expect(result.migrationsApplied).toEqual([
      "001-create-chunks-table.sql",
      "002-create-change-events-table.sql",
      "003-create-refined-discoveries-table.sql",
      "004-create-linked-projects-table.sql",
      "005-extend-sessions-table.sql",
    ]);
  });
});
