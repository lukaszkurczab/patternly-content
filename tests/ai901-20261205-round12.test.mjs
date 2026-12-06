// AI-901 round 12 (2026-12-05): targeted repairs after the eleventh independent 300-question sample.
// All repairs change wording only (distractors, key phrasing, messages); each question keeps its decision and its id.
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { bankKeyTermCounts, buildKeyOnlyTermIndex, hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue, isSingle } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const get = (id) => {
  const question = bank.byId.get(`AI901-${id}`);
  assert.ok(question, `${id} exists`);
  return question;
};
const keyOf = (question) => question.interaction.options.find(({ optionId }) => optionId === question.answer.optionId);
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);
const message = (question, optionId) => question.feedback.messages.find((candidate) => candidate.targetId === optionId).text;
const singles = bank.questions.filter(isSingle);

const REWORDED = ["N01-B01-Q014", "N01-B01-Q019", "N01-B01-Q021", "N01-B02-Q113", "N01-B02-Q114", "N01-B02-Q115", "N01-B02-Q117", "N01-B02-Q119", "N01-B02-Q121", "N01-B02-Q122", "N01-B03-Q018", "N01-B03-Q122", "N01-B04-Q101", "N01-B04-Q103", "N01-B04-Q107", "N01-B04-Q112", "N01-B06-Q014", "N01-B07-Q014", "N01-B07-Q207", "N01-B08-Q102", "N01-B08-Q112", "N01-B09-Q014", "N01-B09-Q105", "N01-B09-Q108", "N01-B10-Q101", "N01-B10-Q112", "N01-B10-Q207", "N01-B11-Q101", "N01-B11-Q104", "N01-B11-Q111", "N02-B03-Q103", "N02-B03-Q105", "N02-B03-Q106", "N02-B03-Q107", "N02-B04-Q113", "N02-B05-Q110", "N02-B06-Q111", "N02-B09-Q105", "N02-B09-Q107", "N02-B09-Q113", "N02-B10-Q101", "N02-B10-Q102", "N02-B10-Q105", "N03-B01-Q106", "N03-B02-Q102", "N03-B02-Q104", "N03-B02-Q106", "N03-B02-Q107", "N03-B02-Q110", "N03-B04-Q112", "N03-B06-Q104", "N03-B06-Q108", "N03-B06-Q112", "N03-B07-Q104", "N03-B07-Q108", "N03-B07-Q110", "N03-B09-Q105", "N03-B10-Q104", "N03-B10-Q108", "N03-B12-Q106", "N03-B12-Q111", "N03-B13-Q105", "N03-B13-Q110", "N03-B14-Q102", "N03-B14-Q105", "N03-B15-Q103", "N03-B15-Q108", "N03-B15-Q110", "N03-B16-Q105", "N03-B16-Q109", "N04-B06-Q102", "N04-B06-Q106", "N04-B06-Q110", "N04-B08-Q103", "N04-B10-Q103", "N04-B11-Q109", "N05-B01-Q104", "N05-B01-Q205", "N05-B01-Q111", "N05-B02-Q108", "N05-B03-Q101", "N05-B03-Q110", "N05-B04-Q104", "N05-B04-Q108", "N05-B05-Q110", "N05-B06-Q109", "N05-B07-Q108", "N05-B07-Q110", "N05-B10-Q110", "N05-B11-Q105", "N05-B12-Q205", "N05-B13-Q106", "N05-B13-Q110"];

test("round 12: repaired questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
  for (const id of REWORDED) {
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

test("round 12: no word is key-side across the bank (representative, validate, only)", () => {
  assert.deepEqual([...buildKeyOnlyTermIndex(bank.questions).keys()], []);
  const counts = bankKeyTermCounts(bank.questions);
  for (const stem of ["repres", "only"]) {
    const { inKeys, inDistractors } = counts.get(stem);
    assert.ok(inDistractors.size * 5 > inKeys.size, `${stem} keys ${inKeys.size} distractors ${inDistractors.size}`);
  }
  const validateKeyOnly = singles.filter((question) => /\bvalidated?\b/iu.test(keyOf(question).text) && !wrong(question).some(({ text }) => /\bvalidat/iu.test(text)));
  assert.deepEqual(validateKeyOnly.map(({ questionId }) => questionId), []);
});

test("round 12: the stems of N01-B02-Q122 and N01-B07-Q014 no longer rule out their distractors", () => {
  const drift = get("N01-B02-Q122");
  assert.ok(wrong(drift).every(({ text }) => /^(Rerun|Check|Compare)\b/u.test(text)), "each distractor is a diagnosis");
  const appeal = get("N01-B07-Q014");
  assert.ok(wrong(appeal).every(({ text }) => !/^Keep the existing/u.test(text) && !/no authority/u.test(text)));
  assert.ok(wrong(appeal).some(({ text }) => /\bappeal\b/u.test(text)));
});

test("round 12: N01-B02 has keys that are strictly the longest and strictly the shortest option", () => {
  const b02 = singles.filter((question) => question.mentalUnitId === "AI901-N01-B02");
  const side = (question, pick) => {
    const keyLength = keyOf(question).text.length;
    return wrong(question).every(({ text }) => pick(keyLength, text.length));
  };
  const longest = b02.filter((question) => side(question, (key, other) => key > other)).length;
  const shortest = b02.filter((question) => side(question, (key, other) => key < other)).length;
  assert.ok(longest >= 3 && longest / b02.length <= 0.3, `longest ${longest}`);
  assert.ok(shortest >= 3 && shortest / b02.length <= 0.35, `shortest ${shortest}`);
});

test("round 12: the encrypt-instead-of-minimize and larger-model distractors are capped at three questions", () => {
  const using = (pattern) => singles.filter((question) => wrong(question).some(({ text }) => pattern.test(text))).map(({ questionId }) => questionId);
  const encrypt = using(/\bencrypt/iu);
  assert.ok(encrypt.length <= 3, encrypt.join(" "));
  const larger = singles.filter((question) => wrong(question).some(({ text }) => /\b(larger|bigger|largest) (\w+ )?model\b|\bparameter count|more parameters/iu.test(text)) && !/\b(larger|largest) model\b/iu.test(question.prompt));
  assert.ok(larger.length <= 3, larger.map(({ questionId }) => questionId).join(" "));
});

test("round 12: the oversized-document question follows Microsoft Learn (rejected, not truncated) under a new identity", () => {
  assert.equal(bank.byId.has("AI901-N04-B04-Q104"), false);
  const question = get("N04-B04-Q204");
  assert.equal(validateQuestion(question).valid, true);
  assert.match(keyOf(question).text, /per-document text limit/u);
  assert.match(question.feedback.reason, /invalid document error/u);
  assert.doesNotMatch(keyOf(question).text, /cut off|only part/u);
});
