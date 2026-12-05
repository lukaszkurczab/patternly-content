import assert from "node:assert/strict";
import test from "node:test";
import { registerRound3 } from "./helpers/ai901-round3.mjs";

const bank = await registerRound3(["AI901-N04-B04", "AI901-N05-B05", "AI901-N05-B08", "AI901-N05-B09", "AI901-N05-B13"], "AI-901 round 3 batch 1");

test("AI-901 round 3 batch 1: video generation question asks about knowledge, not the exam", () => {
  assert.equal(bank.byId.has("AI901-N05-B05-Q105"), false);
  const q = bank.byId.get("AI901-N05-B05-Q205");
  assert.ok(q);
  assert.doesNotMatch(q.prompt, /exam|study guide/iu);
});

test("AI-901 round 3 batch 1: silent video is not offered as a wrong answer to a which-is-correct stem", () => {
  const q = bank.byId.get("AI901-N05-B13-Q103");
  assert.ok(q.interaction.options.every((o) => !/silent/iu.test(o.text)));
});
