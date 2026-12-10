import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  const rows = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(u.id) as unknown as Array<Record<string, unknown>>;

  const unreadCount = rows.filter((n) => !n.read).length;
  res.json({
    notifications: rows.map((n) => ({ ...n, read: Boolean(n.read) })),
    unreadCount,
  });
});

router.patch('/:id/read', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  db.prepare('UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?').run(String(req.params.id), u.id);
  res.json({ ok: true });
});

router.post('/mark-all-read', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(u.id);
  res.json({ ok: true });
});

export default router;
