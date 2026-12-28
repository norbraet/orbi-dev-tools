import { parseDefinition } from "./github-yaml.mjs";

export const staleLabel = {
  name: "attention: stale",
  color: "D8C8A8",
  description: "Inactive work that needs a fresh review",
};

export function renderStaleLabels(template) {
  const document = parseDefinition(template);
  document.addIn(["labels"], staleLabel);
  return document.toString({ lineWidth: 0 });
}

function duration(days) {
  return days + (days === 1 ? " day" : " days");
}

export function describeStalePolicy({ issues, pullRequests }) {
  function summary({ daysBeforeStale, daysBeforeClose, notify }) {
    if (daysBeforeStale === -1) return "disabled";
    const closure = daysBeforeClose === -1
      ? "no automatic closure"
      : "auto-close after another " + duration(daysBeforeClose);
    return `mark after ${duration(daysBeforeStale)}, ${notify ? "notify" : "no comments"}, ${closure}`;
  }
  return `Issues: ${summary(issues)}. PRs: ${summary(pullRequests)}.`;
}

export function renderStaleWorkflow(template, stale) {
  const document = parseDefinition(template);
  const inputs = document.getIn(["jobs", "stale", "steps", 0, "with"]);
  for (const [type, subject, policy] of [
    ["issue", "issue", stale.issues],
    ["pr", "pull request", stale.pullRequests],
  ]) {
    const { daysBeforeStale, daysBeforeClose, notify } = policy;
    inputs.set(`days-before-${type}-stale`, daysBeforeStale);
    inputs.set(`days-before-${type}-close`, daysBeforeClose);
    inputs.set(`stale-${type}-label`, staleLabel.name);
    inputs.set(`exempt-${type}-labels`, stale.exemptLabels.join(","));
    if (notify && daysBeforeStale !== -1) {
      const closing = daysBeforeClose !== -1;
      const next = closing
        ? `It may close after another ${duration(daysBeforeClose)} without activity.`
        : "Please confirm whether it is still relevant.";
      inputs.set(`stale-${type}-message`,
        `This ${subject} has been inactive for ${duration(daysBeforeStale)}. ${next}`);
      if (closing) {
        inputs.set(`close-${type}-message`,
          `Closing this ${subject} after ${duration(daysBeforeClose)} without activity since it was marked stale.`);
      }
    }
  }
  return document.toString({ lineWidth: 0 });
}
