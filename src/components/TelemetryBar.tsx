import type { OnDeviceStatus, StepTelemetry, SystemState } from '../types';

interface TelemetryBarProps {
  telemetry: StepTelemetry;
  onDeviceStatus: OnDeviceStatus;
  systemState: SystemState;
  isOnline: boolean;
  onRefreshDeviceStatus: () => void;
}

const SOURCE_META: Record<
  StepTelemetry['inferenceSource'],
  { label: string; className: string }
> = {
  ON_DEVICE: {
    label: 'ON_DEVICE',
    className: 'badge badge-on-device',
  },
  IN_CLOUD: {
    label: 'IN_CLOUD',
    className: 'badge badge-in-cloud',
  },
  LOCAL_RULE_ONLY: {
    label: 'LOCAL_RULE',
    className: 'badge badge-local-rule',
  },
  IDLE: {
    label: 'IDLE',
    className: 'badge badge-idle',
  },
};

const NANO_STATUS_SHORT: Record<OnDeviceStatus, string> = {
  available: 'Nano Ready',
  downloading: 'Nano 下载中',
  downloadable: 'Nano 可下载',
  unavailable: 'Nano 未就绪',
  unknown: 'Nano 检测中',
};

export function TelemetryBar({
  telemetry,
  onDeviceStatus,
  systemState,
  isOnline,
  onRefreshDeviceStatus,
}: TelemetryBarProps) {
  const sourceMeta = SOURCE_META[telemetry.inferenceSource];

  return (
    <section className="telemetry-strip" aria-label="紧凑状态条">
      <div className="strip-cell">
        <span className="strip-k">路由</span>
        <span className={sourceMeta.className} data-testid="inference-source">
          {sourceMeta.label}
        </span>
      </div>

      <div className="strip-cell">
        <span className="strip-k">风险</span>
        <span
          className={`risk-badge ${
            telemetry.riskLevel
              ? `risk-${telemetry.riskLevel.toLowerCase()}`
              : 'badge-idle'
          }`}
          data-testid="risk-level"
        >
          {telemetry.riskLevel ?? '—'}
        </span>
      </div>

      <div className="strip-cell">
        <span className="strip-k">脱敏</span>
        <strong className="strip-v" data-testid="redaction-count">
          {telemetry.redactionCount} 处
        </strong>
      </div>

      <div className="strip-cell">
        <span className="strip-k">耗时</span>
        <strong className="strip-v" data-testid="inference-latency">
          {telemetry.latencyMs > 0 ? `${telemetry.latencyMs} ms` : '—'}
        </strong>
      </div>

      <div className="strip-cell">
        <span className="strip-k">网络</span>
        <span
          className={`net-pill ${isOnline ? 'net-online' : 'net-offline'}`}
          data-testid="network-status"
        >
          {isOnline ? '在线' : '离线模式'}
        </span>
      </div>

      <div className="strip-cell">
        <span
          className={`nano-dot ${
            onDeviceStatus === 'available' ? 'nano-ready' : 'nano-warn'
          }`}
        />
        <span className="strip-v-sm">{NANO_STATUS_SHORT[onDeviceStatus]}</span>
        <button
          type="button"
          className="btn-link"
          onClick={onRefreshDeviceStatus}
          data-testid="refresh-nano-btn"
        >
          重测
        </button>
      </div>

      <div className="strip-cell strip-cell-end">
        <span
          className={`state-pill state-${systemState.toLowerCase()}`}
          data-testid="system-state"
        >
          {systemState}
        </span>
      </div>
    </section>
  );
}
