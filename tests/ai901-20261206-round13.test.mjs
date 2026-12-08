// AI-901 round 13 (2026-12-06): repeated distractor ideas after the twelfth independent 300-question sample.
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

const REWORDED = ["N01-B04-Q102", "N01-B05-Q103", "N01-B07-Q112", "N01-B08-Q114", "N01-B09-Q014", "N01-B09-Q107", "N01-B10-Q106", "N01-B10-Q108", "N01-B10-Q109", "N01-B10-Q114", "N01-B11-Q101", "N01-B11-Q112", "N02-B03-Q110", "N02-B07-Q107", "N02-B10-Q105", "N03-B03-Q112", "N03-B11-Q112", "N03-B12-Q107", "N03-B13-Q104", "N04-B05-Q108", "N04-B10-Q102", "N04-B10-Q108", "N04-B12-Q102", "N05-B02-Q102", "N05-B02-Q111", "N05-B03-Q104", "N05-B03-Q107", "N05-B07-Q103", "N05-B13-Q106"];

test("round 13: repaired questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
  for (const id of REWORDED) {
    const question = get(id);
    assert.equal(validateQuestion(question).valid, true, id);
    const correct = question.interaction.options.filter(({ optionId }) => scoreQuestion(question, { type: "choice_single", optionId }).status === "correct");
    assert.deepEqual(correct.map(({ optionId }) => optionId), [question.answer.optionId], id);
    for (const option of wrong(question)) {
      assert.ok(message(question, option.optionId).split(/\s+/u).length >= 8, `${id} ${option.optionId}`);
      assert.ok(question.feedback.details.errorCorrection.includes(message(question, option.optionId)) || !question.feedback.details.errorCorrection, `${id} errorCorrection`);
    }
    assert.equal(hasFailureMarkerCue(question), false, id);
    assert.equal(hasGrammarFormCue(question), false, id);
    assert.equal(hasRationaleTailCue(question), false, id);
  }
});

test("round 13: the larger-context-window distractor appears in at most two questions", () => {
  const larger = using(/\b(larger|bigger|largest|longest|longer) context( window)?\b|\b(larger|bigger|largest|longest) window\b/iu);
  assert.ok(larger.length <= 2, larger.join(" "));
  const anyWindow = using(/context window/iu);
  assert.ok(anyWindow.length <= 4, anyWindow.join(" "));
});

test("round 13: disclaimer, raised-confidence-threshold, backoff and output-token-limit distractors stay below three questions", () => {
  for (const pattern of [/\bdisclaimer\b/iu, /raise the confidence threshold/iu, /exponential backoff/iu, /output token limit/iu]) {
    const ids = using(pattern);
    assert.ok(ids.length <= 2, `${pattern} ${ids.join(" ")}`);
  }
});
