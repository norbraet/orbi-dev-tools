import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { readProject, renderProject } from "../../src/github/github-project.mjs";

const template = readFileSync(new URL("../../templates/github/project.yml", import.meta.url), "utf8");

function projectFile(t) {
  const root = mkdtempSync(join(tmpdir(), "orbi-project-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return join(root, "project.yml");
}

test("rendered project titles round trip as strings without changing other fields", t => {
  const file = projectFile(t);
  writeFileSync(file, template);
  const original = readProject(file);
  for (const title of [
    "Team: Platform", "Platform #1", 'Release "Alpha"', "O'Brien Engineering",
    "true", "12345", "null", "{{REPOSITORY}}", "Entwicklung 🚀", "[one, two]",
  ]) {
    writeFileSync(file, renderProject(template, title));
    assert.deepEqual(readProject(file), { ...original, title });
  }
});

test("preserves README whitespace and option order while excluding manual instructions", t => {
  const file = projectFile(t);
  writeFileSync(file, `title: Delivery
description: Roadmap
readme: |+
  First

  Second

fields: {area: [], priority: [High, Low, Medium]}
views: [Board]
workflows: []
`.replaceAll("\n", "\r\n"));
  assert.deepEqual(readProject(file), {
    title: "Delivery", description: "Roadmap", readme: "First\n\nSecond\n\n",
    fields: [["Area", []], ["Priority", ["High", "Low", "Medium"]]],
  });
});

test("reports invalid Project fields, options and instructions", t => {
  const file = projectFile(t);
  for (const [source, reason] of [
    ["fields: []", "fields must be a mapping"],
    ["fields: {unknown: []}", "fields.unknown"],
    ["fields: {area: null}", "fields.area must be an array"],
    ["fields: {effort: [XS, 2]}", "fields.effort[1]"],
    ["fields: {priority: [High, High]}", "fields.priority[1] duplicates fields.priority[0]"],
    ["fields: {}\nviews: [null]", "views[0]"],
    ["fields: {}\nworkflows: invalid", "workflows must be an array"],
  ]) {
    writeFileSync(file, "title: Board\ndescription: Tracking\nreadme: Hello\n" + source);
    assert.throws(() => readProject(file), error => error.message.includes(reason));
  }
});
