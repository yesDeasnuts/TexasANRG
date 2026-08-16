import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, setToken, getToken } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!getToken()) { setUser(null); setLoading(false); return; }
    try {
      const { user } = await api.get('/auth/me');
      setUser(user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    const onSignout = () => setUser(null);
    window.addEventListener('texasarng:signout', onSignout);
    return () => window.removeEventListener('texasarng:signout', onSignout);
  }, []);

  const login = async (username, password) => {
    const res = await api.post('/auth/login', { username, password });
    setToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const loginWithGoogle = async (credential) => {
    const res = await api.post('/auth/google', { credential });
    setToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const logout = () => { setToken(null); setUser(null); };

  /** Mirrors the server-side check. Used only to hide UI — never for security. */
  const can = useCallback((...keys) => keys.some((k) => user?.permissions?.includes(k)), [user]);

  return (
    <AuthContext.Provider value={{ user, loading, login, loginWithGoogle, logout, can, refresh, setUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
