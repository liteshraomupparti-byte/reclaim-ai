import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';
import { upload } from '../middleware/upload.js';
import { analyzeItemImage, computeMatchScore, type ReportLike } from '../services/aiEngine.js';
import { getReportImages } from '../services/matchingService.js';

const router = Router();

// List AI matches relevant to the authenticated user (with filters)
router.get('/', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  const category = req.query.category ? String(req.query.category) : '';
  const location = req.query.location ? String(req.query.location).toLowerCase() : '';
  const minScore = Number(req.query.minScore || 0);
  const dateRange = String(req.query.dateRange || 'all');

  const rows = db
    .prepare(
      `SELECT m.*,
              l.id AS l_id, l.title AS l_title, l.category AS l_category, l.description AS l_description,
              l.brand AS l_brand, l.color AS l_color, l.distinguishing_features AS l_features,
              l.location_campus AS l_campus, l.location_area AS l_area, l.event_date AS l_date,
              l.status AS l_status, l.user_id AS l_user_id,
              f.id AS f_id, f.title AS f_title, f.category AS f_category, f.description AS f_description,
              f.brand AS f_brand, f.color AS f_color, f.distinguishing_features AS f_features,
              f.location_campus AS f_campus, f.location_area AS f_area, f.event_date AS f_date,
              f.status AS f_status, f.user_id AS f_user_id, f.handover_availability AS f_handover
       FROM ai_matches m
       JOIN reports l ON m.lost_report_id = l.id
       JOIN reports f ON m.found_report_id = f.id
       WHERE (l.user_id = ? OR f.user_id = ? OR ? = 'admin')
         AND m.status != 'dismissed'
       ORDER BY m.overall_score DESC`
    )
    .all(u.id, u.id, u.role) as unknown as Array<Record<string, unknown>>;

  const now = Date.now();
  const filtered = rows.filter((r) => {
    if (category && category !== 'All' && r.f_category !== category && r.l_category !== category) return false;
    if (location && !`${r.f_area} ${r.l_area} ${r.f_campus}`.toLowerCase().includes(location)) return false;
    if (Number(r.overall_score) < minScore) return false;
    if (dateRange === '24h') {
      const t = new Date(String(r.f_date)).getTime();
      if (now - t > 24 * 3600 * 1000) return false;
    } else if (dateRange === '7d') {
      const t = new Date(String(r.f_date)).getTime();
      if (now - t > 7 * 24 * 3600 * 1000) return false;
    }
    return true;
  });

  const matches = filtered.map((r) => {
    const lostImgs = getReportImages(String(r.l_id));
    const foundImgs = getReportImages(String(r.f_id));
    const verification = db
      .prepare('SELECT id, status, confidence_score FROM verification_sessions WHERE match_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(String(r.id)) as unknown as Record<string, unknown> | undefined;
    const recovery = db
      .prepare('SELECT id, status FROM recovery_cases WHERE match_id = ?')
      .get(String(r.id)) as unknown as Record<string, unknown> | undefined;

    return {
      id: r.id,
      overall_score: Number(r.overall_score),
      image_score: Number(r.image_score),
      description_score: Number(r.description_score),
      location_score: Number(r.location_score),
      time_score: Number(r.time_score),
      category_score: Number(r.category_score),
      distance_meters: r.distance_meters !== null && r.distance_meters !== undefined ? Number(r.distance_meters) : null,
      explanation: (() => {
        try {
          return JSON.parse(String(r.explanation || '[]'));
        } catch {
          return [];
        }
      })(),
      summary_reason: String(r.summary_reason),
      status: String(r.status),
      can_verify: r.l_user_id === u.id,
      verification: verification || null,
      recovery: recovery || null,
      lost_report: {
        id: r.l_id,
        title: r.l_title,
        category: r.l_category,
        description: r.l_description,
        brand: r.l_brand,
        color: r.l_color,
        distinguishing_features: r.l_features,
        location_campus: r.l_campus,
        location_area: r.l_area,
        event_date: r.l_date,
        status: r.l_status,
        image_url: lostImgs[0]?.url || null,
      },
      found_report: {
        id: r.f_id,
        title: r.f_title,
        category: r.f_category,
        description: r.f_description,
        brand: r.f_brand,
        color: r.f_color,
        distinguishing_features: r.f_features,
        location_campus: r.f_campus,
        location_area: r.f_area,
        event_date: r.f_date,
        status: r.f_status,
        handover_availability: r.f_handover,
        image_url: foundImgs[0]?.url || null,
      },
    };
  });

  res.json({ matches });
});

// Live AI instant search from Dashboard ("What have you lost?" with text + optional image + location)
router.post('/ai-search', requireAuth, upload.single('image'), async (req: AuthRequest, res) => {
  const u = req.user!;
  const query = String(req.body?.query || '').trim();
  const locationArea = String(req.body?.location || '').trim();
  const categoryHint = String(req.body?.category || '').trim();
  const file = req.file;

  if (!query && !file) {
    res.status(400).json({ error: 'Describe your item or upload a photo to search' });
    return;
  }

  let visionSummary = '';
  let visionTags: string[] = [];
  let detectedColor = '';
  let detectedCategory = categoryHint;

  if (file) {
    const analysis = await analyzeItemImage(file.path, file.originalname, query);
    visionSummary = analysis.summary;
    visionTags = analysis.visualTags;
    detectedColor = analysis.detectedColor;
    if (!detectedCategory) detectedCategory = analysis.suggestedCategory;
  }

  if (!detectedCategory) {
    const ql = query.toLowerCase();
    if (/wallet|bifold|purse/.test(ql)) detectedCategory = 'Wallet';
    else if (/id|card|badge|lanyard/.test(ql)) detectedCategory = 'ID & Cards';
    else if (/laptop|macbook|phone|earbud|airpod|charger/.test(ql)) detectedCategory = 'Electronics';
    else if (/bottle|flask|tumbler/.test(ql)) detectedCategory = 'Bottle & Drinkware';
    else if (/key/.test(ql)) detectedCategory = 'Keys';
    else if (/bag|backpack/.test(ql)) detectedCategory = 'Bag & Backpack';
    else detectedCategory = 'Accessories';
  }

  const probeReport: ReportLike = {
    id: 'live_search',
    type: 'lost',
    title: query.slice(0, 80) || detectedCategory,
    category: detectedCategory,
    description: `${query} ${visionSummary}`.trim(),
    brand: '',
    color: detectedColor,
    distinguishing_features: visionTags.join(', '),
    location_campus: u.campus || 'North Innovation Campus',
    location_area: locationArea || 'Central Library',
    event_date: new Date().toISOString(),
    ai_tags: visionTags,
  };

  // Search across all real community found reports (plus demo reports if in demo)
  const candidates = db
    .prepare(
      `SELECT * FROM reports
       WHERE type = 'found' AND flagged = 0 AND is_demo = 0 AND status NOT IN ('recovered', 'closed')`
    )
    .all() as unknown as Array<ReportLike & { status: string; user_id: string }>;

  const results = candidates
    .map((c) => {
      const imgs = getReportImages(c.id);
      const score = computeMatchScore(probeReport, { ...c, images: imgs });
      return {
        reportId: c.id,
        title: c.title,
        category: c.category,
        description: c.description,
        location_area: c.location_area,
        location_campus: c.location_campus,
        event_date: c.event_date,
        status: c.status,
        image_url: imgs[0]?.url || null,
        ...score,
      };
    })
    .filter((r) => r.overall_score >= 48)
    .sort((a, b) => b.overall_score - a.overall_score)
    .slice(0, 6);

  res.json({
    query,
    detectedCategory,
    detectedColor,
    visionSummary,
    results,
  });
});

// Dismiss or flag a match
router.patch('/:id/status', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  const status = String(req.body?.status || '');
  if (!['reviewing', 'dismissed', 'disputed'].includes(status)) {
    res.status(400).json({ error: 'Invalid status update' });
    return;
  }

  const row = db
    .prepare(
      `SELECT m.id, l.user_id AS l_uid, f.user_id AS f_uid
       FROM ai_matches m
       JOIN reports l ON m.lost_report_id = l.id
       JOIN reports f ON m.found_report_id = f.id
       WHERE m.id = ?`
    )
    .get(String(req.params.id)) as unknown as { id: string; l_uid: string; f_uid: string } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }
  if (row.l_uid !== u.id && row.f_uid !== u.id && u.role !== 'admin') {
    res.status(403).json({ error: 'Not authorized' });
    return;
  }

  db.prepare('UPDATE ai_matches SET status = ?, updated_at = ? WHERE id = ?').run(
    status,
    new Date().toISOString(),
    row.id
  );

  res.json({ ok: true, status });
});

export default router;
