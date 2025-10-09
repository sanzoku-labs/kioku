# Implementation Plan: Context Tool MVP

**Branch**: `001-context-tool-mvp` | **Date**: 2025-01-15 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `.specify/specs/001-context-tool-mvp/spec.md`

**Note**: This template is filled in by the `/speckit.plan` command. See `.specify/templates/commands/plan.md` for the execution workflow.

## Summary

Context Tool is an MCP (Model Context Protocol) stdio server that provides persistent, self-enriching context management for AI coding assistants. It eliminates the "context amnesia" problem by automatically tracking coding sessions, extracting learnings, and enabling semantic search across accumulated knowledge. The system uses rules-based discovery extraction, OpenAI embeddings for RAG search, and intelligent context window management to ensure AI assistants get progressively smarter about projects without any manual intervention.

## Technical Context

**Language/Version**: TypeScript 5.x, Bun runtime (not Node.js)  
**Primary Dependencies**: @modelcontextprotocol/sdk, chromadb, @babel/parser, yaml, zod, winston (Note: SQLite via bun:sqlite built-in, not npm package)  
**Storage**: SQLite (sessions/discoveries), Chroma vector DB (embeddings), YAML files (project context)  
**Testing**: Vitest with 90%+ coverage requirement  
**Target Platform**: macOS/Linux/Windows local development, MCP stdio server (not HTTP)  
**Project Type**: Single TypeScript project with CLI + MCP server + background services  
**Performance Goals**: Init <2min (500 files), search <2s, MCP start <5s, auto-save <1s  
**Constraints**: Local-first (no cloud), OpenAI API only for embeddings, context window <80%, no blocking operations  
**Scale/Scope**: Single user, TypeScript/JavaScript projects only, 500-1000 files typical, 100k token context window

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

### Principle Alignment

**1. Transparency First** ✅ PASS
- All context sources traceable via MCP resource URIs
- Logging shows context loading, scoring, pruning decisions
- CLI commands (`show`, `status`) provide full visibility
- Tool responses include metadata (source, date, relevance)

**2. Zero Manual Intervention** ✅ PASS
- Auto-detect session lifecycle via MCP connection events
- Auto-save on disconnect/inactivity (no user prompts)
- Auto-extract discoveries in background
- Auto-generate embeddings asynchronously
- Only `init` command required for setup

**3. Progressive Intelligence** ✅ PASS
- Discovery extraction enriches context after each session
- Embeddings enable semantic search of past work
- Archive (not delete) ensures no information loss
- project.yaml grows with patterns, rules, decisions

**4. Smart Resource Management** ✅ PASS
- Context scorer runs every 5 minutes
- Pruner activates at 80% threshold automatically
- Score-based archival (recency + access frequency)
- Archived items remain searchable via RAG

**5. Simplicity Over Features** ✅ PASS
- MVP scope adhered to (TypeScript/JavaScript only)
- Rules-based discovery (no AI extraction in MVP)
- No Git integration, multi-language, web UI, team features
- Defer nice-to-haves documented in spec

### Architecture Standards

**Onion Architecture** ✅ PASS
- Domain layer: Pure business logic (scoring, discovery patterns, rules)
- Application layer: Use cases (session tracking, context enrichment, search)
- Infrastructure layer: Storage, MCP server, CLI, background services, OpenAI API
- Dependency flow: Infrastructure → Application → Domain

**Separation of Concerns** ✅ PASS
- `/domain` - Pure functions (calculations, rules, models)
- `/application` - Orchestration (use-cases, services, ports)
- `/infrastructure` - I/O (storage, MCP, CLI, background, external APIs)
- No circular dependencies

**Functional Programming** ✅ PASS
- Domain layer 100% pure functions (no I/O)
- Immutability with copy-on-write updates
- Separate actions (I/O) from calculations (pure logic)
- Push side effects to infrastructure edges

### Code Quality Standards

**TypeScript Strict Mode** ✅ PASS
- `strict: true` in tsconfig.json
- No `any` types (unless justified with comments)
- Explicit return types on all public functions
- Interfaces for extensibility

**Testing Requirements** ✅ PASS
- Vitest test runner configured
- TDD workflow: Red-Green-Refactor
- 90%+ coverage requirement (higher than constitution's 80%)
- Unit tests for domain, integration tests for workflows

**Error Handling** ✅ PASS
- All async operations wrapped in try-catch
- Errors logged with context (what, where, why)
- Custom error classes for different types
- User-friendly messages (no raw stack traces)

### Security & Privacy

**API Keys** ✅ PASS
- Environment variables for OPENAI_API_KEY
- Never committed to git
- Clear error messages when missing
- Config files in .gitignore

**Local-First Data** ✅ PASS
- All data in `.context/` directory locally
- No cloud storage or telemetry
- User owns all data
- Can delete anytime

### GATE RESULT: ✅ ALL CHECKS PASSED

No violations detected. Proceed to Phase 0 research.

## Project Structure

### Documentation (this feature)

```
.specify/specs/001-context-tool-mvp/
├── spec.md              # Feature specification (input)
├── plan.md              # This file (/speckit.plan command output)
├── research.md          # Phase 0 output (/speckit.plan command)
├── data-model.md        # Phase 1 output (/speckit.plan command)
├── quickstart.md        # Phase 1 output (/speckit.plan command)
├── contracts/           # Phase 1 output (/speckit.plan command)
│   ├── mcp-resources.md # MCP resource definitions
│   └── mcp-tools.md     # MCP tool definitions
└── tasks.md             # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

```
src/
├── domain/                       # 🟢 Pure business logic (INNERMOST)
│   ├── models/                   # Data structures, types
│   │   ├── ProjectContext.ts     # Project metadata structure
│   │   ├── Session.ts            # Session data model
│   │   ├── Discovery.ts          # Discovery types
│   │   └── ContextItem.ts        # Scored context items
│   ├── calculations/             # Pure functions (no I/O)
│   │   ├── context-scoring.ts    # Score calculation (recency + access)
│   │   └── token-counting.ts     # Token count estimation
│   └── rules/                    # Business rules (pure)
│       ├── discovery-patterns.ts # Regex patterns for extraction
│       └── pruning-rules.ts      # Pruning threshold logic
│
├── application/                  # 🟡 Application logic (MIDDLE)
│   ├── use-cases/                # Orchestrate domain logic
│   │   ├── InitializeProject.ts  # Project scanning & setup
│   │   ├── TrackSession.ts       # Session lifecycle management
│   │   ├── SearchContext.ts      # RAG search orchestration
│   │   ├── ExtractDiscoveries.ts # Discovery extraction workflow
│   │   ├── EnrichContext.ts      # Context enrichment workflow
│   │   └── PruneContext.ts       # Context pruning workflow
│   ├── services/                 # Application services
│   │   ├── SessionManager.ts     # Session state management
│   │   ├── ContextManager.ts     # Context window management
│   │   └── FileAccessTracker.ts  # Track file access for scoring
│   └── ports/                    # Interfaces for adapters
│       ├── IStorage.ts           # Storage abstraction
│       ├── IVectorDB.ts          # Vector database abstraction
│       └── IEmbedding.ts         # Embedding service abstraction
│
├── infrastructure/               # 🔴 External world (OUTERMOST)
│   ├── storage/                  # Database, file I/O
│   │   ├── yaml-handler.ts       # YAML read/write (project.yaml)
│   │   ├── sqlite-adapter.ts     # SQLite operations
│   │   └── chroma-adapter.ts     # Chroma vector DB operations
│   ├── mcp/                      # MCP server, protocol
│   │   ├── server.ts             # MCP server entry point
│   │   ├── resources/            # MCP resources
│   │   │   ├── ProjectResource.ts
│   │   │   ├── ModuleResource.ts
│   │   │   └── SessionResource.ts
│   │   └── tools/                # MCP tools
│   │       ├── ContextSearchTool.ts
│   │       ├── ReadFileTool.ts
│   │       └── GrepCodebaseTool.ts
│   ├── cli/                      # Command-line interface
│   │   ├── index.ts              # CLI entry point
│   │   ├── commands/
│   │   │   ├── init.ts           # context-tool init
│   │   │   ├── serve.ts          # context-tool serve
│   │   │   ├── show.ts           # context-tool show
│   │   │   └── status.ts         # context-tool status
│   │   └── logger.ts             # Winston logger setup
│   ├── background/               # Background services
│   │   ├── ContextScorer.ts      # Runs every 5 minutes
│   │   ├── ContextPruner.ts      # Activates at 80% threshold
│   │   └── EmbeddingsGenerator.ts # Async embeddings creation
│   └── external/                 # OpenAI, Anthropic APIs
│       └── OpenAIClient.ts       # OpenAI embeddings API
│
└── shared/                       # Utilities, types, constants
    ├── types/                    # Shared TypeScript types
    │   ├── Config.ts             # Configuration types
    │   └── Common.ts             # Common utility types
    ├── utils/                    # Pure utility functions
    │   ├── path-resolver.ts      # Path manipulation
    │   └── validation.ts         # Zod schemas
    └── errors/                   # Custom error classes
        ├── ConfigError.ts
        ├── StorageError.ts
        └── MCPError.ts

tests/
├── unit/                         # Unit tests (mirror src/)
│   ├── domain/
│   │   ├── calculations/
│   │   │   └── context-scoring.test.ts
│   │   └── rules/
│   │       └── discovery-patterns.test.ts
│   ├── application/
│   │   └── use-cases/
│   │       └── ExtractDiscoveries.test.ts
│   └── infrastructure/
│       └── storage/
│           └── yaml-handler.test.ts
└── integration/                  # Integration tests
    ├── full-workflow.test.ts     # End-to-end workflow
    └── mcp-server.test.ts        # MCP integration

.context/                         # Local context storage (gitignored)
├── project.yaml                  # Project context (human-editable)
├── sessions.db                   # SQLite database
└── chroma/                       # Chroma vector DB data
```

**Structure Decision**: Single TypeScript project following onion architecture. The structure enforces dependency flow (Infrastructure → Application → Domain) with clear separation of concerns. Domain contains 100% pure functions, Application orchestrates workflows, and Infrastructure handles all I/O and external systems. This aligns with functional programming principles from Grokking Simplicity and constitution requirements.

## Complexity Tracking

*Fill ONLY if Constitution Check has violations that must be justified*

**No violations detected.** This section is intentionally left empty as all constitution checks passed.
