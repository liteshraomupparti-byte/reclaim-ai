import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

import { initSchema } from './db/database.js';
import { seedDemoData } from './db/seed.js';
import { uploadsDir } from './middleware/upload.js';
import authRoutes from './routes/auth.js';
import reportRoutes from './routes/reports.js';
import matchRoutes from './routes/matches.js';
import verificationRoutes from './routes/verification.js';
import recoveryRoutes from './routes/recovery.js';
import assistantRoutes from './routes/assistant.js';
import notificationRoutes from './routes/notifications.js';
import locationRoutes from './routes/locations.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

initSchema();
seedDemoData();

const app = express();
const PORT = Number(process.env.PORT || 4000);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: false,
  })
);
app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(cookieParser());
app.use(express.json({ limit: '4mb' }));
app.use(express.urlencoded({ extended: true, limit: '4mb' }));

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api', apiLimiter);

// Serve uploaded item images securely
app.use('/uploads', express.static(uploadsDir));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'RECLAIM AI' });
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/matches', matchRoutes);
app.use('/api/verification', verificationRoutes);
app.use('/api/recovery', recoveryRoutes);
app.use('/api/assistant', assistantRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/locations', locationRoutes);

// Serve built frontend when running standalone Node server
if (!process.env.VERCEL) {
  const distDir = path.resolve(__dirname, '../dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }
}

// Global error handler
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(400).json({ error: err.message || 'Something went wrong. Please try again.' });
});

if (!process.env.VERCEL && !process.env.RECLAIM_TEST_MODE) {
  app.listen(PORT, '127.0.0.1', () => {
    console.log(`RECLAIM AI server listening on http://127.0.0.1:${PORT}`);
  });
}

export default app;
