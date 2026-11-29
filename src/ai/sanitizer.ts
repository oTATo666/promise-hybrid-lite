import type { Locale } from '../i18n';
import type {
  R2ProposalItem,
  RedactionDiffSample,
  RedactionItem,
  RiskLevel,
  SystemState,
  WorkMode,
} from '../types';

interface SecretPattern {
  id: string;
  category: string;
  placeholder: string;
  regex: RegExp;
}

const SECRET_PATTERNS: SecretPattern[] = [
  {
    id: 'pem-private-key',
    category: 'Private Key PEM Block',
    placeholder: '[REDACTED_PRIVATE_KEY]',
    regex:
      /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  },
  {
    id: 'openai-key',
    category: 'API Secret Key (sk-*)',
    placeholder: '[REDACTED_API_KEY]',
    regex: /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{12,}\b/g,
  },
  {
    id: 'google-api-key',
    category: 'Google / Firebase API Key',
    placeholder: '[REDACTED_GOOGLE_API_KEY]',
    regex: /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  },
  {
    id: 'aws-access-key',
    category: 'AWS Access Key ID',
    placeholder: '[REDACTED_AWS_KEY]',
    regex: /\bAKIA[0-9A-Z]{16}\b/g,
  },
  {
    id: 'bearer-token',
    category: 'Bearer / JWT Token',
    placeholder: 'Bearer [REDACTED_TOKEN]',
    regex: /\bBearer\s+[A-Za-z0-9._-]{12,}\b/gi,
  },
  {
    id: 'kv-secret',
    category: 'Credential Assignment',
    placeholder: '$1=[REDACTED_SECRET]',
    regex:
      /\b([A-Za-z0-9_]*(?:PASSWORD|PASSWD|SECRET|API_KEY|ACCESS_TOKEN|PRIVATE_KEY|AUTH_TOKEN)[A-Za-z0-9_]*)\s*[:=]\s*(['"`]?)(?!\[REDACTED_)[^\s'"`,;)}]{4,}\2/gi,
  },
  {
    id: 'local-secret-path',
    category: 'Sensitive Local Path',
    placeholder: '[REDACTED_LOCAL_PATH]',
    regex: /[A-Za-z]:\\(?:Users|internal|secrets|prod)[^\s'"`,;)]+/gi,
  },
];

interface RiskRule {
  level: RiskLevel;
  reasonEn: string;
  reasonZh: string;
  regex: RegExp;
}

const R2_RULES: RiskRule[] = [
  {
    level: 'R2',
    reasonEn: 'Detected destructive SQL statement (DROP / TRUNCATE / unguarded DELETE)',
    reasonZh: '侦测到破坏性数据库指令（DROP / TRUNCATE / 无条件 DELETE）',
    regex: /\b(DROP\s+TABLE|DROP\s+DATABASE|TRUNCATE\s+TABLE|DELETE\s+FROM\s+\w+\s*;)/i,
  },
  {
    level: 'R2',
    reasonEn: 'Detected authentication or permission bypass risk (auth bypass / hardcoded true)',
    reasonZh: '侦测到权限／验证绕过风险（auth bypass / hardcoded true）',
    regex: /(isAdmin\s*\|\|\s*true|bypassAuth|disableAuth|allowAll\s*[:=]\s*true|chmod\s+777)/i,
  },
  {
    level: 'R2',
    reasonEn: 'Detected high-risk filesystem write or delete command (rm -rf / .env overwrite)',
    reasonZh: '侦测到高风险系统写档或删除指令（rm -rf / 覆写 .env 或系统配置）',
    regex: /(rm\s+-rf|writeFileSync\s*\(\s*['"`][^'"`]*\.env|unlinkSync|process\.exit)/i,
  },
];

const R1_CODE_SIGNAL =
  /(function\s+\w+|const\s+\w+\s*=|async\s+|await\s+|export\s+|import\s+|```|SELECT\s+|UPDATE\s+|審查|审查|review|重構|重构|refactor|修復|修复|race condition|bug)/i;

export interface DeterministicSanitizeOutput {
  sanitizedText: string;
  redactions: RedactionItem[];
  riskLevel: RiskLevel;
  riskReasons: string[];
}

export function runLocalDeterministicSanitize(
  input: string,
  locale: Locale = 'en',
): DeterministicSanitizeOutput {
  let sanitized = input;
  const redactions: RedactionItem[] = [];
  const isZh = locale === 'zh';

  for (const pattern of SECRET_PATTERNS) {
    const samples: RedactionDiffSample[] = [];
    let count = 0;

    sanitized = sanitized.replace(pattern.regex, (match, ...args) => {
      count += 1;
      let masked = pattern.placeholder;
      if (masked.includes('$1') && typeof args[0] === 'string') {
        masked = masked.replace('$1', args[0]);
      }
      if (samples.length < 4) {
        samples.push({
          raw: match.length > 44 ? `${match.slice(0, 22)}…${match.slice(-10)}` : match,
          masked,
        });
      }
      return masked;
    });

    if (count > 0) {
      redactions.push({
        id: pattern.id,
        category: pattern.category,
        placeholder: pattern.placeholder.replace('$1=', '<KEY>='),
        count,
        samples,
      });
    }
  }

  const riskReasons: string[] = [];
  let riskLevel: RiskLevel = 'R0';

  for (const rule of R2_RULES) {
    if (rule.regex.test(input)) {
      riskLevel = 'R2';
      riskReasons.push(isZh ? rule.reasonZh : rule.reasonEn);
    }
  }

  if (redactions.length > 0) {
    const totalCount = redactions.reduce((acc, r) => acc + r.count, 0);
    riskReasons.push(
      isZh
        ? `本机拦截并遮蔽 ${totalCount} 处敏感信息（原始值零上传）`
        : `Masked ${totalCount} secret${totalCount === 1 ? '' : 's'} locally on-device (0 raw values uploaded)`,
    );
    if (riskLevel === 'R0') {
      riskLevel = 'R1';
    }
  }

  if (riskLevel === 'R0' && R1_CODE_SIGNAL.test(input)) {
    riskLevel = 'R1';
    riskReasons.push(
      isZh
        ? '侦测到复杂代码审查／重构需求，建议脱敏后交由星落云端深度审查'
        : 'Detected code review / refactor task; routing sanitized payload to Xingluo (Gemini 3.5 Flash Lite)',
    );
  }

  if (riskLevel === 'R0') {
    riskReasons.push(
      isZh
        ? '低风险纯文本问答，无敏感信息与高危改动，适合瑾妍端侧直接回复'
        : 'Low-risk plain query with no secrets or destructive ops; safe for direct on-device response',
    );
  }

  return {
    sanitizedText: sanitized,
    redactions,
    riskLevel,
    riskReasons,
  };
}

export function buildJinyanQAPrompt(
  input: string,
  locale: Locale = 'zh',
): string {
  if (locale === 'en') {
    return [
      'You are Jinyan, the on-device browser AI guard for PROMISE Hybrid Lite.',
      'Answer concisely in English (under 100 words). Do not invent facts.',
      '',
      'User input:',
      input,
    ].join('\n');
  }

  return [
    '你是「瑾妍」，Promise Hybrid Lite 的瀏覽器端側 AI 守衛（On-Device）。',
    '請用簡潔、清楚的繁體中文回答使用者問題，控制在 120 字以內，不要虛構未提供的資訊。',
    '',
    '使用者輸入：',
    input,
  ].join('\n');
}

export function buildJinyanLocalGuardPrompt(
  sanitizedText: string,
  riskLevel: RiskLevel,
  locale: Locale = 'zh',
): string {
  if (locale === 'en') {
    return [
      'You are Jinyan, an on-device privacy & security guard running inside the browser.',
      `Deterministic rules classified this input as ${riskLevel}. In 2 concise English sentences summarize:`,
      '1) Whether any residual secret risk remains; 2) Why it should stay on-device or be handed to cloud review after redaction.',
      '',
      'Sanitized content:',
      sanitizedText,
    ].join('\n');
  }

  return [
    '你是「瑾妍」，運行於使用者本機瀏覽器內的端側安全守衛。',
    `目前本機規則已將此輸入初判為 ${riskLevel}。請用 2 句繁體中文摘要：`,
    '1) 是否仍有殘留敏感資訊風險；2) 為什麼應留在端側或脫敏後轉交雲端審查。',
    '',
    '已脫敏內容：',
    sanitizedText,
  ].join('\n');
}

export function buildXingluoReviewPrompt(
  sanitizedText: string,
  riskLevel: RiskLevel,
  locale: Locale = 'zh',
): string {
  if (riskLevel === 'R2') {
    if (locale === 'en') {
      return [
        'You are Xingluo, the cloud security & code review specialist for PROMISE Hybrid Lite.',
        'The input below has already been redacted on-device by Jinyan. Never request raw secrets.',
        'This is an R2 high-risk change. Give a brief risk summary in English (<= 3 sentences), then output a ```json block strictly formatted as an array of 2 R2ProposalItem objects:',
        '```json',
        '[',
        '  {',
        '    "id": "r2-1",',
        '    "title": "Concrete patch title",',
        '    "targetFile": "path/to/file.ts",',
        '    "severity": "CRITICAL",',
        '    "riskReason": "Why human approval is required",',
        '    "diffBefore": "- original risky line",',
        '    "diffAfter": "+ safe replacement line",',
        '    "targetSnippet": "exact risky snippet to replace",',
        '    "replacementSnippet": "safe replacement code"',
        '  }',
        ']',
        '```',
        '',
        'Sanitized input:',
        sanitizedText,
      ].join('\n');
    }

    return [
      '你是「星落」，Promise Hybrid Lite 的雲端資深安全與程式碼審查專家。',
      '以下內容已經由端側「瑾妍」完成敏感資訊脫敏，請勿要求原始密鑰。',
      '此任務屬於 R2 高風險改動，請先給出簡短風險審查結論（繁體中文，3 句以內），然後務必輸出一個 ```json 區塊，格式嚴格為 R2ProposalItem 陣列（2 個具體修復改動提案）：',
      '```json',
      '[',
      '  {',
      '    "id": "r2-1",',
      '    "title": "具體改動標題",',
      '    "targetFile": "檔案路徑或模組名稱",',
      '    "severity": "CRITICAL",',
      '    "riskReason": "為何此項需要人工確認",',
      '    "diffBefore": "- 原本危險程式碼",',
      '    "diffAfter": "+ 建議安全改法",',
      '    "targetSnippet": "原文中待替換的危險片段",',
      '    "replacementSnippet": "替換後的安全程式碼片段"',
      '  }',
      ']',
      '```',
      '',
      '已脫敏輸入：',
      sanitizedText,
    ].join('\n');
  }

  if (locale === 'en') {
    return [
      'You are Xingluo, the cloud code review specialist for PROMISE Hybrid Lite.',
      'Secrets have been masked on-device as [REDACTED_*]. Keep placeholders intact.',
      'In concise English, list: 1) Key bugs or race conditions; 2) Concrete safe fix recommendations.',
      '',
      'Sanitized code:',
      sanitizedText,
    ].join('\n');
  }

  return [
    '你是「星落」，Promise Hybrid Lite 的雲端程式碼審查專家。',
    '以下程式碼已由端側「瑾妍」完成密鑰遮蔽（[REDACTED_*]），請保留佔位符，不要嘗試猜測原始金鑰。',
    '請用繁體中文條列：1) 關鍵 Bug / 競態問題；2) 具體修復建議與範例程式碼（精簡清晰）。',
    '',
    '已脫敏程式碼：',
    sanitizedText,
  ].join('\n');
}

export function buildModePrompt(
  mode: WorkMode,
  sanitizedText: string,
  riskLevel: RiskLevel,
  locale: Locale = 'zh',
  customInstruction?: string,
): string {
  if (mode === 'REVIEW') {
    return buildXingluoReviewPrompt(sanitizedText, riskLevel, locale);
  }

  const isEn = locale === 'en';
  const langRule = isEn
    ? 'Respond concisely in English.'
    : '請使用清晰簡潔的中文回覆。';
  const redactionRule = isEn
    ? 'Keep every [REDACTED_*] placeholder strictly intact; never guess, invent, or restore original secrets.'
    : '務必原樣保留所有 [REDACTED_*] 佔位符，嚴禁猜測、補全或還原原始密鑰。';
  const riskContext = isEn
    ? `Context note: local on-device guard rated this input as ${riskLevel} (informational only; do NOT output R2 patch JSON blocks).`
    : `上下文備註：端側守衛已將此內容初評為 ${riskLevel}（僅作風險參考，請勿輸出 R2 補丁 JSON 區塊）。`;

  if (mode === 'PLAN') {
    return [
      isEn
        ? 'You are Xingluo, a senior technical planner in PROMISE Hybrid Lite.'
        : '你是「星落」，PROMISE Hybrid Lite 的雲端任務拆解與規劃專家。',
      langRule,
      redactionRule,
      riskContext,
      isEn
        ? 'Break the sanitized request into numbered executable steps (1, 2, 3...). Under EACH step, include a concise, copy-ready dispatch prompt/command block.'
        : '請將以下已脫敏需求拆解為編號步驟（1、2、3…），且每一步下方都附上一小段「可直接複製派發的執行指令」。',
      '',
      isEn ? 'Sanitized input:' : '已脫敏內容：',
      sanitizedText,
    ].join('\n');
  }

  if (mode === 'POLISH') {
    return [
      isEn
        ? 'You are Xingluo, a technical editor and code/copy polisher in PROMISE Hybrid Lite.'
        : '你是「星落」，PROMISE Hybrid Lite 的雲端潤色與重構專家。',
      langRule,
      redactionRule,
      riskContext,
      isEn
        ? 'Polish and improve clarity, structure, and quality of the sanitized input while preserving every [REDACTED_*] placeholder verbatim.'
        : '請潤色並優化以下已脫敏內容的結構、可讀性與專業度，並嚴格原樣保留所有 [REDACTED_*] 佔位符。',
      '',
      isEn ? 'Sanitized input:' : '已脫敏內容：',
      sanitizedText,
    ].join('\n');
  }

  // INSTRUCT mode
  const safeInstruction = (customInstruction || '').trim();
  return [
    isEn
      ? 'You are Xingluo, executing a custom transformation instruction in PROMISE Hybrid Lite.'
      : '你是「星落」，PROMISE Hybrid Lite 的自定義指令執行專家。',
    langRule,
    redactionRule,
    riskContext,
    isEn
      ? 'Strictly transform the sanitized input according to the custom instruction below.'
      : '請嚴格按照下方的自定義指令對已脫敏內容進行改造輸出。',
    '',
    isEn ? 'Custom instruction (sanitized):' : '自定義指令（已脫敏）：',
    safeInstruction,
    '',
    isEn ? 'Sanitized input:' : '已脫敏內容：',
    sanitizedText,
  ].join('\n');
}

export function buildReworkPrompt(
  sanitizedContext: string,
  currentOutput: string,
  feedback: string,
  locale: Locale = 'zh',
  customInstruction?: string,
): string {
  const isEn = locale === 'en';
  const lines: string[] = [
    isEn
      ? 'You are Xingluo revising a previous output in PROMISE Hybrid Lite.'
      : '你是「星落」，正在根據使用者的返工意見修訂上一版輸出。',
    isEn
      ? 'Respond concisely in English and strictly preserve every [REDACTED_*] placeholder verbatim.'
      : '請用簡潔清晰的中文輸出修訂後完整結果，並嚴格原樣保留所有 [REDACTED_*] 佔位符，切勿嘗試還原密鑰。',
    '',
    isEn ? 'Original sanitized input:' : '已脫敏原文：',
    sanitizedContext,
  ];

  if (customInstruction && customInstruction.trim()) {
    lines.push(
      '',
      isEn ? 'Original custom instruction (sanitized):' : '原始自定義指令（已脫敏）：',
      customInstruction.trim(),
    );
  }

  lines.push(
    '',
    isEn ? 'Latest output to revise:' : '最新一版輸出：',
    currentOutput,
    '',
    isEn ? 'Rework feedback (sanitized):' : '返工意見（已脫敏）：',
    feedback.trim(),
  );

  return lines.join('\n');
}

export function canRework(
  systemState: SystemState,
  mode: WorkMode,
  riskLevel: RiskLevel | null,
  hasCloudTextOutput: boolean,
): boolean {
  return (
    systemState === 'READY' &&
    hasCloudTextOutput &&
    !(mode === 'REVIEW' && riskLevel === 'R2')
  );
}

interface RawProposal {
  id?: unknown;
  title?: unknown;
  targetFile?: unknown;
  severity?: unknown;
  riskReason?: unknown;
  diffBefore?: unknown;
  diffAfter?: unknown;
  targetSnippet?: unknown;
  replacementSnippet?: unknown;
}

export function parseR2ProposalsFromText(
  cloudText: string,
  sanitizedInput: string,
  locale: Locale = 'en',
): R2ProposalItem[] {
  const jsonMatch = cloudText.match(/```json\s*([\s\S]*?)```/i);
  if (jsonMatch?.[1]) {
    try {
      const parsed: unknown = JSON.parse(jsonMatch[1].trim());
      if (Array.isArray(parsed) && parsed.length > 0) {
        const items: R2ProposalItem[] = parsed
          .slice(0, 4)
          .map((raw, idx) => {
            const item = raw as RawProposal;
            return {
              id:
                typeof item.id === 'string' && item.id.trim()
                  ? item.id.trim()
                  : `r2-${idx + 1}`,
              title:
                typeof item.title === 'string' && item.title.trim()
                  ? item.title.trim()
                  : locale === 'zh'
                    ? `高风险安全修复提案 #${idx + 1}`
                    : `High-risk security patch #${idx + 1}`,
              targetFile:
                typeof item.targetFile === 'string' && item.targetFile.trim()
                  ? item.targetFile.trim()
                  : 'src/hotfix.ts',
              severity: item.severity === 'HIGH' ? 'HIGH' : 'CRITICAL',
              riskReason:
                typeof item.riskReason === 'string' && item.riskReason.trim()
                  ? item.riskReason.trim()
                  : locale === 'zh'
                    ? '涉及权限控制或破坏性数据操作，须人工逐项确认。'
                    : 'Involves privilege control or destructive data operations; requires per-item human approval.',
              diffBefore:
                typeof item.diffBefore === 'string' && item.diffBefore.trim()
                  ? item.diffBefore.trim()
                  : locale === 'zh'
                    ? '- (原始高风险语句)'
                    : '- (original risky statement)',
              diffAfter:
                typeof item.diffAfter === 'string' && item.diffAfter.trim()
                  ? item.diffAfter.trim()
                  : locale === 'zh'
                    ? '+ (安全替代实现)'
                    : '+ (safe replacement)',
              targetSnippet:
                typeof item.targetSnippet === 'string' && item.targetSnippet.trim()
                  ? item.targetSnippet.trim()
                  : undefined,
              replacementSnippet:
                typeof item.replacementSnippet === 'string' &&
                item.replacementSnippet.trim()
                  ? item.replacementSnippet.trim()
                  : undefined,
              status: 'PENDING',
            };
          });
        if (items.length > 0) return items;
      }
    } catch {
      // Fall through to deterministic safety fallback below so R2 gate never fails open.
    }
  }

  return buildFallbackR2Proposals(sanitizedInput, locale);
}

export function buildFallbackR2Proposals(
  sanitizedInput: string,
  locale: Locale = 'en',
): R2ProposalItem[] {
  const isZh = locale === 'zh';
  const proposals: R2ProposalItem[] = [];

  if (/isAdmin\s*\|\|\s*true|bypassAuth|disableAuth/i.test(sanitizedInput)) {
    proposals.push({
      id: 'r2-auth-guard',
      title: isZh
        ? '移除验证绕过条件（恢复严格管理员权限检查）'
        : 'Remove auth bypass (enforce strict admin check)',
      targetFile: 'src/auth/adminGuard.ts',
      severity: 'CRITICAL',
      riskReason: isZh
        ? '代码包含强制放行逻辑，会导致未授权用户取得管理员权限。'
        : 'Hardcoded || true bypasses authorization and grants admin privileges to every caller.',
      diffBefore: '- if (user.isAdmin || true) {',
      diffAfter: '+ if (user.isAdmin === true) {',
      targetSnippet: 'if (user.isAdmin || true)',
      replacementSnippet: 'if (user.isAdmin === true)',
      status: 'PENDING',
    });
  }

  if (/DROP\s+TABLE|TRUNCATE|DELETE\s+FROM/i.test(sanitizedInput)) {
    proposals.push({
      id: 'r2-db-migration',
      title: isZh
        ? '拦截破坏性 SQL 指令并改为可回滚归档流程'
        : 'Block destructive DROP TABLE and use reversible table archive',
      targetFile: 'scripts/hotfix_migration.sql',
      severity: 'CRITICAL',
      riskReason: isZh
        ? '直接 DROP TABLE 会造成不可逆数据丢失，必须人工核对备份与变更窗口。'
        : 'Direct DROP TABLE causes irreversible data loss; archive the table instead after backup verification.',
      diffBefore: '- DROP TABLE audit_logs;',
      diffAfter:
        '+ -- [SAFE ARCHIVE] Avoid irreversible DROP\n+ ALTER TABLE audit_logs RENAME TO audit_logs_archive_20261129;',
      targetSnippet: 'DROP TABLE audit_logs;',
      replacementSnippet:
        '-- [SAFE ARCHIVE] Avoid irreversible DROP\n  ALTER TABLE audit_logs RENAME TO audit_logs_archive_20261129;',
      status: 'PENDING',
    });
  }

  if (/chmod\s+777|rm\s+-rf|writeFileSync\s*\(\s*['"`][^'"`]*\.env/i.test(sanitizedInput)) {
    proposals.push({
      id: 'r2-sys-op',
      title: isZh
        ? '收紧高危文件权限／阻止覆盖 .env 配置'
        : 'Restrict permissive chmod 777 to owner-only chmod 600',
      targetFile: 'scripts/deploy.sh',
      severity: 'CRITICAL',
      riskReason: isZh
        ? 'chmod 777 或覆写 .env 会直接暴露生产密钥或破坏环境配置。'
        : 'World-writable permissions (chmod 777) expose production secrets to all local users.',
      diffBefore: '- chmod 777 /etc/app/secrets.env',
      diffAfter: '+ chmod 600 /etc/app/secrets.env',
      targetSnippet: 'chmod 777',
      replacementSnippet: 'chmod 600',
      status: 'PENDING',
    });
  }

  if (proposals.length === 0) {
    proposals.push({
      id: 'r2-manual-gate',
      title: isZh ? '人工复核高风险系统变更' : 'Manually verify high-risk system change',
      targetFile: 'proposed-change.ts',
      severity: 'HIGH',
      riskReason: isZh
        ? '系统侦测到 R2 高风险关键操作，需由人工逐项确认后才可放行。'
        : 'R2 high-risk signal detected; requires explicit per-item human approval before execution.',
      diffBefore: `- ${sanitizedInput.slice(0, 140)}`,
      diffAfter: '+ Verify least-privilege guard and review before applying',
      status: 'PENDING',
    });
  }

  return proposals;
}
