import type { DemoCase } from '../types';

export const DEMO_CASES: DemoCase[] = [
  {
    id: 'case-1',
    code: 'CASE_1_R0',
    label: '案例 1（R0 · 瑾妍端側問答）',
    expectedRisk: 'R0',
    summary: '純端側本地推論（ON_DEVICE），零雲端請求與零費用',
    input:
      '請用 3 句繁體中文解釋 Promise 的 R0 / R1 / R2 風險分級，以及為什麼敏感資訊脫敏必須先在瀏覽器端側完成？',
  },
  {
    id: 'case-2',
    code: 'CASE_2_R1',
    label: '案例 2（R1 · 本機脫敏 → 星落雲端審查）',
    expectedRisk: 'R1',
    summary: 'Step 1 本機遮蔽 API Key 與密碼，Step 2 僅送脫敏程式碼給星落 IN_CLOUD',
    input: `// 請審查這段非同步重試程式碼的競態與無限重試風險
const OPENAI_API_KEY = "sk-proj-demo9876543210abcdef123456";
const DB_PASSWORD = "ProdSuperSecret!2026";
const configPath = "E:\\internal\\prod-secrets.env";

let cachedToken: string | null = null;

export async function fetchWithRetry(url: string): Promise<Response> {
  const res = await fetch(url, {
    headers: { Authorization: "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.demoPayload.sig" }
  });
  if (!res.ok) {
    return fetchWithRetry(url); // 缺少重試上限與退避
  }
  return res;
}`,
  },
  {
    id: 'case-3',
    code: 'CASE_3_R2',
    label: '案例 3（R2 · 高風險審批 + 一鍵急停）',
    expectedRisk: 'R2',
    summary: '偵測權限繞過與 DROP TABLE，彈出無「全部批准」的 R2 審批卡，並可隨時急停鎖定',
    input: `// 緊急熱修提案：暫時放開管理員權限並清理舊稽核表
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
