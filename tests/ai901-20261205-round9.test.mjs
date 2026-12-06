// AI-901 round 9 (2026-12-05): targeted repairs after the eighth independent 300-question sample.
// Wording-only repairs keep their ids. Questions whose decision changed (motifs "try it before code -> playground",
// "endpoint + deployment name + credential" and the repeated keys found by repeated_key_motif) have new identities and the
// old ones are retired (CONTENT-HISTORY-01).
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { buildKeyMotifIndex, hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue } from "./helpers/quality-ratchet-detectors.mjs";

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

const RENAMED = {
  "N03-B03-Q105": "N03-B03-Q205", "N04-B05-Q105": "N04-B05-Q205", "N04-B09-Q111": "N04-B09-Q211", "N05-B04-Q110": "N05-B04-Q210",
  "N05-B06-Q108": "N05-B06-Q208", "N01-B12-Q014": "N01-B12-Q114", "N01-B12-Q101": "N01-B12-Q201", "N03-B03-Q110": "N03-B03-Q210",
  "N05-B06-Q101": "N05-B06-Q201", "N05-B06-Q102": "N05-B06-Q202", "N02-B05-Q102": "N02-B05-Q202", "N04-B02-Q104": "N04-B02-Q204",
  "N02-B04-Q103": "N02-B04-Q203", "N05-B01-Q108": "N05-B01-Q208", "N04-B05-Q110": "N04-B05-Q210", "N04-B12-Q109": "N04-B12-Q209",
};
const REWORDED = [
  "N05-B12-Q103", "N04-B12-Q106", "N05-B08-Q106", "N01-B09-Q109", "N05-B14-Q108", "N04-B08-Q107", "N04-B10-Q108", "N04-B02-Q107",
  "N02-B02-Q109", "N01-B11-Q106", "N01-B10-Q114", "N05-B01-Q205", "N02-B02-Q113", "N03-B16-Q101",
];
const REPAIRED = [...Object.values(RENAMED), ...REWORDED].map((id) => `AI901-${id}`);

test("round 9: repaired questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
  for (const id of REPAIRED) {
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

test("round 9: changed decisions use new identities and retire the old ones", () => {
  for (const [retired, replacement] of Object.entries(RENAMED)) {
    assert.equal(bank.byId.has(`AI901-${retired}`), false, retired);
    get(`AI901-${replacement}`);
  }
});

test("round 9: the playground-before-code motif and its stock distractors are capped", () => {
  const motif = singles.filter((question) => /before writing (code|a client)/iu.test(question.prompt) && /playground|portal|gallery|try-out/iu.test(keyText(question)));
  assert.ok(motif.length <= 2, motif.map(({ questionId }) => questionId).join(" "));
  const script = singles.filter((question) => wrong(question).some(({ text }) => /\b(script|curl)\b/iu.test(text)) && /playground/iu.test(`${question.prompt} ${keyText(question)}`));
  assert.ok(script.length <= 1, script.map(({ questionId }) => questionId).join(" "));
  const trains = singles.filter((question) => wrong(question).some(({ text }) => /playground/iu.test(text) && /\b(trains?|fine-tunes?)\b/iu.test(text)) || wrong(question).some(({ text }) => /\btrains? the model\b/iu.test(text) && /playground/iu.test(question.prompt)));
  assert.ok(trains.length <= 1, trains.map(({ questionId }) => questionId).join(" "));
});

test("round 9: the endpoint + deployment name + credential key is used by at most two questions", () => {
  const triple = singles.filter((question) => /^(the|an?)\b/iu.test(keyText(question)) && /endpoint/iu.test(keyText(question)) && /deployment name/iu.test(keyText(question)) && /credential|authenticat/iu.test(keyText(question)));
  assert.ok(triple.length <= 2, triple.map(({ questionId }) => questionId).join(" "));
});

test("round 9: no key is repeated in three or more questions (repeated_key_motif)", () => {
  assert.deepEqual([...buildKeyMotifIndex(bank.questions).keys()], []);
});

test("round 9: eighth-sample defects and to-verify items are resolved", () => {
  assert.doesNotMatch(wrong(get("AI901-N05-B12-Q103")).map(({ text }) => text).join(" "), /page coordinates|barcode|blocked/iu);
  assert.doesNotMatch(wrong(get("AI901-N05-B08-Q106")).map(({ text }) => text).join(" "), /, while|typed straight/iu);
  assert.doesNotMatch(wrong(get("AI901-N01-B09-Q109")).map(({ text }) => text).join(" "), /law forbids|refuse high-stakes/iu);
  assert.doesNotMatch(wrong(get("AI901-N05-B14-Q108")).map(({ text }) => text).join(" "), /slow down the analyzer|billed/iu);
  assert.match(get("AI901-N04-B08-Q107").prompt, /most improves/iu);
  assert.doesNotMatch(wrong(get("AI901-N04-B10-Q108")).map(({ text }) => text).join(" "), /system message|mono/iu);
  assert.doesNotMatch(wrong(get("AI901-N04-B02-Q107")).map(({ text }) => text).join(" "), /PII detection/iu);
  const newest = singles.filter((question) => wrong(question).some(({ text }) => /\bnewest (model|release)|most recently released|released most recently\b/iu.test(text)));
  assert.ok(newest.length <= 2, newest.map(({ questionId }) => questionId).join(" "));
});
