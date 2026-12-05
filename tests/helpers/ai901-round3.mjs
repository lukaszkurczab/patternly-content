import assert from "node:assert/strict";
import test from "node:test";
import { loadCurrentQuestionBank } from "./current-question-bank.mjs";

const absolute = /\b(is not|are not|cannot|can't|neither|nor|alone|mandatory|only|always|never|every|any|all|none|impossible|guarantee[sd]?|completely|entirely|regardless)\b/iu;
const split = (question) => {
  const options = question.interaction.options;
  const key = options.find(({ optionId }) => optionId === question.answer.optionId);
  return { key: key.text, wrong: options.filter(({ optionId }) => optionId !== key.optionId).map(({ text }) => text) };
};
const opening = (text) => text.toLowerCase().split(/\s+/u).slice(0, 2).join(" ");

/** Round-3 rules (2026-12-05) for rewritten AI-901 units: unit-level key_longest_share, absolutes, shared openings, short reasons. */
export async function registerRound3(units, label) {
  const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
  const choice = bank.questions.filter((q) => q.interaction.type === "choice_single");
  for (const unit of units) {
    const qs = choice.filter((q) => q.mentalUnitId === unit);
    test(`${label}: ${unit} has questions`, () => assert.ok(qs.length >= 10));
    test(`${label}: ${unit} key_longest_share <= 30% and key_shortest_share <= 30%`, () => {
      let longest = 0;
      let shortest = 0;
      for (const q of qs) {
        const { key, wrong } = split(q);
        if (key.length > Math.max(...wrong.map((w) => w.length))) longest += 1;
        if (key.length < Math.min(...wrong.map((w) => w.length))) shortest += 1;
      }
      assert.ok(longest / qs.length <= 0.3, `${unit} longest ${longest}/${qs.length}`);
      assert.ok(shortest / qs.length <= 0.3, `${unit} shortest ${shortest}/${qs.length}`);
    });
    test(`${label}: ${unit} distractors have no absolute-only cue, no shared opening, reasons teach`, () => {
      for (const q of qs) {
        const { key, wrong } = split(q);
        if (!absolute.test(key)) assert.ok(wrong.filter((w) => absolute.test(w)).length < 2, `${q.questionId} absolutes`);
        const counts = new Map();
        for (const w of wrong) counts.set(opening(w), (counts.get(opening(w)) ?? 0) + 1);
        assert.ok([...counts.values()].every((n) => n < 3), `${q.questionId} shared opening`);
        assert.ok(q.feedback.reason.split(/\s+/u).length > 4, `${q.questionId} short reason`);
        for (const m of q.feedback.messages) assert.ok(m.text.split(/\s+/u).length >= 8, `${q.questionId} short message`);
      }
    });
  }
  return bank;
}
