import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, Clock, CheckCircle2 } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import { fmtDate } from '../utils';
import { Empty, ItemImage, Loading, StatusBadge, TypeBadge } from '../components/ui';

export default function OfficeDashboard() {
  const { user } = useApp();
  const [stats, setStats] = useState(null);
  const [items, setItems] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    Promise.all([api.get('/stats/office'), api.get('/items?limit=6')]).then(([s, i]) => { setStats(s); setItems(i.items); }).catch((e) => setErr(e.message));
  }, []);
  if (err) return <div className="alert error">{err}</div>;
  if (!stats) return <Loading />;
  const cards = [
    { label: 'Total Office Items', value: stats.total_items, icon: Archive, to: '/office/listings' },
    { label: 'Pending Claims', value: stats.pending_claims, icon: Clock, to: '/office/claims' },
    { label: 'Resolved Items', value: stats.resolved_items, icon: CheckCircle2, to: '/office/listings' },
  ];
  return (
    <>
      <h1>Office Dashboard</h1>
      <p className="muted" style={{ marginBottom: 20 }}>Welcome, {user.full_name}. Main Branch · Lost &amp; Found Office</p>
      <div className="grid grid-3">
        {cards.map(({ label, value, icon: Icon, to }) => (
          <Link key={label} to={to} className="card stat" style={{ textDecoration: 'none', color: 'inherit' }}>
            <div className="ico"><Icon size={22} /></div><div><div className="num">{value}</div><div>{label}</div></div>
          </Link>
        ))}
      </div>
      <div className="page-header section-title"><h2 style={{ margin: 0 }}>Recent Office Items</h2><Link className="btn" to="/office/post">Post Item</Link></div>
      {items.length === 0 ? <Empty title="No office items yet">Publish your first recovered item.</Empty> : items.map((it) => (
        <div className="card row-card" key={it.id}>
          <ItemImage src={it.image_path} alt={it.name} className="thumb" />
          <div className="grow"><h3>{it.name}</h3><div className="badges" style={{ margin: '4px 0' }}><TypeBadge item={it} /><StatusBadge status={it.status} /></div>
            <span className="muted" style={{ fontSize: 13 }}>Received {fmtDate(it.item_date)}</span></div>
          <Link className="btn btn-sm" to={`/office/items/${it.id}`}>Manage</Link>
        </div>
      ))}
    </>
  );
}
