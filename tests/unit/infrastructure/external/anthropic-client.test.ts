import { describe, it, expect, beforeEach, vi } from "vitest";
import { AnthropicClient } from "@/infrastructure/external/anthropic-client";
import type { DiscoveryRefinementRequest } from "@/application/ports/IAIClient";
import { DiscoveryType } from "@/domain/models/RefinedDiscovery";

describe("AnthropicClient", () => {
  let client: AnthropicClient;

  beforeEach(() => {
    // Set API key for tests
    process.env.ANTHROPIC_API_KEY = "test-api-key";
    client = new AnthropicClient("test-api-key", "claude-3-sonnet-20240229");
  });

  describe("constructor", () => {
    it("should throw error when API key is missing", () => {
      const originalKey = process.env.ANTHROPIC_API_KEY;
      delete process.env.ANTHROPIC_API_KEY;

      expect(() => new AnthropicClient()).toThrow(
        "ANTHROPIC_API_KEY environment variable is required",
      );

      // Restore
      if (originalKey) {
        process.env.ANTHROPIC_API_KEY = originalKey;
      }
    });

    it("should initialize with API key from environment", () => {
      process.env.ANTHROPIC_API_KEY = "env-api-key";
      expect(() => new AnthropicClient()).not.toThrow();
    });

    it("should use provided apiKey over environment variable", () => {
      process.env.ANTHROPIC_API_KEY = "env-key";
      expect(() => new AnthropicClient("provided-key")).not.toThrow();
    });
  });

  describe("refineDiscovery", () => {
    const mockRequest: DiscoveryRefinementRequest = {
      rawContent: "User authentication should use JWT tokens",
      sessionContext: {
        sessionId: "test-session-123",
        conversationMessages: [
          "AI: What authentication method do you prefer?",
          "User: Let's use JWT tokens for stateless auth",
        ],
        filesAccessed: ["src/auth/auth-service.ts", "src/auth/jwt-utils.ts"],
      },
    };

    it("should successfully refine a discovery with valid response", async () => {
      // Arrange
      const mockCreate = vi.fn().mockResolvedValue({
        content: [
          {
            type: "text",
            text: JSON.stringify({
              type: "pattern",
              refinedContent:
                "Authentication pattern: Use JWT tokens for stateless authentication",
              confidence: 0.95,
              supportingEvidence:
                "User explicitly stated: 'Let's use JWT tokens for stateless auth'",
              suggestedModule: "auth",
            }),
          },
        ],
        usage: {
          input_tokens: 150,
          output_tokens: 80,
        },
      });

      // Mock private property
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (client as any)["client"].messages.create = mockCreate;

      // Act
      const result = await client.refineDiscovery(mockRequest);

      // Assert
      expect(result).toEqual({
        type: DiscoveryType.PATTERN,
        refinedContent:
          "Authentication pattern: Use JWT tokens for stateless authentication",
        confidence: 0.95,
        supportingEvidence:
          "User explicitly stated: 'Let's use JWT tokens for stateless auth'",
        suggestedModule: "auth",
        tokensUsed: 230,
        processingTime: expect.any(Number),
      });

      expect(mockCreate).toHaveBeenCalledTimes(1);

      // Verify the call includes correct model and structure
      const callArgs = mockCreate.mock.calls[0][0];
      expect(callArgs.model).toBe("claude-3-sonnet-20240229");
      expect(callArgs.max_tokens).toBe(1024);
      expect(callArgs.system).toContain("expert code intelligence assistant");
      expect(callArgs.messages[0].content).toContain(
        "User authentication should use JWT tokens",
      );
    });

    it("should handle confidence scores correctly", async () => {
      // Arrange - Low confidence
      const mockCreate = vi.fn().mockResolvedValue({
        content: [
          {
            type: "text",
            text: JSON.stringify({
              type: "insight",
              refinedContent:
                "Consider using OAuth2 for third-party integrations",
              confidence: 0.45,
              supportingEvidence: "Mentioned briefly in passing",
              suggestedModule: "auth",
            }),
          },
        ],
        usage: {
          input_tokens: 100,
          output_tokens: 50,
        },
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (client as any)["client"].messages.create = mockCreate;

      // Act
      const result = await client.refineDiscovery(mockRequest);

      // Assert
      expect(result.confidence).toBe(0.45);
      expect(result.type).toBe(DiscoveryType.INSIGHT);
    });

    it("should track token usage correctly", async () => {
      // Arrange
      const mockCreate = vi.fn().mockResolvedValue({
        content: [
          {
            type: "text",
            text: JSON.stringify({
              type: "rule",
              refinedContent: "All API endpoints must require authentication",
              confidence: 0.88,
              supportingEvidence: "Security requirement discussed",
              suggestedModule: "api",
            }),
          },
        ],
        usage: {
          input_tokens: 250,
          output_tokens: 120,
        },
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (client as any)["client"].messages.create = mockCreate;

      // Act
      const result = await client.refineDiscovery(mockRequest);

      // Assert
      expect(result.tokensUsed).toBe(370); // 250 + 120
    });

    it("should track processing time", async () => {
      // Arrange
      const mockCreate = vi.fn().mockResolvedValue({
        content: [
          {
            type: "text",
            text: JSON.stringify({
              type: "decision",
              refinedContent: "Decided to use PostgreSQL instead of MongoDB",
              confidence: 0.92,
              supportingEvidence: "Team agreed on relational model",
              suggestedModule: "database",
            }),
          },
        ],
        usage: {
          input_tokens: 100,
          output_tokens: 80,
        },
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (client as any)["client"].messages.create = mockCreate;

      // Act
      const startTime = Date.now();
      const result = await client.refineDiscovery(mockRequest);
      const endTime = Date.now();

      // Assert
      expect(result.processingTime).toBeGreaterThanOrEqual(0);
      expect(result.processingTime).toBeLessThanOrEqual(
        endTime - startTime + 5,
      );
    });

    it("should handle all discovery types", async () => {
      const types: DiscoveryType[] = [
        DiscoveryType.PATTERN,
        DiscoveryType.RULE,
        DiscoveryType.DECISION,
        DiscoveryType.ISSUE,
        DiscoveryType.INSIGHT,
      ];

      for (const type of types) {
        // Arrange
        const mockCreate = vi.fn().mockResolvedValue({
          content: [
            {
              type: "text",
              text: JSON.stringify({
                type,
                refinedContent: `Test content for ${type}`,
                confidence: 0.8,
                supportingEvidence: "Test evidence",
                suggestedModule: "test",
              }),
            },
          ],
          usage: {
            input_tokens: 100,
            output_tokens: 50,
          },
        });

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (client as any)["client"].messages.create = mockCreate;

        // Act
        const result = await client.refineDiscovery(mockRequest);

        // Assert
        expect(result.type).toBe(type);
      }
    });

    it("should handle missing supportingEvidence gracefully", async () => {
      // Arrange - Response without supportingEvidence
      const mockCreate = vi.fn().mockResolvedValue({
        content: [
          {
            type: "text",
            text: JSON.stringify({
              type: "pattern",
              refinedContent: "Pattern without evidence",
              confidence: 0.7,
              suggestedModule: "test",
            }),
          },
        ],
        usage: {
          input_tokens: 100,
          output_tokens: 50,
        },
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (client as any)["client"].messages.create = mockCreate;

      // Act
      const result = await client.refineDiscovery(mockRequest);

      // Assert
      expect(result.supportingEvidence).toBe("");
    });

    it("should throw error on invalid JSON response", async () => {
      // Arrange
      const mockCreate = vi.fn().mockResolvedValue({
        content: [
          {
            type: "text",
            text: "This is not valid JSON",
          },
        ],
        usage: {
          input_tokens: 100,
          output_tokens: 10,
        },
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (client as any)["client"].messages.create = mockCreate;

      // Act & Assert
      await expect(client.refineDiscovery(mockRequest)).rejects.toThrow();
    });

    it("should throw error when API call fails", async () => {
      // Arrange
      const mockCreate = vi
        .fn()
        .mockRejectedValue(new Error("API rate limit exceeded"));

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (client as any)["client"].messages.create = mockCreate;

      // Act & Assert
      await expect(client.refineDiscovery(mockRequest)).rejects.toThrow(
        "API rate limit exceeded",
      );
    });

    it("should throw error on invalid response structure", async () => {
      // Arrange - Missing required fields
      const mockCreate = vi.fn().mockResolvedValue({
        content: [
          {
            type: "text",
            text: JSON.stringify({
              // Missing type and refinedContent
              confidence: 0.8,
            }),
          },
        ],
        usage: {
          input_tokens: 100,
          output_tokens: 50,
        },
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (client as any)["client"].messages.create = mockCreate;

      // Act & Assert
      await expect(client.refineDiscovery(mockRequest)).rejects.toThrow(
        "Invalid refinement response structure",
      );
    });

    it("should throw error on non-text response", async () => {
      // Arrange
      const mockCreate = vi.fn().mockResolvedValue({
        content: [
          {
            type: "image", // Wrong type
            source: {},
          },
        ],
        usage: {
          input_tokens: 100,
          output_tokens: 50,
        },
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (client as any)["client"].messages.create = mockCreate;

      // Act & Assert
      await expect(client.refineDiscovery(mockRequest)).rejects.toThrow(
        "Unexpected response type from Claude",
      );
    });

    it("should include session context in prompt", async () => {
      // Arrange
      const mockCreate = vi.fn().mockResolvedValue({
        content: [
          {
            type: "text",
            text: JSON.stringify({
              type: "pattern",
              refinedContent: "Test",
              confidence: 0.8,
              suggestedModule: "test",
            }),
          },
        ],
        usage: {
          input_tokens: 100,
          output_tokens: 50,
        },
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (client as any)["client"].messages.create = mockCreate;

      // Act
      await client.refineDiscovery(mockRequest);

      // Assert
      const callArgs = mockCreate.mock.calls[0][0];
      const userMessage = callArgs.messages[0].content;

      expect(userMessage).toContain("src/auth/auth-service.ts");
      expect(userMessage).toContain("src/auth/jwt-utils.ts");
      expect(userMessage).toContain("Let's use JWT tokens for stateless auth");
    });

    it("should limit conversation messages to last 5", async () => {
      // Arrange
      const requestWithManyMessages: DiscoveryRefinementRequest = {
        rawContent: "Test discovery",
        sessionContext: {
          sessionId: "test-session",
          conversationMessages: [
            "Message 1",
            "Message 2",
            "Message 3",
            "Message 4",
            "Message 5",
            "Message 6",
            "Message 7",
            "Message 8",
          ],
          filesAccessed: ["test.ts"],
        },
      };

      const mockCreate = vi.fn().mockResolvedValue({
        content: [
          {
            type: "text",
            text: JSON.stringify({
              type: "pattern",
              refinedContent: "Test",
              confidence: 0.8,
              suggestedModule: "test",
            }),
          },
        ],
        usage: {
          input_tokens: 100,
          output_tokens: 50,
        },
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (client as any)["client"].messages.create = mockCreate;

      // Act
      await client.refineDiscovery(requestWithManyMessages);

      // Assert
      const callArgs = mockCreate.mock.calls[0][0];
      const userMessage = callArgs.messages[0].content;

      // Should only include last 5 messages
      expect(userMessage).toContain("Message 4");
      expect(userMessage).toContain("Message 5");
      expect(userMessage).toContain("Message 6");
      expect(userMessage).toContain("Message 7");
      expect(userMessage).toContain("Message 8");
      expect(userMessage).not.toContain("Message 1");
      expect(userMessage).not.toContain("Message 2");
      expect(userMessage).not.toContain("Message 3");
    });
  });

  describe("checkHealth", () => {
    it("should return available: true when API is healthy", async () => {
      // Arrange
      const mockCreate = vi.fn().mockResolvedValue({
        content: [
          {
            type: "text",
            text: "pong",
          },
        ],
        usage: {
          input_tokens: 5,
          output_tokens: 3,
        },
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (client as any)["client"].messages.create = mockCreate;

      // Act
      const result = await client.checkHealth();

      // Assert
      expect(result).toEqual({
        available: true,
      });

      expect(mockCreate).toHaveBeenCalledWith({
        model: "claude-3-sonnet-20240229",
        max_tokens: 10,
        messages: [{ role: "user", content: "ping" }],
      });
    });

    it("should return available: false with error message when API fails", async () => {
      // Arrange
      const errorMessage = "Authentication failed: Invalid API key";
      const mockCreate = vi.fn().mockRejectedValue(new Error(errorMessage));

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (client as any)["client"].messages.create = mockCreate;

      // Act
      const result = await client.checkHealth();

      // Assert
      expect(result).toEqual({
        available: false,
        error: errorMessage,
      });
    });

    it("should handle non-Error exceptions", async () => {
      // Arrange
      const mockCreate = vi.fn().mockImplementation(() => {
        throw "String error message";
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (client as any)["client"].messages.create = mockCreate;

      // Act
      const result = await client.checkHealth();

      // Assert
      expect(result).toEqual({
        available: false,
        error: "String error message",
      });
    });
  });

  describe("refineDiscoveries (batch)", () => {
    it("should process multiple discoveries", async () => {
      // Arrange
      const requests: DiscoveryRefinementRequest[] = [
        {
          rawContent: "Discovery 1",
          sessionContext: {
            sessionId: "session-1",
            conversationMessages: ["Message 1"],
            filesAccessed: ["file1.ts"],
          },
        },
        {
          rawContent: "Discovery 2",
          sessionContext: {
            sessionId: "session-2",
            conversationMessages: ["Message 2"],
            filesAccessed: ["file2.ts"],
          },
        },
      ];

      const mockCreate = vi.fn().mockResolvedValue({
        content: [
          {
            type: "text",
            text: JSON.stringify({
              type: "pattern",
              refinedContent: "Refined discovery",
              confidence: 0.85,
              suggestedModule: "test",
            }),
          },
        ],
        usage: {
          input_tokens: 100,
          output_tokens: 50,
        },
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (client as any)["client"].messages.create = mockCreate;

      // Act
      const results = await client.refineDiscoveries(requests);

      // Assert
      expect(results).toHaveLength(2);
      expect(results[0].refinedContent).toBe("Refined discovery");
      expect(results[1].refinedContent).toBe("Refined discovery");
      expect(mockCreate).toHaveBeenCalledTimes(2);
    });
  });

  describe("estimateCost", () => {
    it("should estimate tokens and cost correctly", async () => {
      // Arrange
      const messageCount = 10;

      // Act
      const estimate = await client.estimateCost(messageCount);

      // Assert
      expect(estimate.estimatedTokens).toBe(5000); // 10 * 500
      // Cost: (5000 * 0.7 / 1M * $3) + (5000 * 0.3 / 1M * $15)
      // = 0.0105 + 0.0225 = 0.033
      expect(estimate.estimatedCostUsd).toBeCloseTo(0.033, 3);
    });

    it("should scale cost with message count", async () => {
      // Arrange & Act
      const estimate1 = await client.estimateCost(1);
      const estimate10 = await client.estimateCost(10);
      const estimate100 = await client.estimateCost(100);

      // Assert
      expect(estimate10.estimatedTokens).toBe(estimate1.estimatedTokens * 10);
      expect(estimate100.estimatedTokens).toBe(estimate1.estimatedTokens * 100);
      expect(estimate10.estimatedCostUsd).toBeCloseTo(
        estimate1.estimatedCostUsd * 10,
        6,
      );
    });
  });
});
