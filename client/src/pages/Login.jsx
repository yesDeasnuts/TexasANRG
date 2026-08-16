import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { Crest } from '../components/icons.jsx';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

export default function Login() {
  const { user, login, loginWithGoogle } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const googleBtnRef = useRef(null);
  const [googleReady, setGoogleReady] = useState(false);

  const redirectTo = location.state?.from?.pathname || '/';

  // Fires after a successful password or Google sign-in, and also catches a
  // signed-in user navigating straight to /login (e.g. via the back button).
  useEffect(() => {
    if (user) navigate(redirectTo, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(username, password);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return undefined;

    const onCredential = async (response) => {
      setBusy(true);
      setError('');
      try {
        await loginWithGoogle(response.credential);
      } catch (err) {
        setError(err.message);
      } finally {
        setBusy(false);
      }
    };

    const render = () => {
      if (!window.google?.accounts?.id || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: onCredential });
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'filled_black', size: 'large', shape: 'pill', text: 'continue_with', width: 300,
      });
      setGoogleReady(true);
    };

    const existing = document.getElementById('google-identity-script');
    if (existing) {
      render();
      return undefined;
    }
    const script = document.createElement('script');
    script.id = 'google-identity-script';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = render;
    document.head.appendChild(script);
    return undefined;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="login">
      <div className="login__card">
        <div className="login__brand">
          <Crest size={82} />
          <h1>TexasARNG.com</h1>
          <p>Personnel Administration System</p>
        </div>

        <form className="card" onSubmit={submit}>
          <div className="card__body" style={{ paddingTop: 18 }}>
            {location.state?.from ? (
              <div className="pill pill--blue" style={{ marginBottom: 12 }}>Sign in to continue.</div>
            ) : null}
            <div className="field">
              <label>Username or email</label>
              <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus autoComplete="username" />
            </div>
            <div className="field">
              <label>Password</label>
              <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
            </div>
            {error ? <div className="pill pill--red" style={{ marginBottom: 12 }}>{error}</div> : null}
            <button className="btn btn--primary btn--block" disabled={busy || !username || !password}>
              {busy ? 'Signing in…' : 'SIGN IN'}
            </button>
          </div>
        </form>

        {GOOGLE_CLIENT_ID ? (
          <>
            <div className="login__divider"><span>or continue with</span></div>
            <div
              ref={googleBtnRef}
              style={{ display: 'flex', justifyContent: 'center', minHeight: googleReady ? 'auto' : 40 }}
            />
            <p className="login__hint">New here? Signing in with Google creates your account automatically.</p>
          </>
        ) : null}

        <p className="disclaimer disclaimer--login">
          Unofficial roleplay community. Not affiliated with, endorsed by, or connected to the
          United States Army, the Army National Guard, the Texas Military Department, or any
          government agency. Unit designations, badges and decorations are used for
          fictional roleplay only.
        </p>
      </div>
    </div>
  );
}
