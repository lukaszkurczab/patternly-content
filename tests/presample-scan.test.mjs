import assert from "node:assert/strict";
import test from "node:test";
import { scanQuestion } from "../scripts/content-audit/cert-quality/presample-scan.mjs";

const good = () => ({
  questionId: "T-01",
  prompt: "Which service stores the objects?",
  constraints: ["The data is accessed rarely."],
  interaction: { type: "choice_single", options: [{ optionId: "A", text: "Blob storage" }, { optionId: "B", text: "Managed disk" }, { optionId: "C", text: "Queue storage" }] },
  answer: { type: "choice_single", optionId: "A" },
  feedback: {
    reason: "Blob storage holds unstructured objects.",
    messages: [{ kind: "wrong_option", targetId: "B", text: "A disk attaches to one virtual machine." }, { kind: "wrong_option", targetId: "C", text: "A queue carries messages, not objects." }],
    details: { mechanismOrProperty: "Objects live in containers.", transfer: "Pick the service by access pattern." },
  },
});
const rules = (q, level) => scanQuestion(q).filter((f) => !level || f.level === level).map((f) => f.rule);

test("a correct question has no findings", () => assert.deepEqual(scanQuestion(good()), []));

test("message targeting a missing option is an ERROR", () => {
  const q = good();
  q.feedback.messages[1].targetId = "D";
  assert.ok(rules(q, "ERROR").includes("R1"));
});

test("missing distractor message and message on the key are ERRORs", () => {
  const q = good();
  q.feedback.messages.pop();
  assert.ok(rules(q, "ERROR").includes("R1"));
  const k = good();
  k.feedback.messages.push({ kind: "wrong_option", targetId: "A", text: "Not this." });
  assert.ok(rules(k, "ERROR").includes("R1"));
});

test("answer outside the options is an ERROR", () => {
  const q = good();
  q.answer.optionId = "Z";
  assert.ok(rules(q, "ERROR").includes("R1"));
});

test("reference to a non-existent option letter is an ERROR", () => {
  const q = good();
  q.feedback.messages[0].text = "Option D would be cheaper, but a disk attaches to one machine.";
  assert.ok(rules(q, "ERROR").includes("R2"));
});

test("tool output junk is an ERROR", () => {
  const q = good();
  q.feedback.reason = "Blob storage holds objects.','text':'extra";
  assert.ok(rules(q, "ERROR").includes("R3"));
  const u = good();
  u.prompt = "Which service stores undefined objects?";
  assert.ok(rules(u, "ERROR").includes("R3"));
});

test("details copying a constraint is a WARN only", () => {
  const q = good();
  q.feedback.details.transfer = "The data is accessed rarely";
  assert.ok(rules(q, "WARN").includes("R4"));
  assert.equal(rules(q, "ERROR").length, 0);
});

test("ordering and multi-select questions do not trigger option rules falsely", () => {
  const ordering = {
    questionId: "T-02", prompt: "Order the steps.", constraints: [],
    interaction: { type: "ordering", elements: [{ elementId: "a1", text: "Plan the change" }, { elementId: "a2", text: "Apply the change" }] },
    answer: { type: "ordering", orderedElementIds: ["a1", "a2"] },
    feedback: { reason: "Planning precedes applying.", details: {} },
  };
  assert.deepEqual(scanQuestion(ordering), []);
  const multi = {
    questionId: "T-03", prompt: "Pick two.", constraints: [],
    interaction: { type: "choice_multiple", options: [{ optionId: "x", text: "One" }, { optionId: "y", text: "Two" }, { optionId: "z", text: "Three" }] },
    answer: { type: "choice_multiple", optionIds: ["x", "y"] },
    feedback: { reason: "One and two apply.", messages: [{ kind: "wrong_option", targetId: "z", text: "Three does not apply." }], details: {} },
  };
  assert.deepEqual(scanQuestion(multi), []);
});
