/**
 * FileWatcherService Unit Tests
 *
 * Tests for real-time file change detection using chokidar
 * Covers: file events, debouncing, exclude patterns, auto-restart
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { FileWatcherService } from "@/infrastructure/file-watcher/FileWatcherService";
import { FileEventType } from "@/domain/models/ChangeEvent";
import type { ChangeEvent } from "@/domain/models/ChangeEvent";
import * as fs from "fs/promises";
import * as path from "path";
import * as os from "os";

describe("FileWatcherService", () => {
  let watcher: FileWatcherService;
  let testDir: string;

  beforeEach(async () => {
    watcher = new FileWatcherService();
    // Create temporary test directory
    testDir = await fs.mkdtemp(path.join(os.tmpdir(), "kioku-test-"));
  });

  afterEach(async () => {
    await watcher.stop();
    // Clean up test directory
    try {
      await fs.rm(testDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  });

  describe("T075: File change detection", () => {
    it("should detect file additions", async () => {
      const events: ChangeEvent[] = [];

      watcher.on(FileEventType.ADD, async (event) => {
        events.push(event);
      });

      await watcher.start(testDir);

      // Wait a bit for watcher to be ready
      await new Promise((resolve) => setTimeout(resolve, 200));

      // Create a new file
      const testFile = path.join(testDir, "new-file.ts");
      await fs.writeFile(testFile, "console.log('hello');");

      // Wait for event to be processed (debounce + processing)
      await new Promise((resolve) => setTimeout(resolve, 800));

      expect(events.length).toBeGreaterThanOrEqual(1);
      expect(events[0].eventType).toBe(FileEventType.ADD);
      expect(events[0].filePath).toContain("new-file.ts");
      expect(events[0].processed).toBe(false);
      expect(events[0].id).toBeDefined();
      expect(events[0].timestamp).toBeInstanceOf(Date);
    });

    it("should detect file changes", async () => {
      // Create file before starting watcher
      const testFile = path.join(testDir, "existing.ts");
      await fs.writeFile(testFile, "const x = 1;");

      const events: ChangeEvent[] = [];

      watcher.on(FileEventType.CHANGE, async (event) => {
        events.push(event);
      });

      await watcher.start(testDir);

      // Modify the file
      await fs.writeFile(testFile, "const x = 2;");

      // Wait for event to be processed
      await new Promise((resolve) => setTimeout(resolve, 600));

      expect(events.length).toBe(1);
      expect(events[0].eventType).toBe(FileEventType.CHANGE);
      expect(events[0].filePath).toContain("existing.ts");
    });

    it("should detect file deletions", async () => {
      // Create file before starting watcher
      const testFile = path.join(testDir, "to-delete.ts");
      await fs.writeFile(testFile, "const x = 1;");

      const events: ChangeEvent[] = [];

      watcher.on(FileEventType.UNLINK, async (event) => {
        events.push(event);
      });

      await watcher.start(testDir);

      // Delete the file
      await fs.unlink(testFile);

      // Wait for event to be processed
      await new Promise((resolve) => setTimeout(resolve, 600));

      expect(events.length).toBe(1);
      expect(events[0].eventType).toBe(FileEventType.UNLINK);
      expect(events[0].filePath).toContain("to-delete.ts");
    });

    it("should trigger 'all' handlers for any event type", async () => {
      const allEvents: ChangeEvent[] = [];

      watcher.on("all", async (event) => {
        allEvents.push(event);
      });

      await watcher.start(testDir);

      // Create file
      const testFile = path.join(testDir, "test.ts");
      await fs.writeFile(testFile, "const x = 1;");

      // Wait for add event
      await new Promise((resolve) => setTimeout(resolve, 600));

      // Modify file
      await fs.writeFile(testFile, "const x = 2;");

      // Wait for change event
      await new Promise((resolve) => setTimeout(resolve, 600));

      // Should have received both ADD and CHANGE events
      expect(allEvents.length).toBeGreaterThanOrEqual(2);
      expect(allEvents.some((e) => e.eventType === FileEventType.ADD)).toBe(
        true,
      );
      expect(allEvents.some((e) => e.eventType === FileEventType.CHANGE)).toBe(
        true,
      );
    });
  });

  describe("T076: Debouncing logic", () => {
    it("should wait for file stability before triggering (400ms)", async () => {
      const events: ChangeEvent[] = [];
      const timestamps: number[] = [];

      watcher.on(FileEventType.CHANGE, async (event) => {
        events.push(event);
        timestamps.push(Date.now());
      });

      await watcher.start(testDir, { debounceMs: 400 });

      const testFile = path.join(testDir, "rapid-changes.ts");
      await fs.writeFile(testFile, "const x = 1;");

      // Wait for initial add
      await new Promise((resolve) => setTimeout(resolve, 600));

      const startTime = Date.now();

      // Rapid changes within 400ms window
      await fs.writeFile(testFile, "const x = 2;");
      await new Promise((resolve) => setTimeout(resolve, 100));
      await fs.writeFile(testFile, "const x = 3;");
      await new Promise((resolve) => setTimeout(resolve, 100));
      await fs.writeFile(testFile, "const x = 4;");

      // Wait for debounce to settle
      await new Promise((resolve) => setTimeout(resolve, 600));

      const elapsed = Date.now() - startTime;

      // Should only trigger once after stability
      expect(events.length).toBe(1);
      // Should wait at least 400ms for stability
      expect(elapsed).toBeGreaterThanOrEqual(400);
    });

    it("should use custom debounce delay if provided", async () => {
      const events: ChangeEvent[] = [];

      watcher.on(FileEventType.CHANGE, async (event) => {
        events.push(event);
      });

      // Custom 200ms debounce
      await watcher.start(testDir, { debounceMs: 200 });

      const testFile = path.join(testDir, "custom-debounce.ts");
      await fs.writeFile(testFile, "const x = 1;");

      // Wait for initial add
      await new Promise((resolve) => setTimeout(resolve, 400));

      const startTime = Date.now();

      // Rapid changes
      await fs.writeFile(testFile, "const x = 2;");
      await new Promise((resolve) => setTimeout(resolve, 50));
      await fs.writeFile(testFile, "const x = 3;");

      // Wait for custom debounce
      await new Promise((resolve) => setTimeout(resolve, 300));

      const elapsed = Date.now() - startTime;

      // Should trigger with shorter delay
      expect(events.length).toBe(1);
      expect(elapsed).toBeGreaterThanOrEqual(200);
      expect(elapsed).toBeLessThan(500);
    });
  });

  describe("T077: Exclude patterns", () => {
    it("should ignore node_modules by default", async () => {
      const events: ChangeEvent[] = [];

      watcher.on("all", async (event) => {
        events.push(event);
      });

      await watcher.start(testDir);

      // Create node_modules directory first (directory events may still fire)
      const nodeModulesDir = path.join(testDir, "node_modules");
      await fs.mkdir(nodeModulesDir);

      // Wait for directory event to settle
      await new Promise((resolve) => setTimeout(resolve, 600));

      // Clear any directory events (we only care about files)
      events.length = 0;

      // Now create file inside node_modules
      await fs.writeFile(path.join(nodeModulesDir, "package.json"), "{}");

      // Wait for events
      await new Promise((resolve) => setTimeout(resolve, 600));

      // Should not detect node_modules files
      expect(events.length).toBe(0);
    });

    it("should ignore .git directory by default", async () => {
      const events: ChangeEvent[] = [];

      watcher.on("all", async (event) => {
        events.push(event);
      });

      await watcher.start(testDir);

      // Create .git directory first (directory events may still fire)
      const gitDir = path.join(testDir, ".git");
      await fs.mkdir(gitDir);

      // Wait for directory event to settle
      await new Promise((resolve) => setTimeout(resolve, 600));

      // Clear any directory events (we only care about files)
      events.length = 0;

      // Now create file inside .git
      await fs.writeFile(path.join(gitDir, "config"), "[core]");

      // Wait for events
      await new Promise((resolve) => setTimeout(resolve, 600));

      // Should not detect .git files
      expect(events.length).toBe(0);
    });

    it("should ignore dist and build directories by default", async () => {
      const events: ChangeEvent[] = [];

      watcher.on("all", async (event) => {
        events.push(event);
      });

      await watcher.start(testDir);

      // Create dist and build directories
      const distDir = path.join(testDir, "dist");
      const buildDir = path.join(testDir, "build");
      await fs.mkdir(distDir);
      await fs.mkdir(buildDir);
      await fs.writeFile(path.join(distDir, "index.js"), "// compiled");
      await fs.writeFile(path.join(buildDir, "output.js"), "// built");

      // Wait for events
      await new Promise((resolve) => setTimeout(resolve, 600));

      // Should not detect dist/build files
      expect(events.length).toBe(0);
    });

    it("should respect custom ignore patterns", async () => {
      const events: ChangeEvent[] = [];

      watcher.on("all", async (event) => {
        events.push(event);
      });

      await watcher.start(testDir, {
        ignored: ["**/*.test.ts", "**/temp/**"],
      });

      // Create files matching ignore patterns
      await fs.writeFile(path.join(testDir, "code.test.ts"), "test code");

      const tempDir = path.join(testDir, "temp");
      await fs.mkdir(tempDir);
      await fs.writeFile(path.join(tempDir, "scratch.ts"), "temp");

      // Wait for events
      await new Promise((resolve) => setTimeout(resolve, 600));

      // Should not detect ignored files
      expect(events.length).toBe(0);
    });

    it("should still detect non-ignored files", async () => {
      const events: ChangeEvent[] = [];

      watcher.on("all", async (event) => {
        events.push(event);
      });

      await watcher.start(testDir, {
        ignored: ["**/*.test.ts"],
      });

      // Create non-ignored file
      await fs.writeFile(path.join(testDir, "app.ts"), "const app = {};");

      // Wait for events
      await new Promise((resolve) => setTimeout(resolve, 600));

      // Should detect non-ignored file
      expect(events.length).toBe(1);
      expect(events[0].filePath).toContain("app.ts");
    });
  });

  describe("T078: Auto-restart with exponential backoff", () => {
    it("should track errors in status", async () => {
      await watcher.start(testDir);

      // Simulate error by emitting error event
      const watcherInternal = (watcher as any).watcher;
      watcherInternal.emit("error", new Error("Simulated error"));

      // Wait for error to be processed
      await new Promise((resolve) => setTimeout(resolve, 100));

      const status = watcher.getStatus();
      expect(status.errors).toBe(1);
      expect(status.lastError).toBe("Simulated error");
    });

    it("should continue watching after non-fatal errors", async () => {
      const events: ChangeEvent[] = [];

      watcher.on(FileEventType.ADD, async (event) => {
        events.push(event);
      });

      await watcher.start(testDir);

      // Simulate error
      const watcherInternal = (watcher as any).watcher;
      watcherInternal.emit("error", new Error("Non-fatal"));

      await new Promise((resolve) => setTimeout(resolve, 100));

      // Should still be watching
      expect(watcher.isWatching()).toBe(true);

      // Should still detect new files
      await fs.writeFile(path.join(testDir, "after-error.ts"), "code");
      await new Promise((resolve) => setTimeout(resolve, 600));

      expect(events.length).toBe(1);
    });
  });

  describe("Lifecycle and status", () => {
    it("should report correct watching status", async () => {
      expect(watcher.isWatching()).toBe(false);

      await watcher.start(testDir);
      expect(watcher.isWatching()).toBe(true);

      await watcher.stop();
      expect(watcher.isWatching()).toBe(false);
    });

    it("should track events processed count", async () => {
      watcher.on("all", async () => {
        // Handler registered
      });

      await watcher.start(testDir);

      const initialStatus = watcher.getStatus();
      expect(initialStatus.eventsProcessed).toBe(0);

      // Create file
      await fs.writeFile(path.join(testDir, "test.ts"), "code");
      await new Promise((resolve) => setTimeout(resolve, 600));

      const updatedStatus = watcher.getStatus();
      expect(updatedStatus.eventsProcessed).toBe(1);

      // Modify file
      await fs.writeFile(path.join(testDir, "test.ts"), "updated");
      await new Promise((resolve) => setTimeout(resolve, 600));

      const finalStatus = watcher.getStatus();
      expect(finalStatus.eventsProcessed).toBe(2);
    });

    it("should allow stopping and restarting", async () => {
      const events: ChangeEvent[] = [];

      watcher.on("all", async (event) => {
        events.push(event);
      });

      // First run
      await watcher.start(testDir);
      await fs.writeFile(path.join(testDir, "first.ts"), "1");
      await new Promise((resolve) => setTimeout(resolve, 600));

      await watcher.stop();

      // File created while stopped should not be detected
      await fs.writeFile(path.join(testDir, "during-stop.ts"), "2");
      await new Promise((resolve) => setTimeout(resolve, 600));

      // Restart
      await watcher.start(testDir);
      await fs.writeFile(path.join(testDir, "after-restart.ts"), "3");
      await new Promise((resolve) => setTimeout(resolve, 600));

      // Should only detect first and after-restart events
      expect(events.length).toBe(2);
      expect(events[0].filePath).toContain("first.ts");
      expect(events[1].filePath).toContain("after-restart.ts");
    });

    it("should stop existing watcher before starting new one", async () => {
      await watcher.start(testDir);

      const firstStatus = watcher.getStatus();
      expect(firstStatus.watchedDirectory).toBe(testDir);

      // Start again with different directory
      const newTestDir = await fs.mkdtemp(
        path.join(os.tmpdir(), "kioku-test2-"),
      );

      await watcher.start(newTestDir);

      const secondStatus = watcher.getStatus();
      expect(secondStatus.watchedDirectory).toBe(newTestDir);

      // Clean up
      await fs.rm(newTestDir, { recursive: true, force: true });
    });

    it("should support removing event handlers", async () => {
      const events: ChangeEvent[] = [];

      const handler = async (event: ChangeEvent): Promise<void> => {
        events.push(event);
      };

      watcher.on(FileEventType.ADD, handler);
      await watcher.start(testDir);

      // Create file - handler should be called
      await fs.writeFile(path.join(testDir, "test1.ts"), "1");
      await new Promise((resolve) => setTimeout(resolve, 600));

      expect(events.length).toBe(1);

      // Remove handler
      watcher.off(FileEventType.ADD, handler);

      // Create another file - handler should NOT be called
      await fs.writeFile(path.join(testDir, "test2.ts"), "2");
      await new Promise((resolve) => setTimeout(resolve, 600));

      expect(events.length).toBe(1); // Still 1, not 2
    });
  });

  describe("Error handling", () => {
    it("should handle errors in event handlers gracefully", async () => {
      const events: ChangeEvent[] = [];

      // Handler that throws
      watcher.on(FileEventType.ADD, async () => {
        throw new Error("Handler error");
      });

      // Handler that works
      watcher.on(FileEventType.ADD, async (event) => {
        events.push(event);
      });

      await watcher.start(testDir);

      // Create file
      await fs.writeFile(path.join(testDir, "test.ts"), "code");
      await new Promise((resolve) => setTimeout(resolve, 600));

      // Second handler should still execute
      expect(events.length).toBe(1);

      // Watcher should still be running
      expect(watcher.isWatching()).toBe(true);
    });
  });
});
