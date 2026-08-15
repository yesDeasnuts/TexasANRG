import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { db } from '../db.js';

const SECRET = process.env.JWT_SECRET || 'dev-only-secret-change-me';
const EXPIRES = process.env.JWT_EXPIRES || '12h';

export const hash = (pw) => bcrypt.hashSync(pw, 10);
export const verifyPassword = (pw, h) => bcrypt.compareSync(pw, h);

export const signToken = (user) =>
  jwt.sign({ sub: user.id, username: user.username }, SECRET, { expiresIn: EXPIRES });

export const verifyToken = (token) => jwt.verify(token, SECRET);

/** Loads a user plus their role and the resolved permission set. */
export function loadUser(id) {
  const user = db
    .prepare(
      `SELECT u.*, r.name AS role_name, un.name AS unit_name, un.abbreviation AS unit_abbreviation
         FROM users u
         LEFT JOIN roles r  ON r.id  = u.role_id
         LEFT JOIN units un ON un.id = u.primary_unit_id
        WHERE u.id = ?`
    )
    .get(id);
  if (!user) return null;

  const permissions = db
    .prepare(
      `SELECT p.key FROM role_permissions rp
         JOIN permissions p ON p.id = rp.permission_id
        WHERE rp.role_id = ?`
    )
    .all(user.role_id ?? -1)
    .map((r) => r.key);

  delete user.password_hash;
  return { ...user, permissions };
}
