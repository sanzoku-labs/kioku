/**
 * Dashboard Command
 *
 * Starts the Kioku dashboard web server with REST API
 *
 * Usage: kioku dashboard [options]
 *
 * Options:
 *   --port <number>     Port for dashboard (default: 3456)
 *   --api-port <number> Port for API (default: 9090)
 *   --no-browser        Don't auto-open browser
 *
 * Layer: Infrastructure (CLI)
 */

import Fastify from "fastify";
import type { FastifyInstance } from "fastify";
import fastifyStatic from "@fastify/static";
import { join } from "path";
import { existsSync } from "fs";
import { logger } from "../logger";
import { registerApiRoutes } from "@infrastructure/monitoring/api-endpoints";
import { WorkspaceStorage } from "@infrastructure/storage/workspace-storage";

interface DashboardOptions {
  port?: number;
  apiPort?: number;
  noBrowser?: boolean;
}

/**
 * Start dashboard server
 */
export async function dashboardCommand(
  options: DashboardOptions = {},
): Promise<void> {
  const port = options.port || 3456;
  const apiPort = options.apiPort || 9090;
  const shouldOpenBrowser = !options.noBrowser;

  logger.info("Starting Kioku dashboard", { port, apiPort, shouldOpenBrowser });

  try {
    // Initialize workspace storage to get paths
    const workspaceRoot = process.cwd();
    const storage = new WorkspaceStorage(workspaceRoot);
    const contextDir = storage.getContextDir();

    // Get database paths
    const dbPath = join(contextDir, "kioku.db");
    const vectorDbPath = join(contextDir, "chroma");

    // Verify database exists
    if (!existsSync(dbPath)) {
      logger.error("Database not found. Run 'kioku init' first", { dbPath });
      console.error("❌ Database not found. Please run 'kioku init' first.");
      process.exit(1);
    }

    // Create API server
    const apiServer = await createApiServer(apiPort, dbPath, vectorDbPath);

    // Create dashboard server
    const dashboardServer = await createDashboardServer(port, apiPort);

    // Graceful shutdown
    const shutdown = async (signal: string): Promise<void> => {
      logger.info(`Received ${signal}, shutting down gracefully`);
      await apiServer.close();
      await dashboardServer.close();
      process.exit(0);
    };

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));

    // Log success
    const dashboardUrl = `http://localhost:${port}`;
    const apiUrl = `http://localhost:${apiPort}`;

    console.log("\n✅ Kioku Dashboard started successfully!\n");
    console.log(`📊 Dashboard: ${dashboardUrl}`);
    console.log(`🔌 API:       ${apiUrl}/api`);
    console.log("\nPress Ctrl+C to stop\n");

    // Auto-open browser
    if (shouldOpenBrowser) {
      await openBrowser(dashboardUrl);
    }

    // Keep process alive
    await new Promise(() => {}); // Never resolves
  } catch (error) {
    logger.error("Failed to start dashboard", { error });
    console.error("❌ Failed to start dashboard:", error);
    process.exit(1);
  }
}

/**
 * Create API server (REST endpoints)
 */
async function createApiServer(
  port: number,
  dbPath: string,
  vectorDbPath: string,
): Promise<FastifyInstance> {
  const server = Fastify({
    logger: false, // Use our custom logger
  });

  // Register API routes
  await registerApiRoutes(server, { dbPath, vectorDbPath });

  // Start server
  await server.listen({ port, host: "0.0.0.0" });

  logger.info("API server started", { port, url: `http://localhost:${port}` });

  return server;
}

/**
 * Create dashboard server (static files)
 */
async function createDashboardServer(
  port: number,
  apiPort: number,
): Promise<FastifyInstance> {
  const server = Fastify({
    logger: false,
  });

  // Get dashboard build directory
  const dashboardDir = join(__dirname, "../../../../dashboard/dist");

  // Check if dashboard is built
  if (!existsSync(dashboardDir)) {
    logger.error("Dashboard not built. Run 'cd dashboard && bun run build' first", {
      dashboardDir,
    });
    console.error("\n❌ Dashboard not built.");
    console.error("Please build the dashboard first:");
    console.error("  cd dashboard");
    console.error("  bun install");
    console.error("  bun run build\n");
    process.exit(1);
  }

  // Serve static files
  await server.register(fastifyStatic, {
    root: dashboardDir,
    prefix: "/",
  });

  // SPA fallback - serve index.html for all routes
  server.setNotFoundHandler((_request, reply) => {
    reply.sendFile("index.html");
  });

  // Start server
  await server.listen({ port, host: "0.0.0.0" });

  logger.info("Dashboard server started", {
    port,
    url: `http://localhost:${port}`,
  });

  return server;
}

/**
 * Open browser (cross-platform)
 */
async function openBrowser(url: string): Promise<void> {
  const platform = process.platform;
  let command: string;

  if (platform === "darwin") {
    command = `open "${url}"`;
  } else if (platform === "win32") {
    command = `start "${url}"`;
  } else {
    command = `xdg-open "${url}"`;
  }

  try {
    const { spawn } = await import("child_process");
    const child = spawn(command, {
      shell: true,
      detached: true,
      stdio: "ignore",
    });
    child.unref();

    logger.info("Opened browser", { url, platform });
  } catch (error) {
    logger.warn("Failed to open browser automatically", { error, url });
    console.log(`\n💡 Please open ${url} in your browser manually\n`);
  }
}
