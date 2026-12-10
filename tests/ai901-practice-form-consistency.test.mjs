import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(fileURLToPath(new URL("../", import.meta.url)));
const AI901 = "microsoft-azure-ai-fundamentals-ai-901";
const readJson = async (relative) => JSON.parse(await readFile(path.join(ROOT, relative), "utf8"));
const parseRange = (value) => {
  const match = /^(\d+(?:\.\d+)?)(?:[–-](\d+(?:\.\d+)?))?%$/u.exec(value);
  assert.ok(match, `unparseable weight ${value}`);
  return [Number(match[1]), Number(match[2] ?? match[1])];
};

test("AI-901: curriculum practiceForm, exam profile and official registry agree", async () => {
  const profile = (await readJson(`config/tracks/${AI901}.json`)).profile;
  const curriculum = (await readJson(`config/curricula/${AI901}.json`)).examSimulationBlueprint;
  const registry = await readJson(`config/certification-objective-registries/${AI901}.json`);

  const { minimum, maximum } = profile.questionCount;
  assert.equal(minimum, maximum, "practice exam uses a fixed length");
  assert.equal(curriculum.practiceForm.itemCount, maximum, "practiceForm.itemCount equals the profile question count");

  const registryWeights = new Map(registry.domains.map((d) => [d.domainId, parseRange(d.weight.value)]));
  const curriculumWeights = new Map(curriculum.officialAI901Profile.domainWeights.map((d) => [d.domainId, parseRange(d.value)]));
  const allocation = new Map(curriculum.practiceForm.domainAllocation.map((d) => [d.domainId, d.itemCount]));
  assert.equal([...allocation.values()].reduce((a, b) => a + b, 0), curriculum.practiceForm.itemCount);

  for (const section of profile.blueprint.sections) {
    const [low, high] = registryWeights.get(section.contentDomainId);
    assert.deepEqual(curriculumWeights.get(section.contentDomainId), [low, high], "curriculum weights match the official registry");
    assert.ok(section.weightPercent >= low && section.weightPercent <= high, `${section.contentDomainId} profile weight is inside the official range`);
    assert.equal(allocation.get(section.contentDomainId), Math.round((section.weightPercent / 100) * maximum), "practiceForm allocation follows the profile weights");
  }
  assert.equal(allocation.size, profile.blueprint.sections.length);
});
