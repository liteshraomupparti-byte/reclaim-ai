import { Router } from 'express';
import { z } from 'zod';
import { db, createAuditLog } from '../db/database.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';
import { encodeGeohash, isValidCoordinates } from '../services/geohash.js';

const router = Router();

const locationSchema = z.object({
  name: z.string().trim().min(2, 'Location name is required').max(120),
  category: z.string().trim().min(2).max(60).default('Building'),
  description: z.string().trim().max(500).optional().default(''),
  address: z.string().trim().max(300).optional().default("St. Mary's Rehabilitation University, Deshmukhi, Telangana 508284"),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

// List or search custom campus locations dataset
router.get('/', requireAuth, (req: AuthRequest, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const rows = db
    .prepare('SELECT * FROM campus_locations ORDER BY verified DESC, name ASC LIMIT 100')
    .all() as unknown as Array<Record<string, unknown>>;

  const filtered = q
    ? rows.filter((r) =>
        `${r.name} ${r.category} ${r.description} ${r.address}`.toLowerCase().includes(q)
      )
    : rows;

  res.json({ locations: filtered });
});

// Add a pinned internal campus building (Academic Block, Library, Hostel, Cafeteria, etc.)
router.post('/', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  const parsed = locationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid campus location data' });
    return;
  }

  const d = parsed.data;
  if (!isValidCoordinates(d.lat, d.lng)) {
    res.status(400).json({ error: 'Valid geographic coordinates are required' });
    return;
  }

  const id = `loc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const geohash = encodeGeohash(d.lat, d.lng, 7);
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO campus_locations (
      id, name, category, description, address, lat, lng, geohash, google_place_id, verified, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', 1, ?, ?, ?)`
  ).run(id, d.name, d.category, d.description, d.address, d.lat, d.lng, geohash, u.id, now, now);

  createAuditLog(u.id, u.name, 'add_campus_location', 'campus_location', id, d.name);

  const created = db.prepare('SELECT * FROM campus_locations WHERE id = ?').get(id);
  res.status(201).json({ location: created });
});

// Update an existing campus location
router.patch('/:id', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  const locId = String(req.params.id);
  const existing = db.prepare('SELECT * FROM campus_locations WHERE id = ?').get(locId) as unknown as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Campus location not found' });
    return;
  }

  const parsed = locationSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update' });
    return;
  }

  const d = parsed.data;
  const lat = d.lat ?? Number(existing.lat);
  const lng = d.lng ?? Number(existing.lng);
  if (!isValidCoordinates(lat, lng)) {
    res.status(400).json({ error: 'Invalid coordinates' });
    return;
  }

  const geohash = encodeGeohash(lat, lng, 7);
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE campus_locations
     SET name = ?, category = ?, description = ?, address = ?, lat = ?, lng = ?, geohash = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    d.name ?? String(existing.name),
    d.category ?? String(existing.category),
    d.description ?? String(existing.description || ''),
    d.address ?? String(existing.address || ''),
    lat,
    lng,
    geohash,
    now,
    locId
  );

  createAuditLog(u.id, u.name, 'update_campus_location', 'campus_location', locId, d.name || String(existing.name));
  const updated = db.prepare('SELECT * FROM campus_locations WHERE id = ?').get(locId);
  res.json({ location: updated });
});

export default router;
