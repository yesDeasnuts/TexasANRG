import { useState } from 'react';
import { useAuth } from '../auth.jsx';
import { Crest } from '../components/icons.jsx';

export default function Login() {
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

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

        <p className="login__hint">
          Seeded administrator: <strong>jdavis</strong> / <strong>Admin!2345</strong><br />
          Standard soldier: <strong>rnguyen</strong> / <strong>Change!2345</strong>
        </p>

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
