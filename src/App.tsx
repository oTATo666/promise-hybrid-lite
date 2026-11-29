import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { isFirebaseConfigured } from './ai/firebase';
import {
  checkChromeOnDeviceStatus,
  runJinyanLocalGuard,
  runJinyanOnDeviceQA,
  runXingluoCloudReview,
  runXingluoModeTask,
  runXingluoRework,
} from './ai/hybridRouter';
import {
  buildFallbackR2Proposals,
  canRework,
  runLocalDeterministicSanitize,
} from './ai/sanitizer';
import { AgentStage } from './components/AgentStage';
import { EmergencyStopButton } from './components/EmergencyStopButton';
import { IntroSplash } from './components/IntroSplash';
import { R2ApprovalCard } from './components/R2ApprovalCard';
import { TelemetryBar } from './components/TelemetryBar';
import {
  I18N,
  LANG_STORAGE_KEY,
  loadSavedLangPreference,
  resolveLocale,
  type LangPreference,
} from './i18n';
import { getDemoCases, RANDOM_SNIPPETS } from './presets/demoCases';
import type {
  AgentStagePhase,
  AuditEntry,
  CloudReviewResult,
  DemoCase,
  InputSourceKind,
  OnDeviceStatus,
  R2ProposalItem,
  ReworkContext,
  SanitizeResult,
  StepTelemetry,
  SystemState,
  WorkMode,
} from './types';
import {
  applyPatchToCode,
  buildOutputFileName,
  downloadTextFile,
  fetchGitHubSource,
  openLocalFileWithPicker,
  saveContentToFileHandle,
  supportsFileSystemAccess,
  type LocalFileHandleLike,
} from './utils/fileIO';

const AUDIT_STORAGE_KEY = 'promise-hybrid-lite:audit-logs:v1';

function nowTime(): string {
  return new Date().toLocaleTimeString('en-GB', { hour12: false });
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
  actor: 'Idle',
  inferenceSource: 'IDLE',
  riskLevel: null,
  redactionCount: 0,
  latencyMs: 0,
  dataLeftDevice: false,
  modelLabel: '—',
};

export default function App() {
  const [langPref, setLangPref] = useState<LangPreference>(() =>
    loadSavedLangPreference(),
  );
  const locale = resolveLocale(langPref);
  const t = I18N[locale];
  const demoCases = getDemoCases(locale);

  const [showIntro, setShowIntro] = useState<boolean>(true);
  const [introKey, setIntroKey] = useState<number>(0);

  const [workMode, setWorkMode] = useState<WorkMode>('REVIEW');
  const [customInstruction, setCustomInstruction] = useState<string>('');
  const [modeOutput, setModeOutput] = useState<{
    mode: Exclude<WorkMode, 'REVIEW'>;
    sentPayload: string;
    reviewText: string;
    latencyMs: number;
    modelLabel: string;
  } | null>(null);

  const [reworkContext, setReworkContext] = useState<ReworkContext | null>(null);
  const [reworkFeedback, setReworkFeedback] = useState<string>('');
  const [reworkCount, setReworkCount] = useState<number>(0);
  const [isReworking, setIsReworking] = useState<boolean>(false);

  const [input, setInput] = useState<string>(() => demoCases[0].input);
  const [activeCaseId, setActiveCaseId] = useState<string | null>(demoCases[0].id);
  const [loadedFileName, setLoadedFileName] = useState<string>(demoCases[0].fileName);
  const [inputSourceKind, setInputSourceKind] = useState<InputSourceKind>('PRESET');
  const [fileHandle, setFileHandle] = useState<LocalFileHandleLike | null>(null);

  const [githubUrl, setGithubUrl] = useState<string>('');
  const [isFetchingGithub, setIsFetchingGithub] = useState<boolean>(false);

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

  const [sanitizeResult, setSanitizeResult] = useState<SanitizeResult | null>(null);
  const [r0Answer, setR0Answer] = useState<string | null>(null);
  const [cloudReview, setCloudReview] = useState<CloudReviewResult | null>(null);
  const [r2Proposals, setR2Proposals] = useState<R2ProposalItem[]>([]);

  const [workingOutput, setWorkingOutput] = useState<string>(() => demoCases[0].input);
  const [appliedPatchCount, setAppliedPatchCount] = useState<number>(0);
  const [changedLinesCount, setChangedLinesCount] = useState<number>(0);
  const [ioNotice, setIoNotice] = useState<string | null>(null);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>(() =>
    loadSavedAuditLogs(),
  );
  const [auditExpanded, setAuditExpanded] = useState<boolean>(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const systemStateRef = useRef<SystemState>(systemState);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const randomIdxRef = useRef<number>(-1);
  const firebaseReady = isFirebaseConfigured();

  useEffect(() => {
    systemStateRef.current = systemState;
  }, [systemState]);

  useEffect(() => {
    try {
      localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(auditLogs));
    } catch {
      // ignore
    }
  }, [auditLogs]);

  useEffect(() => {
    try {
      localStorage.setItem(LANG_STORAGE_KEY, langPref);
    } catch {
      // ignore
    }
    document.documentElement.lang = locale;
  }, [langPref, locale]);

  const handleChangeLangPref = (nextPref: LangPreference) => {
    setLangPref(nextPref);
    const nextLocale = resolveLocale(nextPref);
    if (activeCaseId && inputSourceKind === 'PRESET' && systemState === 'READY') {
      const matched = getDemoCases(nextLocale).find((c) => c.id === activeCaseId);
      if (matched) {
        setInput(matched.input);
        setWorkingOutput(matched.input);
      }
    }
  };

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
    appendLog('INFO', `NANO_CHECK | status=${status}`);
  }, [appendLog]);

  useEffect(() => {
    void refreshDeviceStatus();
  }, [refreshDeviceStatus]);

  const resetResultsOnly = (nextCode?: string) => {
    setSanitizeResult(null);
    setR0Answer(null);
    setCloudReview(null);
    setModeOutput(null);
    setReworkContext(null);
    setReworkFeedback('');
    setReworkCount(0);
    setIsReworking(false);
    setR2Proposals([]);
    setAppliedPatchCount(0);
    setChangedLinesCount(0);
    setIoNotice(null);
    setErrorMessage(null);
    setTelemetry(INITIAL_TELEMETRY);
    setStagePhase('IDLE');
    setJinyanBubble(undefined);
    setXingluoBubble(undefined);
    setSystemState('READY');
    if (typeof nextCode === 'string') {
      setWorkingOutput(nextCode);
    }
  };

  const handleSelectWorkMode = (nextMode: WorkMode) => {
    if (systemState !== 'READY' || nextMode === workMode) return;
    setWorkMode(nextMode);
    resetResultsOnly(input);
    appendLog('INFO', `MODE=${nextMode} | chars=${input.length}`);
  };

  const handleSelectCase = (preset: DemoCase) => {
    if (systemState === 'HALTED' || systemState === 'RUNNING') return;
    setActiveCaseId(preset.id);
    setLoadedFileName(preset.fileName);
    setInputSourceKind('PRESET');
    setFileHandle(null);
    setInput(preset.input);
    resetResultsOnly(preset.input);
    appendLog('INFO', `PRESET | id=${preset.id} | risk=${preset.expectedRisk}`);
  };

  const handleRandomDice = () => {
    if (systemState === 'HALTED' || systemState === 'RUNNING') return;
    const poolSize = RANDOM_SNIPPETS.length;
    let nextIdx = Math.floor(Math.random() * poolSize);
    if (poolSize > 1 && nextIdx === randomIdxRef.current) {
      nextIdx = (nextIdx + 1) % poolSize;
    }
    randomIdxRef.current = nextIdx;
    const picked = RANDOM_SNIPPETS[nextIdx];
    setActiveCaseId(null);
    setLoadedFileName(picked.fileName);
    setInputSourceKind('PRESET');
    setFileHandle(null);
    setInput(picked.input);
    resetResultsOnly(picked.input);
    appendLog('INFO', `DICE | file=${picked.fileName}`);
  };

  const handleOpenLocalFile = async () => {
    if (systemState === 'HALTED' || systemState === 'RUNNING') return;
    setErrorMessage(null);

    if (supportsFileSystemAccess()) {
      try {
        const picked = await openLocalFileWithPicker();
        if (!picked) return;
        setActiveCaseId(null);
        setLoadedFileName(picked.fileName);
        setInputSourceKind('LOCAL_FS');
        setFileHandle(picked.handle);
        setInput(picked.content);
        resetResultsOnly(picked.content);
        appendLog('INFO', `OPEN_LOCAL_FS | file=${picked.fileName}`);
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setErrorMessage(
          locale === 'zh' ? `打开本地文件失败：${msg}` : `Failed to open local file: ${msg}`,
        );
        appendLog('CRITICAL', `OPEN_LOCAL_ERR | len=${msg.length}`);
        return;
      }
    }

    fileInputRef.current?.click();
  };

  const handleFallbackFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const content = await file.text();
      setActiveCaseId(null);
      setLoadedFileName(file.name);
      setInputSourceKind('LOCAL_UPLOAD');
      setFileHandle(null);
      setInput(content);
      resetResultsOnly(content);
      appendLog('INFO', `OPEN_UPLOAD | file=${file.name}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(
        locale === 'zh' ? `读取文件失败：${msg}` : `Failed to read file: ${msg}`,
      );
      appendLog('CRITICAL', `READ_FILE_ERR | len=${msg.length}`);
    }
  };

  const handleFetchGithub = async () => {
    if (systemState === 'HALTED' || systemState === 'RUNNING' || isFetchingGithub) {
      return;
    }
    setErrorMessage(null);
    setIsFetchingGithub(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const fetched = await fetchGitHubSource(githubUrl, controller.signal, locale);
      setActiveCaseId(null);
      setLoadedFileName(fetched.fileName);
      setInputSourceKind('GITHUB');
      setFileHandle(null);
      setInput(fetched.content);
      resetResultsOnly(fetched.content);
      appendLog('INFO', `GITHUB_FETCH | file=${fetched.fileName} | chars=${fetched.content.length}`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
      appendLog('CRITICAL', `GITHUB_ERR | len=${msg.length}`);
    } finally {
      setIsFetchingGithub(false);
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };

  const handleEmergencyStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    setIsFetchingGithub(false);
    setIsReworking(false);
    systemStateRef.current = 'HALTED';
    setSystemState('HALTED');
    setStagePhase('HALTED');
    setJinyanBubble(t.stageHaltedJinyan);
    setXingluoBubble(t.stageHaltedXingluo);
    setR2Proposals((prev) =>
      prev.map((item) =>
        item.status === 'PENDING' ? { ...item, status: 'HALTED' } : item,
      ),
    );
    setErrorMessage(t.outputHaltedHint);
    appendLog('CRITICAL', 'E_STOP | state=HALTED');
  };

  const handleResetFromHalt = () => {
    resetResultsOnly(input);
    appendLog('WARN', 'E_STOP_RESET | state=READY');
  };

  const handleClearAuditLogs = () => {
    setAuditLogs([]);
    try {
      localStorage.removeItem(AUDIT_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const handleProposalDecision = (
    proposalId: string,
    decision: 'APPROVED' | 'REJECTED',
  ) => {
    if (systemState === 'HALTED') return;

    const targetItem = r2Proposals.find((p) => p.id === proposalId);
    if (!targetItem || targetItem.status !== 'PENDING') return;

    const decidedAt = nowTime();

    if (decision === 'APPROVED') {
      const patchRes = applyPatchToCode(workingOutput, targetItem);
      setWorkingOutput(patchRes.updatedCode);
      setAppliedPatchCount((c) => c + 1);
      setChangedLinesCount((l) => l + patchRes.changedLines);
      setIoNotice(
        t.patchAppliedNotice(
          targetItem.id,
          patchRes.appliedMode,
          patchRes.changedLines,
        ),
      );
      appendLog(
        'WARN',
        `R2_APPROVE | id=${proposalId} | mode=${patchRes.appliedMode} | lines=${patchRes.changedLines}`,
      );
    } else {
      appendLog('INFO', `R2_REJECT | id=${proposalId}`);
    }

    setR2Proposals((prev) => {
      const next = prev.map((item) =>
        item.id === proposalId ? { ...item, status: decision, decidedAt } : item,
      );
      const stillPending = next.some((item) => item.status === 'PENDING');
      if (!stillPending) {
        setSystemState('READY');
        setStagePhase('IDLE');
        setJinyanBubble(t.bubbleR2Complete);
        setXingluoBubble(t.bubbleOutputReady);
      }
      return next;
    });
  };

  const handleSaveToDisk = async () => {
    const hasPendingR2 = r2Proposals.some((p) => p.status === 'PENDING');
    if (workMode !== 'REVIEW' || systemState === 'HALTED' || !fileHandle || hasPendingR2) return;

    try {
      await saveContentToFileHandle(fileHandle, workingOutput);
      const okMsg = t.savedToDiskOk(loadedFileName);
      setIoNotice(okMsg);
      appendLog('WARN', `SAVE_DISK | file=${loadedFileName} | chars=${workingOutput.length}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(
        locale === 'zh' ? `写回本地文件失败：${msg}` : `Failed to save to disk: ${msg}`,
      );
      appendLog('CRITICAL', `SAVE_DISK_ERR | len=${msg.length}`);
    }
  };

  const handleDownloadPatched = () => {
    if (systemState === 'HALTED' || !workingOutput) return;
    const outName = buildOutputFileName(loadedFileName, 'patched');
    downloadTextFile(outName, workingOutput);
    setIoNotice(
      locale === 'zh' ? `⬇ 已导出成品代码：${outName}` : `⬇ Downloaded patched file: ${outName}`,
    );
    appendLog('INFO', `EXPORT_PATCHED | file=${outName}`);
  };

  const handleDownloadSanitized = () => {
    if (systemState === 'HALTED' || !sanitizeResult) return;
    const outName = buildOutputFileName(loadedFileName, 'sanitized');
    downloadTextFile(outName, sanitizeResult.sanitizedText);
    setIoNotice(
      locale === 'zh' ? `🛡 已导出脱敏版代码：${outName}` : `🛡 Downloaded sanitized file: ${outName}`,
    );
    appendLog('INFO', `EXPORT_SANITIZED | file=${outName}`);
  };

  const handleExportAuditJson = () => {
    if (systemState === 'HALTED' || auditLogs.length === 0) return;
    const outName = buildOutputFileName(loadedFileName, 'audit');
    const payload = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        fileName: loadedFileName,
        sourceKind: inputSourceKind,
        telemetry,
        appliedPatchCount,
        changedLinesCount,
        auditLogs,
      },
      null,
      2,
    );
    downloadTextFile(outName, payload, 'application/json;charset=utf-8');
    setIoNotice(
      locale === 'zh' ? `📋 已导出审计报告：${outName}` : `📋 Exported audit report: ${outName}`,
    );
    appendLog('INFO', `EXPORT_AUDIT | file=${outName}`);
  };

  const handleCopyModeOutput = async () => {
    if (systemState === 'HALTED' || !modeOutput?.reviewText) return;
    try {
      await navigator.clipboard.writeText(modeOutput.reviewText);
      setIoNotice(t.copiedNotice);
      appendLog('INFO', `COPY | mode=${modeOutput.mode} | chars=${modeOutput.reviewText.length}`);
    } catch {
      setErrorMessage('Clipboard copy failed');
    }
  };

  const handleDownloadModeOutput = () => {
    if (systemState === 'HALTED' || !modeOutput?.reviewText) return;
    const outName = buildOutputFileName(loadedFileName, 'patched').replace(
      '.patched.',
      `.${modeOutput.mode.toLowerCase()}.`,
    );
    downloadTextFile(outName, modeOutput.reviewText);
    setIoNotice(`⬇ ${outName}`);
    appendLog('INFO', `EXPORT | mode=${modeOutput.mode} | chars=${modeOutput.reviewText.length}`);
  };

  const executeModePipeline = async (mode: Exclude<WorkMode, 'REVIEW'>) => {
    if (systemState === 'HALTED' || systemState === 'RUNNING') return;
    const trimmed = input.trim();
    if (!trimmed) return;
    if (mode === 'INSTRUCT' && !customInstruction.trim()) return;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setSystemState('RUNNING');
    setStagePhase('JINYAN_WORKING');
    setJinyanBubble(t.stageJinyanWorking);
    setXingluoBubble(t.stageXingluoWaiting);
    setErrorMessage(null);
    setIoNotice(null);
    setSanitizeResult(null);
    setR0Answer(null);
    setCloudReview(null);
    setModeOutput(null);
    setReworkContext(null);
    setReworkFeedback('');
    setReworkCount(0);
    setR2Proposals([]);

    try {
      const guard = await runJinyanLocalGuard(trimmed, controller.signal, locale);
      const instrSanitized =
        mode === 'INSTRUCT'
          ? runLocalDeterministicSanitize(customInstruction.trim())
          : null;

      const totalRedactions =
        guard.redactions.reduce((acc, r) => acc + r.count, 0) +
        (instrSanitized
          ? instrSanitized.redactions.reduce((acc, r) => acc + r.count, 0)
          : 0);

      setSanitizeResult(guard);
      setTelemetry({
        step: 'STEP1_LOCAL_GUARD',
        actor: 'Jinyan (On-Device)',
        inferenceSource: guard.inferenceSource,
        riskLevel: guard.riskLevel,
        redactionCount: totalRedactions,
        latencyMs: guard.latencyMs,
        dataLeftDevice: false,
        modelLabel: guard.modelLabel,
      });

      appendLog(
        'INFO',
        `STEP1 | mode=${mode} | risk=${guard.riskLevel} | redacted=${totalRedactions} | chars=${guard.sanitizedText.length}`,
      );

      setStagePhase('XINGLUO_WORKING');
      setJinyanBubble(t.stageJinyanDone);
      setXingluoBubble(t.stageXingluoWorking);

      const res = await runXingluoModeTask(
        mode,
        guard.sanitizedText,
        guard.riskLevel,
        controller.signal,
        locale,
        instrSanitized?.sanitizedText,
      );

      setModeOutput({
        mode,
        sentPayload: guard.sanitizedText,
        reviewText: res.reviewText,
        latencyMs: res.latencyMs,
        modelLabel: res.modelLabel,
      });

      setReworkContext({
        mode,
        sanitizedText: guard.sanitizedText,
        riskLevel: guard.riskLevel,
        customInstruction: instrSanitized?.sanitizedText,
        output: res.reviewText,
      });
      setReworkCount(0);
      setReworkFeedback('');

      setTelemetry({
        step: 'STEP2_CLOUD_REVIEW',
        actor: 'Xingluo (Cloud)',
        inferenceSource: 'IN_CLOUD',
        riskLevel: guard.riskLevel,
        redactionCount: totalRedactions,
        latencyMs: res.latencyMs,
        dataLeftDevice: true,
        modelLabel: res.modelLabel,
      });

      setStagePhase('IDLE');
      setXingluoBubble(`${mode} · ${res.latencyMs}ms`);
      setSystemState('READY');
      appendLog(
        'INFO',
        `STEP2 | mode=${mode} | risk=${guard.riskLevel} | outChars=${res.reviewText.length} | ms=${res.latencyMs}`,
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
      appendLog('CRITICAL', `ERROR | mode=${mode} | len=${msg.length}`);
      setStagePhase('IDLE');
      setSystemState((prev) => (prev === 'HALTED' ? 'HALTED' : 'READY'));
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };

  const executePipeline = async (forceCloud: boolean) => {
    if (systemState === 'HALTED' || systemState === 'RUNNING') return;
    const trimmed = input.trim();
    if (!trimmed) return;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setSystemState('RUNNING');
    setStagePhase('JINYAN_WORKING');
    setJinyanBubble(t.stageJinyanWorking);
    setXingluoBubble(t.stageXingluoWaiting);
    setErrorMessage(null);
    setIoNotice(null);
    setSanitizeResult(null);
    setR0Answer(null);
    setCloudReview(null);
    setReworkContext(null);
    setReworkFeedback('');
    setReworkCount(0);
    setR2Proposals([]);
    setWorkingOutput(input);
    setAppliedPatchCount(0);
    setChangedLinesCount(0);

    try {
      appendLog(
        'INFO',
        `STEP1_START | mode=REVIEW | forceCloud=${forceCloud} | chars=${trimmed.length}`,
      );

      const guard = await runJinyanLocalGuard(trimmed, controller.signal, locale);
      const totalRedactions = guard.redactions.reduce(
        (acc, r) => acc + r.count,
        0,
      );

      setSanitizeResult(guard);
      setTelemetry({
        step: 'STEP1_LOCAL_GUARD',
        actor: 'Jinyan (On-Device)',
        inferenceSource: guard.inferenceSource,
        riskLevel: guard.riskLevel,
        redactionCount: totalRedactions,
        latencyMs: guard.latencyMs,
        dataLeftDevice: false,
        modelLabel: guard.modelLabel,
      });

      appendLog(
        'INFO',
        `STEP1_DONE | risk=${guard.riskLevel} | redacted=${totalRedactions} | source=${guard.inferenceSource} | ms=${guard.latencyMs}`,
      );

      if (guard.riskLevel === 'R0' && !forceCloud) {
        setJinyanBubble(t.stageJinyanLink);
        const qa = await runJinyanOnDeviceQA(trimmed, {
          strictOnDevice: strictOnDeviceForR0,
          signal: controller.signal,
          locale,
        });

        setR0Answer(qa.text);
        setTelemetry({
          step: 'R0_ON_DEVICE_QA',
          actor:
            qa.inferenceSource === 'ON_DEVICE'
              ? 'Jinyan (On-Device)'
              : 'Xingluo (Cloud Fallback)',
          inferenceSource: qa.inferenceSource,
          riskLevel: 'R0',
          redactionCount: totalRedactions,
          latencyMs: qa.latencyMs,
          dataLeftDevice: qa.inferenceSource === 'IN_CLOUD',
          modelLabel: qa.modelLabel,
        });

        setStagePhase('IDLE');
        setJinyanBubble(t.bubbleR0Done(qa.inferenceSource, qa.latencyMs));
        setXingluoBubble(t.bubbleNoCloud);
        appendLog(
          'INFO',
          `R0_DONE | source=${qa.inferenceSource} | ms=${qa.latencyMs}`,
        );
        setSystemState('READY');
        return;
      }

      setStagePhase('XINGLUO_WORKING');
      setJinyanBubble(t.bubbleRedactedHandoff(totalRedactions));
      setXingluoBubble(t.stageXingluoWorking);

      appendLog(
        'WARN',
        `STEP2_START | mode=REVIEW | risk=${guard.riskLevel} | forceCloud=${forceCloud} | chars=${guard.sanitizedText.length}`,
      );

      try {
        const review = await runXingluoCloudReview(
          guard.sanitizedText,
          guard.riskLevel,
          controller.signal,
          locale,
        );

        setCloudReview(review);
        setTelemetry({
          step: 'STEP2_CLOUD_REVIEW',
          actor: 'Xingluo (Cloud)',
          inferenceSource: review.inferenceSource,
          riskLevel: guard.riskLevel,
          redactionCount: totalRedactions,
          latencyMs: review.latencyMs,
          dataLeftDevice: true,
          modelLabel: review.modelLabel,
        });

        appendLog(
          'INFO',
          `STEP2_DONE | source=${review.inferenceSource} | ms=${review.latencyMs} | outChars=${review.reviewText.length}`,
        );

        if (guard.riskLevel === 'R2' && review.proposals.length > 0) {
          setR2Proposals(review.proposals);
          setSystemState('AWAITING_R2_APPROVAL');
          setStagePhase('R2_LOCKED');
          setXingluoBubble(t.bubbleR2Proposals(review.proposals.length));
          appendLog(
            'CRITICAL',
            `R2_GATE | proposals=${review.proposals.length}`,
          );
        } else {
          setReworkContext({
            mode: 'REVIEW',
            sanitizedText: guard.sanitizedText,
            riskLevel: guard.riskLevel,
            output: review.reviewText,
          });
          setReworkCount(0);
          setReworkFeedback('');
          setStagePhase('IDLE');
          setXingluoBubble(t.bubbleCloudDone(review.latencyMs));
          setSystemState('READY');
        }
      } catch (cloudErr) {
        if (cloudErr instanceof DOMException && cloudErr.name === 'AbortError') {
          throw cloudErr;
        }
        const msg =
          cloudErr instanceof Error ? cloudErr.message : String(cloudErr);
        setErrorMessage(msg);
        appendLog('CRITICAL', `STEP2_ERR | len=${msg.length}`);

        if (guard.riskLevel === 'R2') {
          const localProposals = buildFallbackR2Proposals(
            guard.sanitizedText,
            locale,
          );
          setR2Proposals(localProposals);
          setSystemState('AWAITING_R2_APPROVAL');
          setStagePhase('R2_LOCKED');
          setXingluoBubble(t.bubbleFailClosed);
          appendLog(
            'CRITICAL',
            `R2_FAIL_CLOSED | proposals=${localProposals.length}`,
          );
        } else {
          setStagePhase('IDLE');
          setXingluoBubble(t.bubbleCloudOffline);
          setSystemState((prev) => (prev === 'HALTED' ? 'HALTED' : 'READY'));
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
      appendLog('CRITICAL', `PIPELINE_ERR | len=${msg.length}`);
      setStagePhase('IDLE');
      setSystemState((prev) => (prev === 'HALTED' ? 'HALTED' : 'READY'));
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };

  const isSystemHalted = () => systemStateRef.current === 'HALTED';

  const handleRework = async () => {
    const ctx = reworkContext;
    const rawFeedback = reworkFeedback.trim();
    if (!ctx || !rawFeedback) return;
    if (!canRework(systemState, ctx.mode, ctx.riskLevel, Boolean(ctx.output))) {
      return;
    }

    const sanitizedFb = runLocalDeterministicSanitize(rawFeedback);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    systemStateRef.current = 'RUNNING';
    setSystemState('RUNNING');
    setIsReworking(true);
    setStagePhase('XINGLUO_WORKING');
    setXingluoBubble(t.reworkingBtn);
    setErrorMessage(null);

    try {
      const res = await runXingluoRework(
        ctx.sanitizedText,
        ctx.output,
        sanitizedFb.sanitizedText,
        controller.signal,
        locale,
        ctx.customInstruction,
      );

      // Discard response if aborted or halted while awaiting cloud reply.
      if (controller.signal.aborted || isSystemHalted()) {
        return;
      }

      if (ctx.mode === 'REVIEW') {
        setCloudReview((prev) =>
          prev
            ? {
                ...prev,
                reviewText: res.reviewText,
                latencyMs: res.latencyMs,
                modelLabel: res.modelLabel,
              }
            : prev,
        );
      } else {
        setModeOutput((prev) =>
          prev
            ? {
                ...prev,
                reviewText: res.reviewText,
                latencyMs: res.latencyMs,
                modelLabel: res.modelLabel,
              }
            : prev,
        );
      }

      const nextCount = reworkCount + 1;
      setReworkContext({ ...ctx, output: res.reviewText });
      setReworkCount(nextCount);
      setReworkFeedback('');
      setTelemetry((prev) => ({
        ...prev,
        inferenceSource: 'IN_CLOUD',
        latencyMs: res.latencyMs,
        dataLeftDevice: true,
        modelLabel: res.modelLabel,
      }));
      setStagePhase('IDLE');
      setXingluoBubble(`REWORK #${nextCount} · ${res.latencyMs}ms`);
      systemStateRef.current = 'READY';
      setSystemState('READY');
      appendLog(
        'INFO',
        `REWORK #${nextCount} | mode=${ctx.mode} | risk=${ctx.riskLevel} | feedbackChars=${sanitizedFb.sanitizedText.length} | outChars=${res.reviewText.length}`,
      );
    } catch (err) {
      if (controller.signal.aborted || isSystemHalted()) {
        return;
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
      appendLog('CRITICAL', `REWORK_ERR | mode=${ctx.mode} | len=${msg.length}`);
      setStagePhase('IDLE');
      systemStateRef.current = 'READY';
      setSystemState('READY');
    } finally {
      setIsReworking(false);
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };

  const totalRedactionsInCard =
    sanitizeResult?.redactions.reduce((sum, item) => sum + item.count, 0) ?? 0;
  const latestLog = auditLogs[0];
  const isHalted = systemState === 'HALTED';
  const isModeSwitchDisabled = systemState !== 'READY';
  const hasPendingR2 = r2Proposals.some((p) => p.status === 'PENDING');
  const canSaveToDisk =
    workMode === 'REVIEW' &&
    Boolean(fileHandle) &&
    !isHalted &&
    !hasPendingR2 &&
    Boolean(workingOutput);

  const hasCloudTextOutput =
    workMode === 'REVIEW'
      ? Boolean(cloudReview?.reviewText)
      : Boolean(modeOutput?.reviewText);
  const showReworkPanel =
    Boolean(reworkContext) &&
    hasCloudTextOutput &&
    !(reworkContext?.mode === 'REVIEW' && reworkContext.riskLevel === 'R2');
  const reworkEnabled =
    Boolean(reworkContext) &&
    canRework(
      systemState,
      reworkContext?.mode ?? workMode,
      reworkContext?.riskLevel ?? null,
      hasCloudTextOutput,
    ) &&
    Boolean(reworkFeedback.trim());

  const sourceKindLabel =
    inputSourceKind === 'LOCAL_FS'
      ? t.sourceLocalFs
      : inputSourceKind === 'LOCAL_UPLOAD'
        ? t.sourceLocalUpload
        : inputSourceKind === 'GITHUB'
          ? t.sourceGithub
          : t.sourcePreset;

  return (
    <div className="app-shell">
      <IntroSplash
        key={introKey}
        visible={showIntro}
        skipLabel={t.skipIntroBtn}
        onFinish={() => setShowIntro(false)}
      />

      <header className="top-header">
        <div className="brand-block">
          <h1>PROMISE Hybrid Lite</h1>
          <span className="eyebrow-pill">{t.subtitleBadge}</span>
        </div>
        <div className="header-controls">
          <button
            type="button"
            className="btn-replay-intro"
            onClick={() => {
              setIntroKey((k) => k + 1);
              setShowIntro(true);
            }}
            data-testid="replay-intro-btn"
          >
            {t.replayIntroBtn}
          </button>

          <div
            className="lang-segmented"
            role="group"
            aria-label="Language Selector"
            data-testid="lang-selector"
          >
            {(
              [
                ['en', t.langEn],
                ['zh', t.langZh],
                ['auto', t.langAuto],
              ] as const
            ).map(([prefKey, label]) => (
              <button
                key={prefKey}
                type="button"
                className={`lang-seg-btn ${
                  langPref === prefKey ? 'lang-seg-active' : ''
                }`}
                aria-pressed={langPref === prefKey}
                onClick={() => handleChangeLangPref(prefKey)}
                data-testid={`lang-btn-${prefKey}`}
              >
                {label}
              </button>
            ))}
          </div>

          <EmergencyStopButton
            systemState={systemState}
            t={t}
            onEmergencyStop={handleEmergencyStop}
            onResetFromHalt={handleResetFromHalt}
          />
        </div>
      </header>

      <TelemetryBar
        telemetry={telemetry}
        onDeviceStatus={onDeviceStatus}
        systemState={systemState}
        isOnline={isOnline}
        t={t}
        onRefreshDeviceStatus={() => void refreshDeviceStatus()}
      />

      <AgentStage
        phase={stagePhase}
        t={t}
        jinyanStatusText={jinyanBubble}
        xingluoStatusText={xingluoBubble}
      />

      {!firebaseReady && (
        <div className="config-banner" role="status">
          <strong>{t.configBannerPrefix}</strong> {t.configBannerBody}
        </div>
      )}

      {errorMessage && (
        <div className="error-banner" role="alert">
          {errorMessage}
        </div>
      )}

      <main className="workbench">
        <section className="panel input-panel">
          <div className="mode-tabs" role="tablist" aria-label="Work Mode" data-testid="mode-tabs">
            {(
              [
                ['REVIEW', t.modeReview],
                ['PLAN', t.modePlan],
                ['POLISH', t.modePolish],
                ['INSTRUCT', t.modeInstruct],
              ] as const
            ).map(([modeKey, label]) => (
              <button
                key={modeKey}
                type="button"
                role="tab"
                aria-selected={workMode === modeKey}
                disabled={isModeSwitchDisabled}
                className={`mode-tab ${workMode === modeKey ? 'mode-tab-active' : ''}`}
                onClick={() => handleSelectWorkMode(modeKey)}
                data-testid={`mode-tab-${modeKey.toLowerCase()}`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="panel-header">
            <h2>{t.inputSectionTitle}</h2>
            <label className="toggle-label">
              <input
                type="checkbox"
                checked={strictOnDeviceForR0}
                disabled={isHalted || systemState === 'RUNNING'}
                onChange={(e) => {
                  setStrictOnDeviceForR0(e.target.checked);
                  appendLog(
                    'INFO',
                    `R0_POLICY | mode=${e.target.checked ? 'ONLY_ON_DEVICE' : 'PREFER_ON_DEVICE'}`,
                  );
                }}
                data-testid="strict-local-toggle"
              />
              {t.strictLocalToggle}
            </label>
          </div>

          <div className="io-toolbar">
            <div className="io-toolbar-top">
              <button
                type="button"
                className="btn-io"
                disabled={isHalted || systemState === 'RUNNING'}
                onClick={() => void handleOpenLocalFile()}
                data-testid="open-file-btn"
              >
                {t.openFileBtn}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                className="sr-only"
                onChange={(e) => void handleFallbackFileChange(e)}
                data-testid="fallback-file-input"
              />
              <button
                type="button"
                className="btn-io btn-dice"
                disabled={isHalted || systemState === 'RUNNING'}
                onClick={handleRandomDice}
                data-testid="random-dice-btn"
              >
                {t.randomDiceBtn}
              </button>
              <span className="loaded-file-badge" data-testid="loaded-file-badge">
                {t.loadedFileLabel}: <strong>{loadedFileName}</strong> (
                {sourceKindLabel})
              </span>
            </div>

            <div className="github-fetch-row">
              <input
                type="url"
                className="github-url-input"
                value={githubUrl}
                disabled={isHalted || systemState === 'RUNNING' || isFetchingGithub}
                onChange={(e) => setGithubUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleFetchGithub();
                }}
                placeholder={t.githubPlaceholder}
                data-testid="github-url-input"
              />
              <button
                type="button"
                className="btn-io btn-github"
                disabled={
                  isHalted ||
                  systemState === 'RUNNING' ||
                  isFetchingGithub ||
                  !githubUrl.trim()
                }
                onClick={() => void handleFetchGithub()}
                data-testid="fetch-github-btn"
              >
                {isFetchingGithub ? t.fetchingGithubBtn : t.fetchGithubBtn}
              </button>
            </div>
          </div>

          <div className="preset-row">
            {demoCases.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className={`preset-btn ${
                  activeCaseId === preset.id ? 'preset-btn-active' : ''
                }`}
                disabled={isHalted || systemState === 'RUNNING'}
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
            disabled={isHalted || systemState === 'RUNNING'}
            onChange={(e) => {
              setInput(e.target.value);
              setWorkingOutput(e.target.value);
            }}
            placeholder={t.codePlaceholder}
            data-testid="code-input"
          />

          {workMode === 'INSTRUCT' && (
            <div className="custom-instruction-box" data-testid="custom-instruction-box">
              <label className="custom-instruction-label" htmlFor="custom-instruction-input">
                {t.customInstructionLabel}
              </label>
              <textarea
                id="custom-instruction-input"
                className="custom-instruction-input"
                rows={2}
                value={customInstruction}
                disabled={isHalted || systemState === 'RUNNING'}
                onChange={(e) => setCustomInstruction(e.target.value)}
                placeholder={t.customInstructionPlaceholder}
                data-testid="custom-instruction-input"
              />
            </div>
          )}

          <div className="action-row">
            {workMode === 'REVIEW' ? (
              <>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={isHalted || systemState === 'RUNNING' || !input.trim()}
                  onClick={() => void executePipeline(false)}
                  data-testid="run-pipeline-btn"
                >
                  {systemState === 'RUNNING'
                    ? t.runningBtn
                    : isHalted
                      ? t.haltedRunBtn
                      : t.runBtn}
                </button>

                <button
                  type="button"
                  className="btn-force-cloud"
                  disabled={isHalted || systemState === 'RUNNING' || !input.trim()}
                  onClick={() => void executePipeline(true)}
                  data-testid="force-cloud-btn"
                >
                  {t.forceCloudBtn}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn-primary"
                style={{ gridColumn: '1 / -1' }}
                disabled={
                  isHalted ||
                  systemState === 'RUNNING' ||
                  !input.trim() ||
                  (workMode === 'INSTRUCT' && !customInstruction.trim())
                }
                onClick={() => void executeModePipeline(workMode)}
                data-testid="run-mode-btn"
              >
                {systemState === 'RUNNING'
                  ? t.runningBtn
                  : isHalted
                    ? t.haltedRunBtn
                    : t.runModeBtn(workMode)}
              </button>
            )}
          </div>
        </section>

        <section className="panel output-panel">
          <div className="stage-card stage-jinyan">
            <div className="stage-header">
              <h3>{t.step1Title}</h3>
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
              <p className="muted">{t.step1Empty}</p>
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
                      {t.redactionDiffTitle(totalRedactionsInCard)}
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
                    <strong>{t.jinyanSummaryLabel}</strong>{' '}
                    {sanitizeResult.onDeviceAnalysis}
                  </p>
                )}

                {r0Answer && (
                  <div className="answer-box answer-on-device">
                    <strong>{t.r0ReplyLabel}</strong>
                    <p>{r0Answer}</p>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="stage-card stage-xingluo">
            <div className="stage-header">
              <h3>{t.step2Title}</h3>
              {workMode === 'REVIEW' && cloudReview && (
                <span className="badge badge-in-cloud">
                  {cloudReview.inferenceSource} · {cloudReview.latencyMs} ms
                </span>
              )}
              {workMode !== 'REVIEW' && modeOutput && (
                <span className="badge badge-in-cloud">
                  IN_CLOUD · {modeOutput.mode} · {modeOutput.latencyMs} ms
                </span>
              )}
            </div>

            {workMode === 'REVIEW' ? (
              !cloudReview ? (
                <p className="muted">
                  {sanitizeResult?.riskLevel === 'R0'
                    ? t.step2EmptyR0
                    : t.step2EmptyDefault}
                </p>
              ) : (
                <>
                  <details className="payload-details">
                    <summary>{t.payloadSummary}</summary>
                    <pre className="payload-pre">{cloudReview.sentPayload}</pre>
                  </details>
                  <div className="answer-box answer-in-cloud">
                    <strong>
                      {t.xingluoReviewLabel}（{cloudReview.modelLabel}）：
                    </strong>
                    <pre className="review-pre">{cloudReview.reviewText}</pre>
                  </div>
                </>
              )
            ) : !modeOutput ? (
              <p className="muted">{t.step2EmptyDefault}</p>
            ) : (
              <>
                <div className="placeholder-notice" role="status">
                  {t.placeholderPreserveNotice}
                </div>
                <details className="payload-details">
                  <summary>{t.payloadSummary}</summary>
                  <pre className="payload-pre">{modeOutput.sentPayload}</pre>
                </details>
                <div className="answer-box answer-in-cloud">
                  <strong>
                    {modeOutput.mode}（{modeOutput.modelLabel}）：
                  </strong>
                  <pre className="review-pre" data-testid="mode-output-pre">
                    {modeOutput.reviewText}
                  </pre>
                </div>
              </>
            )}

            {showReworkPanel && (
              <div className="rework-panel" data-testid="rework-panel">
                <div className="rework-header">
                  <label htmlFor="rework-input">{t.reworkLabel}</label>
                  {reworkCount > 0 && (
                    <span className="badge badge-in-cloud" data-testid="rework-count-badge">
                      {t.reworkBadge(reworkCount)}
                    </span>
                  )}
                </div>
                <div className="rework-row">
                  <input
                    id="rework-input"
                    type="text"
                    className="rework-input"
                    value={reworkFeedback}
                    disabled={isHalted || systemState !== 'READY'}
                    onChange={(e) => setReworkFeedback(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && reworkEnabled) {
                        void handleRework();
                      }
                    }}
                    placeholder={t.reworkPlaceholder}
                    data-testid="rework-input"
                  />
                  <button
                    type="button"
                    className="btn-rework"
                    disabled={!reworkEnabled}
                    onClick={() => void handleRework()}
                    data-testid="rework-btn"
                  >
                    {isReworking ? t.reworkingBtn : t.reworkBtn}
                  </button>
                </div>
              </div>
            )}
          </div>

          {workMode === 'REVIEW' && (
            <R2ApprovalCard
              proposals={r2Proposals}
              systemState={systemState}
              t={t}
              onDecision={handleProposalDecision}
            />
          )}

          <section
            className="stage-card stage-output"
            data-testid="real-output-section"
          >
            {workMode === 'REVIEW' ? (
              <>
                <div className="stage-header">
                  <h3>{t.outputSectionTitle}</h3>
                  <span
                    className="badge badge-local-rule"
                    data-testid="patch-stats-badge"
                  >
                    {t.outputMeta(appliedPatchCount, changedLinesCount)}
                  </span>
                </div>

                {ioNotice && (
                  <div className="io-notice" role="status" data-testid="io-notice">
                    {ioNotice}
                  </div>
                )}

                {isHalted && (
                  <p className="output-halted-warning">{t.outputHaltedHint}</p>
                )}

                <pre
                  className="working-output-pre"
                  data-testid="working-output-preview"
                >
                  {workingOutput}
                </pre>

                <div className="output-action-bar" data-testid="real-output-bar">
                  <button
                    type="button"
                    className="btn-out btn-out-save"
                    disabled={!canSaveToDisk}
                    title={
                      isHalted
                        ? t.outputHaltedHint
                        : !fileHandle
                          ? t.saveDiskHintNoHandle
                          : hasPendingR2
                            ? t.saveDiskHintPendingR2
                            : loadedFileName
                    }
                    onClick={() => void handleSaveToDisk()}
                    data-testid="save-disk-btn"
                  >
                    {t.saveDiskBtn}
                  </button>

                  <button
                    type="button"
                    className="btn-out"
                    disabled={isHalted || !workingOutput}
                    onClick={handleDownloadPatched}
                    data-testid="download-patched-btn"
                  >
                    {t.downloadPatchedBtn}
                  </button>

                  <button
                    type="button"
                    className="btn-out"
                    disabled={isHalted || !sanitizeResult}
                    onClick={handleDownloadSanitized}
                    data-testid="download-sanitized-btn"
                  >
                    {t.downloadSanitizedBtn}
                  </button>

                  <button
                    type="button"
                    className="btn-out"
                    disabled={isHalted || auditLogs.length === 0}
                    onClick={handleExportAuditJson}
                    data-testid="export-audit-btn"
                  >
                    {t.exportAuditBtn}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="stage-header">
                  <h3>{t.outputSectionTitle}</h3>
                  <span className="badge badge-local-rule">{workMode}</span>
                </div>

                <div className="placeholder-notice" role="status">
                  {t.placeholderPreserveNotice}
                </div>

                {ioNotice && (
                  <div className="io-notice" role="status" data-testid="io-notice">
                    {ioNotice}
                  </div>
                )}

                {isHalted && (
                  <p className="output-halted-warning">{t.outputHaltedHint}</p>
                )}

                <div className="output-action-bar" data-testid="mode-output-bar">
                  <button
                    type="button"
                    className="btn-out"
                    disabled={isHalted || !modeOutput?.reviewText}
                    onClick={() => void handleCopyModeOutput()}
                    data-testid="copy-mode-output-btn"
                  >
                    {t.copyResultBtn}
                  </button>

                  <button
                    type="button"
                    className="btn-out"
                    disabled={isHalted || !modeOutput?.reviewText}
                    onClick={handleDownloadModeOutput}
                    data-testid="download-mode-output-btn"
                  >
                    {t.exportModeResultBtn}
                  </button>

                  <button
                    type="button"
                    className="btn-out"
                    disabled={isHalted || !sanitizeResult}
                    onClick={handleDownloadSanitized}
                    data-testid="download-sanitized-btn"
                  >
                    {t.downloadSanitizedBtn}
                  </button>

                  <button
                    type="button"
                    className="btn-out"
                    disabled={isHalted || auditLogs.length === 0}
                    onClick={handleExportAuditJson}
                    data-testid="export-audit-btn"
                  >
                    {t.exportAuditBtn}
                  </button>
                </div>
              </>
            )}
          </section>
        </section>
      </main>

      <footer className="audit-bar" data-testid="audit-bar">
        <div className="audit-bar-summary">
          <div className="audit-summary-text">
            <span className="audit-badge">{t.auditBadge(auditLogs.length)}</span>
            <span className="audit-latest" data-testid="audit-latest-text">
              {latestLog
                ? `[${latestLog.timestamp}] ${latestLog.message}`
                : t.auditEmptySummary}
            </span>
          </div>
          <div className="audit-bar-actions">
            <button
              type="button"
              className="btn-ghost"
              onClick={() => setAuditExpanded((prev) => !prev)}
              data-testid="toggle-audit-btn"
            >
              {auditExpanded ? t.collapseLogBtn : t.expandLogBtn}
            </button>
            <button
              type="button"
              className="btn-ghost btn-ghost-danger"
              disabled={auditLogs.length === 0}
              onClick={handleClearAuditLogs}
              data-testid="clear-audit-btn"
            >
              {t.clearLogBtn}
            </button>
          </div>
        </div>

        {auditExpanded && (
          <div className="audit-drawer" data-testid="audit-drawer">
            {auditLogs.length === 0 ? (
              <p className="muted">{t.auditEmptyDrawer}</p>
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
