/**
 * Init Command
 *
 * Initialize Context Tool in the current project directory.
 */

import { InitializeProject } from "@/application/use-cases/InitializeProject";
import { logger } from "../logger";

export async function initCommand(): Promise<void> {
  const projectPath = process.cwd();

  try {
    // eslint-disable-next-line no-console -- CLI output is acceptable
    console.log("🔍 Scanning project structure...");

    // Execute use case
    const useCase = new InitializeProject();
    const context = await useCase.execute(projectPath);

    // eslint-disable-next-line no-console -- CLI output is acceptable
    console.log(
      "✓ Detected:",
      context.tech.stack.join(", ") || "No frameworks detected",
    );
    // eslint-disable-next-line no-console -- CLI output is acceptable
    console.log("✓ Found", Object.keys(context.modules).length, "modules");
    // eslint-disable-next-line no-console -- CLI output is acceptable
    console.log("✓ Architecture:", context.architecture.pattern);
    // eslint-disable-next-line no-console -- CLI output is acceptable
    console.log("✓ Generated .context/project.yaml");
    // eslint-disable-next-line no-console -- CLI output is acceptable
    console.log("✓ Initialized databases");
    // eslint-disable-next-line no-console -- CLI output is acceptable
    console.log("\n✓ Context initialized! Run 'context-tool serve' to start.");

    logger.info("Project initialized", {
      project: context.project.name,
      modules: Object.keys(context.modules).length,
      techStack: context.tech.stack,
    });
  } catch (error) {
    console.error("❌ Failed to initialize project");

    if (error instanceof Error) {
      console.error("Error:", error.message);
      logger.error("Initialization failed", {
        error: error.message,
        stack: error.stack,
      });
    }

    process.exit(1);
  }
}
