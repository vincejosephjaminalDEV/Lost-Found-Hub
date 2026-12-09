import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, session } from '../services/api';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState([]);
  const userRef = useRef(null);

  useEffect(() => {
    api.get('/auth/me').then((d) => setUser(d.user)).catch(() => setUser(null)).finally(() => setLoading(false));
  }, []);

  const toast = useCallback((message, type = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, message, type }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  }, []);

  // Keep the API layer informed of which account this tab is showing.
  useEffect(() => { userRef.current = user; session.userId = user ? user.id : null; }, [user]);

  // Two accounts in one browser share one cookie. If the cookie's account differs from what this
  // tab shows, switch the UI to the real account instead of silently acting as the wrong person.
  const syncUser = useCallback(async () => {
    try {
      const d = await api.get('/auth/me');
      const cur = userRef.current;
      if (cur && d.user.id === cur.id) return;
      if (cur) toast(`You are now signed in as ${d.user.full_name} (another tab changed the login).`, 'error');
      setUser(d.user);
    } catch (e) { if (e.status === 401) setUser(null); }
  }, []);
  useEffect(() => {
    session.onMismatch = syncUser;
    const onVisible = () => { if (document.visibilityState === 'visible') syncUser(); };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.removeEventListener('focus', onVisible); document.removeEventListener('visibilitychange', onVisible); };
  }, [syncUser]);

  const login = async (email, password, role) => {
    const d = await api.post('/auth/login', { email, password, role });
    setUser(d.user);
    return d.user;
  };
  const register = async (form) => {
    const d = await api.post('/auth/register', form);
    setUser(d.user);
    return d.user;
  };
  const logout = async () => {
    await api.post('/auth/logout').catch(() => {});
    setUser(null);
  };

  return (
    <Ctx.Provider value={{ user, setUser, loading, login, register, logout, toast }}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.type}`}>{t.message}</div>)}
      </div>
    </Ctx.Provider>
  );
}
