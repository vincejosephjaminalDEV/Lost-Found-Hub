import { useEffect, useState } from 'react';
import { ShieldCheck, ShieldAlert, RefreshCw, Search } from 'lucide-react';
import { api } from '../services/api';
import { Loading, PageHeader } from '../components/ui';
import { fmtDate } from '../utils';

export default function AdminUsers() {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const load = () => api.get('/admin/students').then((d) => setStudents(d.students)).catch((e) => setError(e.message)).finally(() => setLoading(false));
  useEffect(() => { load(); }, []);
  const toggle = async (student) => {
    setBusy(student.id); setError('');
    try {
      const d = await api.put(`/admin/students/${student.id}/posting-permission`, { can_post: !student.can_post });
      setStudents((all) => all.map((s) => s.id === student.id ? d.student : s));
    } catch (e) { setError(e.message); }
    finally { setBusy(null); }
  };
  const visible = students.filter((s) => `${s.full_name} ${s.email} ${s.student_id || ''} ${s.course || ''}`.toLowerCase().includes(query.toLowerCase()));
  if (loading) return <Loading />;
  return <>
    <PageHeader title="Posting Permissions" subtitle="Review student accounts and decide who can publish community lost-and-found listings." />
    <div className="grid grid-3" style={{ marginBottom: 18 }}>
      <div className="card stat"><div><div className="num">{students.length}</div>Total students</div></div>
      <div className="card stat"><div><div className="num">{students.filter((s) => s.can_post).length}</div>Permitted to post</div></div>
      <div className="card stat"><div><div className="num">{students.filter((s) => !s.can_post).length}</div>Awaiting / restricted</div></div>
    </div>
    {error && <div className="alert error">{error}</div>}
    <div className="card card-pad">
      <div className="page-header" style={{ marginBottom: 14 }}><div><h2>Student Accounts</h2><p className="muted">Office Branch listings are managed separately and are not affected by these permissions.</p></div>
        <button className="btn btn-outline btn-sm" onClick={() => { setLoading(true); load(); }}><RefreshCw size={15}/> Refresh</button></div>
      <div className="searchbar" style={{ maxWidth: '100%', marginBottom: 16 }}><Search size={16}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, email, student ID, or course..." /></div>
      {visible.length === 0 ? <p className="muted">No student accounts found.</p> : <div className="permission-list">
        {visible.map((s) => <div className="permission-row" key={s.id}>
          <div className="permission-person"><strong>{s.full_name}</strong><span>{s.email}</span><small>{s.student_id || 'No student ID'} · {s.course || 'Course not set'} · Joined {fmtDate(s.created_at)}</small></div>
          <div className="permission-action"><span className={`badge ${s.can_post ? 'green' : 'orange'}`}>{s.can_post ? 'Permitted' : 'Not permitted'}</span>
            <button className={`btn btn-sm ${s.can_post ? 'btn-danger' : 'btn-success'}`} disabled={busy === s.id} onClick={() => toggle(s)}>
              {s.can_post ? <><ShieldAlert size={15}/> Restrict</> : <><ShieldCheck size={15}/> Allow posting</>}
            </button></div>
        </div>)}
      </div>}
    </div>
  </>;
}
