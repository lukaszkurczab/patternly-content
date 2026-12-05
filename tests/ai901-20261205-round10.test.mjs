// AI-901 round 10 (2026-12-05): targeted repairs after the ninth independent 300-question sample.
// Wording-only repairs keep their ids. Three questions of the "model without image input" motif and the N01-B07 twin of
// N01-B01-Q013 changed their decision, so they have new identities and the old ones are retired (CONTENT-HISTORY-01).
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { DISTRACTOR_MOTIFS, buildKeyOnlyTermIndex, hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const get = (id) => {
  const question = bank.byId.get(id);
  assert.ok(question, `${id} exists`);
  return question;
};
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);
const keyText = (question) => question.interaction.options.find(({ optionId }) => optionId === question.answer.optionId).text;
const message = (question, optionId) => question.feedback.messages.find((candidate) => candidate.targetId === optionId).text;
const singles = bank.questions.filter((question) => question.interaction.type === "choice_single");
const unit = (name) => singles.filter((question) => question.mentalUnitId === `AI901-${name}`);

const RENAMED = { "N05-B01-Q107": "N05-B01-Q207", "N05-B01-Q109": "N05-B01-Q209", "N03-B02-Q101": "N03-B02-Q201", "N01-B07-Q107": "N01-B07-Q207" };
const REWORDED = ["N01-B01-Q013", "N01-B01-Q014", "N01-B01-Q015", "N01-B01-Q016", "N01-B01-Q017", "N01-B01-Q018", "N01-B01-Q019", "N01-B01-Q020", "N01-B01-Q021", "N01-B01-Q022", "N01-B01-Q023", "N01-B01-Q024", "N01-B02-Q013", "N01-B02-Q014", "N01-B02-Q015", "N01-B02-Q016", "N01-B02-Q017", "N01-B02-Q018", "N01-B02-Q019", "N01-B02-Q020", "N01-B02-Q021", "N01-B02-Q022", "N01-B02-Q023", "N01-B02-Q024", "N01-B03-Q013", "N01-B03-Q022", "N02-B02-Q109", "N02-B04-Q112", "N02-B08-Q108", "N02-B10-Q109", "N03-B05-Q101", "N03-B12-Q101", "N03-B13-Q102", "N03-B13-Q105", "N03-B14-Q109", "N03-B16-Q111", "N04-B01-Q101", "N04-B01-Q109", "N04-B10-Q102", "N05-B01-Q103", "N05-B04-Q210", "N05-B06-Q202", "N05-B08-Q107", "N05-B11-Q102", "N05-B11-Q111", "N05-B13-Q102"];

test("round 10: repaired and new questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
  for (const id of [...REWORDED, ...Object.values(RENAMED)].map((short) => `AI901-${short}`)) {
    const question = get(id);
    assert.equal(validateQuestion(question).valid, true, id);
    const correct = question.interaction.options.filter(({ optionId }) => scoreQuestion(question, { type: "choice_single", optionId }).status === "correct");
    assert.deepEqual(correct.map(({ optionId }) => optionId), [question.answer.optionId], id);
    for (const option of wrong(question)) assert.ok(message(question, option.optionId).split(/\s+/u).length >= 8, `${id} ${option.optionId}`);
    assert.equal(hasFailureMarkerCue(question), false, id);
    assert.equal(hasGrammarFormCue(question), false, id);
    assert.equal(hasRationaleTailCue(question), false, id);
  }
});

test("round 10: changed decisions use new identities and retire the old ones", () => {
  for (const [retired, successor] of Object.entries(RENAMED)) {
    assert.equal(bank.byId.has(`AI901-${retired}`), false, retired);
    assert.ok(bank.byId.has(`AI901-${successor}`), successor);
  }
  assert.match(keyText(get("AI901-N05-B01-Q207")), /Limited Access/u);
  assert.match(keyText(get("AI901-N05-B01-Q209")), /once per second/u);
  assert.match(keyText(get("AI901-N03-B02-Q201")), /Reasoning models/u);
  assert.match(keyText(get("AI901-N01-B07-Q207")), /new use/u);
});

test("round 10: no word is key-only in four questions of a unit (owner, escalate, document, mitigate...)", () => {
  assert.deepEqual([...buildKeyOnlyTermIndex(bank.questions).keys()], []);
  const ownerKeyOnly = unit("N01-B01").filter((question) => /\bowner\b/iu.test(keyText(question)) && !wrong(question).some(({ text }) => /\bowner\b/iu.test(text)));
  assert.ok(ownerKeyOnly.length <= 3, ownerKeyOnly.map(({ questionId }) => questionId).join(" "));
});

test("round 10: the N01-B02 fairness-evaluation family has no shared key template or stem prefix", () => {
  const b02 = unit("N01-B02");
  assert.equal(b02.filter(({ prompt }) => /^Hypothetical evaluation/u.test(prompt)).length, 0);
  assert.ok(b02.filter((question) => /\bdocument\b/iu.test(keyText(question))).length <= 1);
  assert.ok(b02.filter((question) => /^Compare\b/u.test(keyText(question))).length <= 3);
  const aggregate = DISTRACTOR_MOTIFS.find(([name]) => name === "aggregate_metric")[1];
  const aggregateQuestions = b02.filter((question) => wrong(question).some(({ text }) => aggregate.test(text) || /\b(aggregate|whole applicant pool|overall denial)\b/iu.test(text)));
  assert.ok(aggregateQuestions.length <= 2, aggregateQuestions.map(({ questionId }) => questionId).join(" "));
});

test("round 10: the model-without-image-input motif is capped at two questions", () => {
  const motif = singles.filter((question) => /(?:supports?|accepts) image input|vision-capable model\.?$/iu.test(keyText(question)) && !/tool|function|^Two\b/iu.test(keyText(question)));
  assert.ok(motif.length <= 2, motif.map(({ questionId }) => questionId).join(" "));
});

test("round 10: to-verify items from the ninth sample are resolved", () => {
  // Learn (gpt-with-vision): image URLs must be publicly accessible; a SAS link also needs managed identity and a role.
  assert.doesNotMatch(keyText(get("AI901-N05-B06-Q202")), /SAS/u);
  // Learn (service-limits): image analyzers support generate and classify; extract is document-only.
  assert.match(get("AI901-N05-B11-Q102").feedback.details.url, /service-limits/u);
  assert.doesNotMatch(wrong(get("AI901-N01-B01-Q021")).map(({ text }) => text).join(" "), /payment details/iu);
  assert.doesNotMatch(wrong(get("AI901-N03-B14-Q109")).map(({ text }) => text).join(" "), /^all\.?$/imu);
  assert.doesNotMatch(wrong(get("AI901-N03-B16-Q111")).map(({ text }) => text).join(" "), /existing name/iu);
});
