import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { RefinedDiscoveryStorage } from "@/infrastructure/storage/refined-discovery-storage";
import {
  DiscoveryType,
  type RefinedDiscovery,
} from "@/domain/models/RefinedDiscovery";
import { Database as _Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";

describe("RefinedDiscoveryStorage", () => {
  let storage: RefinedDiscoveryStorage;
  let testDir: string;
  let dbPath: string;

  beforeEach(() => {
    // Create temporary directory for test database
    testDir = mkdtempSync(join(tmpdir(), "kioku-test-"));
    dbPath = join(testDir, "test.db");

    // Initialize storage
    storage = new RefinedDiscoveryStorage(dbPath);
  });

  afterEach(() => {
    // Cleanup
    storage.close();
    rmSync(testDir, { recursive: true, force: true });
  });

  describe("save", () => {
    it("should save a refined discovery to database", async () => {
      // Arrange
      const discovery: Omit<
        RefinedDiscovery,
        "id" | "createdAt" | "updatedAt"
      > = {
        sessionId: "session-123",
        rawContent: "Use JWT for authentication",
        refinedContent: "Implement JWT-based authentication for stateless auth",
        type: DiscoveryType.PATTERN,
        confidence: 0.95,
        supportingEvidence: "User explicitly chose JWT",
        suggestedModule: "auth",
        aiModel: "claude-3-sonnet-20240229",
        tokensUsed: 150,
        processingTime: 120,
        accepted: false,
      };

      // Act
      const saved = await storage.save(discovery);

      // Assert
      expect(saved.id).toBeDefined();
      expect(saved.sessionId).toBe("session-123");
      expect(saved.refinedContent).toBe(
        "Implement JWT-based authentication for stateless auth",
      );
      expect(saved.confidence).toBe(0.95);
      expect(saved.createdAt).toBeInstanceOf(Date);
      expect(saved.updatedAt).toBeInstanceOf(Date);
    });

    it("should generate UUID v4 for id", async () => {
      // Arrange
      const discovery: Omit<
        RefinedDiscovery,
        "id" | "createdAt" | "updatedAt"
      > = {
        sessionId: "session-123",
        rawContent: "Test",
        refinedContent: "Test refined",
        type: DiscoveryType.INSIGHT,
        confidence: 0.8,
        supportingEvidence: "Evidence",
        aiModel: "claude-3-sonnet-20240229",
        tokensUsed: 100,
        processingTime: 100,
        accepted: false,
      };

      // Act
      const saved = await storage.save(discovery);

      // Assert - UUID v4 pattern
      expect(saved.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
    });

    it("should save all discovery types", async () => {
      const types = [
        DiscoveryType.PATTERN,
        DiscoveryType.RULE,
        DiscoveryType.DECISION,
        DiscoveryType.ISSUE,
        DiscoveryType.INSIGHT,
      ];

      for (const type of types) {
        // Arrange
        const discovery: Omit<
          RefinedDiscovery,
          "id" | "createdAt" | "updatedAt"
        > = {
          sessionId: "session-123",
          rawContent: `Test ${type}`,
          refinedContent: `Refined ${type}`,
          type,
          confidence: 0.8,
          supportingEvidence: "Evidence",
          aiModel: "claude-3-sonnet-20240229",
          tokensUsed: 100,
          processingTime: 100,
          accepted: false,
        };

        // Act
        const saved = await storage.save(discovery);

        // Assert
        expect(saved.type).toBe(type);
      }
    });
  });

  describe("findById", () => {
    it("should retrieve a discovery by id", async () => {
      // Arrange
      const discovery: Omit<
        RefinedDiscovery,
        "id" | "createdAt" | "updatedAt"
      > = {
        sessionId: "session-123",
        rawContent: "Original",
        refinedContent: "Refined",
        type: DiscoveryType.PATTERN,
        confidence: 0.9,
        supportingEvidence: "Evidence",
        aiModel: "claude-3-sonnet-20240229",
        tokensUsed: 150,
        processingTime: 120,
        accepted: false,
      };

      const saved = await storage.save(discovery);

      // Act
      const found = await storage.findById(saved.id);

      // Assert
      expect(found).toBeDefined();
      expect(found?.id).toBe(saved.id);
      expect(found?.refinedContent).toBe("Refined");
      expect(found?.confidence).toBe(0.9);
    });

    it("should return null for non-existent id", async () => {
      // Act
      const found = await storage.findById("non-existent-id");

      // Assert
      expect(found).toBeNull();
    });
  });

  describe("findBySessionId", () => {
    it("should retrieve all discoveries for a session", async () => {
      // Arrange - Create multiple discoveries
      const sessionId = "session-123";

      const discovery1: Omit<
        RefinedDiscovery,
        "id" | "createdAt" | "updatedAt"
      > = {
        sessionId,
        rawContent: "Discovery 1",
        refinedContent: "Refined 1",
        type: DiscoveryType.PATTERN,
        confidence: 0.9,
        supportingEvidence: "Evidence 1",
        aiModel: "claude-3-sonnet-20240229",
        tokensUsed: 100,
        processingTime: 100,
        accepted: false,
      };

      const discovery2: Omit<
        RefinedDiscovery,
        "id" | "createdAt" | "updatedAt"
      > = {
        sessionId,
        rawContent: "Discovery 2",
        refinedContent: "Refined 2",
        type: DiscoveryType.RULE,
        confidence: 0.85,
        supportingEvidence: "Evidence 2",
        aiModel: "claude-3-sonnet-20240229",
        tokensUsed: 120,
        processingTime: 110,
        accepted: false,
      };

      await storage.save(discovery1);
      await storage.save(discovery2);

      // Act
      const discoveries = await storage.findBySessionId(sessionId);

      // Assert
      expect(discoveries).toHaveLength(2);
      expect(discoveries[0].sessionId).toBe(sessionId);
      expect(discoveries[1].sessionId).toBe(sessionId);
    });

    it("should return empty array for session with no discoveries", async () => {
      // Act
      const discoveries = await storage.findBySessionId("non-existent-session");

      // Assert
      expect(discoveries).toEqual([]);
    });

    it("should order by created_at DESC", async () => {
      // Arrange
      const sessionId = "session-123";

      // Save discoveries with slight delay to ensure different timestamps
      const first = await storage.save({
        sessionId,
        rawContent: "First",
        refinedContent: "First refined",
        type: DiscoveryType.PATTERN,
        confidence: 0.8,
        supportingEvidence: "Evidence",
        aiModel: "claude-3-sonnet-20240229",
        tokensUsed: 100,
        processingTime: 100,
        accepted: false,
      });

      await new Promise((resolve) => setTimeout(resolve, 10));

      const second = await storage.save({
        sessionId,
        rawContent: "Second",
        refinedContent: "Second refined",
        type: DiscoveryType.RULE,
        confidence: 0.85,
        supportingEvidence: "Evidence",
        aiModel: "claude-3-sonnet-20240229",
        tokensUsed: 100,
        processingTime: 100,
        accepted: false,
      });

      // Act
      const discoveries = await storage.findBySessionId(sessionId);

      // Assert - Most recent first
      expect(discoveries[0].id).toBe(second.id);
      expect(discoveries[1].id).toBe(first.id);
    });
  });

  describe("findByConfidenceThreshold", () => {
    it("should retrieve discoveries above confidence threshold", async () => {
      // Arrange
      await storage.save({
        sessionId: "session-1",
        rawContent: "High confidence",
        refinedContent: "High",
        type: DiscoveryType.PATTERN,
        confidence: 0.95,
        supportingEvidence: "Evidence",
        aiModel: "claude-3-sonnet-20240229",
        tokensUsed: 100,
        processingTime: 100,
        accepted: false,
      });

      await storage.save({
        sessionId: "session-2",
        rawContent: "Low confidence",
        refinedContent: "Low",
        type: DiscoveryType.INSIGHT,
        confidence: 0.55,
        supportingEvidence: "Evidence",
        aiModel: "claude-3-sonnet-20240229",
        tokensUsed: 100,
        processingTime: 100,
        accepted: false,
      });

      await storage.save({
        sessionId: "session-3",
        rawContent: "Medium confidence",
        refinedContent: "Medium",
        type: DiscoveryType.RULE,
        confidence: 0.75,
        supportingEvidence: "Evidence",
        aiModel: "claude-3-sonnet-20240229",
        tokensUsed: 100,
        processingTime: 100,
        accepted: false,
      });

      // Act
      const highConfidence = await storage.findByConfidenceThreshold(0.7);

      // Assert
      expect(highConfidence).toHaveLength(2);
      expect(highConfidence.every((d) => d.confidence >= 0.7)).toBe(true);
    });
  });

  describe("markAsAccepted", () => {
    it("should mark a discovery as accepted", async () => {
      // Arrange
      const saved = await storage.save({
        sessionId: "session-123",
        rawContent: "Test",
        refinedContent: "Test refined",
        type: DiscoveryType.PATTERN,
        confidence: 0.9,
        supportingEvidence: "Evidence",
        aiModel: "claude-3-sonnet-20240229",
        tokensUsed: 100,
        processingTime: 100,
        accepted: false,
      });

      // Act
      await storage.markAsAccepted(saved.id);

      // Assert
      const updated = await storage.findById(saved.id);
      expect(updated?.accepted).toBe(true);
    });
  });

  describe("markAsApplied", () => {
    it("should mark a discovery as applied with timestamp", async () => {
      // Arrange
      const saved = await storage.save({
        sessionId: "session-123",
        rawContent: "Test",
        refinedContent: "Test refined",
        type: DiscoveryType.PATTERN,
        confidence: 0.9,
        supportingEvidence: "Evidence",
        aiModel: "claude-3-sonnet-20240229",
        tokensUsed: 100,
        processingTime: 100,
        accepted: false,
      });

      // Act
      const appliedAt = new Date();
      await storage.markAsApplied(saved.id, appliedAt);

      // Assert
      const updated = await storage.findById(saved.id);
      expect(updated?.appliedAt).toBeDefined();
      expect(updated?.appliedAt?.getTime()).toBeCloseTo(
        appliedAt.getTime(),
        -2,
      );
    });
  });

  describe("countBySession", () => {
    it("should count discoveries for a session", async () => {
      // Arrange
      const sessionId = "session-123";

      await storage.save({
        sessionId,
        rawContent: "Discovery 1",
        refinedContent: "Refined 1",
        type: DiscoveryType.PATTERN,
        confidence: 0.8,
        supportingEvidence: "Evidence",
        aiModel: "claude-3-sonnet-20240229",
        tokensUsed: 100,
        processingTime: 100,
        accepted: false,
      });

      await storage.save({
        sessionId,
        rawContent: "Discovery 2",
        refinedContent: "Refined 2",
        type: DiscoveryType.RULE,
        confidence: 0.85,
        supportingEvidence: "Evidence",
        aiModel: "claude-3-sonnet-20240229",
        tokensUsed: 100,
        processingTime: 100,
        accepted: false,
      });

      // Act
      const count = await storage.countBySession(sessionId);

      // Assert
      expect(count).toBe(2);
    });

    it("should return 0 for session with no discoveries", async () => {
      // Act
      const count = await storage.countBySession("non-existent-session");

      // Assert
      expect(count).toBe(0);
    });
  });
});
