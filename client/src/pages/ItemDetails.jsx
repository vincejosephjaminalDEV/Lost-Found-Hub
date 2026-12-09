import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, MapPin, Calendar, Tag, User, ShieldCheck, MessageSquare, Pencil, Trash2 } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import { fmtDate } from '../utils';
import { ConfirmDialog, ItemImage, Loading, StatusBadge, TypeBadge } from '../components/ui';
import ClaimCard from '../components/ClaimCard';

export default function ItemDetails() {
  const { id } = useParams();
  const { user, toast } = useApp();
  const nav = useNavigate();
  const staff = user.role === 'office';
  const base = staff ? '/office/items/' : '/items/';
  const [item, setItem] = useState(null);
  const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [sel, setSel] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => api.get('/items/' + id).then((d) => { setItem(d); setSel(d.status); }).catch((e) => setErr(e.message));
  useEffect(() => { setItem(null); setErr(''); load(); }, [id]);

  if (err) return <><button className="back" onClick={() => nav(-1)}><ArrowLeft size={16} /> Back</button><div className="alert error">{err}</div></>;
  if (!item) return <Loading />;

  const contact = async () => {
    try { const d = await api.post('/conversations', { item_id: item.id }); nav('/messages?c=' + d.id); }
    catch (e) { toast(e.message, 'error'); }
  };
  const updateStatus = async () => {
    setBusy(true);
    try {
      const r = await api.put(`/items/${item.id}/status`, { status: sel });
      setItem((it) => ({ ...it, status: r.status, allowed_statuses: r.allowed_statuses || it.allowed_statuses }));
      toast(`Status updated to ${r.status}.`);
      await load();   // re-sync from the server (proves it was saved)
    }
    catch (e) { toast(e.message, 'error'); }
    setBusy(false);
  };
  const remove = async () => {
    setBusy(true);
    try { await api.del('/items/' + item.id); toast('Deleted.'); nav(staff ? '/office/listings' : '/my-reports', { replace: true }); }
    catch (e) { toast(e.message, 'error'); setConfirm(false); setBusy(false); }
  };

  const mc = item.my_claim;
  const hasActiveClaim = mc && ['Pending', 'Approved'].includes(mc.status);
  const canVerify = !staff && item.type === 'found' && !item.is_owner && ['Active', 'Pending Claim'].includes(item.status) && !hasActiveClaim;
  const canContact = !staff && !item.is_owner && item.source === 'community';
  // current status (even a system one like 'Pending Claim') + only what this user may actually choose
  const statusOptions = [...new Set([item.status, ...item.allowed_statuses])];

  return (
    <>
      <button className="back" onClick={() => nav(-1)}><ArrowLeft size={16} /> Back</button>
      <div className="details">
        <div><ItemImage src={item.image_path} alt={item.name} className="big" /></div>
        <div className="card card-pad">
          <div className="badges" style={{ marginBottom: 8 }}><TypeBadge item={item} /><StatusBadge status={item.status} /></div>
          <h1>{item.name}</h1>
          <p style={{ marginTop: 12 }}>{item.description}</p>
          <dl className="info-list" style={{ margin: '16px 0' }}>
            <div><b><Tag size={13} /> Category</b> {item.category}</div>
            <div><b><MapPin size={13} /> Location</b> {item.location}</div>
            <div><b><Calendar size={13} /> Date</b> {fmtDate(item.item_date)}</div>
            <div><b><User size={13} /> {item.type === 'lost' ? 'Reported by' : 'Found by'}</b> {item.is_owner ? 'You' : item.reporter_name}</div>
          </dl>

          {mc && !staff && (
            <div className={`alert ${mc.status === 'Approved' ? 'success' : mc.status === 'Rejected' ? 'error' : 'info'}`}>
              <strong>Your ownership claim: {mc.status}</strong>
              {mc.status === 'Pending' && <div>Waiting for the {item.source === 'office' ? 'Office Staff' : 'finder'} to review your verification.</div>}
              {mc.status === 'Approved' && <div>{item.source === 'office' ? 'Please bring your valid school ID to the Main Branch office.' : 'Message the finder to arrange the return.'}</div>}
              {mc.review_note && <div>Note: {mc.review_note}</div>}
            </div>
          )}

          <div className="actions">
            {canVerify && <Link className="btn" to={`/items/${item.id}/verify`}><ShieldCheck size={16} /> I'm the Owner / Verify Ownership</Link>}
            {canContact && <button className="btn btn-outline" onClick={contact}><MessageSquare size={16} /> Contact Reporter</button>}
            {item.can_manage && (staff || item.status !== 'Resolved') &&
              <Link className="btn btn-outline" to={`${base}${item.id}/edit`}><Pencil size={16} /> Edit</Link>}
            {item.can_manage && (staff || !['Pending Claim', 'Claimed'].includes(item.status)) &&
              <button className="btn btn-danger" onClick={() => setConfirm(true)}><Trash2 size={16} /> Delete</button>}
          </div>
          {!staff && item.type === 'found' && !item.is_owner && <p className="muted" style={{ fontSize: 12, marginTop: 12 }}>To protect owners, describe a unique detail that is not visible in the public photo or description.</p>}
          {item.source === 'office' && !staff && <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>This item is held by the Lost &amp; Found Office (Main Branch).</p>}

          {item.can_manage && (
            <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
              <label style={{ fontWeight: 600, fontSize: 14 }} htmlFor="st">Update status</label>
              <div className="row-actions" style={{ marginTop: 6 }}>
                <select id="st" className="inline-input" style={{ width: 180 }} value={sel} onChange={(e) => setSel(e.target.value)} disabled={item.pending_claims > 0}>
                  {statusOptions.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <button className="btn btn-sm" onClick={updateStatus} disabled={busy || sel === item.status || item.pending_claims > 0}>Save</button>
              </div>
              {item.pending_claims > 0 && <p className="muted" style={{ fontSize: 12, marginTop: 6 }}>Review the pending claims below before changing the status.</p>}
            </div>
          )}
        </div>
      </div>

      {item.can_manage && item.type === 'found' && (
        <>
          <h2 className="section-title">Ownership Claims ({item.claims.length})</h2>
          {item.claims.length === 0 ? <p className="muted">No one has submitted a claim yet.</p> :
            item.claims.map((c) => <ClaimCard key={c.id} claim={c} onDone={load} defaultOpen={c.status === 'Pending'} canMessage={!staff} />)}
        </>
      )}
      {confirm && <ConfirmDialog title="Delete this item?" message={`"${item.name}" and any claims on it will be permanently removed.`} onConfirm={remove} onCancel={() => setConfirm(false)} busy={busy} />}
    </>
  );
}
