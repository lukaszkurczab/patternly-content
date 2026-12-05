// flags.py offtopic/absurd/implausible detectors (2026-12-05): frontend vocabulary (colour, font, icon, theme, cache key...)
// is subject matter in the FESD bank, so it must not count as an off-topic or absurd distractor there,
// while the same words keep firing in other banks.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const scriptDir = path.join(root, "scripts/content-audit/cert-quality");
const python = spawnSync("python3", ["--version"]);

const PROBE = `
import json,sys
sys.path.insert(0,${JSON.stringify(scriptDir)})
from flags import flags
def q(track,wrong):
    opts=[{'optionId':'k','text':'Load the subset font with font-display swap and preload it'}]+[{'optionId':'w%d'%i,'text':t} for i,t in enumerate(wrong)]
    msg='This option changes something unrelated to the requirement in the question.'
    return {'trackId':track,'prompt':'Text on a landing page is invisible for a second on slow networks. What should change?',
      'answer':{'type':'choice_single','optionId':'k'},'interaction':{'type':'choice_single','options':opts},
      'feedback':{'reason':'The web font blocks text rendering until it loads.','messages':[{'kind':'wrong_option','targetId':'w%d'%i,'text':msg+' (%d)'%i} for i in range(3)]}}
wrong=['Switch the page to a dark theme so the missing text is less visible','Replace the icons with an icon font loaded from a CDN','Move the logo and brand colour into a cache key per user']
out={t:sorted(flags(q(t,wrong))&{'offtopic_distractor','absurd_distractor','implausible_distractor'}) for t in ('frontend-system-design-interview','google-cloud-associate-cloud-engineer')}
print(json.dumps(out))
`;

test("flags.py ignores frontend vocabulary in FESD and keeps flagging it elsewhere", { skip: python.status !== 0 && "python3 not available" }, () => {
  const run = spawnSync("python3", ["-c", PROBE], { cwd: scriptDir, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const out = JSON.parse(run.stdout.trim().split("\n").pop());
  assert.deepEqual(out["frontend-system-design-interview"], []);
  assert.deepEqual(out["google-cloud-associate-cloud-engineer"], ["absurd_distractor", "implausible_distractor", "offtopic_distractor"]);
});

// AZ-104 (2026-12-05): Azure DNS/TTL, billing, Entra display names and corrupted agents are exam subject matter,
// so distractors built on them are not off-topic in that bank; other cloud banks keep flagging them.
const AZ104_PROBE = `
import json,sys
sys.path.insert(0,${JSON.stringify(scriptDir)})
from flags import flags
def q(track,wrong):
    opts=[{'optionId':'k','text':'Resolve each user by object ID, then set accountEnabled to false'}]+[{'optionId':'w%d'%i,'text':t} for i,t in enumerate(wrong)]
    msg='This option targets the wrong identifier for the requested change.'
    return {'trackId':track,'prompt':'A script disables users from an HR list. Which approach is safe?',
      'answer':{'type':'choice_single','optionId':'k'},'interaction':{'type':'choice_single','options':opts},
      'feedback':{'reason':'Object IDs are stable and unique.','messages':[{'kind':'wrong_option','targetId':'w%d'%i,'text':msg+' (%d)'%i} for i in range(3)]}}
wrong=['Search users by display name, then set accountEnabled to false','Add a DNS record and lower its TTL before the change','Reinstall the agent because its binaries are corrupted and stop billing']
out={t:sorted(flags(q(t,wrong))&{'offtopic_distractor','absurd_distractor','implausible_distractor'}) for t in ('microsoft-azure-administrator-associate-az-104','google-cloud-associate-cloud-engineer')}
print(json.dumps(out))
`;

test("flags.py ignores Azure admin vocabulary in AZ-104 and keeps flagging it elsewhere", { skip: python.status !== 0 && "python3 not available" }, () => {
  const run = spawnSync("python3", ["-c", AZ104_PROBE], { cwd: scriptDir, encoding: "utf8" });
  assert.equal(run.status, 0, run.stderr);
  const out = JSON.parse(run.stdout.trim().split("\n").pop());
  assert.deepEqual(out["microsoft-azure-administrator-associate-az-104"], []);
  assert.deepEqual(out["google-cloud-associate-cloud-engineer"], ["implausible_distractor", "offtopic_distractor"]);
});
