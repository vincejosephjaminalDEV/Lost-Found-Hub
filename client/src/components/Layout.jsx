import { useEffect, useRef, useState } from 'react';
import { NavLink, Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Search, PackageOpen, Building2, PlusCircle, FileText, MessageSquare, User, LogOut,
  ClipboardCheck, BarChart3, Bell, Menu, X, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { Avatar } from './ui';
import { fmtDateTime } from '../utils';

const STUDENT_NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/lost', label: 'Lost Items', icon: Search },
  { to: '/found', label: 'Found Items', icon: PackageOpen },
  { to: '/office-branch', label: 'Office Branch', icon: Building2 },
  { to: '/report', label: 'Report Item', icon: PlusCircle },
  { to: '/my-reports', label: 'My Reports', icon: FileText },
  { to: '/messages', label: 'Messages', icon: MessageSquare },
  { to: '/profile', label: 'Profile', icon: User },
];
const ADMIN_NAV = [
  { to: '/admin/users', label: 'Posting Permissions', icon: ShieldCheck },
  { to: '/admin/posts', label: 'Post Approvals', icon: ClipboardCheck },
  { to: '/profile', label: 'Profile', icon: User },
];
const OFFICE_NAV = [
  { to: '/office', label: 'Office Dashboard', icon: LayoutDashboard, end: true },
  { to: '/office/listings', label: 'Office Listings', icon: Building2 },
  { to: '/office/post', label: 'Post Item', icon: PlusCircle },
  { to: '/office/claims', label: 'Manage Claims', icon: ClipboardCheck },
  { to: '/office/reports', label: 'Reports', icon: BarChart3 },
  { to: '/profile', label: 'Profile', icon: User },
];

function Bell_() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ notifications: [], unread: 0 });
  const nav = useNavigate();
  const ref = useRef(null);
  const load = () => api.get('/notifications').then(setData).catch(() => {});

  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const click = async (n) => {
    if (!n.is_read) await api.post(`/notifications/${n.id}/read`).catch(() => {});
    setOpen(false); load();
    if (n.link) nav(n.link);
  };
  const readAll = async () => { await api.post('/notifications/read-all'); load(); };

  return (
    <div className="bell" ref={ref}>
      <button className="icon-btn" onClick={() => { setOpen(!open); load(); }} aria-label="Notifications">
        <Bell size={20} />{data.unread > 0 && <span className="count">{data.unread}</span>}
      </button>
      {open && (
        <div className="dropdown">
          <div className="dropdown-head"><strong>Notifications</strong>
            {data.unread > 0 && <button className="link-btn" onClick={readAll}>Mark all read</button>}</div>
          {data.notifications.length === 0 && <p className="muted pad">No notifications yet.</p>}
          {data.notifications.map((n) => (
            <button key={n.id} className={`notif ${n.is_read ? '' : 'unread'}`} onClick={() => click(n)}>
              <strong>{n.title}</strong><span>{n.message}</span><small>{fmtDateTime(n.created_at)}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Layout() {
  const { user, logout } = useApp();
  const [menu, setMenu] = useState(false);
  const [q, setQ] = useState('');
  const nav = useNavigate();
  const loc = useLocation();
  const isAdmin = !!user.is_admin;
  const isStaff = user.role === 'office' && !isAdmin;
  const links = isAdmin ? ADMIN_NAV : isStaff ? OFFICE_NAV : STUDENT_NAV;

  useEffect(() => setMenu(false), [loc.pathname]);

  const search = (e) => {
    e.preventDefault();
    const base = isAdmin ? '/admin/users' : isStaff ? '/office/listings' : ['/lost', '/found', '/office-branch'].includes(loc.pathname) ? loc.pathname : '/found';
    nav(`${base}?q=${encodeURIComponent(q.trim())}`);
  };

  return (
    <div className="app">
      <aside className={`sidebar ${menu ? 'open' : ''}`}>
        <div className="brand"><div className="logo"><Search size={18} /></div><span>Lost&Found Hub</span>
          <button className="icon-btn close-menu" onClick={() => setMenu(false)} aria-label="Close menu"><X size={20} /></button></div>
        <nav>
          {links.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => (isActive ? 'active' : '')}><Icon size={18} /> {label}</NavLink>
          ))}
          <button className="logout" onClick={logout}><LogOut size={18} /> Log Out</button>
        </nav>
      </aside>
      {menu && <div className="scrim" onClick={() => setMenu(false)} />}
      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setMenu(true)} aria-label="Open menu"><Menu size={22} /></button>
          <form className="searchbar" onSubmit={search}>
            <Search size={16} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={isStaff ? 'Search office listings...' : 'Search items...'} />
          </form>
          <Bell_ />
          <Link to="/profile" className="top-profile" title="Profile"><Avatar name={user.full_name} /></Link>
        </header>
        <main className="content"><Outlet /></main>
      </div>
    </div>
  );
}
