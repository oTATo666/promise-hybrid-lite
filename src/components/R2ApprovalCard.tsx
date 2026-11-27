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
      aria-label="R2 高风险人工审批卡片"
      data-testid="r2-approval-card"
    >
      <div className="r2-card-header">
        <div className="r2-title-group">
          <span className="risk-badge risk-r2">R2 人工逐项审批闸门</span>
          <strong>无「全部批准」按钮 · 须逐项确认 Diff</strong>
        </div>
        <span className="r2-counter">
          已审核 {decidedCount} / {proposals.length}
        </span>
      </div>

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
                  data-testid={`approve-btn-${item.id}`}
                >
                  ✓ 批准此项
                </button>
                <button
                  type="button"
                  className="btn-reject"
                  disabled={!isPending}
                  onClick={() => onDecision(item.id, 'REJECTED')}
                  data-testid={`reject-btn-${item.id}`}
                >
                  ✕ 拒绝此项
                </button>
                {item.decidedAt && (
                  <span className="decided-time">决定时间：{item.decidedAt}</span>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
