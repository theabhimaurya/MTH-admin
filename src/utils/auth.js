import crypto from 'node:crypto';

export const SESSION_COOKIE_NAME = 'mth_session';
const SESSION_TTL_HOURS = 24 * 7; // 7 days

/**
 * Hash a password using scrypt with a random 16-byte salt.
 * @param {string} password
 * @returns {string}
 */
export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Verify a password against a stored `salt:hash` string in constant time.
 * @param {string} password
 * @param {string} storedHash
 * @returns {boolean}
 */
export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

/**
 * Hash a raw session token with SHA-256 before storing in SQLite.
 * @param {string} token
 * @returns {string}
 */
export function hashSessionToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Parse Cookie header into key-value pairs.
 * @param {string | undefined} cookieHeader
 * @returns {Record<string, string>}
 */
export function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

/**
 * Create a new persistent session in SQLite and return the raw token + expiry.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {number} adminId
 */
export function createSession(db, adminId) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600 * 1000).toISOString();

  // Clean up expired sessions opportunistically
  db.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')").run();
  db.prepare('INSERT INTO sessions (admin_id, token_hash, expires_at) VALUES (?, ?, ?)').run(
    adminId,
    tokenHash,
    expiresAt
  );

  return { rawToken, expiresAt };
}

/**
 * Delete a session by its raw cookie token.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {string | undefined} rawToken
 */
export function deleteSession(db, rawToken) {
  if (!rawToken) return;
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashSessionToken(rawToken));
}

/**
 * Express middleware that verifies the session cookie against SQLite.
 * @param {() => import('node:sqlite').DatabaseSync} getDb
 */
export function createAuthMiddleware(getDb) {
  return (req, res, next) => {
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies[SESSION_COOKIE_NAME];
    if (!rawToken) {
      return res.status(401).json({ error: 'कृपया पहले लॉगिन करें (सत्र समाप्त या अमान्य)।' });
    }

    const db = getDb();
    const tokenHash = hashSessionToken(rawToken);
    const session = db
      .prepare(
        `SELECT s.session_id, s.expires_at, a.admin_id, a.username, a.full_name, a.role, a.active
         FROM sessions s
         JOIN admins a ON a.admin_id = s.admin_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash);

    if (!session || !session.active || new Date(session.expires_at).getTime() <= Date.now()) {
      if (session) {
        db.prepare('DELETE FROM sessions WHERE session_id = ?').run(session.session_id);
      }
      return res.status(401).json({ error: 'सत्र समाप्त हो गया है। कृपया पुनः लॉगिन करें।' });
    }

    req.admin = {
      admin_id: session.admin_id,
      username: session.username,
      full_name: session.full_name,
      role: session.role
    };
    req.sessionToken = rawToken;
    next();
  };
}

/**
 * Simple in-memory login rate limiter (max 10 attempts per 15 minutes per IP).
 */
const loginAttempts = new Map();
const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1000;

export function checkLoginRateLimit(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now - entry.windowStart > WINDOW_MS) {
    return { allowed: true };
  }
  if (entry.count >= MAX_ATTEMPTS) {
    const retryMinutes = Math.ceil((WINDOW_MS - (now - entry.windowStart)) / 60000);
    return {
      allowed: false,
      error: `बहुत अधिक गलत प्रयास। कृपया ${retryMinutes} मिनट बाद पुनः प्रयास करें।`
    };
  }
  return { allowed: true };
}

export function recordLoginFailure(ip) {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now - entry.windowStart > WINDOW_MS) {
    loginAttempts.set(ip, { count: 1, windowStart: now });
  } else {
    entry.count += 1;
  }
}

export function clearLoginFailures(ip) {
  loginAttempts.delete(ip);
}
