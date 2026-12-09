import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import { fmtDate } from '../utils';
import { ConfirmDialog, Empty, ItemImage, Loading, PageHeader, StatusBadge, TypeBadge } from '../components/ui';

export default function MyReports() {
  const { toast } = useApp();
  const [tab, setTab] = useState('reports');
  const [items, setItems] = useState(null);
  const [claims, setClaims] = useState(null);
  const [matches, setMatches] = useState({});
  const [matchStatuses, setMatchStatuses] = useState({});
  const [matchingPending, setMatchingPending] = useState(false);
  const [del, setDel] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    api.get('/items?mine=1').then(async (d) => {
      setItems(d.items);
      const lostReports = d.items.filter((item) => item.type === 'lost' && item.status === 'Active' && item.moderation_status === 'Approved');
      const results = await Promise.all(lostReports.map(async (item) => {
        try { return [item.id, await api.get(`/items/${item.id}/matches`)]; }
        catch { return [item.id, { matches: [], image_analysis_pending: false }]; }
      }));
      setMatches(Object.fromEntries(results.map(([id, data]) => [id, data.matches || []])));
      setMatchStatuses(Object.fromEntries(results.map(([id, data]) => [id, data.image_analysis || 'no_image'])));
      setMatchingPending(results.some(([, data]) => data.image_analysis_pending));
    }).catch((e) => toast(e.message, 'error'));
    api.get('/claims/mine').then((d) => setClaims(d.claims)).catch((e) => toast(e.message, 'error'));
  };
  useEffect(load, []);

  // Poll while local CLIP is processing report photos; the first model download can take a while.
  useEffect(() => {
    if (!matchingPending || !items) return undefined;
    const timer = setInterval(async () => {
      const lostReports = items.filter((item) => item.type === 'lost' && item.status === 'Active' && item.moderation_status === 'Approved');
      const results = await Promise.all(lostReports.map(async (item) => {
        try { return [item.id, await api.get(`/items/${item.id}/matches`)]; }
        catch { return [item.id, { matches: [], image_analysis_pending: false }]; }
      }));
      setMatches(Object.fromEntries(results.map(([id, data]) => [id, data.matches || []])));
      setMatchStatuses(Object.fromEntries(results.map(([id, data]) => [id, data.image_analysis || 'no_image'])));
      setMatchingPending(results.some(([, data]) => data.image_analysis_pending));
    }, 4000);
    return () => clearInterval(timer);
  }, [matchingPending, items]);

  const changeStatus = async (it, status) => {
    try {
      const r = await api.put(`/items/${it.id}/status`, { status });
      setItems((list) => list.map((x) => (x.id === it.id ? { ...x, status: r.status, allowed_statuses: r.allowed_statuses || x.allowed_statuses } : x)));
      toast(`Status updated to ${r.status}.`);
    } catch (e) { toast(e.message, 'error'); load(); }
  };
  const doDelete = async () => {
    setBusy(true);
    try { await api.del('/items/' + del.id); toast('Report deleted.'); setDel(null); load(); }
    catch (e) { toast(e.message, 'error'); setDel(null); }
    setBusy(false);
  };

  return (
    <>
      <PageHeader title="My Reports" subtitle="Manage your reports and ownership claims."><Link className="btn" to="/report">New Report</Link></PageHeader>
      <div className="tabs">
        <button className={tab === 'reports' ? 'on' : ''} onClick={() => setTab('reports')}>My Reports {items ? `(${items.length})` : ''}</button>
        <button className={tab === 'claims' ? 'on' : ''} onClick={() => setTab('claims')}>My Claims {claims ? `(${claims.length})` : ''}</button>
      </div>

      {tab === 'reports' && (!items ? <Loading /> : items.length === 0 ? <Empty icon={FileText} title="No reports yet">Reports you submit will show up here.</Empty> :
        items.map((it) => (
          <div className="report-group" key={it.id}>
          <div className="card row-card">
            <ItemImage src={it.image_path} alt={it.name} className="thumb" />
            <div className="grow">
              <h3>{it.name}</h3>
              <div className="badges" style={{ margin: '4px 0' }}><TypeBadge item={it} /><StatusBadge status={it.status} />{it.moderation_status === 'Pending' && <span className="badge orange">Awaiting Admin approval</span>}{it.moderation_status === 'Rejected' && <span className="badge red">Post rejected</span>}
                {it.pending_claims > 0 && <span className="badge orange">{it.pending_claims} claim(s) to review</span>}</div>
              <span className="muted" style={{ fontSize: 13 }}>Submitted {fmtDate(it.created_at)}</span>{it.moderation_status === 'Rejected' && it.moderation_note && <p className="muted" style={{ fontSize: 13 }}>Admin note: {it.moderation_note}</p>}
            </div>
            <div className="row-actions">
              {(it.allowed_statuses || []).length > 0 && (
                <select className="inline-input" style={{ width: 130 }} value={it.status} aria-label={`Change status of ${it.name}`}
                  onChange={(e) => changeStatus(it, e.target.value)}>
                  {[...new Set([it.status, ...it.allowed_statuses])].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              )}
              <Link className="btn btn-sm" to={`/items/${it.id}`}>{it.pending_claims > 0 ? 'Review Claims' : 'View Details'}</Link>
              {it.status !== 'Resolved' && <Link className="btn btn-sm btn-outline" to={`/items/${it.id}/edit`}>Edit</Link>}
              {!['Pending Claim', 'Claimed'].includes(it.status) && <button className="btn btn-sm btn-danger" onClick={() => setDel(it)}>Delete</button>}
            </div>
          </div>
          {it.moderation_status === 'Approved' && it.type === 'lost' && it.status === 'Active' && (
            <section className="match-panel" key={`matches-${it.id}`}>
              <div className="match-panel-head"><div><h4>Potential Matches</h4><p className="muted">Text + local AI image similarity across community and Office Branch reports.</p></div>
                <span className="badge navy">{matches[it.id]?.length ?? '…'} matches</span></div>
              {matches[it.id] === undefined ? <p className="muted">Checking recent found reports…</p> : matches[it.id].length === 0 ?
                <p className="muted">{matchingPending || matchStatuses[it.id] === 'pending' ? 'Analyzing uploaded photos with the local AI image model. Potential matches will refresh automatically.' : 'No potential matches yet. Found reports added later will be checked when you revisit this page.'}</p> :
                <div className="match-list">{matches[it.id].map((m) => (
                  <div className="match-row" key={m.id}>
                    <ItemImage src={m.image_path} alt={m.name} className="match-thumb" />
                    <div className="grow"><strong>{m.name}</strong><div className="badges"><span className={`badge ${m.match_percentage >= 80 ? 'green-solid' : 'orange'}`}>{m.match_percentage}% · {m.match_level}</span><span className="badge navy">{m.branch_label}</span></div>
                      <p className="muted match-meta">{m.category} · {m.location} · {fmtDate(m.item_date)}</p><p className="muted match-meta">Text: {m.text_match_percentage}%{m.image_similarity_available ? ` · AI image similarity: ${m.image_match_percentage}%` : m.image_analysis_status === 'failed' ? ' · Image analysis unavailable' : m.image_path ? ' · Image analysis pending' : ' · No comparison image'}</p></div>
                    <Link className="btn btn-sm" to={`/items/${m.id}`}>View Item</Link>
                  </div>
                ))}</div>}
            </section>
          )}
          </div>
        ))) }

      {tab === 'claims' && (!claims ? <Loading /> : claims.length === 0 ? <Empty title="No claims yet">When you verify ownership of a found item, it appears here.</Empty> :
        claims.map((c) => (
          <div className="card row-card" key={c.id}>
            <ItemImage src={c.image_path} alt={c.item_name} className="thumb" />
            <div className="grow">
              <h3>{c.item_name}</h3>
              <div className="badges" style={{ margin: '4px 0' }}><StatusBadge status={c.status} />{c.source === 'office' && <span className="badge navy">Office · Main Branch</span>}</div>
              <span className="muted" style={{ fontSize: 13 }}>Submitted {fmtDate(c.created_at)}</span>
              {c.review_note && <p style={{ fontSize: 13, marginTop: 4 }}><b>Reviewer note:</b> {c.review_note}</p>}
            </div>
            <Link className="btn btn-sm" to={`/items/${c.item_id}`}>View Item</Link>
          </div>
        )))}

      {del && <ConfirmDialog title="Delete this report?" message={`"${del.name}" will be permanently removed. This cannot be undone.`} onConfirm={doDelete} onCancel={() => setDel(null)} busy={busy} />}
    </>
  );
}
