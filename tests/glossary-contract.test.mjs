import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import {
  countSentences,
  correctAnswerTexts,
  findAliasOccurrence,
  validateBankGlossary,
  validateGlossary,
  validateGlossaryUsage
} from "../scripts/content/glossary-contract.mjs";
import { loadCanonicalFixture, validateQuestion } from "../scripts/content/question-contract.mjs";

const { fixture } = loadCanonicalFixture();
const choiceSingle = fixture.questions.find((question) => question.interaction.type === "choice_single");
const clone = (value) => structuredClone(value);

function glossary(terms) {
  return { schemaVersion: "patternly-glossary-v1", trackId: "test-track", terms };
}

const sli = {
  termId: "service-level-indicator",
  term: "Service Level Indicator (SLI)",
  aliases: ["SLI", "SLIs", "service level indicator"],
  definition: "A measured quantity of a service's behaviour that users care about, such as the share of successful requests. It is the measurement an objective is set against.",
  example: "The fraction of HTTP requests answered in under 300 ms.",
  sourceRef: "https://sre.google/sre-book/service-level-objectives/",
  relatedTermIds: ["service-level-objective"]
};
const slo = {
  termId: "service-level-objective",
  term: "Service Level Objective (SLO)",
  aliases: ["SLO", "SLOs"],
  definition: "A target value or range for an SLI over a period of time.",
  sourceRef: "https://sre.google/sre-book/service-level-objectives/"
};

function question(overrides = {}) {
  const value = clone(choiceSingle);
  value.questionId = overrides.questionId ?? "q-1";
  value.prompt = overrides.prompt ?? "Which of these signals are SLIs for the checkout API?";
  value.glossaryTermIds = overrides.glossaryTermIds ?? ["service-level-indicator"];
  if (overrides.correctText) {
    const option = value.interaction.options.find((entry) => entry.optionId === value.answer.optionId);
    option.text = overrides.correctText;
  }
  return value;
}

test("question contract accepts optional glossaryTermIds and rejects malformed lists", () => {
  assert.equal(validateQuestion(question()).valid, true);
  for (const ids of [[], ["Bad Id"], ["a", "a"], "service-level-indicator", [" a"]]) {
    const invalid = question();
    invalid.glossaryTermIds = ids;
    assert.equal(validateQuestion(invalid).valid, false, JSON.stringify(ids));
  }
});

test("JSON Schemas accept glossary data and reject unsupported fields", () => {
  const script = String.raw`
import json, sys
from jsonschema import Draft202012Validator
root = sys.argv[1]
with open(root + "/schemas/content/question.schema.json", encoding="utf-8") as h: qschema = json.load(h)
with open(root + "/schemas/content/glossary.schema.json", encoding="utf-8") as h: gschema = json.load(h)
with open(root + "/tests/fixtures/shared-contract-fixture.json", encoding="utf-8") as h: question = json.load(h)["questions"][0]
term = json.loads(sys.argv[2])
qv, gv = Draft202012Validator(qschema), Draft202012Validator(gschema)
question["glossaryTermIds"] = ["service-level-indicator"]
assert qv.is_valid(question), list(qv.iter_errors(question))
for bad in [[], ["Bad Id"], ["a", "a"]]:
    question["glossaryTermIds"] = bad
    assert not qv.is_valid(question), bad
doc = {"schemaVersion": "patternly-glossary-v1", "trackId": "test-track", "terms": [term]}
assert gv.is_valid(doc), list(gv.iter_errors(doc))
for mutate in ["extra", "noAliases", "httpSource", "emptyTerms"]:
    bad = json.loads(json.dumps(doc))
    t = bad["terms"][0]
    if mutate == "extra": t["extra"] = 1
    if mutate == "noAliases": t["aliases"] = []
    if mutate == "httpSource": t["sourceRef"] = "http://example.com"
    if mutate == "emptyTerms": bad["terms"] = []
    assert not gv.is_valid(bad), mutate
`;
  assert.doesNotThrow(() => execFileSync("python3", ["-c", script, path.resolve("."), JSON.stringify({ ...sli, relatedTermIds: undefined })], { encoding: "utf8" }));
});

test("glossary shape: unique IDs and aliases, known related terms, short definitions", () => {
  assert.deepEqual(validateGlossary(glossary([sli, slo]), { trackId: "test-track" }), { valid: true, errors: [] });
  const cases = [
    glossary([sli]), // related term missing
    glossary([slo, { ...slo }]),
    glossary([slo, { ...sli, relatedTermIds: undefined, aliases: ["slo"] }]),
    glossary([{ ...slo, relatedTermIds: ["service-level-objective"] }]),
    glossary([{ ...slo, definition: "One. Two. Three. Four." }]),
    glossary([{ ...slo, example: "One. Two." }]),
    glossary([{ ...slo, aliases: ["S"] }]),
    glossary([{ ...slo, sourceRef: "ftp://x" }]),
    glossary([{ ...slo, extra: true }])
  ].map((value) => JSON.parse(JSON.stringify(value)));
  for (const [index, value] of cases.entries()) assert.equal(validateGlossary(value).valid, false, `case ${index}`);
  assert.equal(validateGlossary(glossary([slo]), { trackId: "other" }).valid, false);
});

test("alias matching is whole-word; acronyms are case-sensitive", () => {
  assert.deepEqual(findAliasOccurrence("Which are SLIs here?", "SLIs"), { index: 10, length: 4, text: "SLIs" });
  assert.equal(findAliasOccurrence("Which are slis here?", "SLIs"), null);
  assert.equal(findAliasOccurrence("ASLI value", "SLI"), null);
  assert.equal(findAliasOccurrence("The Amortized cost", "amortized cost")?.text, "Amortized cost");
  assert.equal(findAliasOccurrence("amortizedcost", "amortized cost"), null);
  assert.equal(countSentences("A list, e.g. arrays. Second sentence."), 2);
});

test("usage: listed terms must exist and occur in prompt, not only in constraints or options", () => {
  const bank = JSON.parse(JSON.stringify(glossary([sli, slo])));
  assert.equal(validateGlossaryUsage(bank, [question()]).valid, true);
  const viaConstraint = question({ prompt: "Pick the right signal." });
  viaConstraint.constraints = ["Use the service level indicator agreed with the product team."];
  assert.equal(validateGlossaryUsage(bank, [viaConstraint]).valid, false, "constraints are not searched");
  assert.equal(validateGlossaryUsage(bank, [question({ glossaryTermIds: ["unknown-term"] })]).valid, false);
  const onlyInOption = question({ prompt: "Pick the right signal.", correctText: "An SLO on latency" });
  onlyInOption.glossaryTermIds = ["service-level-objective"];
  assert.equal(validateGlossaryUsage(bank, [onlyInOption]).valid, false);
  assert.equal(validateGlossaryUsage(null, [question()]).valid, false, "tagged question without a bank glossary");
  const untagged = question();
  delete untagged.glossaryTermIds;
  assert.equal(validateGlossaryUsage(null, [untagged]).valid, true);
});

test("a definition that contains a correct answer is a defect until reviewed; stale reviews fail", () => {
  const bank = JSON.parse(JSON.stringify(glossary([sli, slo])));
  const leaking = question({ correctText: "the share of successful requests" });
  const result = validateGlossaryUsage(bank, [leaking]);
  assert.equal(result.valid, false);
  assert.deepEqual(result.overlaps.map(({ termId, questionId, field }) => [termId, questionId, field]), [["service-level-indicator", "q-1", "definition"]]);
  const reviews = { schemaVersion: "patternly-glossary-reviews-v1", trackId: "test-track", answerOverlapReviews: [{ termId: "service-level-indicator", questionId: "q-1", note: "Option names a generic SLI; question asks which signal fits the checkout journey." }] };
  assert.equal(validateBankGlossary({ glossary: bank, reviews, questions: [leaking], trackId: "test-track" }).valid, true);
  assert.equal(validateBankGlossary({ glossary: bank, reviews, questions: [question()], trackId: "test-track" }).valid, false, "stale review");
  assert.equal(validateBankGlossary({ glossary: null, reviews, questions: [], trackId: "test-track" }).valid, false);
});

test("correct answer texts cover choice and dimension questions, not ordering", () => {
  for (const item of fixture.questions) {
    const texts = correctAnswerTexts(item);
    if (item.interaction.type === "ordering") assert.deepEqual(texts, []);
    else assert.ok(texts.length > 0, item.interaction.type);
  }
});
