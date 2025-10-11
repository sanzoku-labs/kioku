/**
 * Session Manager Use Case
 *
 * Manages coding session lifecycle: start, track activity, auto-save.
 */

// eslint-disable-next-line boundaries/element-types -- MVP: Direct infrastructure usage, will refactor to ports/adapters pattern post-MVP
import { SQLiteAdapter } from "infrastructure/storage/sqlite-adapter";
// eslint-disable-next-line boundaries/element-types -- MVP: Direct infrastructure usage, will refactor to ports/adapters pattern post-MVP
import { logger } from "../../infrastructure/cli/logger";
import { join, basename } from "path";
import { randomUUID } from "crypto";
import type { Session } from "domain/models/Session";

// Simplified session for MVP (without FileAccess tracking)
interface SimpleSession {
  id: string;
  projectId: string;
  status: "active" | "completed";
  startedAt: Date;
  endedAt?: Date;
  filesAccessed: string[];
  fileAccessCounts: Map<string, number>; // Track access counts per file
  topics: string[];
  metadata: Record<string, unknown>;
}

export class SessionManager {
  private projectPath: string;
  private projectId: string;
  private sqliteAdapter: SQLiteAdapter;
  private currentSession: SimpleSession | null = null;

  constructor(projectPath: string) {
    this.projectPath = projectPath;
    this.projectId = basename(projectPath);
    const dbPath = join(projectPath, ".context", "sessions.db");
    this.sqliteAdapter = new SQLiteAdapter(dbPath);
  }

  async startSession(): Promise<SimpleSession> {
    logger.info("Starting new session", { projectPath: this.projectPath });

    // End any existing active session first
    if (this.currentSession) {
      await this.endSession();
    }

    // Create new session
    const session: SimpleSession = {
      id: randomUUID(),
      projectId: this.projectId,
      status: "active",
      startedAt: new Date(),
      filesAccessed: [],
      fileAccessCounts: new Map(),
      topics: [],
      metadata: {},
    };

    // Save to database (convert to domain Session format)
    this.sqliteAdapter.saveSession({
      id: session.id,
      projectId: session.projectId,
      status: session.status,
      startedAt: session.startedAt,
      ...(session.endedAt !== undefined && { endedAt: session.endedAt }),
      filesAccessed: [],
      topics: session.topics,
      metadata: {
        toolCallsCount: 0,
        discoveryCount: 0,
      },
    } as Session);

    this.currentSession = session;

    logger.info("Session started", {
      sessionId: session.id,
      timestamp: session.startedAt.toISOString(),
    });

    return session;
  }

  async trackFileAccess(filePath: string): Promise<void> {
    if (!this.currentSession) {
      throw new Error("No active session. Call startSession() first.");
    }

    logger.debug("Tracking file access", {
      filePath,
      sessionId: this.currentSession.id,
    });

    // Add to files accessed (if not already present)
    if (!this.currentSession.filesAccessed.includes(filePath)) {
      this.currentSession.filesAccessed.push(filePath);
    }

    // Increment access count
    const currentCount =
      this.currentSession.fileAccessCounts.get(filePath) || 0;
    this.currentSession.fileAccessCounts.set(filePath, currentCount + 1);

    // Save to database (this will increment access count in context_items table)
    // For now, we'll update the session record
    this.sqliteAdapter.saveSession({
      id: this.currentSession.id,
      projectId: this.currentSession.projectId,
      status: this.currentSession.status,
      startedAt: this.currentSession.startedAt,
      ...(this.currentSession.endedAt !== undefined && {
        endedAt: this.currentSession.endedAt,
      }),
      filesAccessed: [],
      topics: this.currentSession.topics,
      metadata: {
        toolCallsCount: 0,
        discoveryCount: 0,
        ...(this.currentSession.metadata as Record<string, number>),
      },
    } as Session);

    logger.debug("File access tracked", { filePath });
  }

  async trackTopic(topic: string): Promise<void> {
    if (!this.currentSession) {
      throw new Error("No active session. Call startSession() first.");
    }

    logger.debug("Tracking topic", {
      topic,
      sessionId: this.currentSession.id,
    });

    // Add topic if not already present
    if (!this.currentSession.topics.includes(topic)) {
      this.currentSession.topics.push(topic);
    }

    // Save to database
    this.sqliteAdapter.saveSession({
      id: this.currentSession.id,
      projectId: this.currentSession.projectId,
      status: this.currentSession.status,
      startedAt: this.currentSession.startedAt,
      ...(this.currentSession.endedAt !== undefined && {
        endedAt: this.currentSession.endedAt,
      }),
      filesAccessed: [],
      topics: this.currentSession.topics,
      metadata: {
        toolCallsCount: 0,
        discoveryCount: 0,
        ...(this.currentSession.metadata as Record<string, number>),
      },
    } as Session);

    logger.debug("Topic tracked", { topic });
  }

  async endSession(): Promise<void> {
    if (!this.currentSession) {
      logger.debug("No active session to end");
      return;
    }

    logger.info("Ending session", { sessionId: this.currentSession.id });

    // Mark as completed
    this.currentSession.status = "completed";
    this.currentSession.endedAt = new Date();

    // Calculate duration
    const duration =
      this.currentSession.endedAt.getTime() -
      this.currentSession.startedAt.getTime();
    this.currentSession.metadata.duration = duration;

    // Save to database
    this.sqliteAdapter.saveSession({
      id: this.currentSession.id,
      projectId: this.currentSession.projectId,
      status: this.currentSession.status,
      startedAt: this.currentSession.startedAt,
      endedAt: this.currentSession.endedAt,
      filesAccessed: [],
      topics: this.currentSession.topics,
      metadata: {
        duration: this.currentSession.metadata.duration as number,
        toolCallsCount: 0,
        discoveryCount: 0,
      },
    } as Session);

    logger.info("Session ended", {
      sessionId: this.currentSession.id,
      duration: `${Math.round(duration / 1000)}s`,
      filesAccessed: this.currentSession.filesAccessed.length,
      topics: this.currentSession.topics.length,
    });

    this.currentSession = null;
  }

  async getCurrentSession(): Promise<SimpleSession | undefined> {
    if (this.currentSession) {
      return this.currentSession;
    }

    // Try to load from database
    const dbSession = this.sqliteAdapter.getActiveSession(this.projectId);
    if (dbSession) {
      const session: SimpleSession = {
        id: dbSession.id,
        projectId: dbSession.projectId,
        status: dbSession.status as "active" | "completed",
        startedAt: dbSession.startedAt,
        ...(dbSession.endedAt !== undefined && { endedAt: dbSession.endedAt }),
        filesAccessed: [],
        fileAccessCounts: new Map(),
        topics: dbSession.topics,
        metadata: dbSession.metadata,
      };
      this.currentSession = session;
      return session;
    }

    return undefined;
  }

  async getFileAccessCount(filePath: string): Promise<number> {
    if (!this.currentSession) {
      return 0;
    }

    // Return count from the access counts map
    return this.currentSession.fileAccessCounts.get(filePath) || 0;
  }
}
