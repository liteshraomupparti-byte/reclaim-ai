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

export function signToken(userId: string, role: string): string {
  return jwt.sign({ sub: userId, role }, JWT_SECRET, { expiresIn: '7d' });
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

export function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    next();
    return;
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET) as { sub?: string };
    if (payload.sub) {
      const user = getUserById(payload.sub);
      if (user) req.user = user;
    }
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
    const payload = jwt.verify(token, JWT_SECRET) as { sub?: string };
    if (!payload.sub) {
      res.status(401).json({ error: 'Invalid session' });
      return;
    }
    const user = getUserById(payload.sub);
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
