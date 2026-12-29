import { checkMapping, readDefinition, requiredText } from "./github-yaml.mjs";

export function readMilestones(file) {
  return readDefinition(file, "milestones", document => {
    checkMapping(document, "", ["milestones"]);
    if (!Array.isArray(document.milestones)) throw new Error("Expected a milestones array.");
    const titles = new Map();
    for (const [index, item] of document.milestones.entries()) {
      const path = `milestones[${index}]`;
      checkMapping(item, path, ["title", "description", "previous_title"]);
      requiredText(item.description, path + ".description");
      for (const key of ["title", "previous_title"]) {
        if (key === "previous_title" && !Object.hasOwn(item, key)) continue;
        const field = `${path}.${key}`;
        const title = requiredText(item[key], field);
        if (titles.has(title)) throw new Error(`${field} duplicates ${titles.get(title)}.`);
        titles.set(title, field);
      }
    }
    return document.milestones;
  });
}
