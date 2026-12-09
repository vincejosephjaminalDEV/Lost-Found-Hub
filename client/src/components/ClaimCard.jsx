import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import { fmtDateTime } from '../utils';
import { StatusBadge } from './ui';

// Shows one ownership claim. Only the authorised reviewer ever receives the evidence text from the API.
export default function ClaimCard({ claim, onDone, showItem = false, defaultOpen = false, canMessage = false }) {
  const { toast } = useApp();
  const nav = useNavigate();
  const [open, setOpen] = useState(defaultOpen);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = claim.status === 'Pending';

  const decide = async (decision) => {
    setBusy(true);
    try {
      await api.put(`/claims/${claim.id}/review`, { decision, review_note: note });
      toast(decision === 'approve' ? 'Claim approved. The claimant has been notified.' : 'Claim rejected. The claimant has been notified.');
      onDone && onDone();
    } catch (e) { toast(e.message, 'error'); }
    setBusy(false);
  };
  const message = async () => {
    try { const d = await api.post('/conversations', { item_id: claim.item_id, user_id: claim.claimant_id }); nav('/messages?c=' + d.id); }
    catch (e) { toast(e.message, 'error'); }
  };

  return (
    <div className="claim">
      <div className="claim-head">
        <div>
          <strong>{claim.claimant_name}</strong>{showItem && <> — {claim.item_name}</>}
          <div className="muted" style={{ fontSize: 13 }}>Submitted {fmtDateTime(claim.created_at)}</div>
        </div>
        <div className="row-actions">
          <StatusBadge status={claim.status} />
          <button className="btn btn-sm btn-outline" onClick={() => setOpen(!open)}>{open ? 'Hide' : pending ? 'Review' : 'View'}</button>
        </div>
      </div>
      {open && (
        <div className="claim-body">
          <b>Unique characteristic described by the claimant:</b>
          <div className="evidence">{claim.verification_description}</div>
          <p className="muted" style={{ fontSize: 12 }}>This is supporting evidence only, not guaranteed proof. Compare it with the real item before approving.</p>
          {pending ? (
            <>
              <div className="field"><label htmlFor={`n${claim.id}`}>Review note (optional)</label>
                <textarea id={`n${claim.id}`} style={{ minHeight: 70 }} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></div>
              <div className="actions" style={{ marginTop: 0 }}>
                <button className="btn btn-success" disabled={busy} onClick={() => decide('approve')}>Approve Claim</button>
                <button className="btn btn-danger" disabled={busy} onClick={() => decide('reject')}>Reject Claim</button>
                {canMessage && <button className="btn btn-outline" onClick={message}>Message Claimant</button>}
              </div>
            </>
          ) : (
            <>
              {claim.review_note && <p><b>Review note:</b> {claim.review_note}</p>}
              {claim.reviewed_at && <p className="muted" style={{ fontSize: 13 }}>Reviewed {fmtDateTime(claim.reviewed_at)}</p>}
              {canMessage && claim.status === 'Approved' && <button className="btn btn-outline" onClick={message}>Message Claimant</button>}
            </>
          )}
        </div>
      )}
    </div>
  );
}
