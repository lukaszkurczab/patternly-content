// Per-unit report of the quality-ratchet detectors for one bank.
// Usage: node ratchet-scan.mjs <bankId> [unit-prefix ...] [--list]   (--list prints defective question ids)
import { readFile } from "node:fs/promises";
import { ROOT, buildIndexes, extraDefects, isSingle, keyShares, loadBank, questionDefects } from "../../../tests/helpers/quality-ratchet-detectors.mjs";

const args = process.argv.slice(2);
const list = args.includes("--list");
const [bankId, ...prefixes] = args.filter((arg) => !arg.startsWith("--"));
const bank = await loadBank(bankId);
const indexes = buildIndexes(bank);
// Opt-in extra rules come from the bank's ratchet file, when it has one.
const rules = await readFile(`${ROOT}/config/quality-ratchet/${bankId}.json`, "utf8").then((text) => JSON.parse(text).rules ?? [], () => []);
const units = [...new Set(bank.map((question) => question.mentalUnitId))].sort().filter((unit) => !prefixes.length || prefixes.some((prefix) => unit.includes(prefix)));
let total = 0;
let bad = 0;
for (const unit of units) {
  const questions = bank.filter((question) => question.mentalUnitId === unit && isSingle(question));
  const defective = questions.map((question) => [question, [...questionDefects(question, indexes), ...extraDefects(question, rules)]]).filter(([, defects]) => defects.length);
  const { longest, shortest } = keyShares(questions);
  const pass = !defective.length && longest <= 0.3 && shortest <= 0.4;
  total += questions.length;
  bad += defective.length;
  console.log(`${unit} n=${questions.length} defective=${defective.length} longest=${(longest * 100).toFixed(0)}% shortest=${(shortest * 100).toFixed(0)}% ${pass ? "PASS" : ""}`);
  if (list) for (const [question, defects] of defective) console.log(`   ${question.questionId} ${defects.join(",")}`);
}
console.log(`TOTAL defective ${bad}/${total}`);
