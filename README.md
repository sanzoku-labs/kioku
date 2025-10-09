# Kioku - AI Context Memory for Developers

**Kioku** (記憶, Japanese for "memory") is an MCP (Model Context Protocol) server that provides persistent, self-enriching context management for AI coding assistants.

## What Problem Does This Solve?

- **AI assistants forget** your project between sessions
- **You waste 10-15 minutes** every session re-explaining your architecture  
- **Context windows saturate** with irrelevant information
- **No learning accumulation** across coding sessions

**Kioku's Promise:** Zero manual context management while your AI gets progressively smarter about your project.

---

## Quick Start

### 1. Install Dependencies & Build

```bash
cd /Users/sovanaryththorng/sanzoku_labs/kioku
bun install
bun run build
```

### 2. Initialize Your Project

```bash
# Navigate to your project
cd ~/path/to/your-project

# Initialize Kioku (creates .context/ directory)
bun /Users/sovanaryththorng/sanzoku_labs/kioku/dist/infrastructure/cli/index.js init
```

### 3. Configure with Your Editor

**See [SETUP.md](./SETUP.md) for detailed configuration instructions for:**
- ✅ Zed Editor
- ✅ Claude Code (Terminal/CLI)

Quick summary - add to your MCP config:

**Zed:** `~/.config/zed/mcp.json`  
**Claude Code:** `~/.claude/claude_desktop_config.json`

```json
{
  "mcpServers": {
    "kioku": {
      "command": "bun",
      "args": [
        "/Users/sovanaryththorng/sanzoku_labs/kioku/dist/infrastructure/cli/index.js",
        "serve"
      ],
      "env": {
        "OPENAI_API_KEY": "sk-...",
        "ANTHROPIC_API_KEY": "sk-ant-..."
      }
    }
  }
}
```

### 4. Start Coding!

Open your project in Zed or Claude Code. Your AI assistant now has access to:

**Resources:**
- `context://project` - Project-level context (tech stack, patterns)
- `context://modules` - Module documentation (components, services)
- `context://session_history` - Recent session summaries

**Tools:**
- `context_search` - Semantic search across project context
- `read_file` - Read files with access tracking
- `grep_codebase` - Pattern search with tracking

---

## How It Works

### Session 1
1. You initialize Kioku: `kioku init`
2. AI scans your project structure
3. Basic context available (file tree, tech stack)

### Session 2+
1. After each session, Kioku extracts discoveries:
   - Architecture patterns you discussed
   - Coding conventions you established  
   - Gotchas and workarounds you found
   - Business rules you explained

2. These discoveries enrich `.context/project.yaml`

3. Next session, AI automatically knows:
   - Your project's architecture
   - Your team's conventions
   - Past decisions and context
   - Module-specific patterns

### Result
**By session 10:** Your AI assistant answers questions like a senior team member who's been on the project for months.

**Your manual context setup time:** 0 minutes

---

## Architecture

Kioku follows **Onion Architecture** with **Functional Programming** principles:

```
Infrastructure (🔴)  ← I/O, MCP Server, Storage
    ↓
Application (🟡)     ← Use Cases, Orchestration  
    ↓
Domain (🟢)          ← Pure Business Logic
```

**Key Principles:**
- ✅ Domain = 100% pure functions (no I/O)
- ✅ Dependencies point inward only
- ✅ Immutable data structures
- ✅ Comprehensive test coverage (90%+)

See [CLAUDE.md](./CLAUDE.md) for full development guide.

---

## CLI Commands

### `init`
Initialize context for current project
```bash
kioku init
```

### `serve`
Start MCP server (used by editors automatically)
```bash
kioku serve
```

### `show`
Display current project context
```bash
kioku show
```

### `status`
Show Kioku system health and diagnostics
```bash
kioku status
```

---

## Development

### Running Tests
```bash
bun test                  # Run all tests
bun test --watch          # Watch mode
bun test --coverage       # With coverage report
```

### Quality Gates
```bash
bun run quality-gate      # Type check + lint + tests
bun run type-check        # TypeScript strict mode
bun run lint              # ESLint (includes architecture boundaries)
bun run lint:fix          # Auto-fix issues
```

### Build
```bash
bun run build             # Compile TypeScript to dist/
```

---

## Project Structure

```
kioku/
├── src/
│   ├── domain/              # 🟢 Pure business logic
│   │   ├── models/          # Data structures
│   │   ├── calculations/    # Pure functions
│   │   └── rules/           # Business rules
│   │
│   ├── application/         # 🟡 Application logic
│   │   ├── use-cases/       # Feature workflows
│   │   ├── services/        # Application services
│   │   └── ports/           # Interfaces
│   │
│   └── infrastructure/      # 🔴 External world
│       ├── mcp/             # MCP server
│       ├── storage/         # Database, file I/O
│       ├── cli/             # Commands
│       └── external/        # OpenAI, Anthropic APIs
│
├── tests/
│   ├── unit/                # Unit tests (90%+ coverage)
│   └── integration/         # Integration tests
│
├── .specify/                # Spec-Driven Development
│   ├── memory/
│   │   └── constitution.md  # Project principles
│   └── specs/
│       └── 001-kioku-mvp/
│           ├── spec.md      # Feature requirements
│           ├── plan.md      # Technical design
│           └── tasks.md     # Implementation tasks
│
├── SETUP.md                 # Configuration guide
└── CLAUDE.md                # AI development guide
```

---

## Tech Stack

**Runtime:** Bun  
**Language:** TypeScript (strict mode)  
**MCP SDK:** @modelcontextprotocol/sdk  
**Storage:** SQLite + YAML + ChromaDB (local)  
**Embeddings:** OpenAI (text-embedding-3-small)  
**Testing:** Vitest  
**Linting:** ESLint (with architecture boundary enforcement)

---

## Requirements

- **Bun** v1.1.29+ (runtime)
- **OpenAI API Key** (for embeddings)
- **Anthropic API Key** (optional, for future AI extraction)
- **Supported Editors:**
  - Zed Editor
  - Claude Code (CLI)

---

## MVP Scope

**In Scope:**
- ✅ TypeScript/JavaScript projects
- ✅ Rules-based discovery extraction
- ✅ OpenAI embeddings
- ✅ Local SQLite + ChromaDB
- ✅ Single user, local development

**Out of Scope (Post-MVP):**
- ❌ Multi-language support (Python, Go, Rust)
- ❌ AI-based extraction (GPT-4 refinement)
- ❌ Git integration (git_log, git_blame)
- ❌ Real-time file watching
- ❌ Web dashboard UI
- ❌ Team/collaboration features

---

## Documentation

- **[SETUP.md](./SETUP.md)** - Configuration guide for Zed/Claude Code
- **[CLAUDE.md](./CLAUDE.md)** - AI development guide (principles, architecture, TDD)
- **[.specify/memory/constitution.md](./.specify/memory/constitution.md)** - Project principles
- **[.specify/specs/001-context-tool-mvp/spec.md](./.specify/specs/001-context-tool-mvp/spec.md)** - Feature specification (legacy path)

---

## Testing Your Setup

### 1. Manual Server Test
```bash
cd ~/your-project-with-context
bun /path/to/kioku/dist/infrastructure/cli/index.js serve
```

You should see: `Server running on stdio`

### 2. View Context
```bash
cd ~/your-project-with-context
bun /path/to/kioku/dist/infrastructure/cli/index.js show
```

### 3. AI Integration
In your editor, ask your AI:
```
What resources are available from the Kioku MCP server?
```

---

## Contributing

This project follows **Spec-Driven Development**:

1. Read `.specify/memory/constitution.md` (principles)
2. Review `.specify/specs/001-context-tool-mvp/spec.md` (requirements)
3. Follow **Test-Driven Development** (tests before code)
4. Maintain **90%+ test coverage**
5. Respect **Onion Architecture** boundaries (enforced by ESLint)

See [CLAUDE.md](./CLAUDE.md) for full development workflow.

---

## License

MIT (or your preferred license)

---

## Support

**Issues:** https://github.com/sanzoku-labs/kioku/issues  
**Documentation:** See `.specify/specs/001-context-tool-mvp/` and project README

---

**Built with ❤️ using Bun, TypeScript, and MCP**

**Let your AI remember. Focus on building. 🚀**
