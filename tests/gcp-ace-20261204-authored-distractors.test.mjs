import assert from "node:assert/strict";
import test from "node:test";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";

const bank = await loadCurrentQuestionBank("google-cloud-associate-cloud-engineer");
// Units whose distractors were rewritten with in-domain misconceptions (2026-12-04 quality round). Extend as units are finished.
const AUTHORED_UNITS = ["GCPACE-N18-", "GCPACE-N19-", "GCPACE-N20-", "GCPACE-N05-", "GCPACE-N04-B01", "GCPACE-N04-B02", "GCPACE-N04-B03", "GCPACE-N04-B04", "GCPACE-N04-B05"];
// Round 2 (2026-12-04): units whose wrong-option messages must also explain the misconception in at least 8 words.
const ROUND2_UNITS = ["GCPACE-N07-", "GCPACE-N06-", "GCPACE-N08-", "GCPACE-N09-B01"];
const OFF_TOPIC = /\bDNS\b|billing|\bbudget|cache (key|entr|namespace)|trace (span|scope)|cloud profiler|gmail|display name|\bTTL\b|invoice|\bfonts?\b|colou?r|screenshot|\blogo|corrupt|metric label|maintenance window|profiler|spreadsheet|wallpaper|theme/iu;
const authored = bank.questions.filter((question) => AUTHORED_UNITS.some((unit) => question.mentalUnitId.startsWith(unit)));

test("authored GCP units are present", () => {
  assert.ok(authored.length >= 800);
});

test("authored GCP distractors stay in the question's domain and carry no length or 'Only' cue", () => {
  for (const question of authored) {
    const key = question.interaction.options.find((option) => option.optionId === question.answer.optionId).text;
    const wrong = question.interaction.options.filter((option) => option.optionId !== question.answer.optionId);
    const context = `${question.prompt} ${key}`.toLowerCase();
    for (const option of wrong) {
      for (const match of option.text.matchAll(new RegExp(OFF_TOPIC.source, "giu"))) {
        assert.ok(context.includes(match[0].toLowerCase()), `${question.questionId}: off-topic distractor "${option.text}"`);
      }
    }
    assert.ok(key.length < 1.5 * Math.max(...wrong.map((option) => option.text.length)), `${question.questionId}: key is much longer than every distractor`);
    assert.ok(wrong.filter((option) => option.text.startsWith("Only ")).length < 2 || key.startsWith("Only "), `${question.questionId}: 'Only' cue`);
    const messages = new Map((question.feedback.messages ?? []).map((message) => [message.targetId, message.text]));
    for (const option of wrong) {
      const text = messages.get(option.optionId);
      assert.ok(text && text.length > 19, `${question.questionId}/${option.optionId}: wrong-option feedback must explain`);
      assert.doesNotMatch(text, /crosses the stated|would cross the stated/u, question.questionId);
    }
  }
});

test("round 2 GCP units explain every wrong option with a full message and stay in the authored set", () => {
  const round2 = bank.questions.filter((question) => ROUND2_UNITS.some((unit) => question.mentalUnitId.startsWith(unit)));
  assert.ok(round2.length >= 100);
  for (const question of round2) {
    const key = question.interaction.options.find((option) => option.optionId === question.answer.optionId).text;
    const wrong = question.interaction.options.filter((option) => option.optionId !== question.answer.optionId);
    const context = `${question.prompt} ${key}`.toLowerCase();
    for (const option of wrong) {
      for (const match of option.text.matchAll(new RegExp(OFF_TOPIC.source, "giu"))) {
        assert.ok(context.includes(match[0].toLowerCase()), `${question.questionId}: off-topic distractor "${option.text}"`);
      }
    }
    assert.ok(key.length < 1.5 * Math.max(...wrong.map((option) => option.text.length)), `${question.questionId}: key is much longer than every distractor`);
    const messages = new Map((question.feedback.messages ?? []).map((message) => [message.targetId, message.text]));
    const seen = new Set();
    for (const option of wrong) {
      const text = messages.get(option.optionId);
      assert.ok(text && text.split(/\s+/u).length >= 8, `${question.questionId}/${option.optionId}: wrong-option feedback is too short`);
      assert.ok(!seen.has(text), `${question.questionId}: duplicate wrong-option feedback`);
      seen.add(text);
    }
  }
});
