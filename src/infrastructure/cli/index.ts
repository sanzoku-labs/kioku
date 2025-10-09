#!/usr/bin/env bun

/**
 * Context Tool CLI Entry Point
 *
 * Command-line interface for Context Tool operations.
 */

import { initCommand } from "./commands/init";
import { serveCommand } from "./commands/serve";
import { showCommand } from "./commands/show";
import { logger } from "./logger";

async function main(): Promise<void> {
  const command = process.argv[2];

  try {
    switch (command) {
      case "init":
        await initCommand();
        break;

      case "serve":
        await serveCommand();
        break;

      case "show":
        await showCommand();
        break;

      case "help":
      case "--help":
      case "-h":
        showHelp();
        break;

      default:
        // eslint-disable-next-line no-console -- CLI output is acceptable
        console.log("Unknown command:", command || "(none)");
        // eslint-disable-next-line no-console -- CLI output is acceptable
        console.log("Run 'context-tool help' for usage information.\n");
        showHelp();
        process.exit(1);
    }
  } catch (error) {
    logger.error("Command failed", { command, error });
    process.exit(1);
  }
}

function showHelp(): void {
  // eslint-disable-next-line no-console -- CLI output is acceptable
  console.log(`
Context Tool - AI-Powered Context Management for Coding Assistants

Usage: context-tool <command>

Commands:
  init          Initialize Context Tool in the current project
  serve         Start MCP server to serve context to Claude Desktop
  show          Display context status and usage information
  help          Show this help message

Examples:
  context-tool init              # Initialize in current directory
  context-tool serve             # Start MCP server
  context-tool show              # Show context status

For more information, visit: https://github.com/yourusername/context-tool
`);
}

main();
