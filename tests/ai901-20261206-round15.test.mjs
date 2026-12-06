// AI-901 round 15 (2026-12-06): repairs after the thirteenth independent sample (29 doubtful questions plus motif caps).
// N04-B12-Q111 changed its decision (phrase list twin), so it has a new identity and the old one is retired (CONTENT-HISTORY-01).
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { hasFailureMarkerCue, hasGrammarFormCue, hasRationaleTailCue } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const singles = bank.questions.filter((question) => question.interaction.type === "choice_single");
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);
const keyText = (question) => question.interaction.options.find(({ optionId }) => optionId === question.answer.optionId).text;
const using = (pattern) => singles.filter((question) => !pattern.test(question.prompt) && wrong(question).some(({ text }) => pattern.test(text))).map(({ questionId }) => questionId);

const CHANGED = ["N02-B05-Q111", "N03-B02-Q107", "N03-B11-Q107", "N03-B11-Q112", "N03-B12-Q111", "N03-B02-Q102", "N03-B02-Q110", "N03-B01-Q101", "N01-B06-Q102", "N01-B06-Q111", "N01-B06-Q107", "N03-B12-Q109", "N01-B11-Q112", "N01-B03-Q015", "N04-B01-Q107", "N04-B11-Q110", "N04-B05-Q205", "N04-B09-Q110", "N04-B12-Q110", "N05-B10-Q108", "N05-B10-Q106", "N05-B12-Q103", "N05-B06-Q111", "N05-B07-Q201", "N05-B09-Q104", "N05-B14-Q111", "N03-B11-Q105", "N04-B12-Q107", "N04-B09-Q105", "N04-B06-Q110", "N04-B05-Q101", "N04-B12-Q108", "N05-B06-Q204", "N03-B11-Q108", "N04-B05-Q111", "N04-B12-Q211"];

test("round 15: changed questions stay valid, keep one key, explain each wrong option, and carry no form cue", () => {
  for (const id of CHANGED.map((short) => `AI901-${short}`)) {
    const question = bank.byId.get(id);
    assert.ok(question, id);
    assert.equal(validateQuestion(question).valid, true, id);
    const correct = question.interaction.options.filter(({ optionId }) => scoreQuestion(question, { type: "choice_single", optionId }).status === "correct");
    assert.deepEqual(correct.map(({ optionId }) => optionId), [question.answer.optionId], id);
    for (const option of wrong(question)) {
      const message = question.feedback.messages.find((candidate) => candidate.targetId === option.optionId);
      assert.ok(message && message.text.split(/\s+/u).length >= 8, `${id} ${option.optionId}`);
    }
    assert.equal(hasFailureMarkerCue(question), false, id);
    assert.equal(hasGrammarFormCue(question), false, id);
    assert.equal(hasRationaleTailCue(question), false, id);
  }
});

test("round 15: the changed decision has a new identity and the old one is retired", () => {
  assert.equal(bank.byId.has("AI901-N04-B12-Q111"), false);
  assert.match(keyText(bank.byId.get("AI901-N04-B12-Q211")), /profanity/iu);
});

test("round 15: region, newest-model and terms-of-service distractor motifs stay at two questions", () => {
  const region = using(/\bregion\b/iu).filter((id) => /N03-B11|N03-B12|N03-B02-Q107|N02-B05-Q111|N04-B12-Q107|N04-B09-Q105|N04-B06-Q110|N04-B05-Q101|N04-B12-Q108|N05-B06-Q204/u.test(id));
  assert.deepEqual(region, [], region.join(" "));
  const newest = using(/\b(newest|more recent|release date)\b/iu).filter((id) => /N03-B02/u.test(id));
  assert.deepEqual(newest, [], newest.join(" "));
  const terms = using(/\b(terms of service|privacy policy)\b/iu);
  assert.ok(terms.length <= 2, terms.join(" "));
  const phraseKeys = singles.filter((question) => /phrase list/iu.test(keyText(question)));
  assert.ok(phraseKeys.length <= 2, phraseKeys.map(({ questionId }) => questionId).join(" "));
});

test("round 15: every node keeps the key longest in at least 10% and shortest in at least 10% of questions", () => {
  for (const nodeId of new Set(singles.map(({ nodeId }) => nodeId))) {
    const inNode = singles.filter((question) => question.nodeId === nodeId);
    const longest = inNode.filter((question) => keyText(question).length > Math.max(...wrong(question).map(({ text }) => text.length))).length;
    const shortest = inNode.filter((question) => keyText(question).length < Math.min(...wrong(question).map(({ text }) => text.length))).length;
    assert.ok(longest / inNode.length >= 0.1 && shortest / inNode.length >= 0.1, `${nodeId} ${longest}/${shortest}/${inNode.length}`);
  }
});
