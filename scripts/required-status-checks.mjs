import { defaultConfig } from "../src/config.mjs";
import { validateRequiredStatusChecks } from "../src/config-validation.mjs";

try {
  const checks =
    process.env.ORBI_DEV_TOOLS_REQUIRED_STATUS_CHECKS === undefined
      ? defaultConfig.github.requiredStatusChecks
      : JSON.parse(process.env.ORBI_DEV_TOOLS_REQUIRED_STATUS_CHECKS);
  validateRequiredStatusChecks(checks);
  console.log(JSON.stringify(checks.map((context) => ({ context }))));
} catch (error) {
  console.error(error instanceof SyntaxError ? `Invalid github.requiredStatusChecks: ${error.message}` : error.message);
  process.exitCode = 1;
}
