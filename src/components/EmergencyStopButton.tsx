import type { I18nDict } from '../i18n';
import type { SystemState } from '../types';

interface EmergencyStopButtonProps {
  systemState: SystemState;
  t: I18nDict;
  onEmergencyStop: () => void;
  onResetFromHalt: () => void;
}

export function EmergencyStopButton({
  systemState,
  t,
  onEmergencyStop,
  onResetFromHalt,
}: EmergencyStopButtonProps) {
  const isHalted = systemState === 'HALTED';

  if (isHalted) {
    return (
      <div className="estop-halted-group">
        <span className="estop-halted-badge" role="alert">
          {t.haltedBadge}
        </span>
        <button
          type="button"
          className="btn-reset-halt"
          onClick={onResetFromHalt}
          data-testid="reset-halt-btn"
        >
          {t.resetHaltBtn}
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      className="btn-estop"
      onClick={onEmergencyStop}
      data-testid="emergency-stop-btn"
    >
      {t.estopBtn}
    </button>
  );
}
