import { checkMapping, parseDefinition, readDefinition, requiredText } from "./github-yaml.mjs";

const fieldNames = {
  delivery_status: "Delivery status",
  priority: "Priority",
  effort: "Effort",
  area: "Area",
};

export function renderProject(template, title) {
  const document = parseDefinition(template);
  if (title !== undefined) document.set("title", title);
  return document.toString({ lineWidth: 0 });
}

export function readProject(file, { includeManual = false } = {}) {
  return readDefinition(file, "project", document => {
    checkMapping(document, "", ["title", "description", "readme", "fields", "views", "workflows"]);
    const title = requiredText(document.title, "title");
    const description = requiredText(document.description, "description");
    const readme = requiredText(document.readme, "readme");
    checkMapping(document.fields, "fields", Object.keys(fieldNames));
    const fields = [];
    for (const [key, options] of Object.entries(document.fields)) {
      const path = `fields.${key}`;
      if (!Array.isArray(options)) throw new Error(`${path} must be an array.`);
      const seen = new Map();
      for (const [index, option] of options.entries()) {
        const field = `${path}[${index}]`;
        requiredText(option, field);
        if (seen.has(option)) throw new Error(`${field} duplicates ${seen.get(option)}.`);
        seen.set(option, field);
      }
      fields.push([fieldNames[key], options]);
    }
    // These instructions are for maintainers only. Never pass them to GitHub.
    for (const key of ["views", "workflows"]) {
      if (!Object.hasOwn(document, key)) continue;
      if (!Array.isArray(document[key])) throw new Error(`${key} must be an array.`);
      document[key].forEach((item, index) => requiredText(item, `${key}[${index}]`));
    }
    const project = { title, description, readme, fields };
    if (includeManual) project.manual = [...(document.views ?? []), ...(document.workflows ?? [])];
    return project;
  });
}
