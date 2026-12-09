import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, Eye, EyeOff } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { YEAR_LEVELS } from '../utils';

function School() {
  return (
    <svg viewBox="0 0 400 220" aria-hidden="true">
      <rect x="40" y="200" width="320" height="6" fill="#4d6a94" />
      <rect x="90" y="90" width="220" height="110" fill="#fff" opacity=".95" />
      <polygon points="80,90 200,30 320,90" fill="#dfe7f3" />
      <rect x="180" y="140" width="40" height="60" fill="#102B50" />
      {[110, 140, 240, 270].map((x) => <rect key={x} x={x} y="115" width="24" height="26" fill="#9db4d4" />)}
      <rect x="196" y="12" width="3" height="30" fill="#fff" /><polygon points="199,12 225,20 199,28" fill="#2f9e63" />
      <circle cx="60" cy="170" r="22" fill="#2f9e63" opacity=".8" /><circle cx="345" cy="172" r="20" fill="#2f9e63" opacity=".8" />
    </svg>
  );
}

export default function Login({ register: isRegister = false }) {
  const { login, register, toast } = useApp();
  const nav = useNavigate();
  const [role, setRole] = useState('student');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [f, setF] = useState({ email: '', password: '', full_name: '', student_id: '', course: '', year_level: '', confirm_password: '' });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (isRegister && f.password !== f.confirm_password) return setError('Passwords do not match.');
    setBusy(true);
    try {
      const u = isRegister ? await register(f) : await login(f.email, f.password, role);
      toast(isRegister ? 'Account created. Welcome to Lost&Found HUb!' : `Welcome back, ${u.full_name.split(' ')[0]}!`);
      nav(u.is_admin ? '/admin/users' : u.role === 'office' ? '/office' : '/dashboard', { replace: true });
    } catch (err) { setError(err.message); setBusy(false); }
  };

  const pwField = (key, label, auto) => (
    <div className="field">
      <label htmlFor={key}>{label}</label>
      <div className="pw">
        <input id={key} type={show ? 'text' : 'password'} value={f[key]} onChange={set(key)} autoComplete={auto} required />
        <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={18} /> : <Eye size={18} />}</button>
      </div>
    </div>
  );

  return (
    <div className="auth">
      <div className="auth-left">
        <div className="brand"><div className="logo"><Search size={26} /></div><span>Lost&Found Hub</span></div>
        <h2 style={{ fontSize: 26, margin: 0 }}>Lost and Found Hub</h2>
        <p>Report lost items, post what you found, and get belongings back to their owners — together with the school's Lost and Found Office.</p>
        <School />
      </div>
      <div className="auth-right">
        <form className="auth-box" onSubmit={submit}>
          <h1>{isRegister ? 'Create a student account' : 'Log in'}</h1>
          <p className="muted" style={{ marginBottom: 18 }}>{isRegister ? 'Fill in your details to get started.' : 'Welcome back! Please log in to continue.'}</p>
          {error && <div className="alert error" role="alert">{error}</div>}

          {isRegister ? (
            <>
              <div className="field"><label htmlFor="fn">Full name</label><input id="fn" value={f.full_name} onChange={set('full_name')} required /></div>
              <div className="form-row">
                <div className="field"><label htmlFor="sid">Student ID</label><input id="sid" value={f.student_id} onChange={set('student_id')} required /></div>
                <div className="field"><label htmlFor="yl">Year level</label>
                  <select id="yl" value={f.year_level} onChange={set('year_level')} required><option value="">Select...</option>{YEAR_LEVELS.map((y) => <option key={y}>{y}</option>)}</select></div>
              </div>
              <div className="field"><label htmlFor="em">Email address</label><input id="em" type="email" value={f.email} onChange={set('email')} required /></div>
              <div className="field"><label htmlFor="co">Course / Program</label><input id="co" value={f.course} onChange={set('course')} placeholder="e.g. BS Information Technology" required /></div>
              {pwField('password', 'Password', 'new-password')}
              {pwField('confirm_password', 'Confirm password', 'new-password')}
            </>
          ) : (
            <>
              <div className="field"><label>Account type</label>
                <div className="seg">
                  <button type="button" className={role === 'student' ? 'on' : ''} onClick={() => setRole('student')}>Student</button>
                  <button type="button" className={role === 'office' ? 'on' : ''} onClick={() => setRole('office')}>Office Staff</button>
                  <button type="button" className={role === 'admin' ? 'on' : ''} onClick={() => setRole('admin')}>Admin</button>
                </div></div>
              <div className="field"><label htmlFor="em">Email address</label><input id="em" type="email" value={f.email} onChange={set('email')} autoComplete="email" required /></div>
              {pwField('password', 'Password', 'current-password')}
            </>
          )}

          <button className="btn btn-block" disabled={busy}>{busy ? 'Please wait...' : isRegister ? 'Create Account' : 'Log In'}</button>
          <div className="divider">{isRegister ? 'Already have an account?' : "Don't have an account?"}</div>
          <Link className="btn btn-outline btn-block" to={isRegister ? '/login' : '/register'}>{isRegister ? 'Back to Log In' : 'Create an Account'}</Link>
          {!isRegister && (
            <div className="demo"><strong>Demo accounts</strong><br />Student: student@foundit.test / student123<br />Office Staff: office@foundit.test / office123<br />Admin: admin@foundit.test / admin123</div>
          )}
          {!isRegister && role === 'office' && <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>Office Staff accounts are issued by the school and cannot be self-registered.</p>}
        </form>
      </div>
    </div>
  );
}
