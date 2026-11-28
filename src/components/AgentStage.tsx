import { useState } from 'react';
import type { I18nDict } from '../i18n';
import type { AgentStagePhase } from '../types';

interface AgentStageProps {
  phase: AgentStagePhase;
  t: I18nDict;
  jinyanStatusText?: string;
  xingluoStatusText?: string;
}

function JinyanStarSvg() {
  return (
    <svg className="agent-avatar-svg" viewBox="0 0 64 64" aria-hidden="true">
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
    <svg className="agent-avatar-svg" viewBox="0 0 64 64" aria-hidden="true">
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

function getPhaseCopy(phase: AgentStagePhase, t: I18nDict) {
  switch (phase) {
    case 'JINYAN_WORKING':
      return {
        jinyan: t.stageJinyanWorking,
        xingluo: t.stageXingluoWaiting,
        linkLabel: t.stageJinyanLink,
      };
    case 'XINGLUO_WORKING':
      return {
        jinyan: t.stageJinyanDone,
        xingluo: t.stageXingluoWorking,
        linkLabel: t.stageXingluoLink,
      };
    case 'R2_LOCKED':
      return {
        jinyan: t.stageR2Jinyan,
        xingluo: t.stageR2Xingluo,
        linkLabel: t.stageR2Link,
      };
    case 'HALTED':
      return {
        jinyan: t.stageHaltedJinyan,
        xingluo: t.stageHaltedXingluo,
        linkLabel: t.stageHaltedLink,
      };
    default:
      return {
        jinyan: t.stageIdleJinyan,
        xingluo: t.stageIdleXingluo,
        linkLabel: t.stageIdleLink,
      };
  }
}

export function AgentStage({
  phase,
  t,
  jinyanStatusText,
  xingluoStatusText,
}: AgentStageProps) {
  const [jinyanImgFailed, setJinyanImgFailed] = useState(false);
  const [xingluoImgFailed, setXingluoImgFailed] = useState(false);

  const jinyanUrl =
    typeof __JINYAN_AVATAR_URL__ !== 'undefined' ? __JINYAN_AVATAR_URL__ : '';
  const xingluoUrl =
    typeof __XINGLUO_AVATAR_URL__ !== 'undefined' ? __XINGLUO_AVATAR_URL__ : '';

  const showJinyanImg = Boolean(jinyanUrl) && !jinyanImgFailed;
  const showXingluoImg = Boolean(xingluoUrl) && !xingluoImgFailed;

  const copy = getPhaseCopy(phase, t);
  const jinyanActive = phase === 'JINYAN_WORKING' || phase === 'R2_LOCKED';
  const xingluoActive = phase === 'XINGLUO_WORKING' || phase === 'R2_LOCKED';

  return (
    <section
      className={`agent-stage stage-phase-${phase.toLowerCase()}`}
      aria-label="Dual-Agent Stage"
      data-testid="agent-stage"
      data-phase={phase}
    >
      <div
        className={`agent-card agent-jinyan ${jinyanActive ? 'agent-card-active' : ''}`}
      >
        <div className="agent-avatar-wrap agent-avatar-jinyan">
          {showJinyanImg ? (
            <img
              src={jinyanUrl}
              alt={t.jinyanName}
              className="agent-avatar-img"
              onError={() => setJinyanImgFailed(true)}
            />
          ) : (
            <JinyanStarSvg />
          )}
        </div>
        <div className="agent-meta">
          <div className="agent-title-row">
            <strong>{t.jinyanName}</strong>
            <span className="agent-role-tag tag-ice">{t.jinyanRole}</span>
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
            <span className="agent-role-tag tag-crimson">{t.xingluoRole}</span>
            <strong>{t.xingluoName}</strong>
          </div>
          <p className="agent-bubble">{xingluoStatusText || copy.xingluo}</p>
        </div>
        <div className="agent-avatar-wrap agent-avatar-xingluo">
          {showXingluoImg ? (
            <img
              src={xingluoUrl}
              alt={t.xingluoName}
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
