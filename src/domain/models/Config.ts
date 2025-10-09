export interface Config {
  storage: {
    contextDir: string;
    dbPath: string;
    chromaPath: string;
  };
  embeddings: {
    provider: 'openai';
    model: string;
    apiKey: string;
    batchSize: number;
  };
  services: {
    scorerInterval: number;
    prunerThreshold: number;
    sessionTimeout: number;
    embeddingsInterval: number;
  };
  contextWindow: {
    maxTokens: number;
    pruneTarget: number;
  };
  logging: {
    level: 'debug' | 'info' | 'warn' | 'error';
    file?: string;
  };
}
