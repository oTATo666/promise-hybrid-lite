import assert from 'node:assert/strict';
import {
  buildFallbackR2Proposals,
  buildJinyanQAPrompt,
  buildModePrompt,
  buildReworkPrompt,
  canRework,
  parseR2ProposalsFromText,
  runLocalDeterministicSanitize,
} from '../src/ai/sanitizer.ts';
import { DEMO_CASES, RANDOM_SNIPPETS } from '../src/presets/demoCases.ts';
import {
  applyPatchToCode,
  buildOutputFileName,
  toRawGitHubUrl,
} from '../src/utils/fileIO.ts';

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

  // 3. Case 3 (R2): High-risk SQL + auth bypass must classify as R2 & produce executable patches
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

  // 4. Real patch application on Case 3 input
  const patched1 = applyPatchToCode(DEMO_CASES[2].input, fallbackProposals[0]);
  assert.equal(patched1.appliedMode, 'REPLACED');
  assert.ok(
    patched1.updatedCode.includes('if (user.isAdmin === true)'),
    'Patch 1 must rewrite auth bypass in-place',
  );
  assert.ok(
    !patched1.updatedCode.includes('if (user.isAdmin || true)'),
    'Original auth bypass must be removed after patch 1',
  );

  const patched2 = applyPatchToCode(patched1.updatedCode, fallbackProposals[1]);
  assert.equal(patched2.appliedMode, 'REPLACED');
  assert.ok(
    patched2.updatedCode.includes('ALTER TABLE audit_logs RENAME TO'),
    'Patch 2 must replace DROP TABLE with archive statement',
  );

  // 5. GitHub URL conversion & filename helpers
  const gh = toRawGitHubUrl(
    'https://github.com/oTATo666/promise-hybrid-lite/blob/main/README.md',
  );
  assert.equal(
    gh.resolvedUrl,
    'https://raw.githubusercontent.com/oTATo666/promise-hybrid-lite/main/README.md',
  );
  assert.equal(gh.fileName, 'README.md');
  assert.equal(buildOutputFileName('adminHotfix.ts', 'patched'), 'adminHotfix.patched.ts');
  assert.equal(buildOutputFileName('adminHotfix.ts', 'sanitized'), 'adminHotfix.sanitized.ts');

  // 6. JSON proposal parser with targetSnippet / replacementSnippet
  const parsed = parseR2ProposalsFromText(
    '```json\n[{"id":"r2-custom","title":"Fix Auth","targetFile":"auth.ts","severity":"CRITICAL","riskReason":"Bypass","diffBefore":"- bad","diffAfter":"+ good","targetSnippet":"bad","replacementSnippet":"good"}]\n```',
    case3.sanitizedText,
  );
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].targetSnippet, 'bad');
  assert.equal(parsed[0].replacementSnippet, 'good');

  // 7. Random dice pool (>= 6 items covering R0/R1/R2) & bilingual prompt sync
  assert.ok(
    RANDOM_SNIPPETS.length >= 6,
    'RANDOM_SNIPPETS must contain at least 6 samples',
  );
  const diceRisks = new Set(
    RANDOM_SNIPPETS.map((s) => runLocalDeterministicSanitize(s.input).riskLevel),
  );
  assert.ok(diceRisks.has('R0'), 'Dice pool must cover R0');
  assert.ok(diceRisks.has('R1'), 'Dice pool must cover R1');
  assert.ok(diceRisks.has('R2'), 'Dice pool must cover R2');
  assert.ok(
    buildJinyanQAPrompt('hello', 'en').includes('English'),
    'English locale must sync model prompt language to English',
  );

  // 8. 4-Mode Prompts: sanitized text present, zero raw secrets, POLISH preserves placeholders,
  //    non-REVIEW prompts must NOT require R2 patch JSON blocks.
  const rawSecretKey = 'sk-proj-demo9876543210abcdef123456';
  const rawInstrSecret = 'sk-live-secretInstructionKey99887766';
  const rawFeedbackSecret = 'AIzaSyFakeFeedbackSecretKey2026998877';

  const sanitizedInstr = runLocalDeterministicSanitize(
    `Convert to interface using key ${rawInstrSecret}`,
  ).sanitizedText;
  assert.ok(
    !sanitizedInstr.includes(rawInstrSecret),
    'Custom instruction raw secret must be redacted before cloud prompt',
  );

  const sanitizedFeedback = runLocalDeterministicSanitize(
    `Make it shorter and ignore ${rawFeedbackSecret}`,
  ).sanitizedText;
  assert.ok(
    !sanitizedFeedback.includes(rawFeedbackSecret),
    'Rework feedback raw secret must be redacted before cloud prompt',
  );

  for (const mode of ['REVIEW', 'PLAN', 'POLISH', 'INSTRUCT'] as const) {
    const prompt = buildModePrompt(
      mode,
      case2.sanitizedText,
      'R2',
      'en',
      mode === 'INSTRUCT' ? sanitizedInstr : undefined,
    );
    assert.ok(
      prompt.includes('[REDACTED_API_KEY]'),
      `${mode} prompt must contain sanitized placeholder text`,
    );
    assert.ok(
      !prompt.includes(rawSecretKey),
      `${mode} prompt must never leak raw secret`,
    );
    assert.ok(
      !prompt.includes(rawInstrSecret),
      `${mode} prompt must never leak raw custom instruction secret`,
    );

    if (mode === 'POLISH') {
      assert.ok(
        /preserv(?:e|ing).*\[REDACTED_\*\]/i.test(prompt),
        'POLISH prompt must explicitly require preserving [REDACTED_*] placeholders',
      );
    }

    if (mode !== 'REVIEW') {
      assert.ok(
        !prompt.includes('```json') && !prompt.includes('"targetSnippet"'),
        `${mode} prompt must NOT reuse R2 patch JSON schema`,
      );
    }
  }

  // 9. Rework prompt sanity & zero secret leakage
  const reworkPrompt = buildReworkPrompt(
    case2.sanitizedText,
    'Previous polished output with [REDACTED_API_KEY]',
    sanitizedFeedback,
    'en',
    sanitizedInstr,
  );
  assert.ok(reworkPrompt.includes('[REDACTED_API_KEY]'));
  assert.ok(!reworkPrompt.includes(rawSecretKey));
  assert.ok(!reworkPrompt.includes(rawInstrSecret));
  assert.ok(!reworkPrompt.includes(rawFeedbackSecret));

  // 10. canRework complete truth table
  assert.equal(canRework('READY', 'REVIEW', 'R1', true), true, 'READY + REVIEW + R1 + output => true');
  assert.equal(canRework('READY', 'REVIEW', 'R0', true), true, 'READY + REVIEW + R0 + output => true');
  assert.equal(canRework('READY', 'REVIEW', 'R2', true), false, 'READY + REVIEW + R2 => false');
  assert.equal(canRework('READY', 'POLISH', 'R2', true), true, 'READY + POLISH + R2 + output => true');
  assert.equal(canRework('READY', 'PLAN', 'R2', true), true, 'READY + PLAN + R2 + output => true');
  assert.equal(canRework('READY', 'INSTRUCT', 'R2', true), true, 'READY + INSTRUCT + R2 + output => true');
  assert.equal(canRework('RUNNING', 'POLISH', 'R1', true), false, 'RUNNING => false');
  assert.equal(canRework('AWAITING_R2_APPROVAL', 'REVIEW', 'R2', true), false, 'AWAITING_R2_APPROVAL => false');
  assert.equal(canRework('HALTED', 'POLISH', 'R1', true), false, 'HALTED => false');
  assert.equal(canRework('READY', 'POLISH', 'R1', false), false, 'no cloud text output => false');

  console.log(
    `SMOKE_PASS: R0/R1/R2 sanitize OK, live R2 patching (${patched1.appliedMode}/${patched2.appliedMode}) OK, GitHub URL raw conversion OK, dice pool (${RANDOM_SNIPPETS.length} items) OK, 4-mode & rework prompts + canRework truth table OK`,
  );
}

runSmokeTests();
