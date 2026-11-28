import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initDatabase, getDb } from './db/database.js';
import { ensureBootstrapData } from './db/seed.js';
import { createAuthMiddleware } from './utils/auth.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createDashboardRouter } from './routes/dashboardRoutes.js';
import { createCatalogRouter } from './routes/catalogRoutes.js';
import { createCustomerRouter } from './routes/customerRoutes.js';
import { createBookingRouter } from './routes/bookingRoutes.js';
import { createInvoiceRouter } from './routes/invoiceRoutes.js';
import { createReportRouter } from './routes/reportRoutes.js';
import { createSettingsRouter } from './routes/settingsRoutes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');

/**
 * Create and configure the Express application.
 * @param {{ dbPath?: string }} [options]
 */
export function createApp(options = {}) {
  const db = initDatabase(options.dbPath);
  ensureBootstrapData(db);

  const app = express();

  // Security headers
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '1mb' }));

  const requireAuth = createAuthMiddleware(getDb);

  // Health endpoint
  app.get('/api/health', (req, res) => {
    res.json({ ok: true, service: 'maurya-tent-house-admin' });
  });

  // Public auth routes + protected routes
  app.use('/api/auth', createAuthRouter(getDb, requireAuth));
  app.use('/api/dashboard', requireAuth, createDashboardRouter(getDb));
  app.use('/api', requireAuth, createCatalogRouter(getDb));
  app.use('/api/customers', requireAuth, createCustomerRouter(getDb));
  app.use('/api/bookings', requireAuth, createBookingRouter(getDb));
  app.use('/api/invoices', requireAuth, createInvoiceRouter(getDb));
  app.use('/api/reports', requireAuth, createReportRouter(getDb));
  app.use('/api/settings', requireAuth, createSettingsRouter(getDb));

  // Static frontend
  app.use(express.static(PUBLIC_DIR));
  app.get('/{*splat}', (req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'API मार्ग नहीं मिला।' });
    }
    res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  });

  // Global error handler
  app.use((err, req, res, _next) => {
    console.error('Unhandled error:', err);
    res.status(500).json({ error: 'सर्वर में त्रुटि हुई। कृपया पुनः प्रयास करें।' });
  });

  return { app, db };
}
