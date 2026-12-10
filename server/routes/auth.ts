import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db, createAuditLog } from '../db/database.js';
import {
  clearAuthCookie,
  requireAuth,
  setAuthCookie,
  signToken,
  type AuthRequest,
} from '../middleware/auth.js';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(120),
  campus: z.string().trim().max(100).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

const firebaseExchangeSchema = z.object({
  idToken: z.string().min(20, 'Valid authentication token is required'),
  name: z.string().trim().max(100).optional(),
  campus: z.string().trim().max(120).optional(),
});

interface VerifiedFirebaseAccount {
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string | null;
  emailVerified: boolean;
}

/**
 * Cryptographically verifies a Firebase Auth ID token directly via Google's
 * Identity Toolkit `accounts:lookup` endpoint.
 */
async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseAccount | null> {
  const apiKey = (
    process.env.FIREBASE_WEB_API_KEY ||
    process.env.VITE_FIREBASE_API_KEY ||
    ''
  ).trim();

  if (!apiKey) return null;

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(10000),
      }
    );

    if (!resp.ok) return null;

    const data = (await resp.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        displayName?: string;
        photoUrl?: string;
        emailVerified?: boolean;
      }>;
    };

    const acct = data.users?.[0];
    if (!acct?.localId || !acct?.email) return null;

    return {
      uid: acct.localId,
      email: acct.email.toLowerCase(),
      displayName: acct.displayName || '',
      photoUrl: acct.photoUrl || null,
      emailVerified: Boolean(acct.emailVerified),
    };
  } catch {
    return null;
  }
}

// Exchange a verified Firebase ID Token (Email/Password or Google Sign-In) for a session
router.post('/firebase', async (req, res) => {
  const parsed = firebaseExchangeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Firebase token' });
    return;
  }

  const verified = await verifyFirebaseIdToken(parsed.data.idToken);
  if (!verified) {
    res.status(401).json({ error: 'Unable to verify Firebase authentication token. Please sign in again.' });
    return;
  }

  const email = verified.email;
  const resolvedName =
    parsed.data.name?.trim() ||
    verified.displayName.trim() ||
    email.split('@')[0] ||
    'RECLAIM Member';
  const resolvedCampus = parsed.data.campus?.trim() || "St. Mary's Rehabilitation University";

  let row = db
    .prepare(
      `SELECT id, name, email, role, avatar_url, phone, campus, preferred_contact,
              email_notifications, push_notifications, is_demo
       FROM users WHERE id = ? OR email = ?`
    )
    .get(verified.uid, email) as unknown as
    | {
        id: string;
        name: string;
        email: string;
        role: string;
        avatar_url: string | null;
        phone: string;
        campus: string;
        preferred_contact: string;
        email_notifications: number;
        push_notifications: number;
        is_demo: number;
      }
    | undefined;

  if (!row) {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, role, avatar_url, campus, is_demo, created_at)
       VALUES (?, ?, ?, 'firebase_managed_account', 'user', ?, ?, 0, ?)`
    ).run(verified.uid, resolvedName, email, verified.photoUrl, resolvedCampus, now);

    row = db
      .prepare(
        `SELECT id, name, email, role, avatar_url, phone, campus, preferred_contact,
                email_notifications, push_notifications, is_demo
         FROM users WHERE id = ?`
      )
      .get(verified.uid) as unknown as typeof row;

    createAuditLog(verified.uid, resolvedName, 'firebase_user_registered', 'user', verified.uid, email);
  } else {
    const nextAvatar = verified.photoUrl || row.avatar_url;
    const nextName = row.name && row.name !== email.split('@')[0] ? row.name : resolvedName;
    if (nextAvatar !== row.avatar_url || nextName !== row.name) {
      db.prepare('UPDATE users SET name = ?, avatar_url = ? WHERE id = ?').run(nextName, nextAvatar, row.id);
      row = { ...row, name: nextName, avatar_url: nextAvatar };
    }
    createAuditLog(row.id, row.name, 'firebase_user_login', 'user', row.id, email);
  }

  if (!row) {
    res.status(500).json({ error: 'Failed to create user session' });
    return;
  }

  const token = signToken(row.id, row.role, {
    email: row.email,
    name: row.name,
    campus: row.campus,
    avatar_url: row.avatar_url,
  });
  setAuthCookie(req, res, token);

  res.json({ user: row, token });
});

router.post('/register', (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
    return;
  }

  const { name, password, campus } = parsed.data;
  const email = parsed.data.email.toLowerCase();

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists' });
    return;
  }

  const id = `usr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const hash = bcrypt.hashSync(password, 10);
  const now = new Date().toISOString();
  const userCampus = campus || "St. Mary's Rehabilitation University";

  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, role, campus, is_demo, created_at)
     VALUES (?, ?, ?, ?, 'user', ?, 0, ?)`
  ).run(id, name, email, hash, userCampus, now);

  const token = signToken(id, 'user', { email, name, campus: userCampus });
  setAuthCookie(req, res, token);
  createAuditLog(id, name, 'user_registered', 'user', id, email);

  const user = db
    .prepare(
      `SELECT id, name, email, role, avatar_url, phone, campus, preferred_contact,
              email_notifications, push_notifications, is_demo
       FROM users WHERE id = ?`
    )
    .get(id);

  res.status(201).json({ user, token });
});

router.post('/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as unknown as
    | {
        id: string;
        name: string;
        email: string;
        password_hash: string;
        role: string;
        avatar_url: string | null;
        phone: string;
        campus: string;
        preferred_contact: string;
        email_notifications: number;
        push_notifications: number;
        is_demo: number;
      }
    | undefined;

  if (!row || !row.password_hash.startsWith('$2') || !bcrypt.compareSync(parsed.data.password, row.password_hash)) {
    res.status(401).json({ error: 'Incorrect email or password' });
    return;
  }

  const token = signToken(row.id, row.role, {
    email: row.email,
    name: row.name,
    campus: row.campus,
    avatar_url: row.avatar_url,
  });
  setAuthCookie(req, res, token);
  createAuditLog(row.id, row.name, 'user_login', 'user', row.id);

  const { password_hash: _pw, ...safeUser } = row;
  res.json({ user: safeUser, token });
});

// Controlled Demo Persona Switcher (Owner or Finder)
router.post('/demo-login', (req, res) => {
  const persona = String(req.body?.persona || 'owner');
  const emailMap: Record<string, string> = {
    owner: 'maya@reclaim.ai',
    finder: 'liam@reclaim.ai',
  };
  const email = emailMap[persona] || emailMap.owner;

  const row = db
    .prepare(
      `SELECT id, name, email, role, avatar_url, phone, campus, preferred_contact,
              email_notifications, push_notifications, is_demo
       FROM users WHERE email = ?`
    )
    .get(email) as unknown as {
      id: string;
      role: string;
      name: string;
      email: string;
      campus: string;
      avatar_url: string | null;
    } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Demo workspace unavailable' });
    return;
  }

  const token = signToken(row.id, row.role, {
    email: row.email,
    name: row.name,
    campus: row.campus,
    avatar_url: row.avatar_url,
  });
  setAuthCookie(req, res, token);
  createAuditLog(row.id, row.name, 'demo_session_started', 'user', row.id, persona);
  res.json({ user: row, token });
});

router.post('/logout', (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ user: req.user });
});

router.patch('/profile', requireAuth, (req: AuthRequest, res) => {
  const schema = z.object({
    name: z.string().trim().min(2).max(80).optional(),
    phone: z.string().trim().max(40).optional(),
    campus: z.string().trim().max(100).optional(),
    preferred_contact: z.enum(['in_app', 'email', 'phone']).optional(),
    email_notifications: z.boolean().optional(),
    push_notifications: z.boolean().optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update' });
    return;
  }

  const u = req.user!;
  const d = parsed.data;
  db.prepare(
    `UPDATE users
     SET name = ?, phone = ?, campus = ?, preferred_contact = ?,
         email_notifications = ?, push_notifications = ?
     WHERE id = ?`
  ).run(
    d.name ?? u.name,
    d.phone ?? u.phone,
    d.campus ?? u.campus,
    d.preferred_contact ?? u.preferred_contact,
    d.email_notifications !== undefined ? (d.email_notifications ? 1 : 0) : u.email_notifications,
    d.push_notifications !== undefined ? (d.push_notifications ? 1 : 0) : u.push_notifications,
    u.id
  );

  const updated = db
    .prepare(
      `SELECT id, name, email, role, avatar_url, phone, campus, preferred_contact,
              email_notifications, push_notifications, is_demo
       FROM users WHERE id = ?`
    )
    .get(u.id);

  res.json({ user: updated });
});

router.post('/forgot-password', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    res.status(400).json({ error: 'Please provide a valid email address' });
    return;
  }

  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (user) {
    const id = `rst_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expires = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    db.prepare(
      `INSERT INTO password_resets (id, email, code, expires_at, used, created_at)
       VALUES (?, ?, ?, ?, 0, ?)`
    ).run(id, email, code, expires, new Date().toISOString());
  }

  res.json({
    ok: true,
    message: 'If an account matches that email, password reset instructions have been dispatched.',
  });
});

export default router;
