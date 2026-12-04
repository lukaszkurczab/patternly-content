// The current audit state is derived output: a pure function of the committed
// content, config, schemas and scripts (plus an optional committed review input).
// It is generated on demand and never committed, so it cannot go stale on master
// and parallel content PRs cannot conflict on it.
import { access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildCurrentAuditState, writeCurrentAuditState } from "./reconcile.mjs";

const ROOT = path.resolve(fileURLToPath(new URL("../../", import.meta.url)));
export const STATE_RELATIVE_PATH = "config/current-content-audit-state.json";
// Optional committed register of human/model reviews. Absent today (zero reviews).
// If a review register is ever introduced it must live here, not in the derived state.
export const REVIEW_INPUT_RELATIVE_PATH = "config/current-content-audit-input.json";

const exists = (file) => access(file).then(() => true, () => false);

export async function generateCurrentAuditState({ rootDirectory = ROOT } = {}) {
  const root = path.resolve(rootDirectory);
  const inputPath = path.join(root, REVIEW_INPUT_RELATIVE_PATH);
  let auditInput;
  if (await exists(inputPath)) {
    const { readFile } = await import("node:fs/promises");
    auditInput = JSON.parse(await readFile(inputPath, "utf8"));
  }
  // Deliberately ignores any previously generated state: output depends on committed inputs only.
  const report = await buildCurrentAuditState({ rootDirectory: root, auditInput });
  await writeCurrentAuditState(report, path.join(root, STATE_RELATIVE_PATH), { rootDirectory: root });
  return report;
}

// For tests and tools that read the state: generate it only when it is missing.
// `npm test` and `npm run audit:state` always regenerate, so a stale local copy
// is never trusted by CI.
export async function ensureCurrentAuditState({ rootDirectory = ROOT } = {}) {
  const target = path.join(path.resolve(rootDirectory), STATE_RELATIVE_PATH);
  if (await exists(target)) return target;
  await generateCurrentAuditState({ rootDirectory });
  return target;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const report = await generateCurrentAuditState();
    process.stdout.write(`${JSON.stringify({ status: report.status, observed: report.observed, pendingCount: report.counts.pendingCount,
      sourceInputFingerprint: report.sourceInputFingerprint })}\n`);
  } catch (error) { console.error(`Current audit state generation failed: ${error.message}`); process.exitCode = 1; }
}
