import { describe, it, expect } from "vitest";
import {
  detectChunkChanges,
  ChunkChangeType,
} from "@/domain/calculations/chunk-differ";
import type { CodeChunk } from "@/domain/models/Chunk";
import { ChunkType } from "@/domain/calculations/chunk-extractor";

describe("chunk-differ", () => {
  describe("detectChunkChanges", () => {
    const createChunk = (overrides: Partial<CodeChunk> = {}): CodeChunk => {
      const defaults = {
        id: "test-id",
        filePath: "/test/file.ts",
        type: ChunkType.FUNCTION,
        name: "testFunction",
        startLine: 1,
        endLine: 5,
        contentStartLine: 1,
        contentEndLine: 5,
        code: "function testFunction() { return true; }",
        nestingLevel: 0,
        scopePath: ["testFunction"],
        metadata: {
          isExported: false,
          isAsync: false,
          parameters: [],
        },
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const merged = { ...defaults, ...overrides };

      // Auto-update scopePath if name is overridden but scopePath is not
      if (overrides.name && !overrides.scopePath) {
        merged.scopePath = [overrides.name];
      }

      return merged;
    };

    describe("no changes", () => {
      it("should return empty array when chunks are identical", () => {
        const oldChunks = [
          createChunk({ name: "func1" }),
          createChunk({ name: "func2" }),
        ];
        const newChunks = [
          createChunk({ name: "func1" }),
          createChunk({ name: "func2" }),
        ];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes).toHaveLength(0);
      });

      it("should return empty array when both arrays are empty", () => {
        const changes = detectChunkChanges([], []);

        expect(changes).toHaveLength(0);
      });

      it("should ignore timestamp differences", () => {
        const oldChunks = [
          createChunk({
            name: "func",
            createdAt: new Date("2024-01-01"),
            updatedAt: new Date("2024-01-01"),
          }),
        ];
        const newChunks = [
          createChunk({
            name: "func",
            createdAt: new Date("2024-01-02"),
            updatedAt: new Date("2024-01-02"),
          }),
        ];

        const changes = detectChunkChanges(oldChunks, newChunks);

        // Timestamps should be ignored in content comparison
        expect(changes).toHaveLength(0);
      });

      it("should ignore embeddingId differences", () => {
        const oldChunks = [
          createChunk({ name: "func", embeddingId: "old-embed-id" }),
        ];
        const newChunks = [
          createChunk({ name: "func", embeddingId: "new-embed-id" }),
        ];

        const changes = detectChunkChanges(oldChunks, newChunks);

        // embeddingId is infrastructure concern, not content
        expect(changes).toHaveLength(0);
      });
    });

    describe("added chunks", () => {
      it("should detect new chunk added", () => {
        const oldChunks = [createChunk({ name: "func1" })];
        const newChunks = [
          createChunk({ name: "func1" }),
          createChunk({ name: "func2", id: "new-id" }),
        ];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes).toHaveLength(1);
        expect(changes[0]).toMatchObject({
          type: ChunkChangeType.ADDED,
          chunkName: "func2",
          filePath: "/test/file.ts",
        });
        expect(changes[0].newChunk).toBeDefined();
        expect(changes[0].oldChunk).toBeUndefined();
      });

      it("should detect multiple chunks added", () => {
        const oldChunks = [createChunk({ name: "existing" })];
        const newChunks = [
          createChunk({ name: "existing" }),
          createChunk({ name: "new1", id: "id1" }),
          createChunk({ name: "new2", id: "id2" }),
          createChunk({ name: "new3", id: "id3" }),
        ];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes).toHaveLength(3);
        expect(changes.every((c) => c.type === ChunkChangeType.ADDED)).toBe(
          true,
        );
        expect(changes.map((c) => c.chunkName)).toEqual(
          expect.arrayContaining(["new1", "new2", "new3"]),
        );
      });

      it("should detect added chunks in empty file", () => {
        const oldChunks: CodeChunk[] = [];
        const newChunks = [
          createChunk({ name: "func1", id: "id1" }),
          createChunk({ name: "func2", id: "id2" }),
        ];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes).toHaveLength(2);
        expect(changes.every((c) => c.type === ChunkChangeType.ADDED)).toBe(
          true,
        );
      });
    });

    describe("removed chunks", () => {
      it("should detect chunk removed", () => {
        const oldChunks = [
          createChunk({ name: "func1" }),
          createChunk({ name: "func2" }),
        ];
        const newChunks = [createChunk({ name: "func1" })];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes).toHaveLength(1);
        expect(changes[0]).toMatchObject({
          type: ChunkChangeType.REMOVED,
          chunkName: "func2",
          filePath: "/test/file.ts",
        });
        expect(changes[0].oldChunk).toBeDefined();
        expect(changes[0].newChunk).toBeUndefined();
      });

      it("should detect multiple chunks removed", () => {
        const oldChunks = [
          createChunk({ name: "func1" }),
          createChunk({ name: "func2" }),
          createChunk({ name: "func3" }),
        ];
        const newChunks = [createChunk({ name: "func1" })];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes).toHaveLength(2);
        expect(changes.every((c) => c.type === ChunkChangeType.REMOVED)).toBe(
          true,
        );
        expect(changes.map((c) => c.chunkName)).toEqual(
          expect.arrayContaining(["func2", "func3"]),
        );
      });

      it("should detect all chunks removed from file", () => {
        const oldChunks = [
          createChunk({ name: "func1" }),
          createChunk({ name: "func2" }),
        ];
        const newChunks: CodeChunk[] = [];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes).toHaveLength(2);
        expect(changes.every((c) => c.type === ChunkChangeType.REMOVED)).toBe(
          true,
        );
      });
    });

    describe("modified chunks", () => {
      it("should detect code content change", () => {
        const oldChunks = [
          createChunk({
            name: "func",
            code: "function func() { return 1; }",
          }),
        ];
        const newChunks = [
          createChunk({
            name: "func",
            code: "function func() { return 2; }",
          }),
        ];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes).toHaveLength(1);
        expect(changes[0]).toMatchObject({
          type: ChunkChangeType.MODIFIED,
          chunkName: "func",
          filePath: "/test/file.ts",
        });
        expect(changes[0].oldChunk).toBeDefined();
        expect(changes[0].newChunk).toBeDefined();
        expect(changes[0].oldChunk?.code).not.toBe(changes[0].newChunk?.code);
      });

      it("should detect line number changes", () => {
        const oldChunks = [
          createChunk({
            name: "func",
            startLine: 1,
            endLine: 5,
          }),
        ];
        const newChunks = [
          createChunk({
            name: "func",
            startLine: 10,
            endLine: 14,
          }),
        ];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes).toHaveLength(1);
        expect(changes[0].type).toBe(ChunkChangeType.MODIFIED);
      });

      it("should detect signature changes", () => {
        const oldChunks = [
          createChunk({
            name: "func",
            metadata: {
              signature: "func(a: number): number",
              isExported: false,
              isAsync: false,
              parameters: ["a"],
            },
          }),
        ];
        const newChunks = [
          createChunk({
            name: "func",
            metadata: {
              signature: "func(a: number, b: string): number",
              isExported: false,
              isAsync: false,
              parameters: ["a", "b"],
            },
          }),
        ];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes).toHaveLength(1);
        expect(changes[0].type).toBe(ChunkChangeType.MODIFIED);
      });

      it("should detect export status change", () => {
        const oldChunks = [
          createChunk({
            name: "func",
            metadata: { isExported: false, isAsync: false, parameters: [] },
          }),
        ];
        const newChunks = [
          createChunk({
            name: "func",
            metadata: { isExported: true, isAsync: false, parameters: [] },
          }),
        ];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes).toHaveLength(1);
        expect(changes[0].type).toBe(ChunkChangeType.MODIFIED);
      });

      it("should detect async status change", () => {
        const oldChunks = [
          createChunk({
            name: "func",
            metadata: { isExported: false, isAsync: false, parameters: [] },
          }),
        ];
        const newChunks = [
          createChunk({
            name: "func",
            metadata: { isExported: false, isAsync: true, parameters: [] },
          }),
        ];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes).toHaveLength(1);
        expect(changes[0].type).toBe(ChunkChangeType.MODIFIED);
      });

      it("should detect JSDoc changes", () => {
        const oldChunks = [
          createChunk({
            name: "func",
            metadata: {
              jsDoc: "/** Old documentation */",
              isExported: false,
              isAsync: false,
              parameters: [],
            },
          }),
        ];
        const newChunks = [
          createChunk({
            name: "func",
            metadata: {
              jsDoc: "/** New documentation */",
              isExported: false,
              isAsync: false,
              parameters: [],
            },
          }),
        ];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes).toHaveLength(1);
        expect(changes[0].type).toBe(ChunkChangeType.MODIFIED);
      });

      it("should detect parameter changes", () => {
        const oldChunks = [
          createChunk({
            name: "func",
            metadata: {
              isExported: false,
              isAsync: false,
              parameters: ["a", "b"],
            },
          }),
        ];
        const newChunks = [
          createChunk({
            name: "func",
            metadata: {
              isExported: false,
              isAsync: false,
              parameters: ["a", "b", "c"],
            },
          }),
        ];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes).toHaveLength(1);
        expect(changes[0].type).toBe(ChunkChangeType.MODIFIED);
      });
    });

    describe("complex change scenarios", () => {
      it("should detect mix of added, removed, and modified chunks", () => {
        const oldChunks = [
          createChunk({ name: "unchanged" }),
          createChunk({ name: "toBeRemoved" }),
          createChunk({ name: "toBeModified", code: "old code" }),
        ];
        const newChunks = [
          createChunk({ name: "unchanged" }),
          createChunk({ name: "toBeModified", code: "new code" }),
          createChunk({ name: "newlyAdded", id: "new-id" }),
        ];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes).toHaveLength(3);

        const added = changes.filter((c) => c.type === ChunkChangeType.ADDED);
        const removed = changes.filter(
          (c) => c.type === ChunkChangeType.REMOVED,
        );
        const modified = changes.filter(
          (c) => c.type === ChunkChangeType.MODIFIED,
        );

        expect(added).toHaveLength(1);
        expect(removed).toHaveLength(1);
        expect(modified).toHaveLength(1);

        expect(added[0].chunkName).toBe("newlyAdded");
        expect(removed[0].chunkName).toBe("toBeRemoved");
        expect(modified[0].chunkName).toBe("toBeModified");
      });

      it("should handle chunk renaming (shows as remove + add)", () => {
        const oldChunks = [createChunk({ name: "oldName" })];
        const newChunks = [createChunk({ name: "newName", id: "new-id" })];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes).toHaveLength(2);
        expect(changes.some((c) => c.type === ChunkChangeType.REMOVED)).toBe(
          true,
        );
        expect(changes.some((c) => c.type === ChunkChangeType.ADDED)).toBe(
          true,
        );
      });

      it("should detect reordering as no change if content identical", () => {
        const oldChunks = [
          createChunk({ name: "func1" }),
          createChunk({ name: "func2" }),
        ];
        const newChunks = [
          createChunk({ name: "func2" }),
          createChunk({ name: "func1" }),
        ];

        const changes = detectChunkChanges(oldChunks, newChunks);

        // Order shouldn't matter - content is the same
        expect(changes).toHaveLength(0);
      });
    });

    describe("matching strategy", () => {
      it("should match chunks by unique identifier (filePath + scopePath)", () => {
        const oldChunks = [
          createChunk({
            name: "process",
            filePath: "/src/service1.ts",
            scopePath: ["Service", "process"],
          }),
          createChunk({
            name: "process",
            filePath: "/src/service2.ts",
            scopePath: ["OtherService", "process"],
          }),
        ];
        const newChunks = [
          createChunk({
            name: "process",
            filePath: "/src/service1.ts",
            scopePath: ["Service", "process"],
            code: "MODIFIED",
          }),
          createChunk({
            name: "process",
            filePath: "/src/service2.ts",
            scopePath: ["OtherService", "process"],
          }),
        ];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes).toHaveLength(1);
        expect(changes[0].chunkName).toBe("process");
        expect(changes[0].filePath).toBe("/src/service1.ts");
      });

      it("should handle chunks with same name in different scopes", () => {
        const oldChunks = [
          createChunk({ name: "helper", scopePath: ["outer", "helper"] }),
          createChunk({ name: "helper", scopePath: ["inner", "helper"] }),
        ];
        const newChunks = [
          createChunk({ name: "helper", scopePath: ["outer", "helper"] }),
          createChunk({
            name: "helper",
            scopePath: ["inner", "helper"],
            code: "CHANGED",
          }),
        ];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes).toHaveLength(1);
        expect(changes[0].newChunk?.scopePath).toEqual(["inner", "helper"]);
      });
    });

    describe("edge cases", () => {
      it("should handle null or undefined arrays", () => {
        // @ts-expect-error Testing runtime behavior
        expect(() => detectChunkChanges(null, [])).not.toThrow();

        // @ts-expect-error Testing runtime behavior
        expect(() => detectChunkChanges([], null)).not.toThrow();

        // @ts-expect-error Testing runtime behavior
        expect(() => detectChunkChanges(undefined, [])).not.toThrow();
      });

      it("should handle very large chunk arrays efficiently", () => {
        const oldChunks = Array(1000)
          .fill(null)
          .map((_, i) => createChunk({ name: `func${i}`, id: `id${i}` }));
        const newChunks = Array(1000)
          .fill(null)
          .map((_, i) => createChunk({ name: `func${i}`, id: `id${i}` }));

        const startTime = Date.now();
        const changes = detectChunkChanges(oldChunks, newChunks);
        const duration = Date.now() - startTime;

        expect(changes).toHaveLength(0);
        expect(duration).toBeLessThan(1000); // Should complete within 1 second
      });

      it("should handle chunks with very long code strings", () => {
        const longCode = "a".repeat(100000);
        const oldChunks = [createChunk({ code: longCode })];
        const newChunks = [createChunk({ code: longCode })];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes).toHaveLength(0);
      });

      it("should handle chunks with special characters in names", () => {
        const oldChunks = [
          createChunk({ name: "<anonymous>", scopePath: ["<anonymous>"] }),
        ];
        const newChunks = [
          createChunk({
            name: "<anonymous>",
            scopePath: ["<anonymous>"],
            code: "CHANGED",
          }),
        ];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes).toHaveLength(1);
        expect(changes[0].chunkName).toBe("<anonymous>");
      });

      it("should handle chunks with empty scope paths", () => {
        const oldChunks = [createChunk({ scopePath: [] })];
        const newChunks = [createChunk({ scopePath: [] })];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes).toHaveLength(0);
      });
    });

    describe("change metadata", () => {
      it("should include both old and new chunks in MODIFIED change", () => {
        const oldChunks = [createChunk({ code: "old" })];
        const newChunks = [createChunk({ code: "new" })];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes[0].oldChunk?.code).toBe("old");
        expect(changes[0].newChunk?.code).toBe("new");
      });

      it("should include correct filePath in all change types", () => {
        const filePath = "/src/test/module.ts";
        const oldChunks = [
          createChunk({ name: "toRemove", filePath }),
          createChunk({ name: "toModify", filePath, code: "old" }),
        ];
        const newChunks = [
          createChunk({ name: "toModify", filePath, code: "new" }),
          createChunk({ name: "toAdd", filePath, id: "new-id" }),
        ];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes.every((c) => c.filePath === filePath)).toBe(true);
      });

      it("should preserve chunk type in change metadata", () => {
        const oldChunks = [
          createChunk({ type: ChunkType.CLASS, name: "MyClass" }),
        ];
        const newChunks = [
          createChunk({
            type: ChunkType.CLASS,
            name: "MyClass",
            code: "MODIFIED",
          }),
        ];

        const changes = detectChunkChanges(oldChunks, newChunks);

        expect(changes[0].oldChunk?.type).toBe(ChunkType.CLASS);
        expect(changes[0].newChunk?.type).toBe(ChunkType.CLASS);
      });
    });
  });
});
