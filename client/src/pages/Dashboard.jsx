import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, PackageOpen, Clock, Search } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import { ItemCard, Loading, Empty } from '../components/ui';

export default function Dashboard() {
  const { user } = useApp();
  const [stats, setStats] = useState(null);
  const [items, setItems] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    Promise.all([api.get('/stats/student'), api.get('/items?limit=8')])
      .then(([s, i]) => { setStats(s); setItems(i.items); })
      .catch((e) => setErr(e.message));
  }, []);

  if (err) return <div className="alert error">{err}</div>;
  if (!stats) return <Loading />;
  const cards = [
    { label: 'My Reports', value: stats.my_reports, icon: FileText, to: '/my-reports' },
    { label: 'Found Items', value: stats.found_items, icon: PackageOpen, to: '/found' },
    { label: 'Pending Claims', value: stats.pending_claims, icon: Clock, to: '/my-reports', sub: `${stats.incoming_claims} to review · ${stats.submitted_claims} submitted` },
  ];
  return (
    <>
      <h1>Welcome back, {user.full_name.split(' ')[0]}!</h1>
      <p className="muted" style={{ marginBottom: 20 }}>Here's what's happening with your lost and found reports.</p>
      <div className="grid grid-3">
        {cards.map(({ label, value, icon: Icon, to, sub }) => (
          <Link key={label} to={to} className="card stat" style={{ textDecoration: 'none', color: 'inherit' }}>
            <div className="ico"><Icon size={22} /></div>
            <div><div className="num">{value}</div><div>{label}</div>{sub && <small>{sub}</small>}</div>
          </Link>
        ))}
      </div>
      <h2 className="section-title">Quick Actions</h2>
      <div className="grid grid-2">
        <Link to="/lost" className="card action-card"><div className="ico"><Search size={24} /></div><div><h3>Search Lost Items</h3><span className="muted">Did you find something someone is looking for?</span></div></Link>
        <Link to="/found" className="card action-card"><div className="ico"><PackageOpen size={24} /></div><div><h3>Search Found Items</h3><span className="muted">Lost something? Check what others have found.</span></div></Link>
      </div>
      <h2 className="section-title">Recent Listings</h2>
      {items.length === 0 ? <Empty title="No listings yet">Be the first to report an item.</Empty> : (
        <div className="items-grid">{items.map((it) => <ItemCard key={it.id} item={it} to={`/items/${it.id}`} />)}</div>
      )}
    </>
  );
}
