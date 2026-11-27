import assert from 'node:assert/strict';
import {
  buildFallbackR2Proposals,
  parseR2ProposalsFromText,
  runLocalDeterministicSanitize,
} from '../src/ai/sanitizer.ts';
import { DEMO_CASES } from '../src/presets/demoCases.ts';

function runSmokeTests() {
  // 1. Case 1 (R0): Safe Q&A must stay R0 with zero redactions
  const case1 = runLocalDeterministicSanitize(DEMO_CASES[0].input);
  assert.equal(case1.riskLevel, 'R0', 'Case 1 should classify as R0');
  assert.equal(case1.redactions.length, 0, 'Case 1 should have 0 redactions');

  // 2. Case 2 (R1): Secrets must be fully masked with diff samples populated
  const case2 = runLocalDeterministicSanitize(DEMO_CASES[1].input);
  assert.equal(case2.riskLevel, 'R1', 'Case 2 should classify as R1');
  assert.ok(case2.redactions.length >= 4, 'Case 2 should detect >= 4 secret categories');
  assert.ok(
    !case2.sanitizedText.includes('sk-proj-demo9876543210abcdef123456'),
    'OpenAI key must not leak in sanitizedText',
  );
  assert.ok(
    !case2.sanitizedText.includes('ProdSuperSecret!2026'),
    'DB password must not leak in sanitizedText',
  );
  assert.ok(
    !case2.sanitizedText.includes('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9'),
    'Bearer JWT must not leak in sanitizedText',
  );
  assert.ok(
    case2.redactions.every((r) => r.samples.length > 0),
    'Every redaction category must include raw->masked diff samples',
  );

  // 3. Case 3 (R2): High-risk SQL + auth bypass must classify as R2 & produce fail-closed proposals
  const case3 = runLocalDeterministicSanitize(DEMO_CASES[2].input);
  assert.equal(case3.riskLevel, 'R2', 'Case 3 should classify as R2');
  assert.ok(
    !case3.sanitizedText.includes('AIzaSyDemoFakeKeyForHybridHackathon2026'),
    'Firebase API key must not leak in sanitizedText',
  );

  const fallbackProposals = buildFallbackR2Proposals(case3.sanitizedText);
  assert.equal(
    fallbackProposals.length,
    2,
    'Case 3 fail-closed proposals should contain 2 concrete items (auth + SQL)',
  );
  assert.ok(
    fallbackProposals.every((p) => p.status === 'PENDING'),
    'All generated R2 proposals must start in PENDING state',
  );

  // 4. JSON proposal parser sanity check
  const parsed = parseR2ProposalsFromText(
    '```json\n[{"id":"r2-custom","title":"Fix Auth","targetFile":"auth.ts","severity":"CRITICAL","riskReason":"Bypass","diffBefore":"- bad","diffAfter":"+ good"}]\n```',
    case3.sanitizedText,
  );
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].id, 'r2-custom');
  assert.equal(parsed[0].status, 'PENDING');

  console.log(
    `SMOKE_PASS: R0(0 redactions), R1(${case2.redactions.reduce((s, r) => s + r.count, 0)} redactions), R2(${fallbackProposals.length} fail-closed proposals), JSON parser OK`,
  );
}

runSmokeTests();
