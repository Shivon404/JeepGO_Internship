import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { signupRequest, loginRequest, meRequest, getToken, setToken, clearToken } from '../services/auth';
import AuthModal from '../components/AuthModal';
import LoginRequiredModal from '../components/LoginRequiredModal';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authMode, setAuthMode] = useState(null);  // 'login' | 'signup' | null
  const [needLogin, setNeedLogin] = useState(false);

  // On start, if a saved login exists, ask the backend who it belongs to
  useEffect(() => {
    const token = getToken();
    if (!token) return;
    meRequest(token)
      .then(setUser)
      .catch((e) => { if (e.status === 401) clearToken(); }); // only forget it if the server says it is invalid
  }, []);

  const openAuth = useCallback((mode = 'login') => { setNeedLogin(false); setAuthMode(mode); }, []);
  const closeAuth = useCallback(() => setAuthMode(null), []);
  const logout = useCallback(() => { clearToken(); setUser(null); }, []);

  // Call this before anything that needs an account. Returns true if signed in, otherwise shows the "log in" window.
  const requireLogin = useCallback(() => {
    if (user) return true;
    setNeedLogin(true);
    return false;
  }, [user]);

  const finish = (data) => { setToken(data.token); setUser(data.user); setAuthMode(null); setNeedLogin(false); };
  const doLogin = async (email, password) => finish(await loginRequest(email, password));
  const doSignup = async (name, email, password) => finish(await signupRequest(name, email, password));

  const value = useMemo(() => ({ user, openAuth, logout, requireLogin }), [user, openAuth, logout, requireLogin]);

  return (
    <AuthContext.Provider value={value}>
      {children}
      {authMode && (
        <AuthModal mode={authMode} onSwitch={setAuthMode} onClose={closeAuth} onLogin={doLogin} onSignup={doSignup} />
      )}
      {needLogin && (
        <LoginRequiredModal
          onLogin={() => openAuth('login')}
          onSignup={() => openAuth('signup')}
          onClose={() => setNeedLogin(false)}
        />
      )}
    </AuthContext.Provider>
  );
}