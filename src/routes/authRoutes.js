import express from 'express';
import {
  SESSION_COOKIE_NAME,
  checkLoginRateLimit,
  clearLoginFailures,
  createSession,
  deleteSession,
  hashPassword,
  parseCookies,
  recordLoginFailure,
  verifyPassword
} from '../utils/auth.js';
import { cleanStr } from '../utils/validation.js';

export function createAuthRouter(getDb, requireAuth) {
  const router = express.Router();

  router.post('/login', (req, res) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const limit = checkLoginRateLimit(ip);
    if (!limit.allowed) {
      return res.status(429).json({ error: limit.error });
    }

    const username = cleanStr(req.body?.username);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || !password) {
      return res.status(400).json({ error: 'यूज़रनेम और पासवर्ड दोनों आवश्यक हैं।' });
    }

    const db = getDb();
    const admin = db
      .prepare('SELECT admin_id, username, full_name, password_hash, role, active FROM admins WHERE username = ?')
      .get(username);

    if (!admin || !admin.active || !verifyPassword(password, admin.password_hash)) {
      recordLoginFailure(ip);
      return res.status(401).json({ error: 'गलत यूज़रनेम या पासवर्ड।' });
    }

    clearLoginFailures(ip);
    const { rawToken, expiresAt } = createSession(db, admin.admin_id);

    res.cookie(SESSION_COOKIE_NAME, rawToken, {
      httpOnly: true,
      sameSite: 'lax',
      expires: new Date(expiresAt),
      path: '/'
    });

    res.json({
      admin: {
        admin_id: admin.admin_id,
        username: admin.username,
        full_name: admin.full_name,
        role: admin.role
      }
    });
  });

  router.post('/logout', (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const db = getDb();
    deleteSession(db, cookies[SESSION_COOKIE_NAME]);
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    res.json({ message: 'सफलतापूर्वक लॉगआउट हो गए।' });
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ admin: req.admin });
  });

  router.post('/change-password', requireAuth, (req, res) => {
    const currentPassword = typeof req.body?.current_password === 'string' ? req.body.current_password : '';
    const newPassword = typeof req.body?.new_password === 'string' ? req.body.new_password : '';

    if (!currentPassword || newPassword.length < 6) {
      return res.status(400).json({ error: 'नया पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।' });
    }

    const db = getDb();
    const admin = db
      .prepare('SELECT admin_id, password_hash FROM admins WHERE admin_id = ?')
      .get(req.admin.admin_id);

    if (!admin || !verifyPassword(currentPassword, admin.password_hash)) {
      return res.status(400).json({ error: 'वर्तमान पासवर्ड गलत है।' });
    }

    db.prepare("UPDATE admins SET password_hash = ?, updated_at = datetime('now') WHERE admin_id = ?").run(
      hashPassword(newPassword),
      req.admin.admin_id
    );

    res.json({ message: 'पासवर्ड सफलतापूर्वक बदल दिया गया।' });
  });

  return router;
}
