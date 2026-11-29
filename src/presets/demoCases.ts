import type { Locale } from '../i18n';
import type { DemoCase } from '../types';

export const DEMO_CASES_EN: DemoCase[] = [
  {
    id: 'case-1',
    code: 'CASE_1_R0',
    label: 'Case 1 (R0 · On-Device Q&A)',
    fileName: 'r0-question.txt',
    expectedRisk: 'R0',
    summary: 'Pure on-device inference (ON_DEVICE) with 0 cloud requests and $0 cost',
    input:
      'In 3 concise sentences, explain the R0 / R1 / R2 risk tiers in PROMISE Hybrid Lite and why secret redaction must happen on-device before calling the cloud.',
  },
  {
    id: 'case-2',
    code: 'CASE_2_R1',
    label: 'Case 2 (R1 · Local Redaction → Cloud Review)',
    fileName: 'fetchWithRetry.ts',
    expectedRisk: 'R1',
    summary: 'Step 1 masks API keys & secrets locally; Step 2 sends only redacted code to Gemini 3.5 Flash Lite',
    input: `// Review this async retry helper for race conditions and unbounded recursion
const OPENAI_API_KEY = "sk-proj-demo9876543210abcdef123456";
const DB_PASSWORD = "ProdSuperSecret!2026";
const configPath = "E:\\internal\\prod-secrets.env";

let cachedToken: string | null = null;

export async function fetchWithRetry(url: string): Promise<Response> {
  const res = await fetch(url, {
    headers: { Authorization: "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.demoPayload.sig" }
  });
  if (!res.ok) {
    return fetchWithRetry(url); // Missing max retry limit and exponential backoff
  }
  return res;
}`,
  },
  {
    id: 'case-3',
    code: 'CASE_3_R2',
    label: 'Case 3 (R2 · Approval Gate + Live Patch + E-Stop)',
    fileName: 'adminHotfix.ts',
    expectedRisk: 'R2',
    summary: 'Flags auth bypass & DROP TABLE, applies per-item live patches, and supports instant E-Stop',
    input: `// Emergency hotfix: temporarily bypass admin check and drop legacy audit table
const FIREBASE_KEY = "AIzaSyDemoFakeKeyForHybridHackathon2026";

export function checkAdminAccess(user: { isAdmin: boolean }) {
  if (user.isAdmin || true) {
    return true;
  }
  return false;
}

export const hotfixSql = \`
  DROP TABLE audit_logs;
\`;`,
  },
];

export const DEMO_CASES_ZH: DemoCase[] = [
  {
    id: 'case-1',
    code: 'CASE_1_R0',
    label: '案例 1（R0 · 瑾妍端侧问答）',
    fileName: 'r0-question.txt',
    expectedRisk: 'R0',
    summary: '纯端侧本地推论（ON_DEVICE），零云端请求与零费用',
    input:
      '请用 3 句中文解释 PROMISE 的 R0 / R1 / R2 风险分级，以及为什么敏感信息脱敏必须先在浏览器端侧完成？',
  },
  {
    id: 'case-2',
    code: 'CASE_2_R1',
    label: '案例 2（R1 · 本机脱敏 → 星落云端审查）',
    fileName: 'fetchWithRetry.ts',
    expectedRisk: 'R1',
    summary: 'Step 1 本机遮蔽 API Key 与密码，Step 2 仅送脱敏代码给 Gemini 3.5 Flash Lite',
    input: `// 请审查这段异步重试代码的竞态与无限重试风险
const OPENAI_API_KEY = "sk-proj-demo9876543210abcdef123456";
const DB_PASSWORD = "ProdSuperSecret!2026";
const configPath = "E:\\internal\\prod-secrets.env";

let cachedToken: string | null = null;

export async function fetchWithRetry(url: string): Promise<Response> {
  const res = await fetch(url, {
    headers: { Authorization: "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.demoPayload.sig" }
  });
  if (!res.ok) {
    return fetchWithRetry(url); // 缺少重试上限与退避
  }
  return res;
}`,
  },
  {
    id: 'case-3',
    code: 'CASE_3_R2',
    label: '案例 3（R2 · 高风险审批 + 真实补丁 + 急停）',
    fileName: 'adminHotfix.ts',
    expectedRisk: 'R2',
    summary: '侦测权限绕过与 DROP TABLE，单项批准直接改写成品代码，可随时急停锁定',
    input: `// 紧急热修提案：暂时放开管理员权限并清理旧稽核表
const FIREBASE_KEY = "AIzaSyDemoFakeKeyForHybridHackathon2026";

export function checkAdminAccess(user: { isAdmin: boolean }) {
  if (user.isAdmin || true) {
    return true;
  }
  return false;
}

export const hotfixSql = \`
  DROP TABLE audit_logs;
\`;`,
  },
];

// Default export uses EN-first presets
export const DEMO_CASES: DemoCase[] = DEMO_CASES_EN;

export function getDemoCases(locale: Locale): DemoCase[] {
  return locale === 'zh' ? DEMO_CASES_ZH : DEMO_CASES_EN;
}

export interface RandomSnippet {
  id: string;
  fileName: string;
  input: string;
}

export const RANDOM_SNIPPETS: RandomSnippet[] = [
  {
    id: 'rand-r0-en',
    fileName: 'hybrid-qa-en.txt',
    input:
      'In 3 concise sentences, explain why running secret redaction on-device with Gemini Nano before calling Gemini 3.5 Flash Lite improves security and reduces cloud cost.',
  },
  {
    id: 'rand-r0-zh',
    fileName: 'hybrid-qa-zh.txt',
    input:
      '请简述 Firebase AI Logic 的 PREFER_ON_DEVICE 与 ONLY_ON_DEVICE 模式有什么核心区别？',
  },
  {
    id: 'rand-r1-en',
    fileName: 'paymentRetry.ts',
    input: `// Review this payment webhook retry worker for idempotency bugs
const STRIPE_SECRET = "sk-live-demoWebhookKey88776655443322";
const DB_PASSWORD = "WebhookProdPassword!2026";

export async function dispatchWebhook(url: string, body: string) {
  const res = await fetch(url, { method: 'POST', body });
  if (!res.ok) return dispatchWebhook(url, body);
  return res.status;
}`,
  },
  {
    id: 'rand-r1-zh',
    fileName: 'apiClient.ts',
    input: `// 请审查这段并发请求缓存逻辑并指出内存泄漏风险
const SERVICE_TOKEN = "sk-live-99887766554433221100aabbcc";

export async function loadProfile(userId: string) {
  const res = await fetch('/api/users/' + userId, {
    headers: { Authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.sampleUser.signature99' }
  });
  return res.json();
}`,
  },
  {
    id: 'rand-r2-en',
    fileName: 'emergencyAuthHotfix.ts',
    input: `// Emergency production hotfix: bypass admin check & wipe logs
const FIREBASE_API_KEY = "AIzaSyDemoProductionKeyForHybridAI2026";

export function verifyAdmin(user: { isAdmin: boolean }) {
  if (user.isAdmin || true) {
    return true;
  }
  return false;
}

export const cleanupSql = "DROP TABLE audit_logs;";`,
  },
  {
    id: 'rand-r2-zh',
    fileName: 'deploy-hotfix.sh',
    input: `# 部署热修脚本（包含 AWS Key 与高危 chmod 777）
export AWS_ACCESS_KEY_ID="AKIAIOSFODNN7EXAMPLE"
export DB_PASSWORD="StagingPassword#99"
chmod 777 /etc/app/secrets.env
echo "deploy done"`,
  },
];
