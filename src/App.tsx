import { useCallback, useEffect, useRef, useState } from 'react';
import { isFirebaseConfigured } from './ai/firebase';
import {
  checkChromeOnDeviceStatus,
  runJinyanLocalGuard,
  runJinyanOnDeviceQA,
  runXingluoCloudReview,
} from './ai/hybridRouter';
import { buildFallbackR2Proposals } from './ai/sanitizer';
import { AgentStage } from './components/AgentStage';
import { EmergencyStopButton } from './components/EmergencyStopButton';
import { R2ApprovalCard } from './components/R2ApprovalCard';
import { TelemetryBar } from './components/TelemetryBar';
import { DEMO_CASES } from './presets/demoCases';
import type {
  AgentStagePhase,
  AuditEntry,
  CloudReviewResult,
  DemoCase,
  OnDeviceStatus,
  R2ProposalItem,
  SanitizeResult,
  StepTelemetry,
  SystemState,
} from './types';

const AUDIT_STORAGE_KEY = 'promise-hybrid-lite:audit-logs:v1';

function nowTime(): string {
  return new Date().toLocaleTimeString('zh-CN', { hour12: false });
}

function loadSavedAuditLogs(): AuditEntry[] {
  try {
    const raw = localStorage.getItem(AUDIT_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 40) as AuditEntry[];
  } catch {
    return [];
  }
}

const INITIAL_TELEMETRY: StepTelemetry = {
  step: 'IDLE',
  actor: '待命',
  inferenceSource: 'IDLE',
  riskLevel: null,
  redactionCount: 0,
  latencyMs: 0,
  dataLeftDevice: false,
  modelLabel: '—',
};

export default function App() {
  const [input, setInput] = useState<string>(DEMO_CASES[0].input);
  const [activeCaseId, setActiveCaseId] = useState<string>(DEMO_CASES[0].id);
  const [strictOnDeviceForR0, setStrictOnDeviceForR0] = useState<boolean>(false);

  const [systemState, setSystemState] = useState<SystemState>('READY');
  const [stagePhase, setStagePhase] = useState<AgentStagePhase>('IDLE');
  const [jinyanBubble, setJinyanBubble] = useState<string | undefined>(undefined);
  const [xingluoBubble, setXingluoBubble] = useState<string | undefined>(undefined);

  const [onDeviceStatus, setOnDeviceStatus] = useState<OnDeviceStatus>('unknown');
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [telemetry, setTelemetry] = useState<StepTelemetry>(INITIAL_TELEMETRY);

  const [sanitizeResult, setSanitizeResult] = useState<SanitizeResult | null>(
    null,
  );
  const [r0Answer, setR0Answer] = useState<string | null>(null);
  const [cloudReview, setCloudReview] = useState<CloudReviewResult | null>(null);
  const [r2Proposals, setR2Proposals] = useState<R2ProposalItem[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>(() =>
    loadSavedAuditLogs(),
  );
  const [auditExpanded, setAuditExpanded] = useState<boolean>(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const firebaseReady = isFirebaseConfigured();

  useEffect(() => {
    try {
      localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(auditLogs));
    } catch {
      // Ignore storage quota / private mode errors.
    }
  }, [auditLogs]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const appendLog = useCallback(
    (level: AuditEntry['level'], message: string) => {
      setAuditLogs((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestamp: nowTime(),
          level,
          message,
        },
        ...prev.slice(0, 39),
      ]);
    },
    [],
  );

  const refreshDeviceStatus = useCallback(async () => {
    const status = await checkChromeOnDeviceStatus();
    setOnDeviceStatus(status);
    appendLog('INFO', `检测 Chrome Gemini Nano 状态：${status}`);
  }, [appendLog]);

  useEffect(() => {
    void refreshDeviceStatus();
  }, [refreshDeviceStatus]);

  const resetResultsOnly = () => {
    setSanitizeResult(null);
    setR0Answer(null);
    setCloudReview(null);
    setR2Proposals([]);
    setErrorMessage(null);
    setTelemetry(INITIAL_TELEMETRY);
    setStagePhase('IDLE');
    setJinyanBubble(undefined);
    setXingluoBubble(undefined);
    setSystemState('READY');
  };

  const handleSelectCase = (preset: DemoCase) => {
    if (systemState === 'HALTED' || systemState === 'RUNNING') return;
    setActiveCaseId(preset.id);
    setInput(preset.input);
    resetResultsOnly();
    appendLog('INFO', `切换至预设案例：${preset.label}（已清空旧结果）`);
  };

  const handleEmergencyStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    setSystemState('HALTED');
    setStagePhase('HALTED');
    setJinyanBubble('⛔ 已急停切断本地通道');
    setXingluoBubble('⛔ 已急停中止云端请求');
    setR2Proposals((prev) =>
      prev.map((item) =>
        item.status === 'PENDING' ? { ...item, status: 'HALTED' } : item,
      ),
    );
    setErrorMessage(
      '已触发一键急停（HALTED）：所有进行中请求与待审 R2 改动均已中止并锁定。',
    );
    appendLog('CRITICAL', '⛔ 用户触发一键急停，系统状态锁定为 HALTED');
  };

  const handleResetFromHalt = () => {
    resetResultsOnly();
    appendLog('WARN', '用户手动解除急停锁定并重置工作台为 READY');
  };

  const handleClearAuditLogs = () => {
    setAuditLogs([]);
    try {
      localStorage.removeItem(AUDIT_STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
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
        setStagePhase('IDLE');
        setJinyanBubble('R2 人工逐项审批已全部完成');
        setXingluoBubble('待命 · 已按人工决定归档');
      }
      return next;
    });

    appendLog(
      decision === 'APPROVED' ? 'WARN' : 'INFO',
      `R2 单项审批 [${proposalId}] → ${decision}`,
    );
  };

  const executePipeline = async (forceCloud: boolean) => {
    if (systemState === 'HALTED' || systemState === 'RUNNING') return;
    const trimmed = input.trim();
    if (!trimmed) return;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setSystemState('RUNNING');
    setStagePhase('JINYAN_WORKING');
    setJinyanBubble('正在本机扫描密匙与风险分级…');
    setXingluoBubble('等待端侧完成脱敏放行');
    setErrorMessage(null);
    setSanitizeResult(null);
    setR0Answer(null);
    setCloudReview(null);
    setR2Proposals([]);

    try {
      appendLog(
        'INFO',
        forceCloud
          ? '触发「强制升云」：先由瑾妍完成本机脱敏，再直连星落云端'
          : 'Step 1 启动：瑾妍（端侧）进行本机脱敏与风险分级',
      );

      const guard = await runJinyanLocalGuard(trimmed, controller.signal);
      const totalRedactions = guard.redactions.reduce(
        (acc, r) => acc + r.count,
        0,
      );

      setSanitizeResult(guard);
      setTelemetry({
        step: 'STEP1_LOCAL_GUARD',
        actor: '瑾妍 (On-Device)',
        inferenceSource: guard.inferenceSource,
        riskLevel: guard.riskLevel,
        redactionCount: totalRedactions,
        latencyMs: guard.latencyMs,
        dataLeftDevice: false,
        modelLabel: guard.modelLabel,
      });

      appendLog(
        'INFO',
        `Step 1 完成：风险=${guard.riskLevel}，脱敏=${totalRedactions} 处，来源=${guard.inferenceSource}（${guard.latencyMs}ms）`,
      );

      if (guard.riskLevel === 'R0' && !forceCloud) {
        setJinyanBubble('R0 低风险 · 正在端侧直接回答（0 上云）');
        appendLog(
          'INFO',
          `R0 路由：维持瑾妍端侧回答（模式=${strictOnDeviceForR0 ? 'ONLY_ON_DEVICE' : 'PREFER_ON_DEVICE'}）`,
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
          riskLevel: 'R0',
          redactionCount: totalRedactions,
          latencyMs: qa.latencyMs,
          dataLeftDevice: qa.inferenceSource === 'IN_CLOUD',
          modelLabel: qa.modelLabel,
        });

        setStagePhase('IDLE');
        setJinyanBubble(`端侧闭环完成 · ${qa.inferenceSource} (${qa.latencyMs}ms)`);
        setXingluoBubble('本次未调用云端 · 零费用');
        appendLog(
          'INFO',
          `R0 问答完成：来源=${qa.inferenceSource}，耗时=${qa.latencyMs}ms`,
        );
        setSystemState('READY');
        return;
      }

      // R1 / R2 or Force Cloud: strictly sanitizedText crosses the cloud boundary.
      setStagePhase('XINGLUO_WORKING');
      setJinyanBubble(
        totalRedactions > 0
          ? `已在本机遮蔽 ${totalRedactions} 处敏感项，仅放行脱敏文本`
          : '本机核验无密匙，放行脱敏文本上云',
      );
      setXingluoBubble(
        forceCloud
          ? '强制升云审查中（仅接收已脱敏内容）…'
          : `正在云端深度审查（${guard.riskLevel}）…`,
      );

      appendLog(
        'WARN',
        `Step 2 启动：仅将「已脱敏内容」路由至星落云端（${forceCloud ? '强制升云' : guard.riskLevel}）`,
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
          riskLevel: guard.riskLevel,
          redactionCount: totalRedactions,
          latencyMs: review.latencyMs,
          dataLeftDevice: true,
          modelLabel: review.modelLabel,
        });

        appendLog(
          'INFO',
          `Step 2 完成：星落回传来源=${review.inferenceSource}，耗时=${review.latencyMs}ms`,
        );

        if (guard.riskLevel === 'R2' && review.proposals.length > 0) {
          setR2Proposals(review.proposals);
          setSystemState('AWAITING_R2_APPROVAL');
          setStagePhase('R2_LOCKED');
          setXingluoBubble(`已生成 ${review.proposals.length} 项 R2 改动，等待逐项确认`);
          appendLog(
            'CRITICAL',
            `R2 闸门已拦截：产生 ${review.proposals.length} 项高风险改动提案，等待逐项人工审批`,
          );
        } else {
          setStagePhase('IDLE');
          setXingluoBubble(`云端审查完成 · ${review.latencyMs}ms`);
          setSystemState('READY');
        }
      } catch (cloudErr) {
        if (cloudErr instanceof DOMException && cloudErr.name === 'AbortError') {
          throw cloudErr;
        }
        const msg =
          cloudErr instanceof Error ? cloudErr.message : String(cloudErr);
        setErrorMessage(msg);
        appendLog('CRITICAL', `Step 2 云端未完成：${msg}`);

        if (guard.riskLevel === 'R2') {
          const localProposals = buildFallbackR2Proposals(guard.sanitizedText);
          setR2Proposals(localProposals);
          setSystemState('AWAITING_R2_APPROVAL');
          setStagePhase('R2_LOCKED');
          setXingluoBubble('云端未连通 · 已切换 Fail-Closed 本地 R2 审批');
          appendLog(
            'CRITICAL',
            `Fail-Closed 保护启动：云端离线／未配置时仍强制弹出 ${localProposals.length} 项 R2 人工审批卡片`,
          );
        } else {
          setStagePhase('IDLE');
          setXingluoBubble('云端未连通（请检查 .env.local 或网络）');
          setSystemState((prev) => (prev === 'HALTED' ? 'HALTED' : 'READY'));
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
      appendLog('CRITICAL', `流程异常：${msg}`);
      setStagePhase('IDLE');
      setSystemState((prev) => (prev === 'HALTED' ? 'HALTED' : 'READY'));
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };

  const totalRedactionsInCard =
    sanitizeResult?.redactions.reduce((sum, item) => sum + item.count, 0) ?? 0;
  const latestLog = auditLogs[0];

  return (
    <div className="app-shell">
      <header className="top-header">
        <div className="brand-block">
          <h1>PROMISE Hybrid Lite</h1>
          <span className="eyebrow-pill">#BuildHybridAI 2026 · Firebase AI Logic</span>
        </div>
        <EmergencyStopButton
          systemState={systemState}
          onEmergencyStop={handleEmergencyStop}
          onResetFromHalt={handleResetFromHalt}
        />
      </header>

      <TelemetryBar
        telemetry={telemetry}
        onDeviceStatus={onDeviceStatus}
        systemState={systemState}
        isOnline={isOnline}
        onRefreshDeviceStatus={() => void refreshDeviceStatus()}
      />

      <AgentStage
        phase={stagePhase}
        jinyanStatusText={jinyanBubble}
        xingluoStatusText={xingluoBubble}
      />

      {!firebaseReady && (
        <div className="config-banner" role="status">
          <strong>提示：</strong>
          尚未检测到真实 Firebase Web Config（请编辑 <code>E:\promise-hybrid-lite\.env.local</code> 并重启 <code>npm run dev</code>）。
          端侧脱敏与 R2 保护可照常测试，星落云端（<code>IN_CLOUD</code>）需有效金钥。
        </div>
      )}

      {errorMessage && (
        <div className="error-banner" role="alert">
          {errorMessage}
        </div>
      )}

      <main className="workbench">
        <section className="panel input-panel">
          <div className="panel-header">
            <h2>1. 预设案例与输入</h2>
            <label className="toggle-label">
              <input
                type="checkbox"
                checked={strictOnDeviceForR0}
                disabled={systemState === 'HALTED' || systemState === 'RUNNING'}
                onChange={(e) => {
                  setStrictOnDeviceForR0(e.target.checked);
                  appendLog(
                    'INFO',
                    `R0 端侧策略切换为：${e.target.checked ? 'ONLY_ON_DEVICE' : 'PREFER_ON_DEVICE'}`,
                  );
                }}
                data-testid="strict-local-toggle"
              />
              R0 仅端侧 (ONLY_ON_DEVICE)
            </label>
          </div>

          <div className="preset-row">
            {DEMO_CASES.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`preset-btn ${
                  activeCaseId === preset.id ? 'preset-btn-active' : ''
                }`}
                disabled={systemState === 'HALTED' || systemState === 'RUNNING'}
                onClick={() => handleSelectCase(preset)}
                data-testid={`preset-${preset.id}`}
                aria-pressed={activeCaseId === preset.id}
              >
                <span
                  className={`risk-badge risk-${preset.expectedRisk.toLowerCase()}`}
                >
                  {preset.expectedRisk}
                </span>
                <span className="preset-title">{preset.label}</span>
              </button>
            ))}
          </div>

          <textarea
            className="code-input"
            rows={9}
            value={input}
            disabled={systemState === 'HALTED' || systemState === 'RUNNING'}
            onChange={(e) => setInput(e.target.value)}
            placeholder="粘贴提问或待审查代码..."
            data-testid="code-input"
          />

          <div className="action-row">
            <button
              type="button"
              className="btn-primary"
              disabled={
                systemState === 'HALTED' ||
                systemState === 'RUNNING' ||
                !input.trim()
              }
              onClick={() => void executePipeline(false)}
              data-testid="run-pipeline-btn"
            >
              {systemState === 'RUNNING'
                ? '端云执行中…'
                : systemState === 'HALTED'
                  ? '已急停锁定 (HALTED)'
                  : '▶ 执行端云闭环'}
            </button>

            <button
              type="button"
              className="btn-force-cloud"
              disabled={
                systemState === 'HALTED' ||
                systemState === 'RUNNING' ||
                !input.trim()
              }
              onClick={() => void executePipeline(true)}
              data-testid="force-cloud-btn"
            >
              ☁ 强制升云审查
            </button>
          </div>
        </section>

        <section className="panel output-panel">
          <div className="stage-card stage-jinyan">
            <div className="stage-header">
              <h3>Step 1 · 瑾妍（On-Device 端侧脱敏与分级）</h3>
              {sanitizeResult && (
                <span
                  className={`risk-badge risk-${sanitizeResult.riskLevel.toLowerCase()}`}
                >
                  {sanitizeResult.riskLevel} · {sanitizeResult.inferenceSource} (
                  {sanitizeResult.latencyMs} ms)
                </span>
              )}
            </div>

            {!sanitizeResult ? (
              <p className="muted">
                等待执行：先在浏览器本机扫描密匙、执行脱敏并输出 R0 / R1 / R2 分级。
              </p>
            ) : (
              <>
                <ul className="reason-list">
                  {sanitizeResult.riskReasons.map((reason, idx) => (
                    <li key={idx}>{reason}</li>
                  ))}
                </ul>

                {totalRedactionsInCard > 0 && (
                  <div className="redaction-diff-box" data-testid="redaction-diff-box">
                    <div className="redaction-diff-title">
                      脱敏前后对比（本机拦截 {totalRedactionsInCard} 处，原值零上传）
                    </div>
                    <div className="diff-pill-list">
                      {sanitizeResult.redactions.flatMap((item) =>
                        item.samples.map((sample, sIdx) => (
                          <span
                            key={`${item.id}-${sIdx}`}
                            className="redaction-diff-pill"
                          >
                            <del className="diff-raw-secret">{sample.raw}</del>
                            <span className="diff-arrow">→</span>
                            <span className="diff-masked-secret">
                              {sample.masked}
                            </span>
                          </span>
                        )),
                      )}
                    </div>
                  </div>
                )}

                {sanitizeResult.onDeviceAnalysis && (
                  <p className="jinyan-note">
                    <strong>瑾妍摘要：</strong>
                    {sanitizeResult.onDeviceAnalysis}
                  </p>
                )}

                {r0Answer && (
                  <div className="answer-box answer-on-device">
                    <strong>瑾妍端侧回复（R0）：</strong>
                    <p>{r0Answer}</p>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="stage-card stage-xingluo">
            <div className="stage-header">
              <h3>Step 2 · 星落（In-Cloud 深度审查）</h3>
              {cloudReview && (
                <span className="badge badge-in-cloud">
                  {cloudReview.inferenceSource} · {cloudReview.latencyMs} ms
                </span>
              )}
            </div>

            {!cloudReview ? (
              <p className="muted">
                {sanitizeResult?.riskLevel === 'R0'
                  ? 'R0 任务已由瑾妍端侧闭环完成，本次零云端请求（可点「强制升云」演示星落）。'
                  : '仅在 R1 / R2 或强制升云时，将已脱敏内容送往 Firebase AI Logic 云端模型。'}
              </p>
            ) : (
              <>
                <details className="payload-details">
                  <summary>查看送往云端的已脱敏 Payload</summary>
                  <pre className="payload-pre">{cloudReview.sentPayload}</pre>
                </details>
                <div className="answer-box answer-in-cloud">
                  <strong>星落审查建议（{cloudReview.modelLabel}）：</strong>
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

      <footer className="audit-bar" data-testid="audit-bar">
        <div className="audit-bar-summary">
          <div className="audit-summary-text">
            <span className="audit-badge">Audit Trail ({auditLogs.length})</span>
            <span className="audit-latest" data-testid="audit-latest-text">
              {latestLog
                ? `[${latestLog.timestamp}] ${latestLog.message}`
                : '暂无审计日志（已开启 localStorage 持久化）'}
            </span>
          </div>
          <div className="audit-bar-actions">
            <button
              type="button"
              className="btn-ghost"
              onClick={() => setAuditExpanded((prev) => !prev)}
              data-testid="toggle-audit-btn"
            >
              {auditExpanded ? '收起日志' : '展开日志'}
            </button>
            <button
              type="button"
              className="btn-ghost btn-ghost-danger"
              disabled={auditLogs.length === 0}
              onClick={handleClearAuditLogs}
              data-testid="clear-audit-btn"
            >
              清空记录
            </button>
          </div>
        </div>

        {auditExpanded && (
          <div className="audit-drawer" data-testid="audit-drawer">
            {auditLogs.length === 0 ? (
              <p className="muted">当前无审计记录。</p>
            ) : (
              <ul className="audit-list">
                {auditLogs.map((entry) => (
                  <li
                    key={entry.id}
                    className={`audit-${entry.level.toLowerCase()}`}
                  >
                    <span className="audit-time">{entry.timestamp}</span>
                    <span>{entry.message}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </footer>
    </div>
  );
}
