import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { readMilestones } from "../../src/github/github-milestones.mjs";
import { readProject } from "../../src/github/github-project.mjs";

for (const [resource, read] of [["milestones", readMilestones], ["project", readProject]]) {
  test(`${resource} errors include the file and YAML location or invalid field`, t => {
    const root = mkdtempSync(join(tmpdir(), "orbi-yaml-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const file = join(root, resource + ".yml");
    for (const [source, reason] of [
      ["title: [", /line \d+, column \d+/],
      ["title: One\ntitle: Two", /unique/],
      ["title: !unknown Hello", /Unresolved tag/],
      ["- item", /document must be a mapping/],
      ["extra: []", /Unsupported field: extra/],
    ]) {
      writeFileSync(file, source);
      assert.throws(() => read(file), error =>
        error.message.includes(file) && reason.test(error.message));
    }
  });
}
