import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { db } from '../db/database.js';

const JWT_SECRET = process.env.JWT_SECRET || 'reclaim-ai-local-session-secret-2026-v1';
const COOKIE_NAME = 'reclaim_session';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  avatar_url: string | null;
  phone: string;
  campus: string;
  preferred_contact: string;
  email_notifications: number;
  push_notifications: number;
  is_demo: number;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

interface SessionTokenPayload {
  sub?: string;
  role?: string;
  email?: string;
  name?: string;
  campus?: string;
  avatar_url?: string | null;
}

export function signToken(
  userId: string,
  role: string,
  profile?: { email?: string; name?: string; campus?: string; avatar_url?: string | null }
): string {
  return jwt.sign(
    {
      sub: userId,
      role,
      ...(profile?.email ? { email: profile.email } : {}),
      ...(profile?.name ? { name: profile.name } : {}),
      ...(profile?.campus ? { campus: profile.campus } : {}),
      ...(profile?.avatar_url ? { avatar_url: profile.avatar_url } : {}),
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

export function setAuthCookie(req: Request, res: Response, token: string): void {
  const isHttps = Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearAuthCookie(res: Response): void {
  res.clearCookie(COOKIE_NAME, { path: '/' });
}

function extractToken(req: Request): string | null {
  if (req.cookies && req.cookies[COOKIE_NAME]) {
    return req.cookies[COOKIE_NAME];
  }
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  return null;
}

function getUserById(userId: string): AuthUser | undefined {
  const row = db
    .prepare(
      `SELECT id, name, email, role, avatar_url, phone, campus, preferred_contact,
              email_notifications, push_notifications, is_demo
       FROM users WHERE id = ?`
    )
    .get(userId) as unknown as AuthUser | undefined;
  return row;
}

/**
 * Rehydrates a cryptographically verified session user on fresh serverless instances
 * when the user authenticated via Firebase or holds a valid signed JWT.
 */
function ensureUserFromVerifiedPayload(payload: SessionTokenPayload): AuthUser | undefined {
  if (!payload.sub) return undefined;
  const existing = getUserById(payload.sub);
  if (existing) return existing;

  if (!payload.email) return undefined;
  const email = payload.email.toLowerCase();
  const byEmail = db
    .prepare(
      `SELECT id, name, email, role, avatar_url, phone, campus, preferred_contact,
              email_notifications, push_notifications, is_demo
       FROM users WHERE email = ?`
    )
    .get(email) as unknown as AuthUser | undefined;
  if (byEmail) return byEmail;

  try {
    const now = new Date().toISOString();
    const safeRole = payload.role === 'admin' ? 'admin' : 'user';
    db.prepare(
      `INSERT OR IGNORE INTO users (id, name, email, password_hash, role, avatar_url, campus, is_demo, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(
      payload.sub,
      payload.name || email.split('@')[0] || 'RECLAIM Member',
      email,
      'firebase_managed_account',
      safeRole,
      payload.avatar_url || null,
      payload.campus || "St. Mary's Rehabilitation University",
      now
    );
    return getUserById(payload.sub);
  } catch {
    return undefined;
  }
}

export function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    next();
    return;
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET) as SessionTokenPayload;
    const user = ensureUserFromVerifiedPayload(payload);
    if (user) req.user = user;
  } catch {
    // Invalid token ignored in optionalAuth
  }
  next();
}

export function requireAuth(req: AuthRequest, res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET) as SessionTokenPayload;
    if (!payload.sub) {
      res.status(401).json({ error: 'Invalid session' });
      return;
    }
    const user = ensureUserFromVerifiedPayload(payload);
    if (!user) {
      res.status(401).json({ error: 'Account no longer exists' });
      return;
    }
    req.user = user;
    next();
  } catch {
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
}
