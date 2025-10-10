import { describe, it, expect } from "vitest";
import {
  extractChunks,
  ChunkType,
} from "@/domain/calculations/chunk-extractor";

describe("chunk-extractor", () => {
  describe("extractChunks", () => {
    const testFilePath = "/test/sample.ts";

    describe("function extraction", () => {
      it("should extract a top-level named function", () => {
        const code = `
function calculateScore(value: number): number {
  return value * 2;
}
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        expect(chunks).toHaveLength(1);
        expect(chunks[0]).toMatchObject({
          type: ChunkType.FUNCTION,
          name: "calculateScore",
          nestingLevel: 0,
          scopePath: ["calculateScore"],
          metadata: {
            signature: "calculateScore(value: number): number",
            isExported: false,
            isAsync: false,
            parameters: ["value"],
            returnType: "number",
          },
        });
        expect(chunks[0].code).toContain("calculateScore");
        expect(chunks[0].filePath).toBe(testFilePath);
        expect(chunks[0].id).toMatch(/^[0-9a-f-]{36}$/); // UUID format
      });

      it("should extract an exported function", () => {
        const code = `
export function processData(data: string[]): void {
  console.log(data);
}
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        expect(chunks).toHaveLength(1);
        expect(chunks[0].metadata.isExported).toBe(true);
        expect(chunks[0].name).toBe("processData");
      });

      it("should extract an async function", () => {
        const code = `
async function fetchData(): Promise<string> {
  return "data";
}
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        expect(chunks).toHaveLength(1);
        expect(chunks[0].metadata.isAsync).toBe(true);
        expect(chunks[0].name).toBe("fetchData");
      });

      it("should extract an arrow function assigned to const", () => {
        const code = `
const multiply = (a: number, b: number): number => {
  return a * b;
};
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        expect(chunks).toHaveLength(1);
        expect(chunks[0]).toMatchObject({
          type: ChunkType.FUNCTION,
          name: "multiply",
          metadata: {
            parameters: ["a", "b"],
          },
        });
      });

      it("should extract function with JSDoc comment", () => {
        const code = `
/**
 * Calculates the sum of two numbers
 * @param a - First number
 * @param b - Second number
 * @returns Sum of a and b
 */
function sum(a: number, b: number): number {
  return a + b;
}
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        expect(chunks).toHaveLength(1);
        expect(chunks[0].metadata.jsDoc).toContain("Calculates the sum");
        expect(chunks[0].metadata.jsDoc).toContain("@param");
      });

      it("should handle anonymous function expressions", () => {
        const code = `
const handler = function(event: Event) {
  console.log(event);
};
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        expect(chunks).toHaveLength(1);
        expect(chunks[0].name).toBe("handler"); // Use variable name
      });
    });

    describe("class extraction", () => {
      it("should extract a simple class with methods", () => {
        const code = `
class Calculator {
  add(a: number, b: number): number {
    return a + b;
  }

  subtract(a: number, b: number): number {
    return a - b;
  }
}
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        // Expect 3 chunks: class + 2 methods
        expect(chunks).toHaveLength(3);

        const classChunk = chunks.find((c) => c.type === ChunkType.CLASS);
        expect(classChunk).toBeDefined();
        expect(classChunk?.name).toBe("Calculator");
        expect(classChunk?.nestingLevel).toBe(0);
        expect(classChunk?.scopePath).toEqual(["Calculator"]);

        const methodChunks = chunks.filter((c) => c.type === ChunkType.METHOD);
        expect(methodChunks).toHaveLength(2);
        expect(methodChunks[0].name).toBe("add");
        expect(methodChunks[0].parentChunkId).toBe(classChunk?.id);
        expect(methodChunks[0].nestingLevel).toBe(1);
        expect(methodChunks[0].scopePath).toEqual(["Calculator", "add"]);
      });

      it("should extract exported class", () => {
        const code = `
export class UserService {
  constructor(private db: Database) {}

  findUser(id: string): User {
    return this.db.query(id);
  }
}
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        const classChunk = chunks.find((c) => c.type === ChunkType.CLASS);
        expect(classChunk?.metadata.isExported).toBe(true);
        expect(classChunk?.name).toBe("UserService");
      });

      it("should extract class with constructor", () => {
        const code = `
class Config {
  constructor(public readonly apiKey: string) {}
}
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        expect(chunks).toHaveLength(2); // class + constructor
        const constructorChunk = chunks.find((c) => c.name === "constructor");
        expect(constructorChunk).toBeDefined();
        expect(constructorChunk?.type).toBe(ChunkType.METHOD);
      });

      it("should handle abstract classes", () => {
        const code = `
abstract class BaseService {
  abstract process(): void;
}
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        expect(chunks).toHaveLength(2); // class + abstract method
        const classChunk = chunks[0];
        expect(classChunk.type).toBe(ChunkType.CLASS);
        expect(classChunk.name).toBe("BaseService");
      });
    });

    describe("line numbering and boundaries", () => {
      it("should track correct line numbers for single function", () => {
        const code = `
// Line 1
function test() {
  // Line 3
  return true;
  // Line 5
}
// Line 7
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        expect(chunks).toHaveLength(1);
        // Function body is lines 2-6 (0-indexed would be 1-5)
        expect(chunks[0].contentStartLine).toBeGreaterThanOrEqual(1);
        expect(chunks[0].contentEndLine).toBeLessThanOrEqual(7);
      });

      it("should include context lines around function", () => {
        const code = `
// Context before
const config = {};

function process(data: string) {
  return data.toUpperCase();
}

// Context after
const result = process("test");
        `.trim();

        const chunks = extractChunks(code, testFilePath, { contextLines: 1 });

        expect(chunks).toHaveLength(1);
        const chunk = chunks[0];

        // With context, should include surrounding lines
        expect(chunk.startLine).toBeLessThan(chunk.contentStartLine);
        expect(chunk.endLine).toBeGreaterThan(chunk.contentEndLine);
        expect(chunk.code).toContain("Context before");
        expect(chunk.code).toContain("Context after");
      });

      it("should handle context lines at file boundaries", () => {
        const code = `function first() { return 1; }`;

        const chunks = extractChunks(code, testFilePath, { contextLines: 5 });

        expect(chunks).toHaveLength(1);
        // Context shouldn't go below line 1
        expect(chunks[0].startLine).toBeGreaterThanOrEqual(1);
      });
    });

    describe("code content extraction", () => {
      it("should include full function body in code property", () => {
        const code = `
function complex(items: string[]): number {
  let count = 0;
  for (const item of items) {
    if (item.length > 5) {
      count++;
    }
  }
  return count;
}
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        expect(chunks).toHaveLength(1);
        expect(chunks[0].code).toContain("function complex");
        expect(chunks[0].code).toContain("let count = 0");
        expect(chunks[0].code).toContain("return count");
      });

      it("should preserve indentation in extracted code", () => {
        const code = `
class Formatter {
  format(text: string): string {
    return text
      .trim()
      .toLowerCase();
  }
}
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        const methodChunk = chunks.find((c) => c.name === "format");
        expect(methodChunk?.code).toContain("  format("); // Class method indentation
        expect(methodChunk?.code).toContain("    return"); // Method body indentation
      });
    });

    describe("metadata extraction", () => {
      it("should extract function signature", () => {
        const code = `
function process(
  data: string,
  options: Options
): Result {
  return { success: true };
}
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        expect(chunks[0].metadata.signature).toBe(
          "process(data: string, options: Options): Result",
        );
      });

      it("should extract multiple parameters", () => {
        const code = `
function calculate(a: number, b: number, c: number): number {
  return a + b + c;
}
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        expect(chunks[0].metadata.parameters).toEqual(["a", "b", "c"]);
      });

      it("should handle functions with no parameters", () => {
        const code = `function getTimestamp(): number { return Date.now(); }`;

        const chunks = extractChunks(code, testFilePath);

        expect(chunks[0].metadata.parameters).toEqual([]);
      });

      it("should extract return type", () => {
        const code = `function getValue(): Promise<string> { return Promise.resolve(""); }`;

        const chunks = extractChunks(code, testFilePath);

        expect(chunks[0].metadata.returnType).toBe("Promise<string>");
      });
    });

    describe("scope path tracking", () => {
      it("should track scope path for nested functions", () => {
        const code = `
function outer() {
  function inner() {
    return true;
  }
  return inner;
}
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        const outerChunk = chunks.find((c) => c.name === "outer");
        const innerChunk = chunks.find((c) => c.name === "inner");

        expect(outerChunk?.scopePath).toEqual(["outer"]);
        expect(innerChunk?.scopePath).toEqual(["outer", "inner"]);
        expect(innerChunk?.parentChunkId).toBe(outerChunk?.id);
      });

      it("should track scope path for class methods", () => {
        const code = `
class Service {
  process() {
    const helper = () => {};
    return helper;
  }
}
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        const classChunk = chunks.find((c) => c.type === ChunkType.CLASS);
        const methodChunk = chunks.find((c) => c.name === "process");
        const helperChunk = chunks.find((c) => c.name === "helper");

        expect(classChunk?.scopePath).toEqual(["Service"]);
        expect(methodChunk?.scopePath).toEqual(["Service", "process"]);
        expect(helperChunk?.scopePath).toEqual([
          "Service",
          "process",
          "helper",
        ]);
      });
    });

    describe("multiple top-level declarations", () => {
      it("should extract multiple functions from same file", () => {
        const code = `
function first() { return 1; }
function second() { return 2; }
function third() { return 3; }
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        expect(chunks).toHaveLength(3);
        expect(chunks[0].name).toBe("first");
        expect(chunks[1].name).toBe("second");
        expect(chunks[2].name).toBe("third");
        expect(chunks.every((c) => c.nestingLevel === 0)).toBe(true);
      });

      it("should extract mix of classes and functions", () => {
        const code = `
class User {}
function createUser() {}
class Product {}
function deleteProduct() {}
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        expect(chunks.length).toBeGreaterThanOrEqual(4);
        const types = chunks.map((c) => c.type);
        expect(types).toContain(ChunkType.CLASS);
        expect(types).toContain(ChunkType.FUNCTION);
      });
    });

    describe("edge cases", () => {
      it("should handle empty file", () => {
        const code = "";

        const chunks = extractChunks(code, testFilePath);

        expect(chunks).toHaveLength(0);
      });

      it("should handle file with only comments", () => {
        const code = `
// Just a comment
/* Another comment */
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        expect(chunks).toHaveLength(0);
      });

      it("should handle file with only imports", () => {
        const code = `
import { something } from './module';
import type { Type } from './types';
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        expect(chunks).toHaveLength(0);
      });

      it("should skip variable declarations without functions", () => {
        const code = `
const value = 42;
let name = "test";
const obj = { key: "value" };
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        expect(chunks).toHaveLength(0);
      });

      it("should generate unique IDs for all chunks", () => {
        const code = `
function a() {}
function b() {}
function c() {}
        `.trim();

        const chunks = extractChunks(code, testFilePath);

        const ids = chunks.map((c) => c.id);
        const uniqueIds = new Set(ids);
        expect(uniqueIds.size).toBe(chunks.length);
      });

      it("should set timestamps for all chunks", () => {
        const code = `function test() {}`;
        const beforeTime = new Date();

        const chunks = extractChunks(code, testFilePath);

        const afterTime = new Date();
        expect(chunks[0].createdAt).toBeInstanceOf(Date);
        expect(chunks[0].updatedAt).toBeInstanceOf(Date);
        expect(chunks[0].createdAt.getTime()).toBeGreaterThanOrEqual(
          beforeTime.getTime(),
        );
        expect(chunks[0].createdAt.getTime()).toBeLessThanOrEqual(
          afterTime.getTime(),
        );
      });
    });
  });
});
