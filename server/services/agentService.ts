import { db, createAuditLog } from '../db/database.js';
import type { AuthUser } from '../middleware/auth.js';
import {
  analyzeItemImage,
  computeMatchScore,
  ITEM_CATEGORIES,
  resolveCampusCoordinates,
  type ReportLike,
  type VisionAnalysisResult,
} from './aiEngine.js';
import { encodeGeohash } from './geohash.js';
import {
  hasConfiguredLLMs,
  runLLMChat,
  type LLMMessage,
  type LLMToolDefinition,
} from './llmRouter.js';
import { createNotification, getReportImages, runMatchingForReport } from './matchingService.js';
import {
  buildVerificationQuestions,
  createRecoveryCaseForMatch,
  evaluateVerificationAnswers,
  type VerificationQuestion,
} from './verificationService.js';

const DEFAULT_CAMPUS = "St. Mary's Rehabilitation University";
const DEFAULT_AREA = "St. Mary's Rehabilitation University";
const DEFAULT_ADDRESS = "St. Mary's Rehabilitation University, Deshmukhi, Pochampally, Telangana 508284, India";

export interface AgentToolResult {
  tool: string;
  label: string;
  status: 'completed' | 'needs_confirmation';
  summary: string;
  data?: unknown;
}

export interface AgentResponsePayload {
  content: string;
  toolCalls: AgentToolResult[];
  matches?: Array<{
    matchId: string;
    score: number;
    title: string;
    category: string;
    location: string;
    imageUrl: string | null;
    summaryReason: string;
    status: string;
    foundReportId: string;
    lostReportId: string;
  }>;
  reports?: Array<{
    id: string;
    type: string;
    title: string;
    category: string;
    status: string;
    location: string;
    date: string;
    imageUrl: string | null;
  }>;
  suggestedActions: Array<{ label: string; prompt?: string; href?: string }>;
  pendingConfirmation?: {
    action: string;
    title: string;
    description: string;
    payload: Record<string, unknown>;
  };
}

export interface ConversationTurn {
  role: 'user' | 'assistant';
  content: string;
}

// ============================================================
// Campus Location Lookup Helper (real SQLite campus_locations)
// ============================================================

function resolveLocationFromDatabase(campusInput?: string, areaInput?: string): {
  campus: string;
  area: string;
  address: string;
  lat: number;
  lng: number;
  geohash: string;
} {
  const campus = campusInput?.trim() || DEFAULT_CAMPUS;
  const area = areaInput?.trim() || DEFAULT_AREA;
  const needle = area.toLowerCase();

  try {
    const locations = db
      .prepare('SELECT name, category, description, lat, lng FROM campus_locations ORDER BY name ASC')
      .all() as unknown as Array<{
      name: string;
      category: string;
      description: string;
      lat: number;
      lng: number;
    }>;

    const exact = locations.find(
      (loc) =>
        loc.name.toLowerCase().includes(needle) ||
        needle.includes(loc.name.toLowerCase()) ||
        (needle.length >= 3 && `${loc.name} ${loc.category} ${loc.description}`.toLowerCase().includes(needle))
    );

    if (exact && Number.isFinite(exact.lat) && Number.isFinite(exact.lng)) {
      return {
        campus,
        area: exact.name,
        address: `${exact.name}, Deshmukhi, Pochampally, Telangana 508284, India`,
        lat: Number(exact.lat),
        lng: Number(exact.lng),
        geohash: encodeGeohash(Number(exact.lat), Number(exact.lng)),
      };
    }
  } catch {
    // fallback below
  }

  const coords = resolveCampusCoordinates(campus, area);
  return {
    campus,
    area,
    address: area === DEFAULT_AREA ? DEFAULT_ADDRESS : `${area}, ${DEFAULT_CAMPUS}, Deshmukhi, Telangana 508284`,
    lat: coords.lat,
    lng: coords.lng,
    geohash: encodeGeohash(coords.lat, coords.lng),
  };
}

function normalizeCategory(raw?: string): string {
  const val = (raw || '').trim().toLowerCase();
  if (!val) return 'Accessories';
  const direct = ITEM_CATEGORIES.find((c) => c.toLowerCase() === val);
  if (direct) return direct;
  if (/wallet|purse|billfold|bifold/.test(val)) return 'Wallet';
  if (/id|card|badge|lanyard|pass/.test(val)) return 'ID & Cards';
  if (/electron|phone|laptop|earbud|airpod|charger|watch|ipad|tablet|headphone|mobile/.test(val)) return 'Electronics';
  if (/key|fob|keychain/.test(val)) return 'Keys';
  if (/bag|backpack|tote|pouch/.test(val)) return 'Bag & Backpack';
  if (/bottle|flask|tumbler|drink/.test(val)) return 'Bottle & Drinkware';
  if (/glass|eyewear|sunglass|spectacle/.test(val)) return 'Eyewear';
  if (/book|note|notebook|textbook|folder/.test(val)) return 'Books & Notes';
  return 'Accessories';
}

// ============================================================
// Structured Real Agent Tools (backed by SQLite & AI Engine)
// ============================================================

export function searchReports(user: AuthUser, query: string, type?: 'lost' | 'found') {
  const rows = db
    .prepare(
      `SELECT * FROM reports
       WHERE flagged = 0
         AND is_demo = 0
         AND status NOT IN ('recovered', 'closed')
         ${type ? 'AND type = ?' : ''}
       ORDER BY created_at DESC LIMIT 80`
    )
    .all(...(type ? [type] : [])) as unknown as Array<
    ReportLike & { user_id: string; status: string; created_at: string }
  >;

  const qLower = query.toLowerCase();
  const terms = qLower
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  const scored = rows
    .map((r) => {
      const hay = `${r.title} ${r.category} ${r.description} ${r.brand} ${r.color} ${r.location_area} ${r.location_campus} ${r.distinguishing_features}`.toLowerCase();
      let hits = 0;
      for (const t of terms) {
        if (hay.includes(t)) hits += 1;
      }
      const images = getReportImages(r.id);
      return {
        id: r.id,
        type: r.type,
        title: r.title,
        category: r.category,
        brand: r.brand,
        color: r.color,
        status: r.status,
        location: r.location_area || r.location_campus,
        campus: r.location_campus,
        date: r.event_date,
        imageUrl: images[0]?.url || null,
        relevance: hits,
        isMine: r.user_id === user.id,
      };
    })
    .filter((item) => (terms.length === 0 ? true : item.relevance > 0))
    .sort((a, b) => b.relevance - a.relevance)
    .slice(0, 8);

  return scored;
}

export function getReportDetails(user: AuthUser, reportId: string) {
  const row = db
    .prepare('SELECT * FROM reports WHERE id = ?')
    .get(reportId) as unknown as (ReportLike & { user_id: string; private_details: string; status: string }) | undefined;
  if (!row) return null;
  const images = getReportImages(row.id);
  const canSeePrivate = row.user_id === user.id || user.role === 'admin';

  const matches = db
    .prepare(
      `SELECT m.id, m.overall_score, m.status, m.summary_reason, m.distance_meters,
              l.id AS lost_id, l.title AS lost_title, f.id AS found_id, f.title AS found_title, f.location_area AS found_area
       FROM ai_matches m
       JOIN reports l ON m.lost_report_id = l.id
       JOIN reports f ON m.found_report_id = f.id
       WHERE (m.lost_report_id = ? OR m.found_report_id = ?) AND m.status != 'dismissed'
       ORDER BY m.overall_score DESC LIMIT 5`
    )
    .all(reportId, reportId) as unknown as Array<Record<string, unknown>>;

  const recovery = db
    .prepare(
      `SELECT id, status, handover_location, handover_time, owner_confirmed, finder_confirmed, updated_at
       FROM recovery_cases
       WHERE lost_report_id = ? OR found_report_id = ?
       ORDER BY updated_at DESC LIMIT 1`
    )
    .get(reportId, reportId) as unknown as Record<string, unknown> | undefined;

  return {
    id: row.id,
    type: row.type,
    title: row.title,
    category: row.category,
    description: row.description,
    brand: row.brand,
    color: row.color,
    distinguishing_features: row.distinguishing_features,
    location_campus: row.location_campus,
    location_area: row.location_area,
    location_detail: row.location_detail,
    event_date: row.event_date,
    status: row.status,
    private_details: canSeePrivate ? row.private_details : undefined,
    imageUrl: images[0]?.url || null,
    matches,
    recovery: recovery || null,
  };
}

export function getUserRealtimeOverview(user: AuthUser) {
  const myReportsRaw = db
    .prepare(
      `SELECT r.*,
              (SELECT COUNT(*) FROM ai_matches m WHERE (m.lost_report_id = r.id OR m.found_report_id = r.id) AND m.status != 'dismissed') AS match_count
       FROM reports r
       WHERE r.user_id = ?
       ORDER BY r.created_at DESC LIMIT 12`
    )
    .all(user.id) as unknown as Array<ReportLike & { status: string; match_count: number; created_at: string }>;

  const myReports = myReportsRaw.map((r) => ({
    id: r.id,
    type: r.type,
    title: r.title,
    category: r.category,
    color: r.color,
    brand: r.brand,
    status: r.status,
    location: r.location_area || r.location_campus,
    date: r.event_date,
    createdAt: r.created_at,
    matchCount: Number(r.match_count || 0),
    imageUrl: getReportImages(r.id)[0]?.url || null,
  }));

  const matches = findPotentialMatches(user);

  const recoveries = db
    .prepare(
      `SELECT rc.id, rc.status, rc.handover_location, rc.handover_time, rc.owner_confirmed, rc.finder_confirmed,
              l.title AS lost_title, f.title AS found_title
       FROM recovery_cases rc
       JOIN reports l ON rc.lost_report_id = l.id
       JOIN reports f ON rc.found_report_id = f.id
       WHERE rc.owner_id = ? OR rc.finder_id = ?
       ORDER BY rc.updated_at DESC LIMIT 6`
    )
    .all(user.id, user.id) as unknown as Array<Record<string, unknown>>;

  const unreadNotifications = db
    .prepare(
      `SELECT id, type, title, body, action_url, created_at
       FROM notifications
       WHERE user_id = ? AND read = 0
       ORDER BY created_at DESC LIMIT 6`
    )
    .all(user.id) as unknown as Array<Record<string, unknown>>;

  const communityCounts = db
    .prepare(
      `SELECT
         SUM(CASE WHEN type = 'lost' AND status NOT IN ('recovered','closed') THEN 1 ELSE 0 END) AS active_lost,
         SUM(CASE WHEN type = 'found' AND status NOT IN ('recovered','closed') THEN 1 ELSE 0 END) AS active_found
       FROM reports
       WHERE flagged = 0 AND is_demo = 0`
    )
    .get() as unknown as { active_lost: number | null; active_found: number | null };

  return {
    user: { name: user.name, campus: user.campus || DEFAULT_CAMPUS },
    myReports,
    matches,
    recoveries,
    unreadNotifications,
    communityLiveCounts: {
      activeLost: Number(communityCounts?.active_lost || 0),
      activeFound: Number(communityCounts?.active_found || 0),
    },
  };
}

export function listCampusLocations(query = '') {
  const rows = db
    .prepare('SELECT id, name, category, description, lat, lng FROM campus_locations ORDER BY name ASC')
    .all() as unknown as Array<{
    id: string;
    name: string;
    category: string;
    description: string;
    lat: number;
    lng: number;
  }>;
  const q = query.trim().toLowerCase();
  if (!q) return rows.slice(0, 12);
  return rows
    .filter((r) => `${r.name} ${r.category} ${r.description}`.toLowerCase().includes(q))
    .slice(0, 8);
}

export function createLostReport(
  user: AuthUser,
  input: {
    title: string;
    category: string;
    description: string;
    brand?: string;
    color?: string;
    distinguishing_features?: string;
    location_campus?: string;
    location_area?: string;
    location_detail?: string;
    event_date?: string;
    attachedImageUrl?: string | null;
    visionFeatures?: VisionAnalysisResult | null;
  }
) {
  const id = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();
  const category = normalizeCategory(input.category);
  const loc = resolveLocationFromDatabase(input.location_campus || user.campus, input.location_area);
  const aiTags = Array.from(
    new Set(
      [
        category.toLowerCase(),
        (input.color || '').toLowerCase(),
        (input.brand || '').toLowerCase(),
        ...(input.visionFeatures?.visualTags || []),
      ].filter(Boolean)
    )
  );

  db.prepare(
    `INSERT INTO reports (
      id, user_id, type, title, category, description, brand, color, distinguishing_features,
      private_details, location_campus, location_area, location_detail, location_address,
      location_lat, location_lng, location_geohash,
      event_date, contact_preference, status, ai_tags, is_demo, created_at, updated_at
    ) VALUES (?, ?, 'lost', ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'reported', ?, 0, ?, ?)`
  ).run(
    id,
    user.id,
    input.title.trim(),
    category,
    input.description.trim(),
    (input.brand || '').trim(),
    (input.color || '').trim(),
    (input.distinguishing_features || '').trim(),
    loc.campus,
    loc.area,
    (input.location_detail || '').trim(),
    loc.address,
    loc.lat,
    loc.lng,
    loc.geohash,
    input.event_date || now,
    user.preferred_contact || 'in_app',
    JSON.stringify(aiTags),
    now,
    now
  );

  if (input.attachedImageUrl) {
    db.prepare(
      `INSERT INTO report_images (id, report_id, url, ai_vision_features, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      id,
      input.attachedImageUrl,
      JSON.stringify(input.visionFeatures || {}),
      now
    );
  }

  const matches = runMatchingForReport(id);
  createAuditLog(user.id, user.name, 'create_lost_report_via_assistant', 'report', id, input.title);
  return {
    reportId: id,
    title: input.title.trim(),
    category,
    location: loc.area,
    campus: loc.campus,
    lat: loc.lat,
    lng: loc.lng,
    imageUrl: input.attachedImageUrl || null,
    matchesCount: matches.length,
    topMatch: matches[0] || null,
  };
}

export function createFoundReport(
  user: AuthUser,
  input: {
    title: string;
    category: string;
    description: string;
    brand?: string;
    color?: string;
    distinguishing_features?: string;
    location_campus?: string;
    location_area?: string;
    location_detail?: string;
    private_details?: string;
    handover_availability?: string;
    event_date?: string;
    attachedImageUrl?: string | null;
    visionFeatures?: VisionAnalysisResult | null;
  }
) {
  const id = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();
  const category = normalizeCategory(input.category);
  const loc = resolveLocationFromDatabase(input.location_campus || user.campus, input.location_area);
  const aiTags = Array.from(
    new Set(
      [
        category.toLowerCase(),
        (input.color || '').toLowerCase(),
        (input.brand || '').toLowerCase(),
        ...(input.visionFeatures?.visualTags || []),
      ].filter(Boolean)
    )
  );

  db.prepare(
    `INSERT INTO reports (
      id, user_id, type, title, category, description, brand, color, distinguishing_features,
      private_details, location_campus, location_area, location_detail, location_address,
      location_lat, location_lng, location_geohash,
      event_date, contact_preference, handover_availability, current_item_status, status, ai_tags, is_demo, created_at, updated_at
    ) VALUES (?, ?, 'found', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'with_finder', 'reported', ?, 0, ?, ?)`
  ).run(
    id,
    user.id,
    input.title.trim(),
    category,
    input.description.trim(),
    (input.brand || '').trim(),
    (input.color || '').trim(),
    (input.distinguishing_features || '').trim(),
    (input.private_details || '').trim(),
    loc.campus,
    loc.area,
    (input.location_detail || '').trim(),
    loc.address,
    loc.lat,
    loc.lng,
    loc.geohash,
    input.event_date || now,
    user.preferred_contact || 'in_app',
    (input.handover_availability || 'Campus reception or public meetup').trim(),
    JSON.stringify(aiTags),
    now,
    now
  );

  if (input.attachedImageUrl) {
    db.prepare(
      `INSERT INTO report_images (id, report_id, url, ai_vision_features, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      id,
      input.attachedImageUrl,
      JSON.stringify(input.visionFeatures || {}),
      now
    );
  }

  const matches = runMatchingForReport(id);
  createAuditLog(user.id, user.name, 'create_found_report_via_assistant', 'report', id, input.title);
  return {
    reportId: id,
    title: input.title.trim(),
    category,
    location: loc.area,
    campus: loc.campus,
    lat: loc.lat,
    lng: loc.lng,
    imageUrl: input.attachedImageUrl || null,
    matchesCount: matches.length,
    topMatch: matches[0] || null,
  };
}

export function findPotentialMatches(user: AuthUser, filterText = '') {
  const rows = db
    .prepare(
      `SELECT m.*,
              l.title AS lost_title, l.category AS lost_category, l.location_area AS lost_area, l.user_id AS lost_user_id,
              f.title AS found_title, f.category AS found_category, f.location_area AS found_area, f.user_id AS found_user_id
       FROM ai_matches m
       JOIN reports l ON m.lost_report_id = l.id
       JOIN reports f ON m.found_report_id = f.id
       WHERE (l.user_id = ? OR f.user_id = ?)
         AND m.status != 'dismissed'
       ORDER BY m.overall_score DESC
       LIMIT 10`
    )
    .all(user.id, user.id) as unknown as Array<Record<string, unknown>>;

  const needle = filterText.toLowerCase().trim();
  const filtered = rows.filter((r) => {
    if (!needle) return true;
    const text = `${r.lost_title} ${r.found_title} ${r.lost_category} ${r.found_area}`.toLowerCase();
    return needle.split(/\s+/).some((t) => t.length >= 3 && text.includes(t));
  });

  const list = (filtered.length ? filtered : rows).slice(0, 6);
  return list.map((m) => {
    const foundImgs = getReportImages(String(m.found_report_id));
    return {
      matchId: String(m.id),
      score: Number(m.overall_score),
      imageScore: Number(m.image_score),
      descriptionScore: Number(m.description_score),
      locationScore: Number(m.location_score),
      timeScore: Number(m.time_score),
      distanceMeters: Number(m.distance_meters || 0),
      title: String(m.found_title),
      lostTitle: String(m.lost_title),
      category: String(m.found_category),
      location: String(m.found_area),
      imageUrl: foundImgs[0]?.url || null,
      summaryReason: String(m.summary_reason),
      status: String(m.status),
      foundReportId: String(m.found_report_id),
      lostReportId: String(m.lost_report_id),
    };
  });
}

export function generateVerificationQuestionsForMatch(user: AuthUser, matchId: string) {
  const match = db
    .prepare(
      `SELECT m.*, l.user_id AS lost_user_id, f.user_id AS found_user_id,
              f.category, f.brand, f.color, f.distinguishing_features, f.private_details
       FROM ai_matches m
       JOIN reports l ON m.lost_report_id = l.id
       JOIN reports f ON m.found_report_id = f.id
       WHERE m.id = ?`
    )
    .get(matchId) as unknown as Record<string, unknown> | undefined;

  if (!match) return null;
  if (match.lost_user_id !== user.id && user.role !== 'admin') return null;

  const existing = db
    .prepare('SELECT * FROM verification_sessions WHERE match_id = ? AND requester_user_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(matchId, user.id) as unknown as { id: string; questions: string; status: string } | undefined;

  if (existing && existing.status === 'pending') {
    const qs = JSON.parse(existing.questions) as VerificationQuestion[];
    return {
      sessionId: existing.id,
      questions: qs.map(({ id, question, hint }) => ({ id, question, hint })),
    };
  }

  const questions = buildVerificationQuestions({
    category: String(match.category || ''),
    brand: String(match.brand || ''),
    color: String(match.color || ''),
    distinguishing_features: String(match.distinguishing_features || ''),
    private_details: String(match.private_details || ''),
  });

  const sessionId = `ver_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO verification_sessions (
      id, match_id, requester_user_id, finder_user_id, questions, answers, confidence_score, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, '[]', 0, 'pending', ?, ?)`
  ).run(sessionId, matchId, user.id, String(match.found_user_id), JSON.stringify(questions), now, now);

  db.prepare(`UPDATE reports SET status = 'verification_pending', updated_at = ? WHERE id IN (?, ?)`).run(
    now,
    String(match.lost_report_id),
    String(match.found_report_id)
  );

  return {
    sessionId,
    questions: questions.map(({ id, question, hint }) => ({ id, question, hint })),
  };
}

export function submitVerificationAnswersTool(
  user: AuthUser,
  sessionId: string,
  answers: Array<{ questionId: string; answer: string }>
) {
  const session = db
    .prepare('SELECT * FROM verification_sessions WHERE id = ? AND requester_user_id = ?')
    .get(sessionId, user.id) as unknown as Record<string, unknown> | undefined;
  if (!session) return null;

  const questions = JSON.parse(String(session.questions)) as VerificationQuestion[];
  const result = evaluateVerificationAnswers(questions, answers);
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE verification_sessions
     SET answers = ?, confidence_score = ?, status = ?, evaluator_notes = ?, updated_at = ?
     WHERE id = ?`
  ).run(JSON.stringify(answers), result.confidence, result.outcome, result.notes, now, sessionId);

  let recoveryCaseId: string | null = null;
  if (result.outcome === 'verified') {
    const match = db
      .prepare(
        `SELECT m.*, f.location_area, f.location_campus, f.handover_availability
         FROM ai_matches m
         JOIN reports f ON m.found_report_id = f.id
         WHERE m.id = ?`
      )
      .get(String(session.match_id)) as unknown as Record<string, unknown>;

    recoveryCaseId = createRecoveryCaseForMatch({
      matchId: String(session.match_id),
      verificationId: sessionId,
      lostReportId: String(match.lost_report_id),
      foundReportId: String(match.found_report_id),
      ownerId: user.id,
      finderId: String(session.finder_user_id),
      defaultLocation: `${match.location_area}, ${match.location_campus}`,
      handoverAvailability: String(match.handover_availability || ''),
    });
  }

  return { ...result, recoveryCaseId };
}

export function sendMatchNotificationTool(userId: string, title: string, body: string, actionUrl: string) {
  return createNotification({
    userId,
    type: 'match_found',
    title,
    body,
    actionLabel: 'Review Match',
    actionUrl,
  });
}

export function updateRecoveryStatusTool(
  user: AuthUser,
  caseId: string,
  newStatus: 'handover_scheduled' | 'recovered' | 'closed',
  note = ''
) {
  const rec = db
    .prepare('SELECT * FROM recovery_cases WHERE id = ?')
    .get(caseId) as unknown as Record<string, unknown> | undefined;
  if (!rec) return null;
  if (rec.owner_id !== user.id && rec.finder_id !== user.id && user.role !== 'admin') return null;

  const now = new Date().toISOString();
  const timeline = JSON.parse(String(rec.timeline || '[]')) as Array<Record<string, string>>;
  timeline.push({
    status: newStatus,
    label: note || `Status updated to ${newStatus.replace(/_/g, ' ')}`,
    timestamp: now,
    actor: user.name,
  });

  db.prepare(`UPDATE recovery_cases SET status = ?, timeline = ?, updated_at = ? WHERE id = ?`).run(
    newStatus,
    JSON.stringify(timeline),
    now,
    caseId
  );
  db.prepare(`UPDATE reports SET status = ?, updated_at = ? WHERE id IN (?, ?)`).run(
    newStatus,
    now,
    String(rec.lost_report_id),
    String(rec.found_report_id)
  );
  return { caseId, status: newStatus };
}

// ============================================================
// LLM Tool Schemas
// ============================================================

const AGENT_TOOLS: LLMToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'get_my_realtime_overview',
      description:
        "Fetch real-time live data for the signed-in user: all their lost/found reports with current statuses, AI match scores, active recovery handovers, unread notifications, and live community counts. Call this whenever the user asks about their items, status, updates, reports, handovers, or notifications.",
      parameters: {
        type: 'object',
        properties: {},
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_campus_reports',
      description:
        'Search real-time active community lost and found reports across St. Marys Rehabilitation University by keywords, item type, color, brand, or campus area.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search terms such as wallet, earbuds, ID card, SMEC, black, Apple' },
          type: { type: 'string', enum: ['lost', 'found', 'all'], description: 'Filter by lost, found, or all' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_report_details',
      description: 'Get full real-time status, matches, and recovery timeline for a specific report ID.',
      parameters: {
        type: 'object',
        properties: {
          reportId: { type: 'string', description: 'The report ID (e.g. rep_...)' },
        },
        required: ['reportId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'find_potential_matches',
      description: 'Fetch the user real-time AI compatibility matches with score breakdowns and distance in meters.',
      parameters: {
        type: 'object',
        properties: {
          filterText: { type: 'string', description: 'Optional keyword to narrow matches' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_campus_locations',
      description: "Search verified buildings and areas inside St. Mary's Rehabilitation University.",
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Optional building or area keyword' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'post_lost_item',
      description:
        'Publish a real Lost Item report into the live database and campus map immediately, then run real-time AI matching against all found reports. Call this whenever the user asks to post, publish, submit, create, or file a lost item report and provides at least the item name/what they lost.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Concise item title (e.g. Black Samsung Galaxy Buds, Brown Leather Wallet)' },
          category: {
            type: 'string',
            enum: [...ITEM_CATEGORIES],
            description: 'Item category',
          },
          description: { type: 'string', description: 'Clear description of the lost item and context' },
          brand: { type: 'string', description: 'Brand if mentioned' },
          color: { type: 'string', description: 'Color if mentioned' },
          distinguishing_features: { type: 'string', description: 'Scratches, stickers, engravings, case marks, etc.' },
          location_area: {
            type: 'string',
            description: "Campus building or area (e.g. St. Mary's SMEC Block, St. Mary's Integrated Campus Hyderabad, Library, Canteen)",
          },
          location_detail: { type: 'string', description: 'Specific room, floor, desk, or landmark if mentioned' },
        },
        required: ['title', 'category', 'description'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'post_found_item',
      description:
        'Publish a real Found Item report into the live database and campus map immediately, then alert matching owners. Keep private_details sealed for ownership verification.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Concise item title' },
          category: { type: 'string', enum: [...ITEM_CATEGORIES] },
          description: { type: 'string', description: 'Public description (never expose sensitive ID numbers or private card info)' },
          brand: { type: 'string' },
          color: { type: 'string' },
          location_area: { type: 'string', description: 'Where the item was found' },
          private_details: { type: 'string', description: 'Sealed verification detail only the true owner would know' },
          handover_availability: { type: 'string', description: 'When/where finder can hand over the item' },
        },
        required: ['title', 'category', 'description'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'start_ownership_verification',
      description: 'Prepare private ownership verification questions for a specific match ID.',
      parameters: {
        type: 'object',
        properties: {
          matchId: { type: 'string', description: 'The match ID to verify ownership for' },
        },
        required: ['matchId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'mark_notifications_read',
      description: 'Mark all unread notifications as read for the signed-in user when requested.',
      parameters: {
        type: 'object',
        properties: {},
        required: [],
      },
    },
  },
];

// ============================================================
// Helper Parsers for Deterministic Fallback
// ============================================================

function extractCategoryFromMessage(msg: string): string {
  const m = msg.toLowerCase();
  if (/wallet|billfold|bifold|purse/.test(m)) return 'Wallet';
  if (/id\b|student id|badge|card|lanyard/.test(m)) return 'ID & Cards';
  if (/laptop|macbook|phone|iphone|airpod|earbud|charger|ipad|tablet|electronic|watch|samsung|buds/.test(m)) return 'Electronics';
  if (/bottle|flask|hydro|tumbler/.test(m)) return 'Bottle & Drinkware';
  if (/key|keychain|fob/.test(m)) return 'Keys';
  if (/backpack|bag|tote/.test(m)) return 'Bag & Backpack';
  if (/glass|sunglass|eyewear/.test(m)) return 'Eyewear';
  if (/book|notebook|textbook/.test(m)) return 'Books & Notes';
  return 'Accessories';
}

function extractColorFromMessage(msg: string): string {
  const colors = ['black', 'brown', 'space gray', 'silver', 'navy', 'blue', 'white', 'red', 'green', 'tan', 'gray', 'gold', 'pink', 'purple'];
  const lower = msg.toLowerCase();
  for (const c of colors) {
    if (lower.includes(c)) return c.charAt(0).toUpperCase() + c.slice(1);
  }
  return '';
}

function extractLocationFromMessage(msg: string): string {
  const lower = msg.toLowerCase();
  const dbLocs = listCampusLocations();
  for (const loc of dbLocs) {
    if (lower.includes(loc.name.toLowerCase())) return loc.name;
  }
  if (lower.includes('smec')) return "St. Mary's SMEC Block";
  if (lower.includes('engineering')) return "St. Mary's Engineering College";
  if (lower.includes('bharathi') || lower.includes('clinic') || lower.includes('rehab center')) {
    return "Dr. Bharathi Rao's Rehabilitation Center";
  }
  if (lower.includes('integrated') || lower.includes('canteen') || lower.includes('cafeteria') || lower.includes('library')) {
    return "St. Mary's Integrated Campus Hyderabad";
  }
  return '';
}

function buildSystemPrompt(user: AuthUser): string {
  const nowIso = new Date().toISOString();
  return `You are RECLAIM AI, the intelligent real-time campus Lost & Found recovery assistant for ${user.name} at ${user.campus || DEFAULT_CAMPUS}.
Current UTC time: ${nowIso}.

CORE RULES:
1. ALWAYS use your tools to inspect real-time data before answering questions about the user's reports, matches, handovers, notifications, or campus items. NEVER fabricate reports, matches, scores, or statuses.
2. DIRECT POSTING CAPABILITY:
   - If the user asks you to post, report, publish, submit, or file a LOST item (e.g. "Post my lost black wallet near SMEC block", "Report my lost AirPods", "Add my lost ID card"), call \`post_lost_item\` directly as soon as you know what the item is (you can infer category/color/location from their message and default location_area to "St. Mary's Rehabilitation University" if unspecified). Then immediately inform them it is live on the campus map and report any real-time AI matches found!
   - If the user says they FOUND an item and wants to post it, call \`post_found_item\` directly (never expose private ID numbers publicly).
   - If the user only casually mentions losing something without asking to post yet (e.g., "I lost my wallet"), first search \`search_campus_reports\` (type: "found") and \`find_potential_matches\`, show real results, and offer to publish a lost report for them if they want.
3. REAL-TIME STATUS: When asked for product/item status or updates, call \`get_my_realtime_overview\` (or \`get_report_details\`) and clearly summarize: each item's current status, location, number of AI matches + top score, active handover details, and any unread alerts.
4. PRIVACY & SECURITY: Never reveal a finder's sealed \`private_details\`. Direct owners to ownership verification instead.
5. BRANDING & TONE: Never mention backend databases, API providers, model names, or internal function names. Speak warmly, concisely, and clearly (2-5 short sentences or crisp bullets) so responses read naturally and sound great with voice Text-to-Speech. Use **bold** sparingly for item names, scores, and locations.`;
}

// ============================================================
// Main Agent Orchestrator (Real LLM Tool Loop + Zero-Fail Fallback)
// ============================================================

export async function processAssistantTurn(params: {
  user: AuthUser;
  message: string;
  history?: ConversationTurn[];
  uploadedFilePath?: string | null;
  uploadedFileName?: string;
  uploadedImageUrl?: string | null;
  confirmAction?: { action: string; payload: Record<string, unknown> };
}): Promise<AgentResponsePayload> {
  const { user, message, history = [], uploadedFilePath, uploadedFileName, uploadedImageUrl, confirmAction } = params;
  const toolCalls: AgentToolResult[] = [];

  // 0. Handle explicit one-click confirmation buttons cleanly
  if (confirmAction) {
    if (confirmAction.action === 'create_lost_report') {
      const p = confirmAction.payload;
      const created = createLostReport(user, {
        title: String(p.title || 'Lost Item'),
        category: String(p.category || 'Accessories'),
        description: String(p.description || message),
        brand: String(p.brand || ''),
        color: String(p.color || ''),
        distinguishing_features: String(p.distinguishing_features || ''),
        location_area: String(p.location_area || DEFAULT_AREA),
        attachedImageUrl: typeof p.attachedImageUrl === 'string' ? p.attachedImageUrl : uploadedImageUrl || null,
      });
      toolCalls.push({
        tool: 'post_lost_item',
        label: 'Published lost report',
        status: 'completed',
        summary: `Saved "${created.title}" at ${created.location} (${created.matchesCount} real-time match${created.matchesCount === 1 ? '' : 'es'}).`,
      });
      const matches = findPotentialMatches(user, created.title);
      return {
        content:
          created.matchesCount > 0
            ? `Your lost report for **${created.title}** is now live on the campus map at **${created.location}**, and I already found **${created.matchesCount} potential match${created.matchesCount === 1 ? '' : 'es'}**! Review them below or start ownership verification right away.`
            : `Your lost report for **${created.title}** is now live on the campus map at **${created.location}**. I am monitoring incoming found reports in real time and will notify you immediately when a match appears.`,
        toolCalls,
        matches: matches.length ? matches : undefined,
        reports: [
          {
            id: created.reportId,
            type: 'lost',
            title: created.title,
            category: created.category,
            status: 'reported',
            location: created.location,
            date: new Date().toISOString(),
            imageUrl: created.imageUrl,
          },
        ],
        suggestedActions: [
          { label: 'View My Report', href: `/items/${created.reportId}` },
          { label: 'Open Campus Map', href: '/map' },
          { label: 'Explore Matches', href: '/matches' },
        ],
      };
    }

    if (confirmAction.action === 'create_found_report') {
      const p = confirmAction.payload;
      const created = createFoundReport(user, {
        title: String(p.title || 'Found Item'),
        category: String(p.category || 'Accessories'),
        description: String(p.description || message),
        brand: String(p.brand || ''),
        color: String(p.color || ''),
        location_area: String(p.location_area || DEFAULT_AREA),
        private_details: String(p.private_details || ''),
        attachedImageUrl: typeof p.attachedImageUrl === 'string' ? p.attachedImageUrl : uploadedImageUrl || null,
      });
      toolCalls.push({
        tool: 'post_found_item',
        label: 'Published found report',
        status: 'completed',
        summary: `Saved "${created.title}" at ${created.location} (${created.matchesCount} matching owner alert${created.matchesCount === 1 ? '' : 's'}).`,
      });
      return {
        content: `Thank you! Your found report for **${created.title}** is now live at **${created.location}**${created.matchesCount > 0 ? `, and I notified **${created.matchesCount}** potential owner${created.matchesCount === 1 ? '' : 's'} automatically` : ''}.`,
        toolCalls,
        reports: [
          {
            id: created.reportId,
            type: 'found',
            title: created.title,
            category: created.category,
            status: 'reported',
            location: created.location,
            date: new Date().toISOString(),
            imageUrl: created.imageUrl,
          },
        ],
        suggestedActions: [
          { label: 'View Report', href: `/items/${created.reportId}` },
          { label: 'Open Campus Map', href: '/map' },
        ],
      };
    }
  }

  // 1. If user uploaded an image, run multimodal Vision Analysis FIRST so both the LLM & tools know what's in the photo!
  let visionResult: VisionAnalysisResult | null = null;
  let visualMatches: AgentResponsePayload['matches'] = undefined;
  if (uploadedFilePath) {
    visionResult = await analyzeItemImage(uploadedFilePath, uploadedFileName || '', message);
    toolCalls.push({
      tool: 'analyzeItemImage',
      label: 'Analyzed item photo',
      status: 'completed',
      summary: `Identified ${visionResult.detectedColor} ${visionResult.suggestedCategory} (${visionResult.detectedMaterial}).`,
      data: visionResult,
    });

    const foundRows = db
      .prepare(`SELECT * FROM reports WHERE type = 'found' AND flagged = 0 AND is_demo = 0 AND status NOT IN ('recovered','closed')`)
      .all() as unknown as Array<ReportLike & { user_id: string; status: string }>;

    const pseudoLost: ReportLike = {
      id: 'query',
      type: 'lost',
      title: visionResult.suggestedTitle,
      category: visionResult.suggestedCategory,
      description: `${visionResult.summary} ${message}`.trim(),
      brand: '',
      color: visionResult.detectedColor,
      distinguishing_features: visionResult.visualTags.join(', '),
      location_campus: user.campus || DEFAULT_CAMPUS,
      location_area: extractLocationFromMessage(message) || DEFAULT_AREA,
      event_date: new Date().toISOString(),
      ai_tags: visionResult.visualTags,
    };

    const ranked = foundRows
      .map((f) => {
        const imgs = getReportImages(f.id);
        const s = computeMatchScore(pseudoLost, { ...f, images: imgs });
        return { found: f, score: s, imageUrl: imgs[0]?.url || null };
      })
      .filter((x) => x.score.overall_score >= 52)
      .sort((a, b) => b.score.overall_score - a.score.overall_score)
      .slice(0, 3);

    if (ranked.length > 0) {
      visualMatches = ranked.map((r) => ({
        matchId: `preview_${r.found.id}`,
        score: r.score.overall_score,
        title: r.found.title,
        category: r.found.category,
        location: r.found.location_area,
        imageUrl: r.imageUrl,
        summaryReason: r.score.summary_reason,
        status: r.found.status,
        foundReportId: r.found.id,
        lostReportId: '',
      }));
    }
  }

  // 2. Run Speed-Prioritized LLM Agent Loop (Groq -> OpenRouter) with real SQLite tool calling
  if (hasConfiguredLLMs()) {
    try {
      const llmResult = await runLLMAgentLoop({
        user,
        message,
        history,
        visionResult,
        visualMatches,
        uploadedImageUrl: uploadedImageUrl || null,
        toolCalls,
      });
      if (llmResult) {
        return llmResult;
      }
    } catch {
      // Seamlessly fall back to deterministic engine below
    }
  }

  // 3. Guaranteed Zero-Fail Deterministic Fallback
  return runDeterministicFallback({
    user,
    message,
    visionResult,
    visualMatches,
    uploadedImageUrl: uploadedImageUrl || null,
    toolCalls,
  });
}

async function runLLMAgentLoop(params: {
  user: AuthUser;
  message: string;
  history: ConversationTurn[];
  visionResult: VisionAnalysisResult | null;
  visualMatches?: AgentResponsePayload['matches'];
  uploadedImageUrl: string | null;
  toolCalls: AgentToolResult[];
}): Promise<AgentResponsePayload | null> {
  const { user, message, history, visionResult, visualMatches, uploadedImageUrl, toolCalls } = params;

  const recentHistory: LLMMessage[] = history
    .slice(-8)
    .filter((h) => h.content && h.content.trim().length > 0)
    .map((h) => ({
      role: h.role,
      content: h.content.slice(0, 900),
    }));

  const userContent = visionResult
    ? `${message}\n\n[Attached Photo Visual Analysis: title="${visionResult.suggestedTitle}", category="${visionResult.suggestedCategory}", color="${visionResult.detectedColor}", material="${visionResult.detectedMaterial}", summary="${visionResult.summary}", visualMatchesFound=${visualMatches?.length || 0}]`
    : message;

  const messages: LLMMessage[] = [
    { role: 'system', content: buildSystemPrompt(user) },
    ...recentHistory,
    { role: 'user', content: userContent },
  ];

  let collectedMatches: AgentResponsePayload['matches'] = visualMatches ? [...visualMatches] : undefined;
  let collectedReports: AgentResponsePayload['reports'] = undefined;
  let createdReportId: string | null = null;
  let verificationMatchId: string | null = null;
  let didPostReport = false;

  // Up to 4 multi-step tool execution rounds
  for (let round = 0; round < 4; round++) {
    const llm = await runLLMChat({
      messages,
      tools: AGENT_TOOLS,
      temperature: 0.25,
    });

    if (!llm.ok) {
      return null;
    }

    if (llm.toolCalls.length > 0) {
      messages.push({
        role: 'assistant',
        content: llm.content || null,
        tool_calls: llm.toolCalls,
      });

      for (const tc of llm.toolCalls) {
        const fnName = tc.function.name;
        let args: Record<string, unknown> = {};
        try {
          args = tc.function.arguments ? (JSON.parse(tc.function.arguments) as Record<string, unknown>) : {};
        } catch {
          args = {};
        }

        let toolOutput: unknown = { ok: false, error: 'Unknown tool' };

        if (fnName === 'get_my_realtime_overview') {
          const overview = getUserRealtimeOverview(user);
          toolOutput = overview;
          toolCalls.push({
            tool: fnName,
            label: 'Checked real-time status',
            status: 'completed',
            summary: `${overview.myReports.length} report(s), ${overview.matches.length} match(es), ${overview.recoveries.length} handover(s).`,
          });
          if (overview.myReports.length > 0) {
            collectedReports = overview.myReports.slice(0, 5).map((r) => ({
              id: r.id,
              type: r.type,
              title: r.title,
              category: r.category,
              status: r.status,
              location: r.location,
              date: r.date,
              imageUrl: r.imageUrl,
            }));
          }
          if (overview.matches.length > 0) {
            collectedMatches = overview.matches.slice(0, 4);
          }
        } else if (fnName === 'search_campus_reports') {
          const query = String(args.query || message);
          const rawType = String(args.type || 'all');
          const typeFilter = rawType === 'lost' || rawType === 'found' ? rawType : undefined;
          const results = searchReports(user, query, typeFilter);
          toolOutput = { count: results.length, reports: results };
          toolCalls.push({
            tool: fnName,
            label: 'Searched live campus feed',
            status: 'completed',
            summary: `Found ${results.length} matching live report${results.length === 1 ? '' : 's'}.`,
          });
          if (results.length > 0 && !collectedReports) {
            collectedReports = results.slice(0, 5).map((r) => ({
              id: r.id,
              type: r.type,
              title: r.title,
              category: r.category,
              status: r.status,
              location: r.location,
              date: r.date,
              imageUrl: r.imageUrl,
            }));
          }
        } else if (fnName === 'get_report_details') {
          const detail = getReportDetails(user, String(args.reportId || ''));
          toolOutput = detail || { found: false };
          toolCalls.push({
            tool: fnName,
            label: 'Loaded live report details',
            status: 'completed',
            summary: detail ? `${detail.title} (${detail.status})` : 'Report not found.',
          });
        } else if (fnName === 'find_potential_matches') {
          const matches = findPotentialMatches(user, String(args.filterText || ''));
          toolOutput = { count: matches.length, matches };
          toolCalls.push({
            tool: fnName,
            label: 'Scanned AI match index',
            status: 'completed',
            summary: `Found ${matches.length} AI match candidate${matches.length === 1 ? '' : 's'}.`,
          });
          if (matches.length > 0) {
            collectedMatches = matches.slice(0, 4);
          }
        } else if (fnName === 'search_campus_locations') {
          const locs = listCampusLocations(String(args.query || ''));
          toolOutput = { locations: locs };
          toolCalls.push({
            tool: fnName,
            label: 'Checked campus map zones',
            status: 'completed',
            summary: `Resolved ${locs.length} campus location${locs.length === 1 ? '' : 's'}.`,
          });
        } else if (fnName === 'post_lost_item') {
          const created = createLostReport(user, {
            title: String(args.title || visionResult?.suggestedTitle || 'Lost Item'),
            category: String(args.category || visionResult?.suggestedCategory || extractCategoryFromMessage(message)),
            description: String(args.description || message),
            brand: String(args.brand || ''),
            color: String(args.color || visionResult?.detectedColor || ''),
            distinguishing_features: String(args.distinguishing_features || ''),
            location_area: String(args.location_area || extractLocationFromMessage(message) || DEFAULT_AREA),
            location_detail: String(args.location_detail || ''),
            attachedImageUrl: uploadedImageUrl,
            visionFeatures: visionResult,
          });
          didPostReport = true;
          createdReportId = created.reportId;
          const liveMatches = findPotentialMatches(user, created.title);
          if (liveMatches.length > 0) {
            collectedMatches = liveMatches.slice(0, 4);
          }
          collectedReports = [
            {
              id: created.reportId,
              type: 'lost',
              title: created.title,
              category: created.category,
              status: 'reported',
              location: created.location,
              date: new Date().toISOString(),
              imageUrl: created.imageUrl,
            },
          ];
          toolOutput = { ...created, liveMatches: liveMatches.slice(0, 3) };
          toolCalls.push({
            tool: fnName,
            label: 'Published lost item report',
            status: 'completed',
            summary: `Live at ${created.location} (${created.matchesCount} immediate match${created.matchesCount === 1 ? '' : 'es'}).`,
          });
        } else if (fnName === 'post_found_item') {
          const created = createFoundReport(user, {
            title: String(args.title || visionResult?.suggestedTitle || 'Found Item'),
            category: String(args.category || visionResult?.suggestedCategory || extractCategoryFromMessage(message)),
            description: String(args.description || message),
            brand: String(args.brand || ''),
            color: String(args.color || visionResult?.detectedColor || ''),
            location_area: String(args.location_area || extractLocationFromMessage(message) || DEFAULT_AREA),
            private_details: String(args.private_details || ''),
            handover_availability: String(args.handover_availability || ''),
            attachedImageUrl: uploadedImageUrl,
            visionFeatures: visionResult,
          });
          didPostReport = true;
          createdReportId = created.reportId;
          collectedReports = [
            {
              id: created.reportId,
              type: 'found',
              title: created.title,
              category: created.category,
              status: 'reported',
              location: created.location,
              date: new Date().toISOString(),
              imageUrl: created.imageUrl,
            },
          ];
          toolOutput = created;
          toolCalls.push({
            tool: fnName,
            label: 'Published found item report',
            status: 'completed',
            summary: `Live at ${created.location} (${created.matchesCount} owner match${created.matchesCount === 1 ? '' : 'es'}).`,
          });
        } else if (fnName === 'start_ownership_verification') {
          const mId = String(args.matchId || '');
          const qs = generateVerificationQuestionsForMatch(user, mId);
          if (qs) {
            verificationMatchId = mId;
            toolOutput = { ready: true, matchId: mId, questionCount: qs.questions.length, verifyUrl: `/verify/${mId}` };
            toolCalls.push({
              tool: fnName,
              label: 'Prepared ownership verification',
              status: 'completed',
              summary: `Generated ${qs.questions.length} private verification questions.`,
            });
          } else {
            toolOutput = { ready: false, reason: 'Match not found or not eligible for verification.' };
          }
        } else if (fnName === 'mark_notifications_read') {
          db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(user.id);
          toolOutput = { ok: true };
          toolCalls.push({
            tool: fnName,
            label: 'Marked alerts as read',
            status: 'completed',
            summary: 'All notifications cleared.',
          });
        }

        messages.push({
          role: 'tool',
          tool_call_id: tc.id,
          name: fnName,
          content: JSON.stringify(toolOutput),
        });
      }
      continue;
    }

    // Final assistant text response received!
    const suggestedActions: Array<{ label: string; prompt?: string; href?: string }> = [];
    if (createdReportId) {
      suggestedActions.push({ label: 'View Live Report', href: `/items/${createdReportId}` });
      suggestedActions.push({ label: 'See on Campus Map', href: '/map' });
    }
    if (verificationMatchId) {
      suggestedActions.push({ label: 'Start Verification Now', href: `/verify/${verificationMatchId}` });
    } else if (collectedMatches && collectedMatches[0] && !collectedMatches[0].matchId.startsWith('preview_')) {
      suggestedActions.push({ label: 'Verify Top Match', href: `/verify/${collectedMatches[0].matchId}` });
    }
    if (!createdReportId) {
      suggestedActions.push({ label: 'Check My Real-Time Status', prompt: 'Give me a real-time status update on my items and matches' });
      suggestedActions.push({ label: 'Open Campus Map', href: '/map' });
    }

    // If user mentioned losing something or uploaded a photo without posting yet, attach a convenient 1-click Publish card
    const lowerMsg = message.toLowerCase();
    const mentionedLost = !didPostReport && (Boolean(visionResult) || /\b(lost|missing|misplaced|can't find|left my)\b/.test(lowerMsg));
    let pendingConfirmation: AgentResponsePayload['pendingConfirmation'] = undefined;
    if (mentionedLost) {
      const cat = visionResult?.suggestedCategory || extractCategoryFromMessage(message);
      const col = visionResult?.detectedColor || extractColorFromMessage(message);
      const area = extractLocationFromMessage(message) || DEFAULT_AREA;
      const title =
        visionResult?.suggestedTitle ||
        `${col ? `${col} ` : ''}${cat === 'ID & Cards' ? 'Student ID Card' : cat}`;
      pendingConfirmation = {
        action: 'create_lost_report',
        title: `Publish lost report: "${title}"`,
        description: `Category: ${cat}${col ? ` • Color: ${col}` : ''} • ${area}`,
        payload: {
          title,
          category: cat,
          color: col,
          description: visionResult ? `${visionResult.summary} ${message}`.trim() : message,
          location_area: area,
          attachedImageUrl: uploadedImageUrl,
        },
      };
    }

    return {
      content: llm.content,
      toolCalls,
      matches: collectedMatches && collectedMatches.length ? collectedMatches : undefined,
      reports: collectedReports && collectedReports.length ? collectedReports : undefined,
      pendingConfirmation,
      suggestedActions: suggestedActions.slice(0, 3),
    };
  }

  return null;
}

// ============================================================
// Guaranteed Zero-Fail Deterministic Fallback
// ============================================================

function runDeterministicFallback(params: {
  user: AuthUser;
  message: string;
  visionResult: VisionAnalysisResult | null;
  visualMatches?: AgentResponsePayload['matches'];
  uploadedImageUrl: string | null;
  toolCalls: AgentToolResult[];
}): AgentResponsePayload {
  const { user, message, visionResult, visualMatches, uploadedImageUrl, toolCalls } = params;
  const lower = message.toLowerCase().trim();

  // Direct post request fallback
  if (/\b(post|publish|submit|file|create|add)\b.*\b(lost|missing)\b|\b(lost)\b.*\b(post|publish|submit)\b/.test(lower)) {
    const cat = visionResult?.suggestedCategory || extractCategoryFromMessage(message);
    const col = visionResult?.detectedColor || extractColorFromMessage(message);
    const area = extractLocationFromMessage(message) || DEFAULT_AREA;
    const title = visionResult?.suggestedTitle || `${col ? `${col} ` : ''}${cat === 'ID & Cards' ? 'Student ID Card' : cat}`;

    const created = createLostReport(user, {
      title,
      category: cat,
      color: col,
      description: message,
      location_area: area,
      attachedImageUrl: uploadedImageUrl,
      visionFeatures: visionResult,
    });
    toolCalls.push({
      tool: 'post_lost_item',
      label: 'Published lost item report',
      status: 'completed',
      summary: `Live at ${created.location} (${created.matchesCount} immediate match${created.matchesCount === 1 ? '' : 'es'}).`,
    });
    const matches = findPotentialMatches(user, created.title);
    return {
      content:
        created.matchesCount > 0
          ? `Your lost report for **${created.title}** is now live at **${created.location}**, and I already found **${created.matchesCount} potential match${created.matchesCount === 1 ? '' : 'es'}**!`
          : `Your lost report for **${created.title}** is now live on the campus map at **${created.location}**. I am scanning incoming campus finds in real time and will alert you immediately.`,
      toolCalls,
      matches: matches.length ? matches : undefined,
      reports: [
        {
          id: created.reportId,
          type: 'lost',
          title: created.title,
          category: created.category,
          status: 'reported',
          location: created.location,
          date: new Date().toISOString(),
          imageUrl: created.imageUrl,
        },
      ],
      suggestedActions: [
        { label: 'View Live Report', href: `/items/${created.reportId}` },
        { label: 'See on Campus Map', href: '/map' },
      ],
    };
  }

  // Real-time status & tracking fallback
  if (/track|my report|active report|status|update|overview|my item|my product/.test(lower)) {
    const overview = getUserRealtimeOverview(user);
    toolCalls.push({
      tool: 'get_my_realtime_overview',
      label: 'Checked real-time status',
      status: 'completed',
      summary: `${overview.myReports.length} report(s) and ${overview.matches.length} active match(es).`,
    });
    return {
      content:
        overview.myReports.length > 0
          ? `You currently have **${overview.myReports.length} report${overview.myReports.length === 1 ? '' : 's'}** on file, **${overview.matches.length} AI match${overview.matches.length === 1 ? '' : 'es'}**, and **${overview.recoveries.length} active handover${overview.recoveries.length === 1 ? '' : 's'}**. Click any item below to inspect live progress.`
          : `You don't have any active reports yet. Tell me what you lost (for example, "Post my lost black earbuds near SMEC Block") and I'll publish it and scan campus finds right away.`,
      toolCalls,
      reports: overview.myReports.slice(0, 5),
      matches: overview.matches.length ? overview.matches.slice(0, 4) : undefined,
      suggestedActions: [
        { label: 'Open Campus Map', href: '/map' },
        { label: 'Report Lost Item', href: '/report/lost' },
      ],
    };
  }

  // Photo analysis fallback
  if (visionResult) {
    const area = extractLocationFromMessage(message) || DEFAULT_AREA;
    return {
      content:
        visualMatches && visualMatches.length > 0
          ? `I analyzed your photo and identified a **${visionResult.detectedColor.toLowerCase()} ${visionResult.suggestedCategory.toLowerCase()}** (${visionResult.detectedMaterial.toLowerCase()}). I found **${visualMatches.length} compatible found item${visualMatches.length === 1 ? '' : 's'}**, led by **${visualMatches[0].title}** at **${visualMatches[0].location}** (${visualMatches[0].score}% match).`
          : `I analyzed your photo and recognized a **${visionResult.detectedColor.toLowerCase()} ${visionResult.suggestedCategory.toLowerCase()}** (${visionResult.detectedMaterial.toLowerCase()}). Confirm below to post it to the live campus map right away.`,
      toolCalls,
      matches: visualMatches,
      pendingConfirmation: {
        action: 'create_lost_report',
        title: `Publish lost report for "${visionResult.suggestedTitle}"`,
        description: `Category: ${visionResult.suggestedCategory} • Color: ${visionResult.detectedColor} • ${area}`,
        payload: {
          title: visionResult.suggestedTitle,
          category: visionResult.suggestedCategory,
          color: visionResult.detectedColor,
          description: `${visionResult.summary} ${message}`.trim(),
          location_area: area,
          attachedImageUrl: uploadedImageUrl,
        },
      },
      suggestedActions: [
        { label: 'Review All Matches', href: '/matches' },
        { label: 'Open Campus Map', href: '/map' },
      ],
    };
  }

  // Matches & verification fallback
  if (/match|found anything|compare|verif|prove|claim/.test(lower)) {
    const matches = findPotentialMatches(user, message);
    toolCalls.push({
      tool: 'find_potential_matches',
      label: 'Scanned AI match index',
      status: 'completed',
      summary: `Found ${matches.length} candidate${matches.length === 1 ? '' : 's'}.`,
    });
    return {
      content:
        matches.length > 0
          ? `I pulled your top **${matches.length} live AI match${matches.length === 1 ? '' : 'es'}**. Your highest compatibility match is **${matches[0].title}** at **${matches[0].score}%**.`
          : `There are no confirmed AI matches for your reports yet. Tell me what you're looking for or ask me to post a lost report so I monitor incoming finds automatically.`,
      toolCalls,
      matches: matches.length ? matches : undefined,
      suggestedActions: [
        ...(matches[0] ? [{ label: 'Verify Top Match', href: `/verify/${matches[0].matchId}` }] : []),
        { label: 'Open Match Discovery', href: '/matches' },
      ],
    };
  }

  // General search fallback
  const detectedCategory = extractCategoryFromMessage(message);
  const detectedColor = extractColorFromMessage(message);
  const detectedArea = extractLocationFromMessage(message) || DEFAULT_AREA;
  const searchHits = searchReports(user, message, 'found');
  toolCalls.push({
    tool: 'search_campus_reports',
    label: 'Searched live campus feed',
    status: 'completed',
    summary: `Scanned live found items (${searchHits.length} relevant result${searchHits.length === 1 ? '' : 's'}).`,
  });

  const proposedTitle = `${detectedColor ? `${detectedColor} ` : ''}${detectedCategory === 'ID & Cards' ? 'Student ID Card' : detectedCategory}`;
  return {
    content:
      searchHits.length > 0
        ? `I scanned our live found items and spotted **${searchHits.length} potential result${searchHits.length === 1 ? '' : 's'}**. Inspect them below, or confirm to publish a lost report so you get alerted immediately if another match arrives.`
        : `I scanned all live found items for **${proposedTitle.toLowerCase()}** and didn't find a match yet. Confirm below to post your lost report to the campus map right away.`,
    toolCalls,
    reports: searchHits.length ? searchHits : undefined,
    pendingConfirmation: {
      action: 'create_lost_report',
      title: `Publish lost report: "${proposedTitle}"`,
      description: `Category: ${detectedCategory}${detectedColor ? ` • Color: ${detectedColor}` : ''} • ${detectedArea}`,
      payload: {
        title: proposedTitle,
        category: detectedCategory,
        color: detectedColor,
        description: message,
        location_area: detectedArea,
      },
    },
    suggestedActions: [
      { label: 'Check My Real-Time Status', prompt: 'Give me a real-time status update on my items' },
      { label: 'Open Campus Map', href: '/map' },
    ],
  };
}
