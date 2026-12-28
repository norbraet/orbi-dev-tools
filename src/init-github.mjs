import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parseOptions } from "./arguments.mjs";
import { renderProject } from "./github-project.mjs";
import { loadConfig } from "./config.mjs";

const packageDirectory = dirname(fileURLToPath(import.meta.url));
const templateDirectory = join(packageDirectory, "../templates/github");

function copyDirectory(source, target, options) {
  const { replacements, projectName, force } = options;
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    const sourcePath = join(source, entry.name);
    const targetPath = join(target, entry.name);
    if (entry.isDirectory()) {
      copyDirectory(sourcePath, targetPath, options);
      continue;
    }
    if (existsSync(targetPath) && !force) {
      console.log(`Skipped existing ${relative(process.cwd(), targetPath)}`);
      continue;
    }
    const template = readFileSync(sourcePath, "utf8");
    const content = sourcePath === join(templateDirectory, "project.yml")
      ? renderProject(template, projectName)
      : Object.entries(replacements).reduce(
          (result, [placeholder, value]) => result.replaceAll(`{{${placeholder}}}`, () => value),
          template,
        );
    mkdirSync(dirname(targetPath), { recursive: true });
    writeFileSync(targetPath, content);
    console.log(`Created ${relative(process.cwd(), targetPath)}`);
  }
}

export async function initializeGitHub(arguments_) {
  const { values } = parseOptions(arguments_, { force: { type: "boolean" } });
  const { config, root } = loadConfig(process.cwd(), { requireRepository: true });
  copyDirectory(
    templateDirectory,
    join(root, ".github"),
    {
      force: values.force,
      projectName: config.github.projectName,
      replacements: {
        HOST: config.github.host,
        OWNER: config.github.owner,
        INTEGRATION_BRANCH: config.branches.integration,
        RELEASE_BRANCH: config.branches.release,
        REPOSITORY: config.github.repositoryName,
      },
    },
  );
}
