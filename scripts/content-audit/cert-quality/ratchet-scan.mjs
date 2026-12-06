// --caricature runs the separate caricature-distractor scan (caricature.py, phrase dictionaries in caricature-config.json) instead; it is not part of any ratchet.
// Per-unit report of the quality-ratchet detectors for one bank.
// Usage: node ratchet-scan.mjs <bankId> [unit-prefix ...] [--list] [--all-rules] [--templates] [--nodes]
//   --list prints defective question ids; --all-rules ignores "ruleUnits" scoping; --templates lists the repeated distractor templates;
//   --nodes prints the node_key_length_floor report even when the bank's ratchet file does not enable it ("nodeRules").
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT, buildIndexes, buildMotifIndex, buildStemCueIndex, buildTemplateIndex, extraDefects, isSingle, keyShares, loadBank, nodeKeyLengthFloor, questionDefects, rulesForUnit } from "../../../tests/helpers/quality-ratchet-detectors.mjs";

const args = process.argv.slice(2);
if (args.includes("--caricature")) {
  // Usage: node ratchet-scan.mjs <bankId> --caricature [list] [unit-prefix ...] [--ids <file>]
  const rest = args.filter((arg) => arg !== "--caricature");
  const [trackId, ...tail] = rest;
  const here = dirname(fileURLToPath(import.meta.url));
  const result = spawnSync("python3", [resolve(here, "caricature.py"), ...(tail.length ? tail : ["scan"])], { stdio: "inherit", env: { ...process.env, TRACK: trackId, QROOT: ROOT } });
  process.exit(result.status ?? 1);
}
const list = args.includes("--list");
const [bankId, ...prefixes] = args.filter((arg) => !arg.startsWith("--"));
const bank = await loadBank(bankId);
const indexes = buildIndexes(bank);
const templateIndex = buildTemplateIndex(bank);
const motifIndex = buildMotifIndex(bank);
const stemIndex = buildStemCueIndex(bank);
// Opt-in extra rules come from the bank's ratchet file, when it has one.
const spec = await readFile(`${ROOT}/config/quality-ratchet/${bankId}.json`, "utf8").then((text) => JSON.parse(text), () => ({}));
if (args.includes("--all-rules")) delete spec.ruleUnits;
if (args.includes("--templates")) {
  for (const [id, ids] of [...templateIndex].filter(([, ids]) => ids.size >= 3).sort((a, b) => b[1].size - a[1].size)) console.log(ids.size, id, [...ids].sort().join(" "));
}
const units = [...new Set(bank.map((question) => question.mentalUnitId))].sort().filter((unit) => !prefixes.length || prefixes.some((prefix) => unit.includes(prefix)));
let total = 0;
let bad = 0;
for (const unit of units) {
  const questions = bank.filter((question) => question.mentalUnitId === unit && isSingle(question));
  const defective = questions.map((question) => [question, [...questionDefects(question, indexes), ...extraDefects(question, rulesForUnit(spec, unit), templateIndex, motifIndex, stemIndex)]]).filter(([, defects]) => defects.length);
  const { longest, shortest } = keyShares(questions);
  const pass = !defective.length && longest <= 0.3 && shortest <= 0.4;
  total += questions.length;
  bad += defective.length;
  console.log(`${unit} n=${questions.length} defective=${defective.length} longest=${(longest * 100).toFixed(0)}% shortest=${(shortest * 100).toFixed(0)}% ${pass ? "PASS" : ""}`);
  if (list) for (const [question, defects] of defective) console.log(`   ${question.questionId} ${defects.join(",")}`);
}
console.log(`TOTAL defective ${bad}/${total}`);
if (args.includes("--nodes") || (spec.nodeRules ?? []).includes("node_key_length_floor")) {
  const nodes = nodeKeyLengthFloor(bank);
  for (const { nodeId, count, longest, shortest, pass } of nodes) console.log(`node ${nodeId} n=${count} longest=${(longest * 100).toFixed(1)}% shortest=${(shortest * 100).toFixed(1)}% ${pass ? "PASS" : "FAIL"}`);
  console.log(`TOTAL nodes below the key length floor ${nodes.filter(({ pass }) => !pass).length}/${nodes.length}`);
}
