import { z } from 'zod';

const ModuleContextSchema = z.object({
  name: z.string().min(1),
  description: z.string(),
  keyFiles: z.array(z.any()),
  patterns: z.array(z.string()),
  businessRules: z.array(z.string()),
  commonIssues: z.array(z.any()),
  dependencies: z.array(z.string()),
});

const testData = {
  version: '1.0',
  project: { name: 'Test', type: 'web-app', path: '/test' },
  tech: { stack: ['Next.js'], runtime: 'Node.js', packageManager: 'bun' },
  architecture: { pattern: 'feature-based', description: 'test' },
  modules: {
    auth: {
      name: 'auth',
      description: 'Authentication module',
      keyFiles: [],
      patterns: [],
      businessRules: [],
      commonIssues: [],
      dependencies: [],
    }
  },
  metadata: {
    createdAt: '2025-01-15T10:00:00.000Z',
    updatedAt: '2025-01-15T10:00:00.000Z',
    lastScanAt: '2025-01-15T10:00:00.000Z',
  },
};

console.log('Testing modules validation...');
const result = z.record(ModuleContextSchema).safeParse(testData.modules);
console.log('Result:', result);
