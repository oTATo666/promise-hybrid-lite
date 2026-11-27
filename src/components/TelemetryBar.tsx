import type { OnDeviceStatus, StepTelemetry, SystemState } from '../types';

interface TelemetryBarProps {
  telemetry: StepTelemetry;
  onDeviceStatus: OnDeviceStatus;
  systemState: SystemState;
  onRefreshDeviceStatus: () => void;
}

const SOURCE_META: Record<
  StepTelemetry['inferenceSource'],
  { label: string; className: string }
> = {
  ON_DEVICE: {
    label: 'ON_DEVICE · 瑾妍端側',
    className: 'badge badge-on-device',
  },
  IN_CLOUD: {
    label: 'IN_CLOUD · 星落雲端',
    className: 'badge badge-in-cloud',
  },
  LOCAL_RULE_ONLY: {
    label: 'LOCAL_RULE_ONLY · 本機零聯網',
    className: 'badge badge-local-rule',
  },
  IDLE: {
    label: 'IDLE · 待命',
    className: 'badge badge-idle',
  },
};

const NANO_STATUS_LABEL: Record<OnDeviceStatus, string> = {
  available: 'Gemini Nano Ready',
  downloading: 'Gemini Nano 下載中',
  downloadable: 'Gemini Nano 可下載',
  unavailable: 'Gemini Nano 未就緒',
  unknown: '偵測中',
};

export function TelemetryBar({
  telemetry,
  onDeviceStatus,
  systemState,
  onRefreshDeviceStatus,
}: TelemetryBarProps) {
  const sourceMeta = SOURCE_META[telemetry.inferenceSource];

  return (
    <section className="telemetry-bar" aria-label="即時端雲遙測列">
      <div className="telemetry-item">
        <span className="telemetry-label">推理來源 (inferenceSource)</span>
        <span className={sourceMeta.className} data-testid="inference-source">
          {sourceMeta.label}
        </span>
      </div>

      <div className="telemetry-item">
        <span className="telemetry-label">耗時</span>
        <strong className="telemetry-value" data-testid="inference-latency">
          {telemetry.latencyMs > 0 ? `${telemetry.latencyMs} ms` : '—'}
        </strong>
      </div>

      <div className="telemetry-item">
        <span className="telemetry-label">資料邊界</span>
        <span
          className={
            telemetry.dataLeftDevice
              ? 'boundary-pill boundary-cloud'
              : 'boundary-pill boundary-local'
          }
        >
          {telemetry.dataLeftDevice ? '僅脫敏摘要上雲' : '資料未離機 (0 上傳)'}
        </span>
      </div>

      <div className="telemetry-item">
        <span className="telemetry-label">端側引擎</span>
        <div className="nano-status-row">
          <span
            className={`nano-dot ${
              onDeviceStatus === 'available' ? 'nano-ready' : 'nano-warn'
            }`}
          />
          <span className="telemetry-value-sm">
            {NANO_STATUS_LABEL[onDeviceStatus]}
          </span>
          <button
            type="button"
            className="btn-link"
            onClick={onRefreshDeviceStatus}
          >
            重測
          </button>
        </div>
      </div>

      <div className="telemetry-item">
        <span className="telemetry-label">系統狀態</span>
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
