import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Quality regression (December 2026 audit): learner-facing text of approach
// challenges must name the revealed method by its title, never by an internal id.
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'content', 'approach-challenges');

function* problems(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* problems(full);
    else if (entry.name.endsWith('.json')) yield JSON.parse(fs.readFileSync(full, 'utf8'));
  }
}

test('approach challenge complexity prompts and reveal titles do not expose internal method ids', () => {
  const bad = [];
  for (const p of problems(root)) {
    const aid = p.analyzedApproachId;
    const prompt = p.complexityQuestion.prompt;
    const title = p.methodReveal.title;
    const kebabId = aid.includes('-') ? aid : null;
    if ((kebabId && (prompt.includes(kebabId) || title.includes(kebabId))) || /method-1|target-method/.test(prompt) || /method-1|target-method/.test(title)) {
      bad.push(p.problemId);
    }
  }
  assert.deepEqual(bad, []);
});
