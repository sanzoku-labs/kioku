/**
 * Type declarations for eslint-plugin-boundaries
 *
 * This package doesn't ship with TypeScript declarations and there's no
 * @types/eslint-plugin-boundaries package available on DefinitelyTyped.
 *
 * These minimal type declarations allow the ESLint config to use this plugin
 * with TypeScript's type checking enabled.
 */

declare module 'eslint-plugin-boundaries' {
  import type { ESLint, Linter } from 'eslint';

  interface BoundariesPlugin extends ESLint.Plugin {
    rules: {
      'element-types': Linter.RuleModule;
      'entry-point': Linter.RuleModule;
      'external': Linter.RuleModule;
      'no-private': Linter.RuleModule;
      'no-unknown': Linter.RuleModule;
      'no-ignored': Linter.RuleModule;
    };
    configs?: {
      recommended?: Linter.Config;
      strict?: Linter.Config;
    };
  }

  const plugin: BoundariesPlugin;
  export default plugin;
}
