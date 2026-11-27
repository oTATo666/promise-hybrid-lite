import type { I18nDict } from '../i18n';
import type { R2ProposalItem, SystemState } from '../types';

interface R2ApprovalCardProps {
  proposals: R2ProposalItem[];
  systemState: SystemState;
  t: I18nDict;
  onDecision: (proposalId: string, decision: 'APPROVED' | 'REJECTED') => void;
}

export function R2ApprovalCard({
  proposals,
  systemState,
  t,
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
      aria-label={t.r2GateBadge}
      data-testid="r2-approval-card"
    >
      <div className="r2-card-header">
        <div className="r2-title-group">
          <span className="risk-badge risk-r2">{t.r2GateBadge}</span>
          <strong>{t.r2NoApproveAll}</strong>
        </div>
        <span className="r2-counter">
          {t.r2Counter(decidedCount, proposals.length)}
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
                  {t.approveItemBtn}
                </button>
                <button
                  type="button"
                  className="btn-reject"
                  disabled={!isPending}
                  onClick={() => onDecision(item.id, 'REJECTED')}
                  data-testid={`reject-btn-${item.id}`}
                >
                  {t.rejectItemBtn}
                </button>
                {item.decidedAt && (
                  <span className="decided-time">
                    {t.decidedAtLabel} {item.decidedAt}
                  </span>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
