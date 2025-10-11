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
import { dashboardCommand } from "./commands/dashboard";
import { logger } from "./logger";

async function main(): Promise<void> {
  const command = process.argv[2];
  const args = process.argv.slice(3);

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

      case "dashboard": {
        // Parse dashboard options
        const options: {
          port?: number;
          apiPort?: number;
          noBrowser?: boolean;
        } = {};

        for (let i = 0; i < args.length; i++) {
          const arg = args[i];
          const nextArg = args[i + 1];

          if (arg === "--port" && nextArg) {
            options.port = parseInt(nextArg, 10);
            i++;
          } else if (arg === "--api-port" && nextArg) {
            options.apiPort = parseInt(nextArg, 10);
            i++;
          } else if (arg === "--no-browser") {
            options.noBrowser = true;
          }
        }

        await dashboardCommand(options);
        break;
      }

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

Usage: kioku <command> [options]

Commands:
  init          Initialize Kioku in the current project
  serve         Start MCP server to serve context to AI assistants
  show          Display context status and usage information
  status        Show system health and diagnostics
  dashboard     Start visual dashboard web interface
  help          Show this help message

Dashboard Options:
  --port <number>         Dashboard port (default: 3456)
  --api-port <number>     API port (default: 9090)
  --no-browser            Don't auto-open browser

Examples:
  kioku init                        # Initialize in current directory
  kioku serve                       # Start MCP server
  kioku show                        # Show context status
  kioku status                      # Show system health
  kioku dashboard                   # Start dashboard (auto-opens browser)
  kioku dashboard --no-browser      # Start dashboard without opening browser
  kioku dashboard --port 8080       # Start dashboard on custom port

For more information, visit: https://github.com/sanzoku-labs/kioku
`);
}

main();
