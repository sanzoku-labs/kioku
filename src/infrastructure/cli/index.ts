#!/usr/bin/env bun

/**
 * Kioku CLI Entry Point
 *
 * Command-line interface for Kioku operations.
 */

import { initCommand } from "./commands/init";
import { serveCommand } from "./commands/serve";
import { showCommand } from "./commands/show";
import { statusCommand } from "./commands/status";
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

      case "status":
        await statusCommand();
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
        console.log("Run 'kioku help' for usage information.\n");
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
Kioku - AI-Powered Context Memory for Developers

Usage: kioku <command>

Commands:
  init          Initialize Kioku in the current project
  serve         Start MCP server to serve context to AI assistants
  show          Display context status and usage information
  status        Show system health and diagnostics
  help          Show this help message

Examples:
  kioku init              # Initialize in current directory
  kioku serve             # Start MCP server
  kioku show              # Show context status
  kioku status            # Show system health

For more information, visit: https://github.com/sanzoku-labs/kioku
`);
}

main();
