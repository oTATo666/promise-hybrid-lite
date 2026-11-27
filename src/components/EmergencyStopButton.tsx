import type { SystemState } from '../types';

interface EmergencyStopButtonProps {
  systemState: SystemState;
  onEmergencyStop: () => void;
  onResetFromHalt: () => void;
}

export function EmergencyStopButton({
  systemState,
  onEmergencyStop,
  onResetFromHalt,
}: EmergencyStopButtonProps) {
  const isHalted = systemState === 'HALTED';

  if (isHalted) {
    return (
      <div className="estop-halted-group">
        <span className="estop-halted-badge" role="alert">
          HALTED · 已急停锁定
        </span>
        <button
          type="button"
          className="btn-reset-halt"
          onClick={onResetFromHalt}
          data-testid="reset-halt-btn"
        >
          解除锁定并重置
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
      ⛔ 一键急停 (E-STOP)
    </button>
  );
}
