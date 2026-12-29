import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { readMilestones } from "../../src/github/github-milestones.mjs";

test("accepts empty milestones and preserves rename identities and descriptions", t => {
  const root = mkdtempSync(join(tmpdir(), "orbi-milestones-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, "milestones.yml");
  writeFileSync(file, "milestones: []");
  assert.deepEqual(readMilestones(file), []);
  writeFileSync(file, `milestones:
  - title: Ready
    previous_title: 'Phase: #1'
    description: |-
      First
      Second
`);
  assert.deepEqual(readMilestones(file), [
    { title: "Ready", previous_title: "Phase: #1", description: "First\nSecond" },
  ]);
});

test("rejects malformed entries and collisions across old and new titles", t => {
  const root = mkdtempSync(join(tmpdir(), "orbi-milestones-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, "milestones.yml");
  for (const [item, reason] of [
    ["null", "must be a mapping"],
    ["{title: Next}", ".description"],
    ["{title: 1, description: ok}", ".title"],
    ["{title: Next, description: ok, due: tomorrow}", ".due"],
    ["{title: Next, description: ok, previous_title: null}", ".previous_title"],
    ["{title: Ready, description: ok}", ".title duplicates milestones[0].title"],
    ["{title: Old, description: ok}", ".title duplicates milestones[0].previous_title"],
    ["{title: Next, description: ok, previous_title: Old}", ".previous_title duplicates"],
  ]) {
    writeFileSync(file, `milestones:
  - {title: Ready, previous_title: Old, description: ok}
  - ${item}`);
    assert.throws(() => readMilestones(file), error =>
      error.message.includes("milestones[1]") && error.message.includes(reason));
  }
});
