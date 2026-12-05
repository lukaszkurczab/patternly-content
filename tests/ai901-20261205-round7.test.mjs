// AI-901 round 7 (2026-12-05): full manual read of all 752 questions after the sixth independent 300-question sample.
// Wording-only repairs (same question ids): sample defects, scan hits, "to verify" items and defects found while reading.
import assert from "node:assert/strict";
import test from "node:test";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";
import { loadCurrentQuestionBank } from "./helpers/current-question-bank.mjs";
import { hasFailureMarkerCue, hasGrammarFormCue } from "./helpers/quality-ratchet-detectors.mjs";

const bank = await loadCurrentQuestionBank("microsoft-azure-ai-fundamentals-ai-901");
const get = (id) => {
  const question = bank.byId.get(id);
  assert.ok(question, `${id} exists`);
  return question;
};
const text = (question, optionId) => question.interaction.options.find((candidate) => candidate.optionId === optionId).text;
const message = (question, optionId) => question.feedback.messages.find((candidate) => candidate.targetId === optionId).text;
const wrong = (question) => question.interaction.options.filter(({ optionId }) => optionId !== question.answer.optionId);

const REPAIRED = [
  "N01-B01-Q019", "N01-B01-Q020", "N01-B01-Q021", "N01-B01-Q022", "N01-B02-Q019", "N01-B02-Q020", "N01-B03-Q014", "N01-B03-Q015",
  "N01-B03-Q019", "N01-B03-Q023", "N01-B03-Q024", "N01-B04-Q014", "N01-B04-Q108", "N01-B05-Q101", "N01-B05-Q103", "N01-B05-Q106",
  "N01-B05-Q108", "N01-B06-Q014", "N01-B06-Q104", "N01-B06-Q105", "N01-B06-Q112", "N01-B07-Q108", "N01-B07-Q112", "N01-B08-Q106",
  "N01-B09-Q101", "N01-B09-Q102", "N01-B09-Q105", "N01-B09-Q109", "N01-B10-Q101", "N01-B10-Q102", "N01-B10-Q106", "N01-B10-Q207",
  "N01-B10-Q108", "N01-B10-Q109", "N01-B10-Q112", "N01-B11-Q014", "N01-B11-Q101", "N01-B12-Q114", "N01-B12-Q201", "N01-B12-Q106",
  "N01-B12-Q107", "N01-B12-Q108", "N05-B04-Q109",
  "N02-B01-Q106", "N02-B01-Q113", "N02-B02-Q104", "N02-B02-Q106", "N02-B02-Q109", "N02-B02-Q110", "N02-B02-Q111", "N02-B03-Q101",
  "N02-B03-Q104", "N02-B03-Q106", "N02-B03-Q108", "N02-B03-Q109", "N02-B04-Q107", "N02-B05-Q109", "N02-B05-Q113", "N02-B06-Q111",
  "N02-B06-Q112", "N02-B07-Q106", "N02-B07-Q108", "N02-B07-Q109", "N02-B07-Q112", "N02-B08-Q106", "N02-B08-Q109", "N02-B08-Q110",
  "N02-B08-Q111", "N02-B09-Q104", "N02-B09-Q108", "N02-B09-Q109", "N02-B09-Q110", "N02-B10-Q103", "N02-B10-Q105", "N02-B10-Q106",
  "N02-B10-Q107", "N02-B10-Q110", "N02-B10-Q112",
  "N03-B02-Q110", "N03-B03-Q205", "N03-B03-Q210", "N03-B05-Q106", "N03-B05-Q110", "N03-B06-Q104", "N03-B06-Q107", "N03-B06-Q112",
  "N03-B07-Q108", "N03-B08-Q111", "N03-B09-Q105", "N03-B09-Q106", "N03-B09-Q110", "N03-B10-Q104", "N03-B10-Q108", "N03-B11-Q110",
  "N03-B12-Q104", "N03-B12-Q106", "N03-B12-Q111", "N03-B13-Q105", "N03-B13-Q110", "N03-B14-Q102", "N03-B14-Q104", "N03-B15-Q108",
  "N03-B15-Q112", "N03-B16-Q105", "N03-B16-Q108", "N03-B16-Q111",
  "N04-B01-Q101", "N04-B02-Q204", "N04-B02-Q110", "N04-B04-Q101", "N04-B04-Q102", "N04-B05-Q205", "N04-B05-Q108", "N04-B05-Q111",
  "N04-B06-Q103", "N04-B06-Q106", "N04-B06-Q111", "N04-B07-Q102", "N04-B07-Q111", "N04-B08-Q105", "N04-B09-Q107", "N04-B10-Q104",
  "N04-B10-Q109", "N04-B10-Q111", "N04-B11-Q108", "N04-B11-Q109", "N04-B12-Q106", "N04-B12-Q108", "N04-B12-Q110",
  "N05-B01-Q104", "N05-B01-Q106", "N05-B01-Q111", "N05-B02-Q101", "N05-B02-Q102", "N05-B02-Q106", "N05-B02-Q108", "N05-B02-Q109",
  "N05-B03-Q101", "N05-B03-Q107", "N05-B05-Q109", "N05-B05-Q110", "N05-B07-Q104", "N05-B07-Q107", "N05-B07-Q108", "N05-B07-Q111",
  "N05-B08-Q106", "N05-B08-Q108", "N05-B09-Q111", "N05-B10-Q105", "N05-B10-Q106", "N05-B10-Q107", "N05-B11-Q105", "N05-B11-Q106",
  "N05-B12-Q103", "N05-B13-Q104", "N05-B13-Q106", "N05-B13-Q107", "N05-B13-Q109", "N05-B14-Q101", "N05-B14-Q105",
].map((id) => `AI901-${id}`);

test("round 7: repaired questions stay valid, keep one key, and explain each wrong option", () => {
  for (const id of REPAIRED) {
    const question = get(id);
    assert.equal(validateQuestion(question).valid, true, id);
    const correct = question.interaction.options.filter(({ optionId }) => scoreQuestion(question, { type: "choice_single", optionId }).status === "correct");
    assert.deepEqual(correct.map(({ optionId }) => optionId), [question.answer.optionId], id);
    for (const option of wrong(question)) assert.ok(message(question, option.optionId).split(/\s+/u).length >= 8, `${id} ${option.optionId}`);
    assert.equal(hasFailureMarkerCue(question), false, id);
    assert.equal(hasGrammarFormCue(question), false, id);
  }
});

test("round 7: sixth-sample scan hits no longer announce their own failure", () => {
  const scan = /\bunreviewed\b|\bunlabell?ed\b|\bwithout (a plan|other checks|individual labels|explaining)\b|\bask customers later\b|\bskip checking\b/iu;
  for (const id of ["N01-B03-Q015", "N01-B04-Q108", "N01-B05-Q106", "N05-B04-Q109"].map((value) => `AI901-${value}`)) {
    for (const option of wrong(get(id))) assert.doesNotMatch(option.text, scan, id);
  }
});

test("round 7: stems no longer forbid exactly what every distractor does", () => {
  assert.doesNotMatch(get("AI901-N01-B03-Q023").prompt, /avoid removing posts/iu);
  assert.doesNotMatch(get("AI901-N01-B09-Q105").prompt, /must answer only/iu);
});

test("round 7: former twins no longer share a distractor set", () => {
  const set = (id) => wrong(get(id)).map((option) => option.text).sort().join("|");
  assert.notEqual(set("AI901-N01-B04-Q101"), set("AI901-N01-B04-Q014"));
  assert.doesNotMatch(wrong(get("AI901-N01-B05-Q101")).map((option) => option.text).join(" "), /most common user group|fairness metrics and skip/iu);
  assert.doesNotMatch(wrong(get("AI901-N01-B09-Q101")).map((option) => option.text).join(" "), /^Overfitting|Tokenization,|Latency,/mu);
});

test("round 7: N02 sample defects and to-verify items are resolved", () => {
  assert.match(text(get("AI901-N02-B02-Q111"), get("AI901-N02-B02-Q111").answer.optionId), /before patients see/iu);
  assert.doesNotMatch(wrong(get("AI901-N02-B02-Q109")).map((option) => option.text).join(" "), /too few training epochs/iu);
  assert.doesNotMatch(wrong(get("AI901-N02-B08-Q109")).map((option) => option.text).join(" "), /skipped|custom model for each guest/iu);
  assert.doesNotMatch(wrong(get("AI901-N02-B09-Q104")).map((option) => option.text).join(" "), /for later review|without image input/iu);
});

test("round 7: N03 sample defect and forbidden-type distractors are resolved", () => {
  const q104 = get("AI901-N03-B10-Q104");
  assert.match(text(q104, q104.answer.optionId), /^Set a retention period/u);
  assert.equal(hasGrammarFormCue(q104), false);
  assert.doesNotMatch(wrong(get("AI901-N03-B10-Q108")).map((option) => option.text).join(" "), /turn logging off/iu);
  assert.doesNotMatch(wrong(get("AI901-N03-B11-Q110")).map((option) => option.text).join(" "), /restart/iu);
});

test("round 7: N04 sample defects are resolved", () => {
  const ner = get("AI901-N04-B01-Q101");
  assert.doesNotMatch(message(ner, "b"), /misses many PII types like phone numbers/iu);
  const audio = get("AI901-N04-B12-Q106");
  // Round 9: the R7 distractors still kept raw audio, so the question now asks where leftover audio can remain; no distractor breaks the stem.
  assert.match(audio.interaction.options.find(({ optionId }) => optionId === audio.answer.optionId).text, /audio logging/iu);
  for (const option of wrong(audio)) assert.doesNotMatch(option.text, /\b(log|logs|backup|cleanup)\b/iu, option.text);
  assert.doesNotMatch(wrong(get("AI901-N04-B11-Q108")).map((option) => option.text).join(" "), /turning off/iu);
});

test("round 7: N05 sequence and to-verify items are resolved", () => {
  const flow = get("AI901-N05-B14-Q101");
  const steps = (value) => value.split(/,\s*(?:then\s+)?|\bthen\b/u).filter((part) => part.trim()).length;
  for (const option of flow.interaction.options) assert.equal(steps(option.text), 4, option.text);
  assert.doesNotMatch(wrong(get("AI901-N05-B13-Q107")).map((option) => option.text).join(" "), /verified fact/iu);
  assert.equal(hasGrammarFormCue(get("AI901-N05-B12-Q103")), false);
});
