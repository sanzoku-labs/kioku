/**
 * Chunk Extractor - AST-based code parsing
 * Extracts semantic chunks (functions, classes, methods) from source code
 */

import * as parser from "@babel/parser";
import traverse, { type NodePath } from "@babel/traverse";
import type {
  File,
  FunctionDeclaration,
  ClassDeclaration,
  ClassMethod,
  VariableDeclarator,
  Node,
} from "@babel/types";
import { v4 as uuidv4 } from "uuid";
import type { CodeChunk } from "@/domain/models/Chunk";
import { ChunkType } from "@/domain/models/Chunk";
import * as path from "path";

/**
 * Options for chunk extraction
 */
export interface ChunkExtractionOptions {
  minLines?: number; // Minimum lines for separate chunk (default: 5)
  maxLines?: number; // Maximum lines per chunk (default: 300)
  contextLines?: number; // Context lines around chunk (default: 3)
  maxNestingDepth?: number; // Max nesting depth for separate chunks (default: 3)
  fallbackToFile?: boolean; // Fallback to whole file on parse error (default: true)
}

/**
 * Re-export ChunkType for convenience
 */
export { ChunkType };

/**
 * Default extraction options
 */
const DEFAULT_OPTIONS: Required<ChunkExtractionOptions> = {
  minLines: 1, // Changed from 5 to 1 - extract even small functions for better granularity
  maxLines: 300,
  contextLines: 3,
  maxNestingDepth: 3,
  fallbackToFile: true,
};

/**
 * Internal chunk representation during extraction
 */
interface ChunkContext {
  id: string;
  type: ChunkType;
  name: string;
  node: Node;
  startLine: number;
  endLine: number;
  parentId?: string;
  nestingLevel: number;
  scopePath: string[];
  code: string;
  metadata: {
    signature?: string;
    jsDoc?: string;
    isExported: boolean;
    isAsync: boolean;
    parameters?: string[];
    returnType?: string;
  };
}

/**
 * Extract semantic chunks from source code using AST parsing
 *
 * @param code - Source code to parse
 * @param filePath - Absolute path to file
 * @param options - Extraction options
 * @returns Array of extracted code chunks
 */
export function extractChunks(
  code: string,
  filePath: string,
  options: ChunkExtractionOptions = {},
): CodeChunk[] {
  // Validate inputs
  if (!code || typeof code !== "string") {
    return [];
  }
  if (!filePath || typeof filePath !== "string") {
    filePath = "/unknown.ts";
  }

  // Merge options with defaults
  const opts = { ...DEFAULT_OPTIONS, ...options };

  try {
    // Parse code to AST
    const ast = parseCode(code, filePath);

    // Extract chunks from AST
    const chunks = extractChunksFromAST(ast, code, filePath, opts);

    // Filter chunks by size and nesting rules
    const filteredChunks = applyExtractionRules(chunks, opts);

    // Convert to CodeChunk format
    return convertToCodeChunks(filteredChunks, filePath, code, opts);
  } catch {
    // Parse error - fallback strategy
    if (opts.fallbackToFile && code.trim().length > 0) {
      return createFallbackChunk(code, filePath);
    }
    return [];
  }
}

/**
 * Parse source code to AST
 */
function parseCode(code: string, filePath: string): File {
  const isTypeScript = filePath.endsWith(".ts") || filePath.endsWith(".tsx");
  const isJSX = filePath.endsWith(".tsx") || filePath.endsWith(".jsx");

  return parser.parse(code, {
    sourceType: "module",
    plugins: [
      isTypeScript ? "typescript" : "flow",
      isJSX ? "jsx" : null,
      "decorators-legacy",
      "classProperties",
      "classPrivateProperties",
      "classPrivateMethods",
      "exportDefaultFrom",
      "exportNamespaceFrom",
      "dynamicImport",
      "nullishCoalescingOperator",
      "optionalChaining",
      "asyncGenerators",
      "bigInt",
      "numericSeparator",
    ].filter(Boolean) as parser.ParserPlugin[],
  });
}

/**
 * Extract chunks from AST
 */
function extractChunksFromAST(
  ast: File,
  code: string,
  _filePath: string,
  options: Required<ChunkExtractionOptions>,
): ChunkContext[] {
  const chunks: ChunkContext[] = [];
  const parentStack: { id: string; name: string; nestingLevel: number }[] = [];

  traverse(ast, {
    // Function declarations: function foo() {}
    FunctionDeclaration: {
      enter(path: NodePath<FunctionDeclaration>) {
        const chunk = extractFunctionChunk(path, code, parentStack, options);
        if (chunk) {
          chunks.push(chunk);
          parentStack.push({
            id: chunk.id,
            name: chunk.name,
            nestingLevel: chunk.nestingLevel,
          });
        }
      },
      exit() {
        if (parentStack.length > 0 && parentStack[parentStack.length - 1]) {
          parentStack.pop();
        }
      },
    },

    // Class declarations: class Foo {}
    ClassDeclaration: {
      enter(path: NodePath<ClassDeclaration>) {
        const chunk = extractClassChunk(path, code, parentStack, options);
        if (chunk) {
          chunks.push(chunk);
          parentStack.push({
            id: chunk.id,
            name: chunk.name,
            nestingLevel: chunk.nestingLevel,
          });
        }
      },
      exit() {
        if (parentStack.length > 0 && parentStack[parentStack.length - 1]) {
          parentStack.pop();
        }
      },
    },

    // Class methods: method() {}
    ClassMethod: {
      enter(path: NodePath<ClassMethod>) {
        const chunk = extractMethodChunk(path, code, parentStack, options);
        if (chunk) {
          chunks.push(chunk);
          parentStack.push({
            id: chunk.id,
            name: chunk.name,
            nestingLevel: chunk.nestingLevel,
          });
        }
      },
      exit() {
        if (parentStack.length > 0 && parentStack[parentStack.length - 1]) {
          parentStack.pop();
        }
      },
    },

    // TypeScript abstract/declare methods
    TSDeclareMethod: {
      enter(path: NodePath) {
        const chunk = extractMethodChunk(
          path as NodePath<ClassMethod>,
          code,
          parentStack,
          options,
        );
        if (chunk) {
          chunks.push(chunk);
          parentStack.push({
            id: chunk.id,
            name: chunk.name,
            nestingLevel: chunk.nestingLevel,
          });
        }
      },
      exit() {
        if (parentStack.length > 0 && parentStack[parentStack.length - 1]) {
          parentStack.pop();
        }
      },
    },

    // Arrow functions and function expressions assigned to variables
    VariableDeclarator: {
      enter(path: NodePath<VariableDeclarator>) {
        const init = path.node.init;
        if (
          init &&
          (init.type === "ArrowFunctionExpression" ||
            init.type === "FunctionExpression")
        ) {
          const chunk = extractVariableFunctionChunk(
            path,
            code,
            parentStack,
            options,
          );
          if (chunk) {
            chunks.push(chunk);
            parentStack.push({
              id: chunk.id,
              name: chunk.name,
              nestingLevel: chunk.nestingLevel,
            });
          }
        }
      },
      exit(path: NodePath<VariableDeclarator>) {
        const init = path.node.init;
        if (
          init &&
          (init.type === "ArrowFunctionExpression" ||
            init.type === "FunctionExpression") &&
          parentStack.length > 0
        ) {
          parentStack.pop();
        }
      },
    },
  });

  return chunks;
}

/**
 * Extract function declaration chunk
 */
function extractFunctionChunk(
  path: NodePath<FunctionDeclaration>,
  code: string,
  parentStack: { id: string; name: string; nestingLevel: number }[],
  options: Required<ChunkExtractionOptions>,
): ChunkContext | null {
  const node = path.node;
  const name = node.id?.name || "<anonymous>";

  // Check if this is exported
  const isExported =
    path.parent.type === "ExportNamedDeclaration" ||
    path.parent.type === "ExportDefaultDeclaration";

  // Get nesting level
  const nestingLevel = parentStack.length;

  // Get parent info
  const parent = parentStack[parentStack.length - 1];

  // Build scope path
  const scopePath = [...parentStack.map((p) => p.name), name];

  // Get location
  const startLine = node.loc?.start.line || 1;
  const endLine = node.loc?.end.line || 1;

  // Extract code
  const chunkCode = extractCodeFromNode(
    node,
    code,
    startLine,
    endLine,
    options.contextLines,
  );

  // Extract metadata
  const signature = extractFunctionSignature(node, code);
  const jsDoc = extractJSDoc(path, code);
  const returnType = extractReturnType(node, code);
  const metadata: ChunkContext["metadata"] = {
    isExported,
    isAsync: node.async || false,
    ...(signature && { signature }),
    ...(jsDoc && { jsDoc }),
    ...(returnType && { returnType }),
    parameters: node.params.map((p) =>
      p.type === "Identifier" ? p.name : "<pattern>",
    ),
  };

  return {
    id: uuidv4(),
    type: ChunkType.FUNCTION,
    name,
    node,
    startLine,
    endLine,
    ...(parent && { parentId: parent.id }),
    nestingLevel,
    scopePath,
    code: chunkCode,
    metadata,
  };
}

/**
 * Extract class declaration chunk
 */
function extractClassChunk(
  path: NodePath<ClassDeclaration>,
  code: string,
  parentStack: { id: string; name: string; nestingLevel: number }[],
  options: Required<ChunkExtractionOptions>,
): ChunkContext | null {
  const node = path.node;
  const name = node.id?.name || "<anonymous>";

  const isExported =
    path.parent.type === "ExportNamedDeclaration" ||
    path.parent.type === "ExportDefaultDeclaration";

  const nestingLevel = parentStack.length;
  const parent = parentStack[parentStack.length - 1];
  const scopePath = [...parentStack.map((p) => p.name), name];

  const startLine = node.loc?.start.line || 1;
  const endLine = node.loc?.end.line || 1;

  const chunkCode = extractCodeFromNode(
    node,
    code,
    startLine,
    endLine,
    options.contextLines,
  );

  const metadata: ChunkContext["metadata"] = {
    isExported,
    isAsync: false,
    parameters: [],
  };

  return {
    id: uuidv4(),
    type: ChunkType.CLASS,
    name,
    node,
    startLine,
    endLine,
    ...(parent && { parentId: parent.id }),
    nestingLevel,
    scopePath,
    code: chunkCode,
    metadata,
  };
}

/**
 * Extract class method chunk
 */
function extractMethodChunk(
  path: NodePath<ClassMethod>,
  code: string,
  parentStack: { id: string; name: string; nestingLevel: number }[],
  options: Required<ChunkExtractionOptions>,
): ChunkContext | null {
  const node = path.node;
  const key = node.key;
  const name = key.type === "Identifier" ? key.name : "<computed>";

  const nestingLevel = parentStack.length;
  const parent = parentStack[parentStack.length - 1];
  const scopePath = [...parentStack.map((p) => p.name), name];

  const startLine = node.loc?.start.line || 1;
  const endLine = node.loc?.end.line || 1;

  const chunkCode = extractCodeFromNode(
    node,
    code,
    startLine,
    endLine,
    options.contextLines,
  );

  const signature = extractMethodSignature(node, code);
  const jsDoc = extractJSDoc(path, code);
  const returnType = extractReturnType(node, code);
  const metadata: ChunkContext["metadata"] = {
    isExported: false,
    isAsync: node.async || false,
    ...(signature && { signature }),
    ...(jsDoc && { jsDoc }),
    ...(returnType && { returnType }),
    parameters: node.params.map((p) =>
      p.type === "Identifier" ? p.name : "<pattern>",
    ),
  };

  return {
    id: uuidv4(),
    type: ChunkType.METHOD,
    name,
    node,
    startLine,
    endLine,
    ...(parent && { parentId: parent.id }),
    nestingLevel,
    scopePath,
    code: chunkCode,
    metadata,
  };
}

/**
 * Extract variable function chunk (arrow functions, function expressions)
 */
function extractVariableFunctionChunk(
  path: NodePath<VariableDeclarator>,
  code: string,
  parentStack: { id: string; name: string; nestingLevel: number }[],
  options: Required<ChunkExtractionOptions>,
): ChunkContext | null {
  const node = path.node;
  const id = node.id;
  const init = node.init;

  if (
    !init ||
    (init.type !== "ArrowFunctionExpression" &&
      init.type !== "FunctionExpression")
  ) {
    return null;
  }

  const name = id.type === "Identifier" ? id.name : "<anonymous>";

  const isExported = path.parentPath?.parent?.type === "ExportNamedDeclaration";

  const nestingLevel = parentStack.length;
  const parent = parentStack[parentStack.length - 1];
  const scopePath = [...parentStack.map((p) => p.name), name];

  const startLine = init.loc?.start.line || 1;
  const endLine = init.loc?.end.line || 1;

  const chunkCode = extractCodeFromNode(
    init,
    code,
    startLine,
    endLine,
    options.contextLines,
  );

  const signature = extractFunctionSignature(init, code);
  const returnType = extractReturnType(init, code);
  const metadata: ChunkContext["metadata"] = {
    isExported,
    isAsync: init.async || false,
    ...(signature && { signature }),
    ...(returnType && { returnType }),
    parameters: init.params.map((p) =>
      p.type === "Identifier" ? p.name : "<pattern>",
    ),
  };

  return {
    id: uuidv4(),
    type: ChunkType.FUNCTION,
    name,
    node: init,
    startLine,
    endLine,
    ...(parent && { parentId: parent.id }),
    nestingLevel,
    scopePath,
    code: chunkCode,
    metadata,
  };
}

/**
 * Extract code for a node with context lines
 * Includes adjacent comment blocks beyond contextLines for better context
 */
function extractCodeFromNode(
  _node: Node,
  fullCode: string,
  startLine: number,
  endLine: number,
  contextLines: number,
): string {
  const lines = fullCode.split("\n");

  let contextStart = Math.max(1, startLine - contextLines);
  let contextEnd = Math.min(lines.length, endLine + contextLines);

  // Extend context to include adjacent comments and relevant code
  // Look backwards to include context
  let nonCommentCount = 0;
  for (let i = contextStart - 2; i >= 0; i--) {
    const line = lines[i];
    if (!line) continue;
    const trimmedLine = line.trim();
    if (
      trimmedLine.startsWith("//") ||
      trimmedLine.startsWith("/*") ||
      trimmedLine.startsWith("*")
    ) {
      contextStart = i + 1;
      nonCommentCount = 0; // Reset when we find a comment
    } else if (trimmedLine.length > 0) {
      // Non-comment, non-blank line
      contextStart = i + 1;
      nonCommentCount++;
      if (nonCommentCount >= 2) {
        // Stop after 2 non-comment lines
        break;
      }
    }
    // Continue through blank lines
  }

  // Look forwards to include context
  nonCommentCount = 0;
  for (let i = contextEnd; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const trimmedLine = line.trim();
    if (
      trimmedLine.startsWith("//") ||
      trimmedLine.startsWith("/*") ||
      trimmedLine.startsWith("*")
    ) {
      contextEnd = i + 1;
      nonCommentCount = 0; // Reset when we find a comment
    } else if (trimmedLine.length > 0) {
      // Non-comment, non-blank line
      nonCommentCount++;
      if (nonCommentCount >= 2) {
        // Stop after 2 non-comment lines
        break;
      }
      contextEnd = i + 1;
    }
    // Continue through blank lines
  }

  return lines.slice(contextStart - 1, contextEnd).join("\n");
}

/**
 * Extract function signature
 */
function extractFunctionSignature(
  node: Node,
  code: string,
): string | undefined {
  if (!node.loc) return undefined;

  const lines = code.split("\n");
  const startLine = node.loc.start.line - 1;
  const endLine = node.loc.end.line - 1;

  // Extract lines from function start to body
  let signature = "";
  for (let i = startLine; i <= Math.min(endLine, startLine + 10); i++) {
    if (i >= lines.length) break;
    const line = lines[i];
    if (!line) continue;
    signature += line + " ";
    if (line.includes("{") || line.includes("=>")) {
      break;
    }
  }

  // Clean up signature - remove body, keywords, normalize whitespace
  signature = signature
    .replace(/\{[^]*$/, "") // Remove everything after opening brace
    .replace(/=>[^]*$/, "") // Remove everything after arrow
    .replace(/\s+/g, " ") // Normalize whitespace
    .replace(/^export\s+/, "")
    .replace(/^async\s+/, "")
    .replace(/^function\s+/, "")
    .replace(/\(\s+/g, "(") // Remove space after opening paren
    .replace(/\s+\)/g, ")") // Remove space before closing paren
    .replace(/\s+:/g, ":") // Remove space before colon
    .replace(/:\s+/g, ": ") // Normalize space after colon
    .trim();

  // Signature format should include return type: functionName(param: type): returnType
  return signature || undefined;
}

/**
 * Extract method signature
 */
function extractMethodSignature(node: Node, code: string): string | undefined {
  return extractFunctionSignature(node, code);
}

/**
 * Extract JSDoc comment
 */
function extractJSDoc(path: NodePath, code: string): string | undefined {
  const node = path.node;
  if (!node.loc) return undefined;

  const lines = code.split("\n");
  const startLine = node.loc.start.line - 1;

  // Look backwards for JSDoc
  const jsDocLines: string[] = [];
  for (let i = startLine - 1; i >= 0; i--) {
    const line = lines[i];
    if (!line) continue;
    const trimmedLine = line.trim();
    if (trimmedLine.startsWith("*/")) {
      jsDocLines.unshift(trimmedLine);
      for (let j = i - 1; j >= 0; j--) {
        const commentLine = lines[j];
        if (!commentLine) continue;
        const trimmedComment = commentLine.trim();
        jsDocLines.unshift(trimmedComment);
        if (trimmedComment.startsWith("/**")) {
          return jsDocLines.join("\n");
        }
      }
      break;
    }
    if (
      trimmedLine.length > 0 &&
      !trimmedLine.startsWith("*") &&
      !trimmedLine.startsWith("//")
    ) {
      break;
    }
  }

  return undefined;
}

/**
 * Extract return type from TypeScript annotation
 */
function extractReturnType(node: Node, code: string): string | undefined {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if (!(node as any).returnType) return undefined;

  try {
    // Extract type from code
    const lines = code.split("\n");
    const startLine = node.loc?.start.line || 0;
    const endLine = node.loc?.end.line || 0;

    // Build the full function signature
    let fullSig = "";
    for (let i = startLine - 1; i < Math.min(endLine, startLine + 10); i++) {
      if (i >= lines.length) break;
      const line = lines[i];
      if (!line) continue;
      fullSig += line + " ";
      if (line.includes("{") || line.includes("=>")) {
        break;
      }
    }

    // Match return type: ): Type or ): Type<Generic>
    // Pattern: closing paren, colon, type annotation (before brace or arrow)
    // Need to handle generics with angle brackets
    const match = fullSig.match(/\)\s*:\s*([^{=]+?)(?=\s*[{=]|$)/);
    if (match && match[1]) {
      return match[1].trim();
    }
  } catch {
    // Ignore parse errors
  }

  return undefined;
}

/**
 * Apply extraction rules (nesting depth, min lines)
 */
function applyExtractionRules(
  chunks: ChunkContext[],
  options: Required<ChunkExtractionOptions>,
): ChunkContext[] {
  const filtered: ChunkContext[] = [];
  const mergedChunks = new Set<string>();

  for (const chunk of chunks) {
    // Skip if already merged
    if (mergedChunks.has(chunk.id)) continue;

    // Rule 1: Top-level chunks always included (nestingLevel === 0)
    if (chunk.nestingLevel === 0) {
      filtered.push(chunk);
      continue;
    }

    // Rule 2: Class methods (nestingLevel === 1 and type === METHOD) are always included
    // Methods are structural members of classes, not deeply nested functions
    if (chunk.nestingLevel === 1 && chunk.type === ChunkType.METHOD) {
      filtered.push(chunk);
      continue;
    }

    // Rule 3: Chunks exceeding maxNestingDepth are merged into parent
    if (chunk.nestingLevel > options.maxNestingDepth) {
      mergedChunks.add(chunk.id);
      // Merge into parent's code
      const parent = chunks.find((c) => c.id === chunk.parentId);
      if (parent && !mergedChunks.has(parent.id)) {
        // Parent will include this chunk's code
      }
      continue;
    }

    // Rule 4: Small nested chunks (< minLines) are merged into parent
    const lineCount = chunk.endLine - chunk.startLine + 1;
    if (lineCount < options.minLines) {
      mergedChunks.add(chunk.id);
      continue;
    }

    // Chunk passes all rules
    filtered.push(chunk);
  }

  return filtered;
}

/**
 * Convert ChunkContext to CodeChunk
 */
function convertToCodeChunks(
  contexts: ChunkContext[],
  filePath: string,
  code: string,
  options: Required<ChunkExtractionOptions>,
): CodeChunk[] {
  const now = new Date();

  return contexts.map((ctx) => {
    const lines = code.split("\n");
    const contextStart = Math.max(1, ctx.startLine - options.contextLines);
    const contextEnd = Math.min(
      lines.length,
      ctx.endLine + options.contextLines,
    );

    return {
      id: ctx.id,
      filePath,
      type: ctx.type,
      name: ctx.name,
      startLine: contextStart,
      endLine: contextEnd,
      contentStartLine: ctx.startLine,
      contentEndLine: ctx.endLine,
      code: ctx.code,
      ...(ctx.parentId && { parentChunkId: ctx.parentId }),
      nestingLevel: ctx.nestingLevel,
      scopePath: ctx.scopePath,
      metadata: {
        ...ctx.metadata,
        parameters: ctx.metadata.parameters || [],
      },
      createdAt: now,
      updatedAt: now,
    };
  });
}

/**
 * Create fallback chunk for unparseable code
 */
function createFallbackChunk(code: string, filePath: string): CodeChunk[] {
  const fileName = path.basename(filePath);
  const lines = code.split("\n");
  const now = new Date();

  return [
    {
      id: uuidv4(),
      filePath,
      type: ChunkType.FILE,
      name: fileName,
      startLine: 1,
      endLine: lines.length,
      contentStartLine: 1,
      contentEndLine: lines.length,
      code,
      nestingLevel: 0,
      scopePath: [fileName],
      metadata: {
        isExported: false,
        isAsync: false,
        parameters: [],
      },
      createdAt: now,
      updatedAt: now,
    },
  ];
}
