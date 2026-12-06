// AI-901 round 14 (2026-12-06): distractor ideas that still recurred in three or more questions after round 13.
// Each repair swaps one distractor (text and its message) for another misconception from the key's category;
// the decision of every question is unchanged, so each keeps its id.
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue, isSingle } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const get = (id) => {
  const question = bank.byId.get(`AI901-${id}`);
  assert.ok(question, `${id} exists`);
  return question;
};
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);
const message = (question, optionId) => question.feedback.messages.find((candidate) => candidate.targetId === optionId).text;
const singles = bank.questions.filter(isSingle);
// Questions whose stem names the concept test it on purpose, so only off-stem uses count as a repeated idea.
const using = (pattern) => singles.filter((question) => !pattern.test(question.prompt) && wrong(question).some(({ text }) => pattern.test(text))).map(({ questionId }) => questionId);

const REWORDED = ["N01-B01-Q016", "N01-B01-Q017", "N01-B02-Q123", "N01-B04-Q101", "N01-B04-Q102", "N01-B08-Q108", "N01-B09-Q107", "N01-B09-Q111", "N01-B10-Q114", "N01-B12-Q104", "N01-B12-Q107", "N02-B02-Q111", "N02-B03-Q101", "N02-B03-Q105", "N02-B03-Q106", "N02-B04-Q113", "N02-B06-Q112", "N02-B07-Q105", "N02-B07-Q106", "N02-B10-Q101", "N02-B10-Q105", "N02-B10-Q107", "N02-B10-Q109", "N02-B10-Q112", "N03-B01-Q104", "N03-B03-Q106", "N03-B03-Q202", "N03-B04-Q101", "N03-B04-Q108", "N03-B04-Q110", "N03-B05-Q106", "N03-B05-Q107", "N03-B05-Q108", "N03-B05-Q112", "N03-B07-Q103", "N03-B07-Q106", "N03-B07-Q109", "N03-B08-Q103", "N03-B09-Q106", "N03-B09-Q112", "N03-B10-Q103", "N03-B11-Q101", "N03-B11-Q107", "N03-B11-Q109", "N03-B12-Q102", "N03-B12-Q111", "N03-B13-Q110", "N03-B15-Q104", "N03-B16-Q104", "N03-B16-Q110", "N04-B02-Q105", "N04-B05-Q205", "N04-B06-Q105", "N04-B10-Q108", "N04-B12-Q111", "N05-B02-Q104", "N05-B02-Q109", "N05-B03-Q110", "N05-B04-Q104", "N05-B04-Q106", "N05-B11-Q110", "N05-B12-Q107"];

test("round 14: repaired questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
  for (const id of REWORDED) {
    const question = get(id);
    assert.equal(validateQuestion(question).valid, true, id);
    const correct = question.interaction.options.filter(({ optionId }) => scoreQuestion(question, { type: "choice_single", optionId }).status === "correct");
    assert.deepEqual(correct.map(({ optionId }) => optionId), [question.answer.optionId], id);
    for (const option of wrong(question)) {
      assert.ok(message(question, option.optionId).split(/\s+/u).length >= 8, `${id} ${option.optionId}`);
      const correction = question.feedback.details.errorCorrection;
      assert.ok(!correction || correction.startsWith("The tempting alternative") || correction.includes(message(question, option.optionId)), `${id} errorCorrection`);
    }
    assert.equal(hasFailureMarkerCue(question), false, id);
    assert.equal(hasGrammarFormCue(question), false, id);
    assert.equal(hasRationaleTailCue(question), false, id);
  }
});

test("round 14: raising a timeout as the fix stays below three questions off the stem", () => {
  const ids = singles
    .filter((question) => !/time.?outs?|times out/iu.test(question.prompt) && wrong(question).some(({ text }) => /(rais|increas|lengthen)\w*[^.]{0,40}time.?out/iu.test(text)))
    .map(({ questionId }) => questionId);
  assert.ok(ids.length <= 2, ids.join(" "));
});
