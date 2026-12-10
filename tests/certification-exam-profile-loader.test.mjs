import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { buildAll, canonicalJson, loadCertificationSimulationProfiles, validateTrack } from "../scripts/build.mjs";

const ROOT = path.resolve(fileURLToPath(new URL("../", import.meta.url)));
const AI901 = "microsoft-azure-ai-fundamentals-ai-901";
const GCP = "google-cloud-associate-cloud-engineer";
const CCARP = "claude-certified-architect-professional-certification";
const readJson = async (relative) => JSON.parse(await readFile(path.join(ROOT, relative), "utf8"));

test("runtime bindings: AI-901 uses the generic certification loader; GCP and CCAR-P keep theirs; AZ-104 and AWS stay disabled", async () => {
  const bindings = Object.fromEntries((await readJson("config/track-runtime-bindings.json")).tracks.map((b) => [b.trackId, b.profileLoaderKey]));
  assert.equal(bindings[AI901], "certification-exam");
  assert.equal(bindings[GCP], "gcp-certification");
  assert.equal(bindings[CCARP], "claude-certification");
  assert.equal(bindings["microsoft-azure-administrator-associate-az-104"], null);
  assert.equal(bindings["aws-certified-solutions-architect-associate"], null);
});

test("AI-901: generic loader derives the profile, nodeDomainMap and per-question domains from configuration", async () => {
  const validated = await validateTrack({ rootDirectory: ROOT, trackId: AI901 });
  assert.equal(validated.simulationProfiles.length, 1);
  const [profile] = validated.simulationProfiles;
  assert.equal(profile.modeId, "certification-exam-simulation");
  assert.equal(profile.familyId, "certification");
  assert.equal(profile.profileId, `${AI901}-certification-exam-v1`);
  const { familyConfig } = profile;
  assert.equal(familyConfig.schemaVersion, "patternly-certification-simulation-config-v1");
  assert.equal(familyConfig.durationMinutes, 45);
  assert.deepEqual(familyConfig.questionCount, { kind: "range", minimum: 40, maximum: 40 });
  const curriculum = await readJson(`config/curricula/${AI901}.json`);
  assert.deepEqual(familyConfig.nodeDomainMap, Object.fromEntries(curriculum.nodes.map((node) => [node.nodeId, node.officialDomainId])));
  const domains = new Set(familyConfig.blueprint.sections.map((section) => section.contentDomainId));
  assert.equal(validated.artifactQuestions.length, validated.questions.length);
  for (const question of validated.artifactQuestions) assert.equal(question.contentDomainId, familyConfig.nodeDomainMap[question.nodeId]);
  assert.deepEqual(new Set(validated.artifactQuestions.map((question) => question.contentDomainId)), domains);
  assert.ok(validated.questions.length >= familyConfig.questionCount.maximum);
});

test("AI-901: the built artifact carries the profile and only adds contentDomainId to questions", async () => {
  const outputRoot = await mkdtemp(path.join(os.tmpdir(), "patternly-cert-loader-"));
  try {
    await buildAll({ rootDirectory: ROOT, outputRoot });
    await buildAll({ rootDirectory: ROOT, outputRoot }); // second run re-verifies the existing artifacts and lock
    const artifact = JSON.parse(await readFile(path.join(outputRoot, `${AI901}.json`), "utf8"));
    assert.equal(artifact.simulationProfiles.length, 1);
    const source = await validateTrack({ rootDirectory: ROOT, trackId: AI901 });
    assert.deepEqual(artifact.questions.map(({ contentDomainId, ...rest }) => rest), source.questions);
    assert.ok(artifact.questions.every((question) => typeof question.contentDomainId === "string"));
    for (const track of [GCP, CCARP]) {
      const other = JSON.parse(await readFile(path.join(outputRoot, `${track}.json`), "utf8"));
      assert.equal(other.simulationProfiles.length, 1, `${track} keeps its profile`);
      assert.ok(other.questions.every((question) => typeof question.contentDomainId === "string"), `${track} keeps contentDomainId`);
    }
    for (const track of ["microsoft-azure-administrator-associate-az-104", "aws-certified-solutions-architect-associate"]) {
      const disabled = JSON.parse(await readFile(path.join(outputRoot, `${track}.json`), "utf8"));
      assert.equal(Object.hasOwn(disabled, "simulationProfiles"), false, `${track} stays without a simulation profile`);
      assert.ok(disabled.questions.every((question) => !Object.hasOwn(question, "contentDomainId")));
    }
  } finally {
    await rm(outputRoot, { recursive: true, force: true });
  }
});

test("generic loader rejects configuration that disagrees with the curriculum or the question pool", async () => {
  const { questions } = await validateTrack({ rootDirectory: ROOT, trackId: AI901 });
  const track = { trackId: AI901, familyId: "certification" };
  async function withConfig(mutate) {
    const dir = await mkdtemp(path.join(os.tmpdir(), "patternly-cert-loader-cfg-"));
    try {
      for (const sub of ["config/tracks", "config/curricula", "config/taxonomy"]) await mkdir(path.join(dir, sub), { recursive: true });
      for (const sub of ["tracks", "curricula", "taxonomy"]) await cp(path.join(ROOT, "config", sub, `${AI901}.json`), path.join(dir, "config", sub, `${AI901}.json`));
      const trackPath = path.join(dir, "config/tracks", `${AI901}.json`);
      const config = JSON.parse(await readFile(trackPath, "utf8"));
      mutate(config.profile);
      await writeFile(trackPath, canonicalJson(config), "utf8");
      return await loadCertificationSimulationProfiles({ rootDirectory: dir, track, questions });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  assert.equal((await withConfig(() => {}))?.length, 1, "unmodified copy loads");
  const nodeId = Object.keys((await readJson(`config/tracks/${AI901}.json`)).profile.nodeDomainMap)[0];
  await assert.rejects(withConfig((p) => { p.nodeDomainMap[nodeId] = "ai-901-2026-04-15-domain-2"; }), /differs from the curriculum officialDomainId/u);
  await assert.rejects(withConfig((p) => { delete p.nodeDomainMap[nodeId]; }), /nodeDomainMap has an invalid shape/u);
  await assert.rejects(withConfig((p) => { p.blueprint.sections[0].weightPercent = 40; }), /total 100 percent/u);
  await assert.rejects(withConfig((p) => { p.blueprint.sections[0].contentDomainId = "ai-901-2026-04-15-domain-9"; }), /invalid id, domain or weight/u);
  await assert.rejects(withConfig((p) => { p.questionCount.maximum = questions.length + 1; }), /exceeds the canonical question pool/u);
  await assert.rejects(withConfig((p) => { p.interactionPolicy.navigation = "linear"; }), /interaction policy v1 is invalid/u);
});
