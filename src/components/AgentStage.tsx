import { useState } from 'react';
import type { AgentStagePhase } from '../types';

interface AgentStageProps {
  phase: AgentStagePhase;
  jinyanStatusText?: string;
  xingluoStatusText?: string;
}

function JinyanStarSvg() {
  return (
    <svg
      className="agent-avatar-svg"
      viewBox="0 0 64 64"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="jyGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#bae6fd" />
          <stop offset="55%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#0c4a6e" />
        </radialGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill="#082036" stroke="#38bdf8" strokeWidth="2" />
      <path
        d="M32 9 L37.5 26.5 L55 32 L37.5 37.5 L32 55 L26.5 37.5 L9 32 L26.5 26.5 Z"
        fill="url(#jyGlow)"
      />
      <path
        d="M32 18 L35 29 L46 32 L35 35 L32 46 L29 35 L18 32 L29 29 Z"
        fill="#f0f9ff"
        opacity="0.9"
      />
    </svg>
  );
}

function XingluoStarSvg() {
  return (
    <svg
      className="agent-avatar-svg"
      viewBox="0 0 64 64"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="xlGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fecdd3" />
          <stop offset="55%" stopColor="#f43f5e" />
          <stop offset="100%" stopColor="#881337" />
        </radialGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill="#2a0a18" stroke="#f43f5e" strokeWidth="2" />
      <path
        d="M32 8 L38 24 L54 24 L41 34 L46 50 L32 40 L18 50 L23 34 L10 24 L26 24 Z"
        fill="url(#xlGlow)"
      />
      <circle cx="32" cy="31" r="5" fill="#fff1f2" />
    </svg>
  );
}

const PHASE_COPY: Record<
  AgentStagePhase,
  { jinyan: string; xingluo: string; linkLabel: string }
> = {
  IDLE: {
    jinyan: '端侧待命 · 本机零上传守卫',
    xingluo: '云端待命 · 仅接收脱敏审查',
    linkLabel: '混合路由就绪',
  },
  JINYAN_WORKING: {
    jinyan: '正在本机脱敏与风险分级…',
    xingluo: '等待端侧放行脱敏摘要',
    linkLabel: '端侧处理中 (0 上云)',
  },
  XINGLUO_WORKING: {
    jinyan: '已完成本地脱敏并放行',
    xingluo: '正在云端深度审查与生成 Diff…',
    linkLabel: '已脱敏内容 → 升云',
  },
  R2_LOCKED: {
    jinyan: '已锁定本地 R2 高危信号',
    xingluo: '已提交变更提案，等待人工确认',
    linkLabel: '🔒 R2 人工逐项审批中',
  },
  HALTED: {
    jinyan: '⛔ 已急停切断本地通道',
    xingluo: '⛔ 已急停中止云端请求',
    linkLabel: '⛔ E-STOP HALTED',
  },
};

export function AgentStage({
  phase,
  jinyanStatusText,
  xingluoStatusText,
}: AgentStageProps) {
  const [jinyanImgFailed, setJinyanImgFailed] = useState(false);
  const [xingluoImgFailed, setXingluoImgFailed] = useState(false);

  const showJinyanImg =
    typeof __HAS_JINYAN_IMG__ !== 'undefined' &&
    __HAS_JINYAN_IMG__ &&
    !jinyanImgFailed;
  const showXingluoImg =
    typeof __HAS_XINGLUO_IMG__ !== 'undefined' &&
    __HAS_XINGLUO_IMG__ &&
    !xingluoImgFailed;

  const copy = PHASE_COPY[phase];
  const jinyanActive = phase === 'JINYAN_WORKING' || phase === 'R2_LOCKED';
  const xingluoActive = phase === 'XINGLUO_WORKING' || phase === 'R2_LOCKED';

  return (
    <section
      className={`agent-stage stage-phase-${phase.toLowerCase()}`}
      aria-label="双角色工作台舞台"
      data-testid="agent-stage"
      data-phase={phase}
    >
      <div
        className={`agent-card agent-jinyan ${jinyanActive ? 'agent-card-active' : ''}`}
      >
        <div className="agent-avatar-wrap agent-avatar-jinyan">
          {showJinyanImg ? (
            <img
              src="/jinyan.png"
              alt="瑾妍 On-Device 形象"
              className="agent-avatar-img"
              onError={() => setJinyanImgFailed(true)}
            />
          ) : (
            <JinyanStarSvg />
          )}
        </div>
        <div className="agent-meta">
          <div className="agent-title-row">
            <strong>瑾妍</strong>
            <span className="agent-role-tag tag-ice">On-Device · 冰蓝守卫</span>
          </div>
          <p className="agent-bubble">{jinyanStatusText || copy.jinyan}</p>
        </div>
      </div>

      <div className="agent-connector" aria-live="polite">
        <div className={`connector-line connector-${phase.toLowerCase()}`}>
          <span className="connector-pulse" />
        </div>
        <span className="connector-label" data-testid="stage-phase-label">
          {copy.linkLabel}
        </span>
      </div>

      <div
        className={`agent-card agent-xingluo ${xingluoActive ? 'agent-card-active' : ''}`}
      >
        <div className="agent-meta agent-meta-right">
          <div className="agent-title-row agent-title-row-right">
            <span className="agent-role-tag tag-crimson">In-Cloud · 绯红审查</span>
            <strong>星落</strong>
          </div>
          <p className="agent-bubble">{xingluoStatusText || copy.xingluo}</p>
        </div>
        <div className="agent-avatar-wrap agent-avatar-xingluo">
          {showXingluoImg ? (
            <img
              src="/xingluo.png"
              alt="星落 In-Cloud 形象"
              className="agent-avatar-img"
              onError={() => setXingluoImgFailed(true)}
            />
          ) : (
            <XingluoStarSvg />
          )}
        </div>
      </div>
    </section>
  );
}
