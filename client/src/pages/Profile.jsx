import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import { YEAR_LEVELS, fmtDate } from '../utils';
import { Avatar, PageHeader } from '../components/ui';

export default function Profile() {
  const { user, setUser, logout, toast } = useApp();
  const student = user.role === 'student';
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({ full_name: user.full_name, email: user.email, student_id: user.student_id || '', course: user.course || '', year_level: user.year_level || '' });
  const [pw, setPw] = useState({ current_password: '', new_password: '', confirm_password: '' });
  const [err, setErr] = useState(''); const [pwErr, setPwErr] = useState(''); const [busy, setBusy] = useState(false);

  const saveProfile = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { const d = await api.put('/auth/profile', f); setUser(d.user); toast('Profile updated.'); setEditing(false); }
    catch (er) { setErr(er.message); }
    setBusy(false);
  };
  const savePw = async (e) => {
    e.preventDefault(); setPwErr('');
    if (pw.new_password !== pw.confirm_password) return setPwErr('New passwords do not match.');
    setBusy(true);
    try { await api.put('/auth/password', pw); toast('Password changed.'); setPw({ current_password: '', new_password: '', confirm_password: '' }); }
    catch (er) { setPwErr(er.message); }
    setBusy(false);
  };
  const rows = student
    ? [['Full name', user.full_name], ['Student ID', user.student_id], ['Email', user.email], ['Course / Program', user.course], ['Year level', user.year_level], ['Account role', 'Student']]
    : [['Staff name', user.full_name], ['Email', user.email], ['Account role', 'Office Staff'], ['Assigned Branch', 'Main Branch']];

  return (
    <>
      <PageHeader title="Profile" />
      <div className="grid grid-2" style={{ alignItems: 'start' }}>
        <div className="card card-pad">
          <div className="profile-head"><Avatar name={user.full_name} size={72} /><div><h2 style={{ margin: 0 }}>{user.full_name}</h2><span className="muted">Member since {fmtDate(user.created_at)}</span></div></div>
          {!editing ? (
            <>
              <dl className="info-list">{rows.map(([k, v]) => <div key={k}><b>{k}</b> {v}</div>)}</dl>
              <div className="actions"><button className="btn" onClick={() => setEditing(true)}>Edit Profile</button>
                <button className="btn btn-outline" onClick={logout}><LogOut size={16} /> Log Out</button></div>
            </>
          ) : (
            <form onSubmit={saveProfile}>
              {err && <div className="alert error">{err}</div>}
              <div className="field"><label htmlFor="pn">Full name</label><input id="pn" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} required /></div>
              <div className="field"><label htmlFor="pe">Email</label><input id="pe" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></div>
              {student && (
                <>
                  <div className="form-row">
                    <div className="field"><label htmlFor="ps">Student ID</label><input id="ps" value={f.student_id} onChange={(e) => setF({ ...f, student_id: e.target.value })} required /></div>
                    <div className="field"><label htmlFor="py">Year level</label><select id="py" value={f.year_level} onChange={(e) => setF({ ...f, year_level: e.target.value })}>{YEAR_LEVELS.map((y) => <option key={y}>{y}</option>)}</select></div>
                  </div>
                  <div className="field"><label htmlFor="pc">Course / Program</label><input id="pc" value={f.course} onChange={(e) => setF({ ...f, course: e.target.value })} required /></div>
                </>
              )}
              <div className="actions"><button className="btn" disabled={busy}>Save Changes</button><button type="button" className="btn btn-outline" onClick={() => setEditing(false)}>Cancel</button></div>
            </form>
          )}
        </div>
        <form className="card card-pad" onSubmit={savePw}>
          <h2>Change Password</h2>
          {pwErr && <div className="alert error">{pwErr}</div>}
          <div className="field"><label htmlFor="cp">Current password</label><input id="cp" type="password" autoComplete="current-password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} required /></div>
          <div className="field"><label htmlFor="np">New password</label><input id="np" type="password" autoComplete="new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} required /></div>
          <div className="field"><label htmlFor="cf">Confirm new password</label><input id="cf" type="password" autoComplete="new-password" value={pw.confirm_password} onChange={(e) => setPw({ ...pw, confirm_password: e.target.value })} required /></div>
          <button className="btn" disabled={busy}>Update Password</button>
        </form>
      </div>
    </>
  );
}
