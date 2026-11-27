import { useCallback, useEffect, useRef, useState } from 'react';
import { isFirebaseConfigured } from './ai/firebase';
import {
  checkChromeOnDeviceStatus,
  runJinyanLocalGuard,
  runJinyanOnDeviceQA,
  runXingluoCloudReview,
} from './ai/hybridRouter';
import { buildFallbackR2Proposals } from './ai/sanitizer';
import { EmergencyStopButton } from './components/EmergencyStopButton';
import { R2ApprovalCard } from './components/R2ApprovalCard';
import { TelemetryBar } from './components/TelemetryBar';
import { DEMO_CASES } from './presets/demoCases';
import type {
  AuditEntry,
  CloudReviewResult,
  DemoCase,
  OnDeviceStatus,
  R2ProposalItem,
  SanitizeResult,
  StepTelemetry,
  SystemState,
} from './types';

function nowTime(): string {
  return new Date().toLocaleTimeString('zh-TW', { hour12: false });
}

const INITIAL_TELEMETRY: StepTelemetry = {
  step: 'IDLE',
  actor: '待命',
  inferenceSource: 'IDLE',
  latencyMs: 0,
  dataLeftDevice: false,
  modelLabel: '—',
};

export default function App() {
  const [input, setInput] = useState<string>(DEMO_CASES[0].input);
  const [activeCaseId, setActiveCaseId] = useState<string>(DEMO_CASES[0].id);
  const [strictOnDeviceForR0, setStrictOnDeviceForR0] = useState<boolean>(false);

  const [systemState, setSystemState] = useState<SystemState>('READY');
  const [onDeviceStatus, setOnDeviceStatus] = useState<OnDeviceStatus>('unknown');
  const [telemetry, setTelemetry] = useState<StepTelemetry>(INITIAL_TELEMETRY);

  const [sanitizeResult, setSanitizeResult] = useState<SanitizeResult | null>(
    null,
  );
  const [r0Answer, setR0Answer] = useState<string | null>(null);
  const [cloudReview, setCloudReview] = useState<CloudReviewResult | null>(null);
  const [r2Proposals, setR2Proposals] = useState<R2ProposalItem[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);

  const abortControllerRef = useRef<AbortController | null>(null);
  const firebaseReady = isFirebaseConfigured();

  const appendLog = useCallback(
    (level: AuditEntry['level'], message: string) => {
      setAuditLogs((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: nowTime(),
          level,
          message,
        },
        ...prev.slice(0, 29),
      ]);
    },
    [],
  );

  const refreshDeviceStatus = useCallback(async () => {
    const status = await checkChromeOnDeviceStatus();
    setOnDeviceStatus(status);
    appendLog('INFO', `偵測 Chrome Gemini Nano 狀態：${status}`);
  }, [appendLog]);

  useEffect(() => {
    void refreshDeviceStatus();
  }, [refreshDeviceStatus]);

  const handleSelectCase = (preset: DemoCase) => {
    if (systemState === 'HALTED' || systemState === 'RUNNING') return;
    setActiveCaseId(preset.id);
    setInput(preset.input);
    setErrorMessage(null);
  };

  const handleEmergencyStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    setSystemState('HALTED');
    setR2Proposals((prev) =>
      prev.map((item) =>
        item.status === 'PENDING' ? { ...item, status: 'HALTED' } : item,
      ),
    );
    setErrorMessage('已觸發一鍵急停（HALTED）：所有進行中請求與待審 R2 改動均已中止並鎖定。');
    appendLog('CRITICAL', '⛔ 使用者觸發一鍵急停，系統狀態鎖定為 HALTED');
  };

  const handleResetFromHalt = () => {
    setSystemState('READY');
    setSanitizeResult(null);
    setR0Answer(null);
    setCloudReview(null);
    setR2Proposals([]);
    setTelemetry(INITIAL_TELEMETRY);
    setErrorMessage(null);
    appendLog('WARN', '使用者手動解除急停並重置工作台為 READY');
  };

  const handleProposalDecision = (
    proposalId: string,
    decision: 'APPROVED' | 'REJECTED',
  ) => {
    if (systemState === 'HALTED') return;

    const decidedAt = nowTime();
    setR2Proposals((prev) => {
      const next = prev.map((item) =>
        item.id === proposalId ? { ...item, status: decision, decidedAt } : item,
      );
      const stillPending = next.some((item) => item.status === 'PENDING');
      if (!stillPending) {
        setSystemState('READY');
      }
      return next;
    });

    appendLog(
      decision === 'APPROVED' ? 'WARN' : 'INFO',
      `R2 單項審批 [${proposalId}] → ${decision}`,
    );
  };

  const handleRunPipeline = async () => {
    if (systemState === 'HALTED' || systemState === 'RUNNING') return;
    const trimmed = input.trim();
    if (!trimmed) return;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setSystemState('RUNNING');
    setErrorMessage(null);
    setSanitizeResult(null);
    setR0Answer(null);
    setCloudReview(null);
    setR2Proposals([]);

    try {
      appendLog('INFO', 'Step 1 啟動：瑾妍（端側）進行本機脫敏與風險分級');
      const guard = await runJinyanLocalGuard(trimmed, controller.signal);
      setSanitizeResult(guard);
      setTelemetry({
        step: 'STEP1_LOCAL_GUARD',
        actor: '瑾妍 (On-Device)',
        inferenceSource: guard.inferenceSource,
        latencyMs: guard.latencyMs,
        dataLeftDevice: false,
        modelLabel: guard.modelLabel,
      });

      appendLog(
        'INFO',
        `Step 1 完成：風險=${guard.riskLevel}，攔截敏感項=${guard.redactions.length}，來源=${guard.inferenceSource}（${guard.latencyMs}ms）`,
      );

      if (guard.riskLevel === 'R0') {
        appendLog(
          'INFO',
          `R0 路由：維持瑾妍端側回答（模式=${strictOnDeviceForR0 ? 'ONLY_ON_DEVICE' : 'PREFER_ON_DEVICE'}）`,
        );

        const qa = await runJinyanOnDeviceQA(trimmed, {
          strictOnDevice: strictOnDeviceForR0,
          signal: controller.signal,
        });

        setR0Answer(qa.text);
        setTelemetry({
          step: 'R0_ON_DEVICE_QA',
          actor:
            qa.inferenceSource === 'ON_DEVICE'
              ? '瑾妍 (On-Device)'
              : '星落 (Cloud Fallback)',
          inferenceSource: qa.inferenceSource,
          latencyMs: qa.latencyMs,
          dataLeftDevice: qa.inferenceSource === 'IN_CLOUD',
          modelLabel: qa.modelLabel,
        });

        appendLog(
          'INFO',
          `R0 問答完成：來源=${qa.inferenceSource}，耗時=${qa.latencyMs}ms`,
        );
        setSystemState('READY');
        return;
      }

      // R1 / R2: Only sanitizedText is allowed to cross the cloud boundary to Xingluo.
      appendLog(
        'WARN',
        `Step 2 啟動：僅將「已脫敏內容」路由至星落雲端（${guard.riskLevel}）`,
      );

      try {
        const review = await runXingluoCloudReview(
          guard.sanitizedText,
          guard.riskLevel,
          controller.signal,
        );

        setCloudReview(review);
        setTelemetry({
          step: 'STEP2_CLOUD_REVIEW',
          actor: '星落 (Cloud)',
          inferenceSource: review.inferenceSource,
          latencyMs: review.latencyMs,
          dataLeftDevice: true,
          modelLabel: review.modelLabel,
        });

        appendLog(
          'INFO',
          `Step 2 完成：星落回傳來源=${review.inferenceSource}，耗時=${review.latencyMs}ms`,
        );

        if (guard.riskLevel === 'R2' && review.proposals.length > 0) {
          setR2Proposals(review.proposals);
          setSystemState('AWAITING_R2_APPROVAL');
          appendLog(
            'CRITICAL',
            `R2 閘門已攔截：產生 ${review.proposals.length} 項高風險改動提案，等待逐項人工審批`,
          );
        } else {
          setSystemState('READY');
        }
      } catch (cloudErr) {
        if (cloudErr instanceof DOMException && cloudErr.name === 'AbortError') {
          throw cloudErr;
        }
        const msg = cloudErr instanceof Error ? cloudErr.message : String(cloudErr);
        setErrorMessage(msg);
        appendLog('CRITICAL', `Step 2 雲端未完成：${msg}`);

        // Fail-closed invariant: even when cloud is offline/unconfigured, R2 high-risk changes
        // MUST still trigger the local R2 human approval gate and never fail open.
        if (guard.riskLevel === 'R2') {
          const localProposals = buildFallbackR2Proposals(guard.sanitizedText);
          setR2Proposals(localProposals);
          setSystemState('AWAITING_R2_APPROVAL');
          appendLog(
            'CRITICAL',
            `Fail-Closed 保護啟動：雲端離線／未設定時仍強制彈出 ${localProposals.length} 項 R2 人工審批卡片`,
          );
        } else {
          setSystemState((prev) => (prev === 'HALTED' ? 'HALTED' : 'READY'));
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
      appendLog('CRITICAL', `流程異常：${msg}`);
      setSystemState((prev) => (prev === 'HALTED' ? 'HALTED' : 'READY'));
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };

  return (
    <div className="app-shell">
      <header className="top-header">
        <div>
          <p className="eyebrow">#BuildHybridAI 2026 · Firebase AI Logic</p>
          <h1>Promise Hybrid Lite</h1>
          <p className="subtitle">
            瑾妍（On-Device 本機脫敏／風險分級）⇄ 星落（Cloud 深度審查）+ R2 單項人工審批與急停
          </p>
        </div>
        <EmergencyStopButton
          systemState={systemState}
          onEmergencyStop={handleEmergencyStop}
          onResetFromHalt={handleResetFromHalt}
        />
      </header>

      {!firebaseReady && (
        <div className="config-banner" role="status">
          <strong>提醒：</strong>
          尚未偵測到真實 Firebase Web Config（請填入{' '}
          <code>E:\promise-hybrid-lite\.env.local</code> 並重啟 dev server）。
          本機脫敏與嚴格端側測試仍可執行，但星落雲端（<code>IN_CLOUD</code>）需有效金鑰。
        </div>
      )}

      <TelemetryBar
        telemetry={telemetry}
        onDeviceStatus={onDeviceStatus}
        systemState={systemState}
        onRefreshDeviceStatus={() => void refreshDeviceStatus()}
      />

      {errorMessage && (
        <div className="error-banner" role="alert">
          {errorMessage}
        </div>
      )}

      <main className="workbench">
        <section className="panel input-panel">
          <div className="panel-header">
            <h2>1. 測試案例與輸入</h2>
            <label className="toggle-label">
              <input
                type="checkbox"
                checked={strictOnDeviceForR0}
                disabled={systemState === 'HALTED' || systemState === 'RUNNING'}
                onChange={(e) => setStrictOnDeviceForR0(e.target.checked)}
              />
              R0 強制僅端側 (ONLY_ON_DEVICE)
            </label>
          </div>

          <div className="preset-grid">
            {DEMO_CASES.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`preset-btn ${
                  activeCaseId === preset.id ? 'preset-btn-active' : ''
                }`}
                disabled={systemState === 'HALTED' || systemState === 'RUNNING'}
                onClick={() => handleSelectCase(preset)}
              >
                <div className="preset-top">
                  <span
                    className={`risk-badge risk-${preset.expectedRisk.toLowerCase()}`}
                  >
                    {preset.expectedRisk}
                  </span>
                  <strong>{preset.label}</strong>
                </div>
                <span className="preset-desc">{preset.summary}</span>
              </button>
            ))}
          </div>

          <textarea
            className="code-input"
            rows={11}
            value={input}
            disabled={systemState === 'HALTED' || systemState === 'RUNNING'}
            onChange={(e) => setInput(e.target.value)}
            placeholder="貼上提問或待審查程式碼..."
          />

          <button
            type="button"
            className="btn-primary"
            disabled={
              systemState === 'HALTED' ||
              systemState === 'RUNNING' ||
              !input.trim()
            }
            onClick={() => void handleRunPipeline()}
            data-testid="run-pipeline-btn"
          >
            {systemState === 'RUNNING'
              ? '端雲混合推論執行中...'
              : systemState === 'HALTED'
                ? '系統已急停鎖定 (HALTED)'
                : '▶ 執行端雲混合閉環'}
          </button>

          <div className="audit-box">
            <h3>執行審計日誌</h3>
            {auditLogs.length === 0 ? (
              <p className="muted">尚無紀錄。</p>
            ) : (
              <ul className="audit-list">
                {auditLogs.map((entry) => (
                  <li key={entry.id} className={`audit-${entry.level.toLowerCase()}`}>
                    <span className="audit-time">{entry.timestamp}</span>
                    <span>{entry.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="panel output-panel">
          <h2>2. 端雲混合執行流水線</h2>

          <div className="stage-card">
            <div className="stage-header">
              <h3>Step 1 · 瑾妍（On-Device 端側守衛）</h3>
              {sanitizeResult && (
                <span
                  className={`risk-badge risk-${sanitizeResult.riskLevel.toLowerCase()}`}
                >
                  判定 {sanitizeResult.riskLevel} · {sanitizeResult.inferenceSource}{' '}
                  ({sanitizeResult.latencyMs} ms)
                </span>
              )}
            </div>

            {!sanitizeResult ? (
              <p className="muted">等待執行：先在瀏覽器端側檢查敏感密鑰並完成 R0 / R1 / R2 分級。</p>
            ) : (
              <>
                <ul className="reason-list">
                  {sanitizeResult.riskReasons.map((reason, idx) => (
                    <li key={idx}>{reason}</li>
                  ))}
                </ul>

                {sanitizeResult.redactions.length > 0 && (
                  <div className="redaction-box">
                    <strong>本機已遮蔽敏感項目（絕不上傳雲端）：</strong>
                    <div className="chip-row">
                      {sanitizeResult.redactions.map((item) => (
                        <span key={item.id} className="redaction-chip">
                          {item.category} ×{item.count} → {item.placeholder}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {sanitizeResult.onDeviceAnalysis && (
                  <p className="jinyan-note">
                    <strong>瑾妍端側摘要：</strong>
                    {sanitizeResult.onDeviceAnalysis}
                  </p>
                )}

                {r0Answer && (
                  <div className="answer-box answer-on-device">
                    <strong>瑾妍端側回覆（R0）：</strong>
                    <p>{r0Answer}</p>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="stage-card">
            <div className="stage-header">
              <h3>Step 2 · 星落（Cloud 雲端審查）</h3>
              {cloudReview && (
                <span className="badge badge-in-cloud">
                  {cloudReview.inferenceSource} · {cloudReview.latencyMs} ms
                </span>
              )}
            </div>

            {!cloudReview ? (
              <p className="muted">
                {sanitizeResult?.riskLevel === 'R0'
                  ? 'R0 任務已於端側閉環完成，本次零雲端呼叫。'
                  : '僅在 R1 / R2 時將「已脫敏內容」送往 Firebase AI Logic 雲端模型。'}
              </p>
            ) : (
              <>
                <details className="payload-details" open>
                  <summary>檢視實際送往雲端的已脫敏 Payload（可對照 DevTools）</summary>
                  <pre className="payload-pre">{cloudReview.sentPayload}</pre>
                </details>
                <div className="answer-box answer-in-cloud">
                  <strong>星落審查建議（{cloudReview.modelLabel}）：</strong>
                  <pre className="review-pre">{cloudReview.reviewText}</pre>
                </div>
              </>
            )}
          </div>

          <R2ApprovalCard
            proposals={r2Proposals}
            systemState={systemState}
            onDecision={handleProposalDecision}
          />
        </section>
      </main>
    </div>
  );
}
