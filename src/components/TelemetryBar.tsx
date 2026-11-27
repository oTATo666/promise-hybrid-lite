import type { I18nDict } from '../i18n';
import type { OnDeviceStatus, StepTelemetry, SystemState } from '../types';

interface TelemetryBarProps {
  telemetry: StepTelemetry;
  onDeviceStatus: OnDeviceStatus;
  systemState: SystemState;
  isOnline: boolean;
  t: I18nDict;
  onRefreshDeviceStatus: () => void;
}

const SOURCE_META: Record<
  StepTelemetry['inferenceSource'],
  { label: string; className: string }
> = {
  ON_DEVICE: { label: 'ON_DEVICE', className: 'badge badge-on-device' },
  IN_CLOUD: { label: 'IN_CLOUD', className: 'badge badge-in-cloud' },
  LOCAL_RULE_ONLY: { label: 'LOCAL_RULE', className: 'badge badge-local-rule' },
  IDLE: { label: 'IDLE', className: 'badge badge-idle' },
};

export function TelemetryBar({
  telemetry,
  onDeviceStatus,
  systemState,
  isOnline,
  t,
  onRefreshDeviceStatus,
}: TelemetryBarProps) {
  const sourceMeta = SOURCE_META[telemetry.inferenceSource];

  const nanoLabel =
    onDeviceStatus === 'available'
      ? t.nanoReady
      : onDeviceStatus === 'downloading'
        ? t.nanoDownloading
        : onDeviceStatus === 'downloadable'
          ? t.nanoDownloadable
          : onDeviceStatus === 'unavailable'
            ? t.nanoUnavailable
            : t.nanoUnknown;

  return (
    <section className="telemetry-strip" aria-label="Telemetry Bar">
      <div className="strip-cell">
        <span className="strip-k">{t.route}</span>
        <span className={sourceMeta.className} data-testid="inference-source">
          {sourceMeta.label}
        </span>
      </div>

      <div className="strip-cell">
        <span className="strip-k">{t.risk}</span>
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
        <span className="strip-k">{t.redacted}</span>
        <strong className="strip-v" data-testid="redaction-count">
          {telemetry.redactionCount}
          {t.redactedUnit ? ` ${t.redactedUnit}` : ''}
        </strong>
      </div>

      <div className="strip-cell">
        <span className="strip-k">{t.latency}</span>
        <strong className="strip-v" data-testid="inference-latency">
          {telemetry.latencyMs > 0 ? `${telemetry.latencyMs} ms` : '—'}
        </strong>
      </div>

      <div className="strip-cell">
        <span className="strip-k">{t.network}</span>
        <span
          className={`net-pill ${isOnline ? 'net-online' : 'net-offline'}`}
          data-testid="network-status"
        >
          {isOnline ? t.online : t.offline}
        </span>
      </div>

      <div className="strip-cell">
        <span
          className={`nano-dot ${
            onDeviceStatus === 'available' ? 'nano-ready' : 'nano-warn'
          }`}
        />
        <span className="strip-v-sm">{nanoLabel}</span>
        <button
          type="button"
          className="btn-link"
          onClick={onRefreshDeviceStatus}
          data-testid="refresh-nano-btn"
        >
          {t.retest}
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
