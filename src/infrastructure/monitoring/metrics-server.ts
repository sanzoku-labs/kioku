/**
 * MetricsServer - HTTP server for Prometheus metrics and health checks
 *
 * Purpose: Expose /metrics and /health endpoints for monitoring.
 * Used by: MCP server startup, Prometheus scraping
 *
 * @module infrastructure/monitoring
 */

import type { FastifyInstance } from "fastify";
import Fastify from "fastify";
import { registry } from "./metrics-registry";
import { logger } from "@infrastructure/cli/logger";

export class MetricsServer {
  private server: FastifyInstance;
  private port: number;
  private isRunning = false;

  constructor(port = 9090) {
    this.port = port;
    this.server = Fastify({ logger: false });
    this.setupRoutes();
  }

  private setupRoutes(): void {
    // Prometheus metrics endpoint
    this.server.get("/metrics", async (_request, reply) => {
      try {
        const metrics = await registry.metrics();
        reply.header("Content-Type", registry.contentType);
        reply.send(metrics);
      } catch (error) {
        logger.error("Failed to generate metrics", { error });
        reply.code(500).send({ error: "Failed to generate metrics" });
      }
    });

    // Health check endpoint
    this.server.get("/health", async (_request, reply) => {
      // TODO: Implement actual health checks
      reply.send({
        status: "healthy",
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
      });
    });

    logger.debug("Metrics server routes configured");
  }

  async start(): Promise<void> {
    try {
      await this.server.listen({ port: this.port, host: "0.0.0.0" });
      this.isRunning = true;
      logger.info(`Metrics server started on port ${this.port}`);
    } catch (error) {
      logger.error("Failed to start metrics server", {
        error,
        port: this.port,
      });
      throw error;
    }
  }

  async stop(): Promise<void> {
    if (this.isRunning) {
      await this.server.close();
      this.isRunning = false;
      logger.info("Metrics server stopped");
    }
  }

  getPort(): number {
    return this.port;
  }

  getStatus(): { isRunning: boolean; port: number } {
    return {
      isRunning: this.isRunning,
      port: this.port,
    };
  }
}
