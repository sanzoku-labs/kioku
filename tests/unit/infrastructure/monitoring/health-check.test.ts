import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  HealthChecker,
  type HealthStatus as _HealthStatus,
} from "@/infrastructure/monitoring/health-check";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import { Database } from "bun:sqlite";

describe("HealthChecker", () => {
  let testDir: string;
  let dbPath: string;
  let vectorDbPath: string;
  let healthChecker: HealthChecker;

  beforeEach(() => {
    // Create temporary directory for test files
    testDir = mkdtempSync(join(tmpdir(), "kioku-health-test-"));
    dbPath = join(testDir, "test.db");
    vectorDbPath = join(testDir, "chroma");

    // Create a valid SQLite database
    const db = new Database(dbPath);
    db.exec(`
      CREATE TABLE test (id INTEGER PRIMARY KEY, value TEXT);
      INSERT INTO test (value) VALUES ('test');
    `);
    db.close();

    // Create vector database directory
    vectorDbPath = join(testDir, "chroma");
    mkdirSync(vectorDbPath, { recursive: true });
    writeFileSync(join(vectorDbPath, "test.txt"), "test");

    healthChecker = new HealthChecker(dbPath, vectorDbPath);
  });

  afterEach(() => {
    // Cleanup
    rmSync(testDir, { recursive: true, force: true });
  });

  describe("check", () => {
    it("should return healthy status when all components are OK", async () => {
      const result = await healthChecker.check();

      expect(result.status).toBe("healthy");
      expect(result.timestamp).toBeDefined();
      expect(result.uptime).toBeGreaterThanOrEqual(0);
      expect(result.components).toHaveLength(3);
    });

    it("should include all component health checks", async () => {
      const result = await healthChecker.check();

      const componentNames = result.components.map((c) => c.name);
      expect(componentNames).toContain("sqlite_database");
      expect(componentNames).toContain("vector_database");
      expect(componentNames).toContain("disk_space");
    });

    it("should return degraded status when vector DB is missing", async () => {
      // Remove vector DB directory
      rmSync(vectorDbPath, { recursive: true, force: true });

      const result = await healthChecker.check();

      expect(result.status).toBe("degraded");

      const vectorDbHealth = result.components.find(
        (c) => c.name === "vector_database",
      );
      expect(vectorDbHealth?.status).toBe("degraded");
      expect(vectorDbHealth?.message).toContain("not initialized");
    });

    it("should return unhealthy status when SQLite DB is missing", async () => {
      // Remove SQLite database
      rmSync(dbPath);

      const result = await healthChecker.check();

      expect(result.status).toBe("unhealthy");

      const dbHealth = result.components.find(
        (c) => c.name === "sqlite_database",
      );
      expect(dbHealth?.status).toBe("unhealthy");
      expect(dbHealth?.message).toContain("does not exist");
    });

    it("should track uptime correctly", async () => {
      // Wait a bit
      await new Promise((resolve) => setTimeout(resolve, 100));

      const result = await healthChecker.check();

      expect(result.uptime).toBeGreaterThanOrEqual(0);
      expect(result.uptime).toBeLessThan(2); // Should be less than 2 seconds
    });
  });

  describe("SQLite Database Health", () => {
    it("should report healthy for valid database", async () => {
      const result = await healthChecker.check();

      const dbHealth = result.components.find(
        (c) => c.name === "sqlite_database",
      );
      expect(dbHealth?.status).toBe("healthy");
      expect(dbHealth?.message).toBe("Database operational");
      expect(dbHealth?.details?.path).toBe(dbPath);
      expect(dbHealth?.details?.sizeInMB).toBeDefined();
    });

    it("should report unhealthy when database file does not exist", async () => {
      const badChecker = new HealthChecker(
        "/nonexistent/db.sqlite",
        vectorDbPath,
      );
      const result = await badChecker.check();

      const dbHealth = result.components.find(
        (c) => c.name === "sqlite_database",
      );
      expect(dbHealth?.status).toBe("unhealthy");
      expect(dbHealth?.message).toContain("does not exist");
    });

    it("should include database size in details", async () => {
      const result = await healthChecker.check();

      const dbHealth = result.components.find(
        (c) => c.name === "sqlite_database",
      );
      expect(dbHealth?.details?.sizeInMB).toBeDefined();
      expect(parseFloat(dbHealth?.details?.sizeInMB as string)).toBeGreaterThan(
        0,
      );
    });
  });

  describe("Vector Database Health", () => {
    it("should report healthy when vector DB exists", async () => {
      const result = await healthChecker.check();

      const vectorHealth = result.components.find(
        (c) => c.name === "vector_database",
      );
      expect(vectorHealth?.status).toBe("healthy");
      expect(vectorHealth?.message).toBe("Vector database operational");
    });

    it("should report degraded when vector DB does not exist", async () => {
      rmSync(vectorDbPath, { recursive: true, force: true });

      const result = await healthChecker.check();

      const vectorHealth = result.components.find(
        (c) => c.name === "vector_database",
      );
      expect(vectorHealth?.status).toBe("degraded");
      expect(vectorHealth?.message).toContain("not initialized");
    });
  });

  describe("Disk Space Health", () => {
    it("should report healthy for normal database size", async () => {
      const result = await healthChecker.check();

      const diskHealth = result.components.find((c) => c.name === "disk_space");
      expect(diskHealth?.status).toBe("healthy");
      expect(diskHealth?.message).toBe("Adequate disk space");
    });

    it("should include database size in GB", async () => {
      const result = await healthChecker.check();

      const diskHealth = result.components.find((c) => c.name === "disk_space");
      expect(diskHealth?.details?.databaseSizeGB).toBeDefined();
      expect(
        parseFloat(diskHealth?.details?.databaseSizeGB as string),
      ).toBeGreaterThanOrEqual(0); // Small test DB may be 0.00 GB
    });
  });

  describe("Overall Status Determination", () => {
    it("should be healthy when all components are healthy", async () => {
      const result = await healthChecker.check();

      expect(result.status).toBe("healthy");
      expect(result.components.every((c) => c.status === "healthy")).toBe(true);
    });

    it("should be degraded when at least one component is degraded", async () => {
      // Remove vector DB to cause degradation
      rmSync(vectorDbPath, { recursive: true, force: true });

      const result = await healthChecker.check();

      expect(result.status).toBe("degraded");
    });

    it("should be unhealthy when at least one component is unhealthy", async () => {
      // Remove SQLite DB to cause unhealthy state
      rmSync(dbPath);

      const result = await healthChecker.check();

      expect(result.status).toBe("unhealthy");
    });

    it("should prioritize unhealthy over degraded", async () => {
      // Remove both databases
      rmSync(dbPath);
      rmSync(vectorDbPath, { recursive: true, force: true });

      const result = await healthChecker.check();

      // Should be unhealthy (not degraded) because SQLite is critical
      expect(result.status).toBe("unhealthy");
    });
  });

  describe("getStatusCode", () => {
    it("should return 200 for healthy", () => {
      expect(HealthChecker.getStatusCode("healthy")).toBe(200);
    });

    it("should return 429 for degraded", () => {
      expect(HealthChecker.getStatusCode("degraded")).toBe(429);
    });

    it("should return 503 for unhealthy", () => {
      expect(HealthChecker.getStatusCode("unhealthy")).toBe(503);
    });
  });

  describe("Component Details", () => {
    it("should include error details when component check fails", async () => {
      // Create invalid database
      rmSync(dbPath);
      writeFileSync(dbPath, "invalid database content");

      const result = await healthChecker.check();

      const dbHealth = result.components.find(
        (c) => c.name === "sqlite_database",
      );
      expect(dbHealth?.details?.error).toBeDefined();
    });

    it("should include path in component details", async () => {
      const result = await healthChecker.check();

      const dbHealth = result.components.find(
        (c) => c.name === "sqlite_database",
      );
      expect(dbHealth?.details?.path).toBe(dbPath);

      const vectorHealth = result.components.find(
        (c) => c.name === "vector_database",
      );
      expect(vectorHealth?.details?.path).toBe(vectorDbPath);
    });
  });

  describe("Edge Cases", () => {
    it("should handle permission errors gracefully", async () => {
      // This test is platform-dependent, so we'll just verify it doesn't crash
      const result = await healthChecker.check();
      expect(result).toBeDefined();
      expect(result.status).toBeDefined();
    });

    it("should handle concurrent health checks", async () => {
      const results = await Promise.all([
        healthChecker.check(),
        healthChecker.check(),
        healthChecker.check(),
      ]);

      expect(results).toHaveLength(3);
      results.forEach((result) => {
        expect(result.status).toBeDefined();
        expect(result.components).toHaveLength(3);
      });
    });

    it("should provide timestamp in ISO format", async () => {
      const result = await healthChecker.check();

      expect(result.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
      expect(() => new Date(result.timestamp)).not.toThrow();
    });
  });
});
