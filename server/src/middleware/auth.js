import { verifyToken, loadUser } from '../lib/auth.js';

/** Populates req.user from the bearer token. 401 if missing/invalid. */
export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required' });

  try {
    const payload = verifyToken(token);
    const user = loadUser(payload.sub);
    if (!user || !user.active) return res.status(401).json({ error: 'Account is not active' });
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session' });
  }
}

/**
 * Server-side authorisation. Every mutating route names the permission it
 * needs — frontend visibility is never the security boundary.
 */
export function requirePermission(...keys) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    const ok = keys.some((k) => req.user.permissions.includes(k));
    if (!ok) {
      return res
        .status(403)
        .json({ error: 'Insufficient permissions', required: keys });
    }
    next();
  };
}

export const hasPermission = (user, key) => !!user?.permissions?.includes(key);
