// Caricature-distractor detector (scripts/content-audit/cert-quality/caricature.py): fixed samples from the manual labels of
// 06.12.2026 (WADA = Fable/Sonnet review defects, OK = reviewed clean). Not part of any ratchet; see caricature-config.json.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { ROOT } from "./helpers/quality-ratchet-detectors.mjs";

const script = path.join(ROOT, "scripts/content-audit/cert-quality/caricature.py");
const fixture = path.join(ROOT, "tests/fixtures/caricature-sample.json");
const questions = JSON.parse(await readFile(fixture, "utf8"));
const track = (id) => (id.startsWith("AI901") ? "microsoft-azure-ai-fundamentals-ai-901" : "microsoft-azure-administrator-associate-az-104");

function scan(trackId) {
  const subset = questions.filter((q) => track(q.questionId) === trackId);
  const tmp = path.join(ROOT, "tests/fixtures/.caricature-subset.json");
  return import("node:fs/promises").then(async (fs) => {
    await fs.writeFile(tmp, JSON.stringify(subset));
    try {
      const out = spawnSync("python3", [script, "file", tmp], { env: { ...process.env, TRACK: trackId, QROOT: ROOT }, encoding: "utf8" });
      assert.equal(out.status, 0, out.stderr);
      return JSON.parse(out.stdout);
    } finally {
      await fs.rm(tmp, { force: true });
    }
  });
}

test("caricature detector flags the labelled defects with HIGH or MED and leaves the clean questions alone", async () => {
  const ai = await scan("microsoft-azure-ai-fundamentals-ai-901");
  for (const id of ["AI901-N01-B11-Q102", "AI901-N05-B08-Q104", "AI901-N05-B10-Q107", "AI901-N01-B06-Q014"]) {
    assert.ok(["HIGH", "MED"].includes(ai[id]?.[0]), `${id} should be flagged HIGH/MED, got ${ai[id]?.[0]}`);
  }
  for (const id of ["AI901-N02-B03-Q104", "AI901-N02-B08-Q110", "AI901-N02-B10-Q110", "AI901-N02-B06-Q113"]) assert.equal(ai[id], undefined, `${id} is clean`);
  const az = await scan("microsoft-azure-administrator-associate-az-104");
  for (const id of ["az104-AZ104-N09-B01-011", "az104-AZ104-N08-B05-009"]) assert.ok(["HIGH", "MED"].includes(az[id]?.[0]), `${id} should be flagged`);
  for (const id of ["az104-AZ104-N06-B07-007", "az104-AZ104-N06-B02-005"]) assert.equal(az[id], undefined, `${id} is clean`);
});

test("every hit names its rule, option and fragment", async () => {
  const ai = await scan("microsoft-azure-ai-fundamentals-ai-901");
  const [, hits] = ai["AI901-N05-B08-Q104"];
  assert.ok(hits.some(([rule, conf, option, fragment]) => rule === "retry_same" && conf === "high" && /^[a-d]$/.test(option) && fragment.length > 0));
});

test("caricature detector config keeps high and low confidence rules apart", async () => {
  const cfg = JSON.parse(await readFile(path.join(ROOT, "scripts/content-audit/cert-quality/caricature-config.json"), "utf8"));
  assert.deepEqual(Object.keys(cfg.default.distractor_rules).sort(), ["caricature_action", "do_nothing", "failure_marker", "retry_same"]);
  for (const rule of Object.values(cfg.default.distractor_rules)) assert.equal(rule.conf, "high");
  assert.equal(cfg.default.off_topic_terms.conf, "low");
});
