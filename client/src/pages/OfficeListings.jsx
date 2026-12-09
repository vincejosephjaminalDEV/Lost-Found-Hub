import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Archive } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import { CATEGORIES, fmtDate } from '../utils';
import { ConfirmDialog, Empty, ItemImage, Loading, PageHeader, StatusBadge, TypeBadge } from '../components/ui';

export default function OfficeListings() {
  const { toast } = useApp();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '', status = params.get('status') || '', category = params.get('category') || '';
  const [items, setItems] = useState(null);
  const [del, setDel] = useState(null);
  const [busy, setBusy] = useState(false);
  const setP = (k, v) => { const n = new URLSearchParams(params); v ? n.set(k, v) : n.delete(k); setParams(n, { replace: true }); };

  const load = () => {
    const qs = new URLSearchParams();
    if (q) qs.set('q', q); if (status) qs.set('status', status); if (category) qs.set('category', category);
    return api.get('/items?' + qs).then((d) => setItems(d.items)).catch((e) => toast(e.message, 'error'));
  };
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [q, status, category]);

  const changeStatus = async (it, s) => {
    try {
      await api.put(`/items/${it.id}/status`, { status: s });
      setItems((list) => list.map((x) => (x.id === it.id ? { ...x, status: s } : x)));
      toast(`Status updated to ${s}.`); load();
    }
    catch (e) { toast(e.message, 'error'); load(); }
  };
  const doDelete = async () => {
    setBusy(true);
    try { await api.del('/items/' + del.id); toast('Listing deleted.'); setDel(null); load(); }
    catch (e) { toast(e.message, 'error'); setDel(null); }
    setBusy(false);
  };

  return (
    <>
      <PageHeader title="Office Listings" subtitle="Items published by the Lost and Found Office."><Link className="btn" to="/office/post">Post Item</Link></PageHeader>
      <div className="card filters">
        <div><label htmlFor="s">Search</label><input id="s" value={q} onChange={(e) => setP('q', e.target.value)} placeholder="Search office listings..." /></div>
        <div><label htmlFor="st">Status</label>
          <select id="st" value={status} onChange={(e) => setP('status', e.target.value)}><option value="">All statuses</option>{['Active', 'Pending Claim', 'Claimed', 'Resolved'].map((s) => <option key={s}>{s}</option>)}</select></div>
        <div><label htmlFor="c">Category</label>
          <select id="c" value={category} onChange={(e) => setP('category', e.target.value)}><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></div>
        <button className="btn btn-outline" onClick={() => setParams({})}>Clear</button>
      </div>
      {!items ? <Loading /> : items.length === 0 ? <Empty icon={Archive} title="No listings found">Try different filters or post a new item.</Empty> :
        items.map((it) => (
          <div className="card row-card" key={it.id}>
            <ItemImage src={it.image_path} alt={it.name} className="thumb" />
            <div className="grow"><h3>{it.name}</h3>
              <div className="badges" style={{ margin: '4px 0' }}><TypeBadge item={it} /><StatusBadge status={it.status} />{it.pending_claims > 0 && <span className="badge orange">{it.pending_claims} pending claim(s)</span>}</div>
              <span className="muted" style={{ fontSize: 13 }}>{it.category} · Received {fmtDate(it.item_date)}</span></div>
            <div className="row-actions">
              <select className="inline-input" style={{ width: 140 }} value={it.status} disabled={it.pending_claims > 0} aria-label="Change status"
                onChange={(e) => changeStatus(it, e.target.value)}>
                {[...new Set([it.status, ...(it.allowed_statuses || [])])].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <Link className="btn btn-sm" to={`/office/items/${it.id}`}>Open</Link>
              <Link className="btn btn-sm btn-outline" to={`/office/items/${it.id}/edit`}>Edit</Link>
              <button className="btn btn-sm btn-danger" onClick={() => setDel(it)}>Delete</button>
            </div>
          </div>
        ))}
      {del && <ConfirmDialog title="Delete this listing?" message={`"${del.name}" and its claims will be permanently removed.`} onConfirm={doDelete} onCancel={() => setDel(null)} busy={busy} />}
    </>
  );
}
