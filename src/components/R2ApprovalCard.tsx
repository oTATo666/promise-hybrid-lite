import type { R2ProposalItem, SystemState } from '../types';

interface R2ApprovalCardProps {
  proposals: R2ProposalItem[];
  systemState: SystemState;
  onDecision: (proposalId: string, decision: 'APPROVED' | 'REJECTED') => void;
}

export function R2ApprovalCard({
  proposals,
  systemState,
  onDecision,
}: R2ApprovalCardProps) {
  if (proposals.length === 0) return null;

  const isHalted = systemState === 'HALTED';
  const decidedCount = proposals.filter(
    (p) => p.status === 'APPROVED' || p.status === 'REJECTED',
  ).length;

  return (
    <section
      className={`r2-card ${isHalted ? 'r2-card-halted' : ''}`}
      aria-label="R2 高風險人工審批卡片"
      data-testid="r2-approval-card"
    >
      <div className="r2-card-header">
        <div>
          <span className="risk-badge risk-r2">R2 高風險人工審批閘門</span>
          <h3>必須逐項人工確認後才可放行</h3>
        </div>
        <span className="r2-counter">
          已審核 {decidedCount} / {proposals.length} 項
        </span>
      </div>

      <p className="r2-policy-note">
        安全原則：本卡片<strong>刻意不提供「全部批准」按鈕</strong>
        ，每項高風險改動必須獨立檢視 Diff 並由人工批准或拒絕；任何時候皆可點擊右上角「一鍵急停」立即鎖死流程。
      </p>

      <div className="r2-proposal-list">
        {proposals.map((item) => {
          const isPending = item.status === 'PENDING' && !isHalted;

          return (
            <article key={item.id} className="r2-proposal-item">
              <div className="r2-proposal-top">
                <div>
                  <span className={`severity-tag severity-${item.severity.toLowerCase()}`}>
                    {item.severity}
                  </span>
                  <strong>{item.title}</strong>
                  <code className="target-file">{item.targetFile}</code>
                </div>
                <span className={`proposal-status status-${item.status.toLowerCase()}`}>
                  {item.status}
                </span>
              </div>

              <p className="r2-reason">{item.riskReason}</p>

              <pre className="diff-block">
                <code className="diff-before">{item.diffBefore}</code>
                {'\n'}
                <code className="diff-after">{item.diffAfter}</code>
              </pre>

              <div className="r2-actions">
                <button
                  type="button"
                  className="btn-approve"
                  disabled={!isPending}
                  onClick={() => onDecision(item.id, 'APPROVED')}
                >
                  ✓ 批准此項
                </button>
                <button
                  type="button"
                  className="btn-reject"
                  disabled={!isPending}
                  onClick={() => onDecision(item.id, 'REJECTED')}
                >
                  ✕ 拒絕此項
                </button>
                {item.decidedAt && (
                  <span className="decided-time">決定時間：{item.decidedAt}</span>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
