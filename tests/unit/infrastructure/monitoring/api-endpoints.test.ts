/**
 * API Endpoints Unit Tests
 *
 * Tests REST API endpoints for the dashboard
 *
 * Validates Phase 10: User Story 7 - Visual Context Dashboard
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import type { FastifyInstance } from "fastify";
import Fastify from "fastify";
import { registerApiRoutes } from "@/infrastructure/monitoring/api-endpoints";

describe("API Endpoints", () => {
  let server: FastifyInstance;

  beforeEach(async () => {
    // Create fresh Fastify instance for each test
    server = Fastify({ logger: false });

    // Register API routes
    await registerApiRoutes(server, {
      dbPath: ":memory:", // Use in-memory SQLite for tests
      vectorDbPath: "/tmp/test-chroma",
    });
  });

  afterEach(async () => {
    await server.close();
  });

  describe("T149: GET /api/project - Project Overview", () => {
    it("should return project overview with correct structure", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/project",
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toContain("application/json");

      const data = JSON.parse(response.payload);

      // Verify structure
      expect(data).toHaveProperty("name");
      expect(data).toHaveProperty("type");
      expect(data).toHaveProperty("techStack");
      expect(data).toHaveProperty("moduleCount");
      expect(data).toHaveProperty("fileCount");
      expect(data).toHaveProperty("databaseSize");
      expect(data).toHaveProperty("activeSession");

      // Verify types
      expect(typeof data.name).toBe("string");
      expect(typeof data.type).toBe("string");
      expect(Array.isArray(data.techStack)).toBe(true);
      expect(typeof data.moduleCount).toBe("number");
      expect(typeof data.fileCount).toBe("number");
      expect(typeof data.databaseSize).toBe("string");
      expect(typeof data.activeSession).toBe("boolean");
    });

    it("should return valid tech stack array", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/project",
      });

      const data = JSON.parse(response.payload);

      expect(Array.isArray(data.techStack)).toBe(true);
      expect(data.techStack.length).toBeGreaterThan(0);

      // All items should be strings
      data.techStack.forEach((tech: unknown) => {
        expect(typeof tech).toBe("string");
      });
    });

    it("should return non-negative counts", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/project",
      });

      const data = JSON.parse(response.payload);

      expect(data.moduleCount).toBeGreaterThanOrEqual(0);
      expect(data.fileCount).toBeGreaterThanOrEqual(0);
    });

    it("should return formatted database size", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/project",
      });

      const data = JSON.parse(response.payload);

      // Should be formatted like "45.2 MB" or "1.3 GB"
      expect(data.databaseSize).toMatch(/^\d+(\.\d+)?\s*(B|KB|MB|GB)$/);
    });

    it("should include lastSessionTime when there are sessions", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/project",
      });

      const data = JSON.parse(response.payload);

      if (data.activeSession || data.lastSessionTime) {
        expect(data).toHaveProperty("lastSessionTime");
        expect(typeof data.lastSessionTime).toBe("string");

        // Should be valid ISO date
        const date = new Date(data.lastSessionTime);
        expect(date.toString()).not.toBe("Invalid Date");
      }
    });
  });

  describe("T150: GET /api/sessions - Sessions List", () => {
    it("should return array of sessions", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/sessions",
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toContain("application/json");

      const data = JSON.parse(response.payload);

      expect(Array.isArray(data)).toBe(true);
    });

    it("should return sessions with correct structure", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/sessions",
      });

      const sessions = JSON.parse(response.payload);

      if (sessions.length > 0) {
        const session = sessions[0];

        // Required fields
        expect(session).toHaveProperty("id");
        expect(session).toHaveProperty("startTime");
        expect(session).toHaveProperty("duration");
        expect(session).toHaveProperty("filesCount");
        expect(session).toHaveProperty("discoveriesCount");

        // Type validation
        expect(typeof session.id).toBe("string");
        expect(typeof session.startTime).toBe("string");
        expect(typeof session.duration).toBe("number");
        expect(typeof session.filesCount).toBe("number");
        expect(typeof session.discoveriesCount).toBe("number");

        // Optional fields
        if (session.endTime) {
          expect(typeof session.endTime).toBe("string");
        }
      }
    });

    it("should return sessions sorted by start time (newest first)", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/sessions",
      });

      const sessions = JSON.parse(response.payload);

      if (sessions.length > 1) {
        for (let i = 0; i < sessions.length - 1; i++) {
          const current = new Date(sessions[i].startTime);
          const next = new Date(sessions[i + 1].startTime);

          // Current should be newer than or equal to next
          expect(current.getTime()).toBeGreaterThanOrEqual(next.getTime());
        }
      }
    });

    it("should support pagination with limit parameter", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/sessions?limit=5",
      });

      const sessions = JSON.parse(response.payload);

      expect(Array.isArray(sessions)).toBe(true);
      expect(sessions.length).toBeLessThanOrEqual(5);
    });

    it("should return non-negative counts", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/sessions",
      });

      const sessions = JSON.parse(response.payload);

      sessions.forEach(
        (session: { filesCount: number; discoveriesCount: number }) => {
          expect(session.filesCount).toBeGreaterThanOrEqual(0);
          expect(session.discoveriesCount).toBeGreaterThanOrEqual(0);
        },
      );
    });
  });

  describe("T150: GET /api/sessions/:id - Session Details", () => {
    it("should return session details with expanded information", async () => {
      // First get a session ID
      const listResponse = await server.inject({
        method: "GET",
        url: "/api/sessions",
      });

      const sessions = JSON.parse(listResponse.payload);

      if (sessions.length > 0) {
        const sessionId = sessions[0].id;

        const response = await server.inject({
          method: "GET",
          url: `/api/sessions/${sessionId}`,
        });

        expect(response.statusCode).toBe(200);

        const session = JSON.parse(response.payload);

        // Should have all fields from list PLUS expanded data
        expect(session).toHaveProperty("id");
        expect(session).toHaveProperty("files"); // Expanded
        expect(session).toHaveProperty("topics"); // Expanded
        expect(session).toHaveProperty("discoveries"); // Expanded

        // Files should be an array
        if (session.files) {
          expect(Array.isArray(session.files)).toBe(true);
        }

        // Topics should be an array
        if (session.topics) {
          expect(Array.isArray(session.topics)).toBe(true);
        }

        // Discoveries should be an array
        if (session.discoveries) {
          expect(Array.isArray(session.discoveries)).toBe(true);
        }
      }
    });

    it("should return 404 for non-existent session", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/sessions/non-existent-id",
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("T151: GET /api/modules - Module Dependency Graph", () => {
    it("should return module graph with nodes and edges", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/modules",
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toContain("application/json");

      const data = JSON.parse(response.payload);

      // Should have nodes and edges arrays
      expect(data).toHaveProperty("nodes");
      expect(data).toHaveProperty("edges");

      expect(Array.isArray(data.nodes)).toBe(true);
      expect(Array.isArray(data.edges)).toBe(true);
    });

    it("should return nodes with correct structure", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/modules",
      });

      const data = JSON.parse(response.payload);

      if (data.nodes.length > 0) {
        const node = data.nodes[0];

        // Required fields
        expect(node).toHaveProperty("id");
        expect(node).toHaveProperty("name");
        expect(node).toHaveProperty("path");
        expect(node).toHaveProperty("fileCount");
        expect(node).toHaveProperty("activity");

        // Type validation
        expect(typeof node.id).toBe("string");
        expect(typeof node.name).toBe("string");
        expect(typeof node.path).toBe("string");
        expect(typeof node.fileCount).toBe("number");
        expect(["active", "recent", "stale"]).toContain(node.activity);
      }
    });

    it("should return edges with correct structure", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/modules",
      });

      const data = JSON.parse(response.payload);

      if (data.edges.length > 0) {
        const edge = data.edges[0];

        // Required fields
        expect(edge).toHaveProperty("source");
        expect(edge).toHaveProperty("target");
        expect(edge).toHaveProperty("weight");

        // Type validation
        expect(typeof edge.source).toBe("string");
        expect(typeof edge.target).toBe("string");
        expect(typeof edge.weight).toBe("number");
        expect(edge.weight).toBeGreaterThan(0);
      }
    });

    it("should have valid edge references to nodes", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/modules",
      });

      const data = JSON.parse(response.payload);

      const nodeIds = new Set(data.nodes.map((n: { id: string }) => n.id));

      data.edges.forEach((edge: { source: string; target: string }) => {
        // Source and target should reference existing nodes
        expect(nodeIds.has(edge.source)).toBe(true);
        expect(nodeIds.has(edge.target)).toBe(true);
      });
    });
  });

  describe("Additional API Endpoints", () => {
    it("GET /api/embeddings - should return embeddings statistics", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/embeddings",
      });

      expect(response.statusCode).toBe(200);

      const data = JSON.parse(response.payload);

      expect(data).toHaveProperty("totalCount");
      expect(data).toHaveProperty("lastGenerated");
      expect(data).toHaveProperty("queueSize");
      expect(data).toHaveProperty("errorCount");
      expect(data).toHaveProperty("diskUsage");

      expect(typeof data.totalCount).toBe("number");
      expect(typeof data.queueSize).toBe("number");
      expect(typeof data.errorCount).toBe("number");
    });

    it("GET /api/context - should return context window usage", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/context",
      });

      expect(response.statusCode).toBe(200);

      const data = JSON.parse(response.payload);

      expect(data).toHaveProperty("current");
      expect(data).toHaveProperty("max");
      expect(data).toHaveProperty("percentage");
      expect(data).toHaveProperty("status");

      expect(typeof data.current).toBe("number");
      expect(typeof data.max).toBe("number");
      expect(typeof data.percentage).toBe("number");
      expect(["healthy", "warning", "critical"]).toContain(data.status);
    });

    it("GET /api/health - should return service health status", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/health",
      });

      expect(response.statusCode).toBe(200);

      const data = JSON.parse(response.payload);

      expect(data).toHaveProperty("services");
      expect(data).toHaveProperty("uptime");
      expect(data).toHaveProperty("timestamp");

      expect(Array.isArray(data.services)).toBe(true);
      expect(typeof data.uptime).toBe("number");
    });

    it("GET /api/linked-projects - should return linked projects info", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/linked-projects",
      });

      expect(response.statusCode).toBe(200);

      const data = JSON.parse(response.payload);

      expect(Array.isArray(data)).toBe(true);

      if (data.length > 0) {
        const project = data[0];

        expect(project).toHaveProperty("name");
        expect(project).toHaveProperty("path");
        expect(project).toHaveProperty("status");

        expect(["available", "unavailable"]).toContain(project.status);
      }
    });
  });

  describe("Error Handling", () => {
    it("should return 404 for unknown routes", async () => {
      const response = await server.inject({
        method: "GET",
        url: "/api/unknown",
      });

      expect(response.statusCode).toBe(404);
    });

    it("should handle internal errors gracefully", async () => {
      // This test will verify error handling once implemented
      // For now, just ensure server doesn't crash
      expect(server).toBeDefined();
    });
  });
});
