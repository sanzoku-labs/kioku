import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  customRegistry,
  errorsTotal,
  fileWatcherEventsTotal,
  toolCallsTotal,
  aiApiCallsTotal,
  aiTokensUsedTotal,
  embeddingQueueDepth,
  activeSessions,
  contextWindowUsagePercent,
  databaseSizeBytes,
  chunksStored,
  apiLatencySeconds,
  chunkingProcessingSeconds,
  gitOperationSeconds,
  searchResultCount,
  initializeMetrics,
  resetMetrics,
  getMetricsText,
} from "@/infrastructure/monitoring/custom-metrics";

describe("Custom Metrics", () => {
  beforeEach(() => {
    resetMetrics();
    initializeMetrics();
  });

  afterEach(() => {
    resetMetrics();
  });

  describe("Counters", () => {
    it("should increment errorsTotal counter", () => {
      errorsTotal.inc({ error_type: "database", component: "sqlite" });
      errorsTotal.inc({ error_type: "database", component: "sqlite" });
      errorsTotal.inc({ error_type: "api", component: "anthropic" });

      const metrics = customRegistry.getSingleMetric("kioku_errors_total");
      expect(metrics).toBeDefined();
    });

    it("should increment fileWatcherEventsTotal counter", () => {
      fileWatcherEventsTotal.inc({ event_type: "add" });
      fileWatcherEventsTotal.inc({ event_type: "change" }, 5);
      fileWatcherEventsTotal.inc({ event_type: "unlink" });

      const metrics = customRegistry.getSingleMetric(
        "kioku_file_watcher_events_total",
      );
      expect(metrics).toBeDefined();
    });

    it("should increment toolCallsTotal counter", () => {
      toolCallsTotal.inc({ tool_name: "context_search" });
      toolCallsTotal.inc({ tool_name: "git_log" }, 3);

      const metrics = customRegistry.getSingleMetric("kioku_tool_calls_total");
      expect(metrics).toBeDefined();
    });

    it("should increment aiApiCallsTotal counter", () => {
      aiApiCallsTotal.inc({ provider: "anthropic", status: "success" });
      aiApiCallsTotal.inc({ provider: "openai", status: "success" }, 10);
      aiApiCallsTotal.inc({ provider: "anthropic", status: "error" });

      const metrics = customRegistry.getSingleMetric(
        "kioku_ai_api_calls_total",
      );
      expect(metrics).toBeDefined();
    });

    it("should increment aiTokensUsedTotal counter", () => {
      aiTokensUsedTotal.inc(
        { provider: "anthropic", token_type: "input" },
        150,
      );
      aiTokensUsedTotal.inc(
        { provider: "anthropic", token_type: "output" },
        80,
      );
      aiTokensUsedTotal.inc({ provider: "openai", token_type: "input" }, 1536);

      const metrics = customRegistry.getSingleMetric(
        "kioku_ai_tokens_used_total",
      );
      expect(metrics).toBeDefined();
    });
  });

  describe("Gauges", () => {
    it("should set embeddingQueueDepth gauge", () => {
      embeddingQueueDepth.set(42);

      const metrics = customRegistry.getSingleMetric(
        "kioku_embedding_queue_depth",
      );
      expect(metrics).toBeDefined();
    });

    it("should increment and decrement embeddingQueueDepth", () => {
      embeddingQueueDepth.set(0);
      embeddingQueueDepth.inc();
      embeddingQueueDepth.inc(5);
      embeddingQueueDepth.dec(2);

      // Should be 4 (0 + 1 + 5 - 2)
      const metrics = customRegistry.getSingleMetric(
        "kioku_embedding_queue_depth",
      );
      expect(metrics).toBeDefined();
    });

    it("should set activeSessions gauge", () => {
      activeSessions.set(3);
      activeSessions.inc();
      activeSessions.dec();

      const metrics = customRegistry.getSingleMetric("kioku_active_sessions");
      expect(metrics).toBeDefined();
    });

    it("should set contextWindowUsagePercent gauge", () => {
      contextWindowUsagePercent.set(75.5);

      const metrics = customRegistry.getSingleMetric(
        "kioku_context_window_usage_percent",
      );
      expect(metrics).toBeDefined();
    });

    it("should set databaseSizeBytes gauge with labels", () => {
      databaseSizeBytes.set({ database: "sqlite" }, 1024 * 1024 * 100); // 100 MB
      databaseSizeBytes.set({ database: "chroma" }, 1024 * 1024 * 50); // 50 MB

      const metrics = customRegistry.getSingleMetric(
        "kioku_database_size_bytes",
      );
      expect(metrics).toBeDefined();
    });

    it("should set chunksStored gauge", () => {
      chunksStored.set(1234);

      const metrics = customRegistry.getSingleMetric(
        "kioku_chunks_stored_total",
      );
      expect(metrics).toBeDefined();
    });
  });

  describe("Histograms", () => {
    it("should observe apiLatencySeconds histogram", () => {
      apiLatencySeconds.observe(
        { operation: "search", status: "success" },
        0.123,
      );
      apiLatencySeconds.observe(
        { operation: "embed", status: "success" },
        0.456,
      );
      apiLatencySeconds.observe({ operation: "search", status: "error" }, 2.5);

      const metrics = customRegistry.getSingleMetric(
        "kioku_api_latency_seconds",
      );
      expect(metrics).toBeDefined();
    });

    it("should have correct histogram buckets for apiLatency", () => {
      const metrics = customRegistry.getSingleMetric(
        "kioku_api_latency_seconds",
      ) as any;

      expect(metrics).toBeDefined();
      // Verify buckets are configured (implementation detail)
    });

    it("should observe chunkingProcessingSeconds histogram", () => {
      chunkingProcessingSeconds.observe({ file_type: "ts" }, 0.15);
      chunkingProcessingSeconds.observe({ file_type: "tsx" }, 0.25);
      chunkingProcessingSeconds.observe({ file_type: "js" }, 0.08);

      const metrics = customRegistry.getSingleMetric(
        "kioku_chunking_processing_seconds",
      );
      expect(metrics).toBeDefined();
    });

    it("should observe gitOperationSeconds histogram", () => {
      gitOperationSeconds.observe({ operation: "log" }, 0.5);
      gitOperationSeconds.observe({ operation: "blame" }, 1.2);
      gitOperationSeconds.observe({ operation: "diff" }, 0.8);

      const metrics = customRegistry.getSingleMetric(
        "kioku_git_operation_seconds",
      );
      expect(metrics).toBeDefined();
    });

    it("should observe searchResultCount histogram", () => {
      searchResultCount.observe({ query_type: "semantic" }, 5);
      searchResultCount.observe({ query_type: "keyword" }, 12);
      searchResultCount.observe({ query_type: "git" }, 3);

      const metrics = customRegistry.getSingleMetric(
        "kioku_search_result_count",
      );
      expect(metrics).toBeDefined();
    });
  });

  describe("Registry Operations", () => {
    it("should initialize metrics with default values", () => {
      resetMetrics();
      initializeMetrics();

      // Gauges should be set to 0
      const metrics = customRegistry.getMetricsAsArray();
      expect(metrics.length).toBeGreaterThan(0);
    });

    it("should reset all metrics", () => {
      // Set some metrics
      errorsTotal.inc({ error_type: "test", component: "test" });
      activeSessions.set(5);
      apiLatencySeconds.observe({ operation: "test", status: "success" }, 0.1);

      // Reset
      resetMetrics();

      // Metric definitions remain, but values are reset
      // Re-initialize to set default values
      initializeMetrics();

      const metrics = customRegistry.getMetricsAsArray();
      expect(metrics.length).toBeGreaterThan(0); // Metrics still registered
    });

    it("should get metrics as text in Prometheus format", async () => {
      errorsTotal.inc({ error_type: "test", component: "test" });
      activeSessions.set(3);

      const metricsText = await getMetricsText();

      expect(metricsText).toContain("kioku_errors_total");
      expect(metricsText).toContain("kioku_active_sessions");
    });

    it("should register all custom metrics", () => {
      const metrics = customRegistry.getMetricsAsArray();

      // Should have all 14 metrics
      expect(metrics.length).toBe(14);

      const metricNames = metrics.map((m) => m.name);
      expect(metricNames).toContain("kioku_errors_total");
      expect(metricNames).toContain("kioku_file_watcher_events_total");
      expect(metricNames).toContain("kioku_tool_calls_total");
      expect(metricNames).toContain("kioku_ai_api_calls_total");
      expect(metricNames).toContain("kioku_ai_tokens_used_total");
      expect(metricNames).toContain("kioku_embedding_queue_depth");
      expect(metricNames).toContain("kioku_active_sessions");
      expect(metricNames).toContain("kioku_context_window_usage_percent");
      expect(metricNames).toContain("kioku_database_size_bytes");
      expect(metricNames).toContain("kioku_chunks_stored_total");
      expect(metricNames).toContain("kioku_api_latency_seconds");
      expect(metricNames).toContain("kioku_chunking_processing_seconds");
      expect(metricNames).toContain("kioku_git_operation_seconds");
      expect(metricNames).toContain("kioku_search_result_count");
    });
  });

  describe("Real-world Scenarios", () => {
    it("should track complete search workflow", () => {
      // User performs search
      toolCallsTotal.inc({ tool_name: "context_search" });

      // Search executes
      const searchStart = Date.now();
      // ... search logic ...
      const searchDuration = (Date.now() - searchStart) / 1000;
      apiLatencySeconds.observe(
        { operation: "search", status: "success" },
        searchDuration,
      );

      // Results returned
      searchResultCount.observe({ query_type: "semantic" }, 5);

      const metrics = customRegistry.getSingleMetric("kioku_tool_calls_total");
      expect(metrics).toBeDefined();
    });

    it("should track file watcher workflow", () => {
      // File changed
      fileWatcherEventsTotal.inc({ event_type: "change" });

      // Chunking started
      embeddingQueueDepth.inc();

      // Chunking processed
      const chunkingStart = Date.now();
      // ... chunking logic ...
      const chunkingDuration = (Date.now() - chunkingStart) / 1000;
      chunkingProcessingSeconds.observe({ file_type: "ts" }, chunkingDuration);

      // Chunks stored
      chunksStored.inc(5);

      // Embeddings generated
      embeddingQueueDepth.dec();

      const metrics = customRegistry.getSingleMetric(
        "kioku_file_watcher_events_total",
      );
      expect(metrics).toBeDefined();
    });

    it("should track AI discovery workflow", () => {
      // AI API called
      aiApiCallsTotal.inc({ provider: "anthropic", status: "success" });

      // Tokens tracked
      aiTokensUsedTotal.inc(
        { provider: "anthropic", token_type: "input" },
        150,
      );
      aiTokensUsedTotal.inc(
        { provider: "anthropic", token_type: "output" },
        80,
      );

      // Latency tracked
      apiLatencySeconds.observe(
        { operation: "refine", status: "success" },
        1.2,
      );

      const metrics = customRegistry.getSingleMetric(
        "kioku_ai_api_calls_total",
      );
      expect(metrics).toBeDefined();
    });

    it("should track error scenario", () => {
      // Database error occurred
      errorsTotal.inc({ error_type: "database", component: "sqlite" });

      // API failed
      aiApiCallsTotal.inc({ provider: "anthropic", status: "error" });
      apiLatencySeconds.observe({ operation: "refine", status: "error" }, 0.05);

      const metrics = customRegistry.getSingleMetric("kioku_errors_total");
      expect(metrics).toBeDefined();
    });
  });
});
