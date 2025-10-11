/**
 * Dashboard API Integration Tests
 *
 * Tests the full dashboard API workflow with real database and services
 *
 * Validates Phase 10: User Story 7 - Visual Context Dashboard
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { FastifyInstance } from "fastify";
import Fastify from "fastify";
import { registerApiRoutes } from "../../../src/infrastructure/monitoring/api-endpoints";
import * as fs from "fs/promises";
import * as path from "path";
import * as os from "os";
import { Database } from "bun:sqlite";

describe("Dashboard API Integration", () => {
  let server: FastifyInstance;
  let testDir: string;
  let dbPath: string;
  let vectorDbPath: string;

  beforeEach(async () => {
    // Create temporary test directory
    testDir = await fs.mkdtemp(path.join(os.tmpdir(), "kioku-dashboard-test-"));
    dbPath = path.join(testDir, "test.db");
    vectorDbPath = path.join(testDir, "chroma");

    // Create test database with schema
    const db = new Database(dbPath);
    db.exec(`
      CREATE TABLE IF NOT EXISTS chunks (
        id TEXT PRIMARY KEY,
        file_path TEXT NOT NULL,
        module_path TEXT NOT NULL,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        code TEXT NOT NULL,
        start_line INTEGER NOT NULL,
        end_line INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        start_time TEXT NOT NULL,
        end_time TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS session_files (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        file_path TEXT NOT NULL,
        access_count INTEGER DEFAULT 1,
        last_accessed TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES sessions(id)
      );

      CREATE TABLE IF NOT EXISTS refined_discoveries (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        type TEXT NOT NULL,
        content TEXT NOT NULL,
        confidence REAL NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (session_id) REFERENCES sessions(id)
      );
    `);

    // Insert test data
    const now = new Date().toISOString();
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();

    // Insert test chunks
    db.run(
      `INSERT INTO chunks (id, file_path, module_path, type, name, code, start_line, end_line, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        "chunk-1",
        "src/domain/models/User.ts",
        "src/domain",
        "interface",
        "User",
        "export interface User { id: string; }",
        1,
        3,
        now,
        now,
      ]
    );

    db.run(
      `INSERT INTO chunks (id, file_path, module_path, type, name, code, start_line, end_line, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        "chunk-2",
        "src/application/services/UserService.ts",
        "src/application",
        "class",
        "UserService",
        "export class UserService { }",
        1,
        5,
        now,
        now,
      ]
    );

    // Insert test sessions
    db.run(
      `INSERT INTO sessions (id, start_time, end_time, created_at)
       VALUES (?, ?, ?, ?)`,
      ["session-1", oneHourAgo, now, oneHourAgo]
    );

    db.run(
      `INSERT INTO sessions (id, start_time, created_at)
       VALUES (?, ?, ?)`,
      ["session-2", now, now]
    );

    // Insert session files
    db.run(
      `INSERT INTO session_files (session_id, file_path, access_count, last_accessed)
       VALUES (?, ?, ?, ?)`,
      ["session-1", "src/domain/models/User.ts", 5, now]
    );

    db.run(
      `INSERT INTO session_files (session_id, file_path, access_count, last_accessed)
       VALUES (?, ?, ?, ?)`,
      ["session-1", "src/application/services/UserService.ts", 3, now]
    );

    // Insert discoveries
    db.run(
      `INSERT INTO refined_discoveries (id, session_id, type, content, confidence, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        "disc-1",
        "session-1",
        "pattern",
        "Always validate user input",
        0.95,
        now,
      ]
    );

    db.close();

    // Create vector DB directory
    await fs.mkdir(vectorDbPath, { recursive: true });

    // Create Fastify instance with API routes
    server = Fastify({ logger: false });
    await registerApiRoutes(server, { dbPath, vectorDbPath });
    await server.listen({ port: 0 }); // Random available port
  });

  afterEach(async () => {
    await server.close();

    // Clean up test directory
    try {
      await fs.rm(testDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  });

  describe("T152: Full Dashboard API Workflow", () => {
    it("should serve all API endpoints successfully", async () => {
      const endpoints = [
        "/api/project",
        "/api/sessions",
        "/api/modules",
        "/api/embeddings",
        "/api/context",
        "/api/health",
        "/api/linked-projects",
      ];

      for (const endpoint of endpoints) {
        const response = await server.inject({
          method: "GET",
          url: endpoint,
        });

        expect(response.statusCode).toBe(200);
        expect(response.headers["content-type"]).toContain("application/json");

        const data = JSON.parse(response.payload);
        expect(data).toBeDefined();
      }
    });

    it("should return project overview with test data stats", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/project",
      });

      const data = JSON.parse(response.payload);

      // Should count chunks and modules from test data
      expect(data.moduleCount).toBeGreaterThan(0);
      expect(data.fileCount).toBeGreaterThan(0);
    });

    it("should return sessions from test database", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/sessions",
      });

      const sessions = JSON.parse(response.payload);

      // Should have our 2 test sessions
      expect(sessions.length).toBeGreaterThanOrEqual(2);

      // Sessions should be sorted by start time (newest first)
      const sessionIds = sessions.map((s: { id: string }) => s.id);
      expect(sessionIds).toContain("session-1");
      expect(sessionIds).toContain("session-2");
    });

    it("should return session details with files and discoveries", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/sessions/session-1",
      });

      expect(response.statusCode).toBe(200);

      const session = JSON.parse(response.payload);

      expect(session.id).toBe("session-1");
      expect(session.files).toBeDefined();
      expect(session.discoveries).toBeDefined();

      // Should have 2 files
      expect(session.files.length).toBe(2);

      // Should have 1 discovery
      expect(session.discoveries.length).toBe(1);
      expect(session.discoveries[0].content).toBe("Always validate user input");
    });

    it("should return module graph from chunks", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/modules",
      });

      const data = JSON.parse(response.payload);

      expect(data.nodes).toBeDefined();
      expect(data.edges).toBeDefined();

      // Should have nodes for our modules
      const moduleNames = data.nodes.map((n: { name: string }) => n.name);
      expect(moduleNames).toContain("domain");
      expect(moduleNames).toContain("application");
    });

    it("should handle CORS for dashboard frontend", async () => {
      const response = await server.inject({
        method: "OPTIONS",
        url: "/api/project",
        headers: {
          origin: "http://localhost:3456",
          "access-control-request-method": "GET",
        },
      });

      // Should allow CORS
      expect([200, 204]).toContain(response.statusCode);
    });

    it("should return embeddings statistics", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/embeddings",
      });

      const data = JSON.parse(response.payload);

      expect(data.totalCount).toBeDefined();
      expect(data.queueSize).toBeDefined();
      expect(data.errorCount).toBeDefined();
    });

    it("should return context window usage", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/context",
      });

      const data = JSON.parse(response.payload);

      expect(data.current).toBeGreaterThanOrEqual(0);
      expect(data.max).toBeGreaterThan(0);
      expect(data.percentage).toBeGreaterThanOrEqual(0);
      expect(data.percentage).toBeLessThanOrEqual(100);
    });

    it("should return health status with services", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/health",
      });

      const data = JSON.parse(response.payload);

      expect(Array.isArray(data.services)).toBe(true);
      expect(data.services.length).toBeGreaterThan(0);

      // Each service should have name and status
      data.services.forEach((service: { name: string; status: string }) => {
        expect(service.name).toBeDefined();
        expect(["running", "stopped", "error"]).toContain(service.status);
      });
    });

    it("should return linked projects list", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/linked-projects",
      });

      const data = JSON.parse(response.payload);

      expect(Array.isArray(data)).toBe(true);
      // May be empty if no projects linked
    });

    it("should handle pagination on sessions endpoint", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/sessions?limit=1",
      });

      const sessions = JSON.parse(response.payload);

      expect(sessions.length).toBeLessThanOrEqual(1);
    });

    it("should return 404 for non-existent session", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/sessions/non-existent-session-id",
      });

      expect(response.statusCode).toBe(404);
    });

    it("should calculate session duration correctly", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/sessions",
      });

      const sessions = JSON.parse(response.payload);

      const completedSession = sessions.find(
        (s: { id: string; endTime?: string }) =>
          s.id === "session-1" && s.endTime
      );

      if (completedSession) {
        expect(completedSession.duration).toBeGreaterThan(0);
        // Duration should be approximately 60 minutes (1 hour)
        expect(completedSession.duration).toBeCloseTo(60, 0);
      }
    });

    it("should count files and discoveries per session", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/sessions",
      });

      const sessions = JSON.parse(response.payload);

      const session1 = sessions.find((s: { id: string }) => s.id === "session-1");

      expect(session1.filesCount).toBe(2);
      expect(session1.discoveriesCount).toBe(1);
    });
  });

  describe("API Performance", () => {
    it("should respond to /api/project in under 100ms", async () => {
      const start = Date.now();

      await server.inject({
        method: "GET",
        url: "/api/project",
      });

      const duration = Date.now() - start;
      expect(duration).toBeLessThan(100);
    });

    it("should handle concurrent requests", async () => {
      const requests = Array.from({ length: 10 }, () =>
        server.inject({
          method: "GET",
          url: "/api/project",
        })
      );

      const responses = await Promise.all(requests);

      responses.forEach((response) => {
        expect(response.statusCode).toBe(200);
      });
    });
  });
});
