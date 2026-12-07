// AI-901 round 5 (2026-12-05), after the fourth independent 300-question sample: hard defects, N01 distractor-motif
// families, weak distractors, and the two "to verify" items. Question ids are unchanged (wording-only repairs).
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { DISTRACTOR_MOTIFS, EXAM_META } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const get = (id) => {
  const question = bank.byId.get(id);
  assert.ok(question, `${id} exists`);
  return question;
};
const option = (question, optionId) => question.interaction.options.find((candidate) => candidate.optionId === optionId);
const message = (question, optionId) => question.feedback.messages.find((candidate) => candidate.targetId === optionId).text;
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);

const REPAIRED = [
  "N01-B04-Q111", "N02-B03-Q107", "N02-B07-Q110", "N02-B08-Q113", "N02-B09-Q107", "N03-B01-Q305", "N03-B16-Q106",
  "N05-B05-Q205", "N05-B09-Q108", "N05-B11-Q102", "N05-B11-Q106", "N05-B11-Q107", "N05-B11-Q110", "N05-B13-Q105",
].map((id) => `AI901-${id}`);

test("round 5: repaired questions stay valid with exactly one key", () => {
  for (const id of REPAIRED) {
    const question = get(id);
    assert.equal(validateQuestion(question).valid, true, id);
    const correct = question.interaction.options.filter(({ optionId }) => scoreQuestion(question, { type: "choice_single", optionId }).status === "correct");
    assert.deepEqual(correct.map(({ optionId }) => optionId), [question.answer.optionId], id);
    for (const { text } of question.feedback.messages) assert.ok(question.feedback.details.errorCorrection.includes(text) || question.feedback.details.errorCorrection.startsWith("The tempting alternative"), id);
  }
});

test("round 5: hard defects from the fourth sample are gone", () => {
  assert.doesNotMatch(message(get("AI901-N02-B03-Q107"), "b"), /color theme/iu);
  assert.match(message(get("AI901-N02-B03-Q107"), "b"), /system message/iu);
  const video = get("AI901-N05-B05-Q205");
  for (const text of Object.values(video.feedback.details)) assert.doesNotMatch(text, EXAM_META);
  assert.match(video.feedback.details.mechanismOrProperty, /asynchronous job/iu);
  const severity = get("AI901-N05-B11-Q102");
  const openings = wrong(severity).map(({ text }) => text.split(/[ ,]/u)[0]);
  assert.equal(new Set(openings).size, openings.length, "distractors open with different methods");
});

test("round 5: 'to verify' items no longer depend on a disputed fact", () => {
  // Learn pages disagree on whether Foundry Project Manager manages models, so no option relies on that role.
  const roles = get("AI901-N03-B01-Q305");
  for (const { text } of roles.interaction.options) assert.doesNotMatch(text, /Project Manager/u);
  // Fairness across passport countries was defensible as "most direct"; the distractor is now an ownership concern.
  assert.doesNotMatch(option(get("AI901-N02-B08-Q113"), "a").text, /fairness/iu);
});

test("round 5: N01 Q013-Q024 families use each distractor motif in at most two questions", () => {
  for (const unit of ["AI901-N01-B01", "AI901-N01-B02", "AI901-N01-B03"]) {
    const family = bank.questions.filter(({ mentalUnitId, questionId }) => mentalUnitId === unit && /-Q(0(1[3-9]|2[0-4])|1(1[3-9]|2[0-4]))$/u.test(questionId));
    assert.ok(family.length >= 11, unit);
    for (const [name, pattern] of DISTRACTOR_MOTIFS) {
      const users = family.filter((question) => wrong(question).some(({ text }) => pattern.test(text)) && !pattern.test(`${question.prompt} ${option(question, question.answer.optionId).text}`));
      assert.ok(users.length <= 2, `${unit} ${name}: ${users.map(({ questionId }) => questionId).join(" ")}`);
    }
  }
});
