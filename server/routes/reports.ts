import { Router } from 'express';
import { z } from 'zod';
import { db, createAuditLog } from '../db/database.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';
import { upload } from '../middleware/upload.js';
import { analyzeItemImage, resolveCampusCoordinates } from '../services/aiEngine.js';
import { encodeGeohash, haversineMeters, isValidCoordinates, obfuscatePublicCoordinate } from '../services/geohash.js';
import { getReportImages, runMatchingForReport } from '../services/matchingService.js';

const router = Router();

const reportCreateSchema = z.object({
  type: z.enum(['lost', 'found']),
  title: z.string().trim().min(2, 'Item title is required').max(120),
  category: z.string().trim().min(2, 'Category is required').max(60),
  description: z.string().trim().min(8, 'Please add a short description').max(2000),
  brand: z.string().trim().max(80).optional().default(''),
  color: z.string().trim().max(50).optional().default(''),
  distinguishing_features: z.string().trim().max(500).optional().default(''),
  private_details: z.string().max(2000).optional().default(''),
  location_campus: z.string().trim().min(2).max(120),
  location_area: z.string().trim().min(2).max(120),
  location_detail: z.string().trim().max(240).optional().default(''),
  location_address: z.string().trim().max(300).optional().default(''),
  location_lat: z.coerce.number().min(-90).max(90).optional(),
  location_lng: z.coerce.number().min(-180).max(180).optional(),
  event_date: z.string().min(4),
  contact_preference: z.string().trim().max(40).optional().default('in_app'),
  handover_availability: z.string().trim().max(240).optional().default(''),
  current_item_status: z.string().trim().max(60).optional().default('with_finder'),
});

function serializeReport(row: Record<string, unknown>, viewerId: string, viewerRole: string) {
  const isOwner = row.user_id === viewerId;
  const isAdmin = viewerRole === 'admin';
  const images = getReportImages(String(row.id));

  const rawLat = Number(row.location_lat);
  const rawLng = Number(row.location_lng);
  const hasCoords = isValidCoordinates(rawLat, rawLng);
  // Protect exact sensitive found-item coordinates from non-owners
  const publicCoords = hasCoords
    ? !isOwner && row.type === 'found'
      ? obfuscatePublicCoordinate(String(row.id), rawLat, rawLng)
      : { lat: rawLat, lng: rawLng }
    : null;

  return {
    id: row.id,
    user_id: row.user_id,
    type: row.type,
    title: row.title,
    category: row.category,
    description: row.description,
    brand: row.brand,
    color: row.color,
    distinguishing_features: row.distinguishing_features,
    // Strictly hide finder's private verification vault from non-owners
    private_details: isOwner || isAdmin ? row.private_details : undefined,
    has_private_verification: Boolean(row.private_details && String(row.private_details).trim().length > 0),
    location_campus: row.location_campus,
    location_area: row.location_area,
    location_detail: row.location_detail,
    location_address: row.location_address || `${row.location_area}, ${row.location_campus}`,
    location_lat: publicCoords?.lat ?? null,
    location_lng: publicCoords?.lng ?? null,
    location_geohash: row.location_geohash || '',
    event_date: row.event_date,
    contact_preference: isOwner || isAdmin ? row.contact_preference : undefined,
    handover_availability: row.handover_availability,
    current_item_status: row.current_item_status,
    status: row.status,
    flagged: Boolean(row.flagged),
    ai_tags: (() => {
      try {
        return JSON.parse(String(row.ai_tags || '[]'));
      } catch {
        return [];
      }
    })(),
    ai_summary: row.ai_summary,
    is_demo: Boolean(row.is_demo),
    is_owner: isOwner,
    created_at: row.created_at,
    updated_at: row.updated_at,
    images: images.map((img) => ({ id: img.id, url: img.url })),
  };
}

// Dashboard overview stats + recent activity + top matches
router.get('/dashboard/summary', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  const myReports = db
    .prepare('SELECT * FROM reports WHERE user_id = ? ORDER BY created_at DESC')
    .all(u.id) as unknown as Array<Record<string, unknown>>;

  const activeReports = myReports.filter((r) => !['recovered', 'closed'].includes(String(r.status))).length;
  const recoveredCount = myReports.filter((r) => r.status === 'recovered').length;

  const matches = db
    .prepare(
      `SELECT m.*,
              l.title AS lost_title, l.category AS lost_category, l.location_area AS lost_area, l.user_id AS lost_user_id,
              f.title AS found_title, f.category AS found_category, f.location_area AS found_area, f.event_date AS found_date, f.user_id AS found_user_id
       FROM ai_matches m
       JOIN reports l ON m.lost_report_id = l.id
       JOIN reports f ON m.found_report_id = f.id
       WHERE (l.user_id = ? OR f.user_id = ?)
         AND m.status != 'dismissed'
       ORDER BY m.overall_score DESC
       LIMIT 6`
    )
    .all(u.id, u.id) as unknown as Array<Record<string, unknown>>;

  const pendingVerifications = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM verification_sessions
       WHERE (requester_user_id = ? OR finder_user_id = ?) AND status IN ('pending', 'escalated')`
    )
    .get(u.id, u.id) as unknown as { cnt: number };

  const recentNotifications = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 6')
    .all(u.id);

  const enrichedMatches = matches.map((m) => {
    const foundImgs = getReportImages(String(m.found_report_id));
    const lostImgs = getReportImages(String(m.lost_report_id));
    return {
      id: m.id,
      overall_score: m.overall_score,
      image_score: m.image_score,
      description_score: m.description_score,
      location_score: m.location_score,
      time_score: m.time_score,
      summary_reason: m.summary_reason,
      status: m.status,
      lost_report_id: m.lost_report_id,
      found_report_id: m.found_report_id,
      lost_title: m.lost_title,
      found_title: m.found_title,
      category: m.found_category,
      location: m.found_area,
      date: m.found_date,
      image_url: foundImgs[0]?.url || lostImgs[0]?.url || null,
      is_owner_of_lost: m.lost_user_id === u.id,
    };
  });

  res.json({
    stats: {
      activeReports,
      potentialMatches: matches.filter((m) => m.status !== 'recovered').length,
      pendingVerifications: pendingVerifications?.cnt || 0,
      recovered: recoveredCount,
    },
    potentialMatches: enrichedMatches,
    recentReports: myReports.slice(0, 4).map((r) => serializeReport(r, u.id, u.role)),
    recentActivity: recentNotifications,
  });
});

// Analyze uploaded photo before submitting form (smart autofill)
router.post('/analyze-image', requireAuth, upload.single('image'), async (req: AuthRequest, res) => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Please upload an image to analyze' });
      return;
    }
    const analysis = await analyzeItemImage(file.path, file.originalname, String(req.body?.hint || ''));
    res.json({
      analysis,
      imageUrl: `/uploads/${file.filename}`,
    });
  } catch {
    res.status(500).json({ error: 'Unable to analyze image right now' });
  }
});

// Efficient geo-bounded query for Discover Map (bounding box, radius, filters, privacy protection)
router.get('/map', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  const north = req.query.north !== undefined ? Number(req.query.north) : null;
  const south = req.query.south !== undefined ? Number(req.query.south) : null;
  const east = req.query.east !== undefined ? Number(req.query.east) : null;
  const west = req.query.west !== undefined ? Number(req.query.west) : null;
  const userLat = req.query.lat !== undefined ? Number(req.query.lat) : null;
  const userLng = req.query.lng !== undefined ? Number(req.query.lng) : null;
  const category = req.query.category ? String(req.query.category) : 'All';
  const dateRange = req.query.dateRange ? String(req.query.dateRange) : 'all';
  const showLost = req.query.lost !== 'false';
  const showFound = req.query.found !== 'false';
  const showMatches = req.query.matches !== 'false';

  let sql = `SELECT * FROM reports
             WHERE flagged = 0
               AND is_demo = 0
               AND status NOT IN ('recovered', 'closed')
               AND location_lat IS NOT NULL
               AND location_lng IS NOT NULL`;
  const params: (string | number)[] = [];

  if (
    north !== null && south !== null && east !== null && west !== null &&
    Number.isFinite(north) && Number.isFinite(south) && Number.isFinite(east) && Number.isFinite(west)
  ) {
    sql += ' AND location_lat BETWEEN ? AND ? AND location_lng BETWEEN ? AND ?';
    params.push(Math.min(south, north), Math.max(south, north), Math.min(west, east), Math.max(west, east));
  }

  if (category && category !== 'All') {
    sql += ' AND category = ?';
    params.push(category);
  }

  sql += ' ORDER BY created_at DESC LIMIT 150';
  const rows = db.prepare(sql).all(...params) as unknown as Array<Record<string, unknown>>;

  // Gather active potential matches for this user so matched reports display purple markers
  const userMatches = db
    .prepare(
      `SELECT m.id, m.lost_report_id, m.found_report_id, m.overall_score, m.distance_meters, m.summary_reason, m.status,
              l.user_id AS lost_user_id, f.user_id AS found_user_id
       FROM ai_matches m
       JOIN reports l ON m.lost_report_id = l.id
       JOIN reports f ON m.found_report_id = f.id
       WHERE (l.user_id = ? OR f.user_id = ?)
         AND m.status NOT IN ('dismissed', 'recovered')`
    )
    .all(u.id, u.id) as unknown as Array<Record<string, unknown>>;

  const matchByReportId = new Map<string, Record<string, unknown>>();
  for (const m of userMatches) {
    const lostId = String(m.lost_report_id);
    const foundId = String(m.found_report_id);
    const prevL = matchByReportId.get(lostId);
    if (!prevL || Number(m.overall_score) > Number(prevL.overall_score)) matchByReportId.set(lostId, m);
    const prevF = matchByReportId.get(foundId);
    if (!prevF || Number(m.overall_score) > Number(prevF.overall_score)) matchByReportId.set(foundId, m);
  }

  const now = Date.now();
  const maxAgeMs =
    dateRange === '24h'
      ? 24 * 3600 * 1000
      : dateRange === '7d'
        ? 7 * 24 * 3600 * 1000
        : dateRange === '30d'
          ? 30 * 24 * 3600 * 1000
          : null;

  const markers = [];
  for (const row of rows) {
    if (maxAgeMs) {
      const t = new Date(String(row.event_date)).getTime();
      if (!Number.isNaN(t) && now - t > maxAgeMs) continue;
    }

    const reportId = String(row.id);
    const reportType = String(row.type) as 'lost' | 'found';
    const matchInfo = matchByReportId.get(reportId);
    const markerKind: 'lost' | 'found' | 'match' = matchInfo ? 'match' : reportType;

    if (markerKind === 'lost' && !showLost) continue;
    if (markerKind === 'found' && !showFound) continue;
    if (markerKind === 'match' && !showMatches) continue;

    const isOwner = row.user_id === u.id;
    const rawLat = Number(row.location_lat);
    const rawLng = Number(row.location_lng);
    // Privacy protection: approximate coordinates for other users' found items
    const coords =
      !isOwner && reportType === 'found'
        ? obfuscatePublicCoordinate(reportId, rawLat, rawLng)
        : { lat: rawLat, lng: rawLng };

    const distanceFromUser =
      userLat !== null && userLng !== null && isValidCoordinates(userLat, userLng)
        ? haversineMeters(userLat, userLng, coords.lat, coords.lng)
        : null;

    const images = getReportImages(reportId);

    markers.push({
      id: reportId,
      type: reportType,
      markerKind,
      title: String(row.title),
      category: String(row.category),
      description: String(row.description).slice(0, 160),
      color: String(row.color || ''),
      brand: String(row.brand || ''),
      status: String(row.status),
      location_area: String(row.location_area),
      location_campus: String(row.location_campus),
      location_address: String(row.location_address || `${row.location_area}, ${row.location_campus}`),
      lat: coords.lat,
      lng: coords.lng,
      geohash: String(row.location_geohash || ''),
      is_approximate_location: !isOwner && reportType === 'found',
      event_date: String(row.event_date),
      image_url: images[0]?.url || null,
      distance_from_user: distanceFromUser,
      is_owner: isOwner,
      match: matchInfo
        ? {
            id: String(matchInfo.id),
            overall_score: Number(matchInfo.overall_score),
            distance_meters: matchInfo.distance_meters !== null ? Number(matchInfo.distance_meters) : null,
            summary_reason: String(matchInfo.summary_reason),
            can_verify: matchInfo.lost_user_id === u.id,
          }
        : null,
    });
  }

  res.json({
    markers,
    counts: {
      total: markers.length,
      lost: markers.filter((m) => m.markerKind === 'lost').length,
      found: markers.filter((m) => m.markerKind === 'found').length,
      matches: markers.filter((m) => m.markerKind === 'match').length,
    },
  });
});

// List reports (mine or public filtered)
router.get('/', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  const scope = String(req.query.scope || 'mine');
  const type = req.query.type ? String(req.query.type) : undefined;
  const category = req.query.category ? String(req.query.category) : undefined;
  const q = req.query.q ? String(req.query.q).trim().toLowerCase() : '';

  let sql = 'SELECT * FROM reports WHERE flagged = 0';
  const params: (string | number)[] = [];

  if (scope === 'mine') {
    sql += ' AND user_id = ?';
    params.push(u.id);
  } else {
    // Public community feed shows all real user reports stored in the database for everyone
    sql += " AND is_demo = 0 AND status NOT IN ('recovered', 'closed')";
  }

  if (type === 'lost' || type === 'found') {
    sql += ' AND type = ?';
    params.push(type);
  }
  if (category && category !== 'All') {
    sql += ' AND category = ?';
    params.push(category);
  }

  sql += ' ORDER BY created_at DESC LIMIT 80';
  const rows = db.prepare(sql).all(...params) as unknown as Array<Record<string, unknown>>;

  const filtered = q
    ? rows.filter((r) =>
        `${r.title} ${r.category} ${r.description} ${r.brand} ${r.color} ${r.location_area}`
          .toLowerCase()
          .includes(q)
      )
    : rows;

  res.json({
    reports: filtered.map((r) => serializeReport(r, u.id, u.role)),
  });
});

// Get single item report details + related match + recovery case
router.get('/:id', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  const row = db.prepare('SELECT * FROM reports WHERE id = ?').get(String(req.params.id)) as unknown as
    | Record<string, unknown>
    | undefined;

  if (!row) {
    res.status(404).json({ error: 'Report not found' });
    return;
  }

  const report = serializeReport(row, u.id, u.role);

  const relatedMatches = db
    .prepare(
      `SELECT m.*,
              l.title AS lost_title, l.user_id AS lost_user_id, l.location_area AS lost_area,
              f.title AS found_title, f.user_id AS found_user_id, f.location_area AS found_area
       FROM ai_matches m
       JOIN reports l ON m.lost_report_id = l.id
       JOIN reports f ON m.found_report_id = f.id
       WHERE (m.lost_report_id = ? OR m.found_report_id = ?)
         AND (l.user_id = ? OR f.user_id = ? OR ? = 'admin')
       ORDER BY m.overall_score DESC`
    )
    .all(String(row.id), String(row.id), u.id, u.id, u.role) as unknown as Array<Record<string, unknown>>;

  const matchesWithCases = relatedMatches.map((m) => {
    const verification = db
      .prepare('SELECT id, status, confidence_score, updated_at FROM verification_sessions WHERE match_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(String(m.id)) as unknown as Record<string, unknown> | undefined;
    const recovery = db
      .prepare('SELECT id, status FROM recovery_cases WHERE match_id = ?')
      .get(String(m.id)) as unknown as Record<string, unknown> | undefined;
    return {
      ...m,
      explanation: (() => {
        try {
          return JSON.parse(String(m.explanation || '[]'));
        } catch {
          return [];
        }
      })(),
      verification: verification || null,
      recovery: recovery || null,
      can_verify: m.lost_user_id === u.id,
    };
  });

  res.json({ report, matches: matchesWithCases });
});

// Create lost or found report with optional multiple images
router.post('/', requireAuth, upload.array('images', 5), async (req: AuthRequest, res) => {
  const u = req.user!;
  const parsed = reportCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please complete all required fields' });
    return;
  }

  const d = parsed.data;
  const id = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();
  const fallbackCoords = resolveCampusCoordinates(d.location_campus, d.location_area);
  const coords = isValidCoordinates(d.location_lat, d.location_lng)
    ? { lat: Number(d.location_lat), lng: Number(d.location_lng) }
    : fallbackCoords;
  const geohash = encodeGeohash(coords.lat, coords.lng, 7);
  const address = d.location_address || `${d.location_area}, ${d.location_campus}`;

  const files = (req.files as Express.Multer.File[]) || [];
  const extractedTags = new Set<string>(
    [d.category, d.color, d.brand]
      .filter(Boolean)
      .map((t) => t.toLowerCase())
  );

  const analyzedImages: Array<{ file: Express.Multer.File; features: Record<string, unknown> }> = [];
  for (const file of files) {
    const vision = await analyzeItemImage(file.path, file.originalname, `${d.title} ${d.description}`);
    for (const tag of vision.visualTags) extractedTags.add(tag.toLowerCase());
    analyzedImages.push({ file, features: vision as unknown as Record<string, unknown> });
  }

  db.prepare(
    `INSERT INTO reports (
      id, user_id, type, title, category, description, brand, color, distinguishing_features,
      private_details, location_campus, location_area, location_detail, location_address,
      location_lat, location_lng, location_geohash,
      event_date, contact_preference, handover_availability, current_item_status, status, ai_tags,
      ai_summary, is_demo, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'reported', ?, ?, ?, ?, ?)`
  ).run(
    id,
    u.id,
    d.type,
    d.title,
    d.category,
    d.description,
    d.brand,
    d.color,
    d.distinguishing_features,
    d.private_details,
    d.location_campus,
    d.location_area,
    d.location_detail,
    address,
    coords.lat,
    coords.lng,
    geohash,
    d.event_date,
    d.contact_preference,
    d.handover_availability,
    d.current_item_status,
    JSON.stringify(Array.from(extractedTags)),
    `${d.color || ''} ${d.title} near ${d.location_area}`.trim(),
    0,
    now,
    now
  );

  const insertImg = db.prepare(
    `INSERT INTO report_images (id, report_id, url, filename, mime_type, size_bytes, ai_vision_features, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const item of analyzedImages) {
    const imgId = `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    insertImg.run(
      imgId,
      id,
      `/uploads/${item.file.filename}`,
      item.file.filename,
      item.file.mimetype,
      item.file.size,
      JSON.stringify(item.features),
      now
    );
  }

  // Trigger real AI matching automatically
  const matches = runMatchingForReport(id);
  createAuditLog(u.id, u.name, `create_${d.type}_report`, 'report', id, d.title);

  const createdRow = db.prepare('SELECT * FROM reports WHERE id = ?').get(id) as unknown as Record<string, unknown>;
  res.status(201).json({
    report: serializeReport(createdRow, u.id, u.role),
    matchesFound: matches.length,
    topMatch: matches[0] || null,
  });
});

// Update status or close own report
router.patch('/:id', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  const existing = db.prepare('SELECT * FROM reports WHERE id = ?').get(String(req.params.id)) as unknown as
    | { id: string; user_id: string; status: string }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Report not found' });
    return;
  }
  if (existing.user_id !== u.id && u.role !== 'admin') {
    res.status(403).json({ error: 'You are not authorized to modify this report' });
    return;
  }

  const allowedStatuses = ['reported', 'match_found', 'verification_pending', 'ownership_verified', 'handover_scheduled', 'recovered', 'closed'];
  const status = req.body?.status && allowedStatuses.includes(req.body.status) ? req.body.status : existing.status;

  db.prepare('UPDATE reports SET status = ?, updated_at = ? WHERE id = ?').run(
    status,
    new Date().toISOString(),
    existing.id
  );

  const updated = db.prepare('SELECT * FROM reports WHERE id = ?').get(existing.id) as unknown as Record<string, unknown>;
  res.json({ report: serializeReport(updated, u.id, u.role) });
});

router.delete('/:id', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  const existing = db.prepare('SELECT id, user_id, title FROM reports WHERE id = ?').get(String(req.params.id)) as unknown as
    | { id: string; user_id: string; title: string }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Report not found' });
    return;
  }
  if (existing.user_id !== u.id && u.role !== 'admin') {
    res.status(403).json({ error: 'Not authorized to delete this report' });
    return;
  }

  db.prepare('DELETE FROM reports WHERE id = ?').run(existing.id);
  createAuditLog(u.id, u.name, 'delete_report', 'report', existing.id, existing.title);
  res.json({ ok: true });
});

export default router;
