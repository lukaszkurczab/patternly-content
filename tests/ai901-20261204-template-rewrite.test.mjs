import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";

const trackId = "microsoft-azure-ai-fundamentals-ai-901";
const bank = await loadCurrentQuestionBank(trackId);
const trackConfig = JSON.parse(readFileSync(new URL(`../config/tracks/${trackId}.json`, import.meta.url), "utf8"));
const rewrittenNodes = ["AI901-N03", "AI901-N04", "AI901-N05", "AI901-N02"];
const rewritten = bank.questions.filter(({ mentalUnitId }) => rewrittenNodes.some((node) => mentalUnitId.startsWith(`${node}-`)));
const templateStem = /must address .* The team has a clear requirement/u;

test("2026-12-04: rewritten AI-901 nodes contain no generated template stems or keys", () => {
  assert.equal(rewritten.length, 608);
  for (const question of rewritten) {
    assert.doesNotMatch(question.prompt, templateStem, question.questionId);
    for (const { text } of question.interaction.options) assert.doesNotMatch(text, /In this scenario,/u, question.questionId);
    assert.doesNotMatch(question.feedback.reason, /The accepted choice applies/u, question.questionId);
    for (const { text } of question.feedback.messages) assert.doesNotMatch(text, /It can look plausible because it addresses part of/u, question.questionId);
  }
});

test("2026-12-04: replaced decisions use fresh question identities and retire the template identities", () => {
  for (const question of rewritten) {
    assert.match(question.questionId, /-Q[1-3]\d\d$/u, question.questionId);
    const retired = question.questionId.replace(/-Q[1-3](\d\d)$/u, "-Q0$1");
    assert.equal(bank.byId.has(retired), false, `${retired} is retired, not reused for a different question`);
  }
  const configured = JSON.stringify(trackConfig.modeConfiguration);
  for (const id of configured.match(/AI901-N0\d-B\d\d-Q\d{3}/gu) ?? []) assert.ok(bank.byId.has(id), `${id}: mode configuration references a current question`);
});

test("2026-12-04: each rewritten question is valid, has one key, and explains every wrong option", () => {
  for (const question of rewritten) {
    assert.equal(validateQuestion(question).valid, true, question.questionId);
    const optionIds = question.interaction.options.map(({ optionId }) => optionId);
    assert.equal(optionIds.length, 4, question.questionId);
    const correct = optionIds.filter((optionId) => scoreQuestion(question, { type: "choice_single", optionId }).status === "correct");
    assert.deepEqual(correct, [question.answer.optionId], question.questionId);
    const wrong = optionIds.filter((optionId) => optionId !== question.answer.optionId).sort();
    assert.deepEqual(question.feedback.messages.map(({ targetId }) => targetId).sort(), wrong, question.questionId);
    assert.deepEqual(Object.keys(question.feedback.details).sort(), ["boundaryOrTradeoff", "errorCorrection", "mechanismOrProperty", "scenarioApplication", "transfer", "url"], question.questionId);
    for (const { text } of question.feedback.messages) assert.ok(question.feedback.details.errorCorrection.includes(text), `${question.questionId}: errorCorrection explains every distractor`);
  }
});

test("2026-12-04: the key is rarely the conspicuously longest option", () => {
  const conspicuous = rewritten.filter((question) => {
    const lengths = new Map(question.interaction.options.map(({ optionId, text }) => [optionId, text.length]));
    const key = lengths.get(question.answer.optionId);
    const longestOther = Math.max(...[...lengths].filter(([id]) => id !== question.answer.optionId).map(([, length]) => length));
    return key > 1.3 * longestOther;
  });
  assert.ok(conspicuous.length <= rewritten.length * 0.05, `${conspicuous.length} keys are over 1.3x the longest distractor`);
  const keyPositions = new Set(rewritten.map(({ answer, interaction }) => interaction.options.findIndex(({ optionId }) => optionId === answer.optionId)));
  assert.equal(keyPositions.size, 4, "authored key positions are spread across options");
});
