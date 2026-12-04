import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { ensureCurrentAuditState, STATE_RELATIVE_PATH } from "../scripts/content-audit/generate-state.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

test("the derived current audit state is never tracked by Git", () => {
  let tracked;
  try { tracked = execFileSync("git", ["ls-files", "--", STATE_RELATIVE_PATH], { cwd: ROOT, encoding: "utf8" }); }
  catch { return; } // source archive without Git metadata
  assert.equal(tracked.trim(), "", `${STATE_RELATIVE_PATH} is derived output (npm run audit:state). Do not commit it: it makes parallel content PRs conflict. Remove it with git rm --cached.`);
  const ignored = execFileSync("git", ["check-ignore", STATE_RELATIVE_PATH], { cwd: ROOT, encoding: "utf8" }).trim();
  assert.equal(ignored, STATE_RELATIVE_PATH);
});

test("ensureCurrentAuditState keeps an existing state and does not regenerate it", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "audit-state-ensure-"));
  try {
    await mkdir(path.join(root, "config"), { recursive: true });
    await writeFile(path.join(root, STATE_RELATIVE_PATH), "{\"sentinel\":true}\n");
    const target = await ensureCurrentAuditState({ rootDirectory: root });
    assert.equal(target, path.join(root, STATE_RELATIVE_PATH));
    assert.equal(await readFile(target, "utf8"), "{\"sentinel\":true}\n");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("ensureCurrentAuditState fails closed when it must generate from an invalid root", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "audit-state-ensure-empty-"));
  try { await assert.rejects(ensureCurrentAuditState({ rootDirectory: root })); }
  finally { await rm(root, { recursive: true, force: true }); }
});
