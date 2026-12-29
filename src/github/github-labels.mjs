import { run } from "../command.mjs";
import { checkMapping, readDefinition } from "./github-yaml.mjs";

export function readLabels(file) {
  return readDefinition(file, "labels", document => {
    if (!Array.isArray(document?.labels)) {
      throw new Error("Expected a labels array.");
    }
    checkMapping(document, "", ["labels"]);
    const names = new Set();
    for (const [index, label] of document.labels.entries()) {
      const location = `labels[${index}]`;
      if (typeof label?.name !== "string" || !label.name.trim()) {
        throw new Error(`${location}.name must be a nonempty string.`);
      }
      checkMapping(label, location, ["name", "color", "description"]);
      if (typeof label.color !== "string" || !/^[0-9a-f]{6}$/i.test(label.color)) {
        throw new Error(`${location}.color must be a six-digit hex string.`);
      }
      if (typeof label.description !== "string") {
        throw new Error(`${location}.description must be a string.`);
      }
      const name = label.name.toLowerCase();
      if (names.has(name)) {
        throw new Error(`${location}.name duplicates label ${label.name}.`);
      }
      names.add(name);
    }
    return document.labels;
  });
}

export function labelArguments({ name, color, description }, repository, { force = true } = {}) {
  return [
    "label", "create", name, "--repo", repository, "--color", color,
    "--description", description, ...(force ? ["--force"] : []),
  ];
}

export function synchronizeLabels(
  file,
  repository,
  { dryRun = false, runCommand = run } = {},
) {
  for (const label of readLabels(file)) {
    runCommand("gh", labelArguments(label, repository), { dryRun });
  }
}
