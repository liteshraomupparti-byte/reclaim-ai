import { Router } from 'express';
import { z } from 'zod';
import { db, createAuditLog } from '../db/database.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';
import { createNotification, getReportImages } from '../services/matchingService.js';

const router = Router();

// List recovery cases for authenticated user
router.get('/', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  const rows = db
    .prepare(
      `SELECT rc.*,
              l.title AS lost_title, l.category AS category,
              f.title AS found_title, f.location_area AS found_area,
              owner.name AS owner_name, finder.name AS finder_name
       FROM recovery_cases rc
       JOIN reports l ON rc.lost_report_id = l.id
       JOIN reports f ON rc.found_report_id = f.id
       JOIN users owner ON rc.owner_id = owner.id
       JOIN users finder ON rc.finder_id = finder.id
       WHERE rc.owner_id = ? OR rc.finder_id = ? OR ? = 'admin'
       ORDER BY rc.updated_at DESC`
    )
    .all(u.id, u.id, u.role) as unknown as Array<Record<string, unknown>>;

  const cases = rows.map((r) => ({
    ...r,
    owner_confirmed: Boolean(r.owner_confirmed),
    finder_confirmed: Boolean(r.finder_confirmed),
    timeline: JSON.parse(String(r.timeline || '[]')),
    messages: JSON.parse(String(r.messages || '[]')),
    image_url: getReportImages(String(r.found_report_id))[0]?.url || null,
    viewer_role: r.owner_id === u.id ? 'owner' : r.finder_id === u.id ? 'finder' : 'admin',
  }));

  res.json({ cases });
});

// Get single recovery case
router.get('/:id', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  const row = db
    .prepare(
      `SELECT rc.*,
              l.title AS lost_title, l.category AS category, l.location_area AS lost_area,
              f.title AS found_title, f.location_area AS found_area, f.handover_availability,
              owner.name AS owner_name, owner.email AS owner_email, owner.preferred_contact AS owner_contact,
              finder.name AS finder_name, finder.email AS finder_email, finder.preferred_contact AS finder_contact
       FROM recovery_cases rc
       JOIN reports l ON rc.lost_report_id = l.id
       JOIN reports f ON rc.found_report_id = f.id
       JOIN users owner ON rc.owner_id = owner.id
       JOIN users finder ON rc.finder_id = finder.id
       WHERE rc.id = ?`
    )
    .get(String(req.params.id)) as unknown as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Recovery case not found' });
    return;
  }

  if (row.owner_id !== u.id && row.finder_id !== u.id && u.role !== 'admin') {
    res.status(403).json({ error: 'Not authorized to view this recovery case' });
    return;
  }

  res.json({
    recoveryCase: {
      ...row,
      owner_confirmed: Boolean(row.owner_confirmed),
      finder_confirmed: Boolean(row.finder_confirmed),
      timeline: JSON.parse(String(row.timeline || '[]')),
      messages: JSON.parse(String(row.messages || '[]')),
      image_url: getReportImages(String(row.found_report_id))[0]?.url || null,
      viewer_role: row.owner_id === u.id ? 'owner' : row.finder_id === u.id ? 'finder' : 'admin',
    },
  });
});

// Schedule or update handover details
router.patch('/:id/handover', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  const schema = z.object({
    handover_location: z.string().trim().min(2).max(200),
    handover_time: z.string().trim().min(2).max(120),
    handover_notes: z.string().trim().max(500).optional().default(''),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid handover location and time' });
    return;
  }

  const rc = db.prepare('SELECT * FROM recovery_cases WHERE id = ?').get(String(req.params.id)) as unknown as
    | Record<string, unknown>
    | undefined;
  if (!rc) {
    res.status(404).json({ error: 'Recovery case not found' });
    return;
  }
  if (rc.owner_id !== u.id && rc.finder_id !== u.id && u.role !== 'admin') {
    res.status(403).json({ error: 'Not authorized' });
    return;
  }

  const now = new Date().toISOString();
  const timeline = JSON.parse(String(rc.timeline || '[]')) as Array<Record<string, string>>;
  timeline.push({
    status: 'handover_scheduled',
    label: `Handover scheduled at ${parsed.data.handover_location} (${parsed.data.handover_time})`,
    timestamp: now,
    actor: u.name,
  });

  db.prepare(
    `UPDATE recovery_cases
     SET handover_location = ?, handover_time = ?, handover_notes = ?,
         status = 'handover_scheduled', timeline = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    parsed.data.handover_location,
    parsed.data.handover_time,
    parsed.data.handover_notes,
    JSON.stringify(timeline),
    now,
    String(rc.id)
  );

  db.prepare(`UPDATE reports SET status = 'handover_scheduled', updated_at = ? WHERE id IN (?, ?)`).run(
    now,
    String(rc.lost_report_id),
    String(rc.found_report_id)
  );

  const otherUserId = rc.owner_id === u.id ? String(rc.finder_id) : String(rc.owner_id);
  createNotification({
    userId: otherUserId,
    type: 'recovery_updated',
    title: 'Handover arrangement updated',
    body: `${u.name} proposed handover at ${parsed.data.handover_location} (${parsed.data.handover_time}).`,
    actionLabel: 'View Handover',
    actionUrl: `/recovery/${rc.id}`,
    relatedId: String(rc.id),
  });

  res.json({ ok: true });
});

// Send coordination message inside recovery case
router.post('/:id/messages', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  const text = String(req.body?.text || '').trim();
  if (!text || text.length > 1000) {
    res.status(400).json({ error: 'Message cannot be empty' });
    return;
  }

  const rc = db.prepare('SELECT * FROM recovery_cases WHERE id = ?').get(String(req.params.id)) as unknown as
    | Record<string, unknown>
    | undefined;
  if (!rc) {
    res.status(404).json({ error: 'Recovery case not found' });
    return;
  }
  if (rc.owner_id !== u.id && rc.finder_id !== u.id && u.role !== 'admin') {
    res.status(403).json({ error: 'Not authorized' });
    return;
  }

  const now = new Date().toISOString();
  const messages = JSON.parse(String(rc.messages || '[]')) as Array<Record<string, string>>;
  const msg = {
    id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    sender_id: u.id,
    sender_name: u.name,
    text,
    timestamp: now,
  };
  messages.push(msg);

  db.prepare('UPDATE recovery_cases SET messages = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(messages),
    now,
    String(rc.id)
  );

  const otherUserId = rc.owner_id === u.id ? String(rc.finder_id) : String(rc.owner_id);
  createNotification({
    userId: otherUserId,
    type: 'recovery_updated',
    title: `New message from ${u.name}`,
    body: text.slice(0, 110),
    actionLabel: 'Reply',
    actionUrl: `/recovery/${rc.id}`,
    relatedId: String(rc.id),
  });

  res.status(201).json({ message: msg });
});

// Dual confirmation before marking item recovered
router.post('/:id/confirm', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  const rc = db.prepare('SELECT * FROM recovery_cases WHERE id = ?').get(String(req.params.id)) as unknown as
    | Record<string, unknown>
    | undefined;
  if (!rc) {
    res.status(404).json({ error: 'Recovery case not found' });
    return;
  }

  const isOwner = rc.owner_id === u.id;
  const isFinder = rc.finder_id === u.id;
  const isAdmin = u.role === 'admin';
  if (!isOwner && !isFinder && !isAdmin) {
    res.status(403).json({ error: 'Not authorized' });
    return;
  }

  let ownerConfirmed = Number(rc.owner_confirmed);
  let finderConfirmed = Number(rc.finder_confirmed);
  if (isOwner) ownerConfirmed = 1;
  if (isFinder) finderConfirmed = 1;
  if (isAdmin && req.body?.forceComplete) {
    ownerConfirmed = 1;
    finderConfirmed = 1;
  }

  const now = new Date().toISOString();
  const timeline = JSON.parse(String(rc.timeline || '[]')) as Array<Record<string, string>>;
  timeline.push({
    status: ownerConfirmed && finderConfirmed ? 'recovered' : 'handover_scheduled',
    label: isOwner ? 'Owner confirmed item received' : isFinder ? 'Finder confirmed item returned' : 'Administrator finalized recovery',
    timestamp: now,
    actor: u.name,
  });

  const fullyRecovered = Boolean(ownerConfirmed && finderConfirmed);
  const newStatus = fullyRecovered ? 'recovered' : String(rc.status);

  db.prepare(
    `UPDATE recovery_cases
     SET owner_confirmed = ?, finder_confirmed = ?, status = ?, timeline = ?, updated_at = ?
     WHERE id = ?`
  ).run(ownerConfirmed, finderConfirmed, newStatus, JSON.stringify(timeline), now, String(rc.id));

  if (fullyRecovered) {
    db.prepare(`UPDATE reports SET status = 'recovered', updated_at = ? WHERE id IN (?, ?)`).run(
      now,
      String(rc.lost_report_id),
      String(rc.found_report_id)
    );
    db.prepare(`UPDATE ai_matches SET status = 'recovered', updated_at = ? WHERE id = ?`).run(
      now,
      String(rc.match_id)
    );

    for (const targetId of [String(rc.owner_id), String(rc.finder_id)]) {
      createNotification({
        userId: targetId,
        type: 'item_recovered',
        title: 'Item successfully recovered!',
        body: 'Both parties confirmed the handover. This recovery case is now complete.',
        actionLabel: 'View Summary',
        actionUrl: `/recovery/${rc.id}`,
        relatedId: String(rc.id),
      });
    }
    createAuditLog(u.id, u.name, 'item_recovered', 'recovery_case', String(rc.id));
  }

  res.json({
    owner_confirmed: Boolean(ownerConfirmed),
    finder_confirmed: Boolean(finderConfirmed),
    status: newStatus,
    fullyRecovered,
  });
});

export default router;
