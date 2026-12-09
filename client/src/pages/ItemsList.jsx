import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { api } from '../services/api';
import { CATEGORIES } from '../utils';
import { ItemCard, Loading, Empty, PageHeader } from '../components/ui';

// One component powers Lost Items, Found Items and Office Branch. Filters live in the URL.
export default function ItemsList({ type, source, title, subtitle }) {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '', category = params.get('category') || '', date = params.get('date') || '';
  const [items, setItems] = useState(null);
  const [err, setErr] = useState('');
  const setP = (k, v) => { const n = new URLSearchParams(params); v ? n.set(k, v) : n.delete(k); setParams(n, { replace: true }); };

  useEffect(() => {
    setItems(null); setErr('');
    const qs = new URLSearchParams({ source });
    if (type) qs.set('type', type);
    if (q) qs.set('q', q); if (category) qs.set('category', category); if (date) qs.set('date', date);
    const t = setTimeout(() => api.get('/items?' + qs).then((d) => setItems(d.items)).catch((e) => setErr(e.message)), 200);
    return () => clearTimeout(t);
  }, [type, source, q, category, date]);

  return (
    <>
      <PageHeader title={title} subtitle={subtitle} />
      <div className="card filters">
        <div><label htmlFor="s">Search by item name</label><input id="s" value={q} onChange={(e) => setP('q', e.target.value)} placeholder="e.g. backpack" /></div>
        <div><label htmlFor="c">Category</label>
          <select id="c" value={category} onChange={(e) => setP('category', e.target.value)}><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></div>
        <div><label htmlFor="d">Date on/after</label><input id="d" type="date" value={date} onChange={(e) => setP('date', e.target.value)} /></div>
        <button className="btn btn-outline" onClick={() => setParams({})}>Clear</button>
      </div>
      {err && <div className="alert error">{err}</div>}
      {!items && !err && <Loading />}
      {items && items.length === 0 && <Empty icon={Search} title="No items found">Try a different search or clear the filters.</Empty>}
      {items && items.length > 0 && <div className="items-grid">{items.map((it) => <ItemCard key={it.id} item={it} to={`/items/${it.id}`} />)}</div>}
    </>
  );
}
