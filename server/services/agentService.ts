import { db, createAuditLog } from '../db/database.js';
import type { AuthUser } from '../middleware/auth.js';
import {
  analyzeItemImage,
  computeMatchScore,
  resolveCampusCoordinates,
  type ReportLike,
} from './aiEngine.js';
import { createNotification, getReportImages, runMatchingForReport } from './matchingService.js';
import {
  buildVerificationQuestions,
  createRecoveryCaseForMatch,
  evaluateVerificationAnswers,
  type VerificationQuestion,
} from './verificationService.js';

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
       ORDER BY created_at DESC LIMIT 60`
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
      const hay = `${r.title} ${r.category} ${r.description} ${r.brand} ${r.color} ${r.location_area} ${r.distinguishing_features}`.toLowerCase();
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
        status: r.status,
        location: `${r.location_area}, ${r.location_campus}`,
        date: r.event_date,
        imageUrl: images[0]?.url || null,
        relevance: hits,
        isMine: r.user_id === user.id,
      };
    })
    .filter((item) => (terms.length === 0 ? true : item.relevance > 0))
    .sort((a, b) => b.relevance - a.relevance)
    .slice(0, 6);

  return scored;
}

export function getReportDetails(user: AuthUser, reportId: string) {
  const row = db
    .prepare('SELECT * FROM reports WHERE id = ?')
    .get(reportId) as unknown as (ReportLike & { user_id: string; private_details: string; status: string }) | undefined;
  if (!row) return null;
  const images = getReportImages(row.id);
  const canSeePrivate = row.user_id === user.id || user.role === 'admin';
  return {
    ...row,
    private_details: canSeePrivate ? row.private_details : undefined,
    images,
  };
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
    event_date?: string;
  }
) {
  const id = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();
  const campus = input.location_campus || user.campus || 'North Innovation Campus';
  const area = input.location_area || 'Central Library';
  const coords = resolveCampusCoordinates(campus, area);

  db.prepare(
    `INSERT INTO reports (
      id, user_id, type, title, category, description, brand, color, distinguishing_features,
      private_details, location_campus, location_area, location_detail, location_lat, location_lng,
      event_date, contact_preference, status, ai_tags, is_demo, created_at, updated_at
    ) VALUES (?, ?, 'lost', ?, ?, ?, ?, ?, ?, '', ?, ?, '', ?, ?, ?, ?, 'reported', ?, ?, ?, ?)`
  ).run(
    id,
    user.id,
    input.title,
    input.category,
    input.description,
    input.brand || '',
    input.color || '',
    input.distinguishing_features || '',
    campus,
    area,
    coords.lat,
    coords.lng,
    input.event_date || now,
    user.preferred_contact || 'in_app',
    JSON.stringify([input.category.toLowerCase(), (input.color || '').toLowerCase()].filter(Boolean)),
    0,
    now,
    now
  );

  const matches = runMatchingForReport(id);
  createAuditLog(user.id, user.name, 'create_lost_report_via_assistant', 'report', id, input.title);
  return { reportId: id, matchesCount: matches.length, topMatch: matches[0] || null };
}

export function createFoundReport(
  user: AuthUser,
  input: {
    title: string;
    category: string;
    description: string;
    brand?: string;
    color?: string;
    location_campus?: string;
    location_area?: string;
    private_details?: string;
    event_date?: string;
  }
) {
  const id = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();
  const campus = input.location_campus || user.campus || 'North Innovation Campus';
  const area = input.location_area || 'Central Library';
  const coords = resolveCampusCoordinates(campus, area);

  db.prepare(
    `INSERT INTO reports (
      id, user_id, type, title, category, description, brand, color, distinguishing_features,
      private_details, location_campus, location_area, location_detail, location_lat, location_lng,
      event_date, contact_preference, handover_availability, current_item_status, status, ai_tags, is_demo, created_at, updated_at
    ) VALUES (?, ?, 'found', ?, ?, ?, ?, ?, '', ?, ?, ?, '', ?, ?, ?, ?, 'Campus reception or public meetup', 'with_finder', 'reported', ?, ?, ?, ?)`
  ).run(
    id,
    user.id,
    input.title,
    input.category,
    input.description,
    input.brand || '',
    input.color || '',
    input.private_details || '',
    campus,
    area,
    coords.lat,
    coords.lng,
    input.event_date || now,
    user.preferred_contact || 'in_app',
    JSON.stringify([input.category.toLowerCase(), (input.color || '').toLowerCase()].filter(Boolean)),
    0,
    now,
    now
  );

  const matches = runMatchingForReport(id);
  createAuditLog(user.id, user.name, 'create_found_report_via_assistant', 'report', id, input.title);
  return { reportId: id, matchesCount: matches.length, topMatch: matches[0] || null };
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

  const list = (filtered.length ? filtered : rows).slice(0, 4);
  return list.map((m) => {
    const foundImgs = getReportImages(String(m.found_report_id));
    return {
      matchId: String(m.id),
      score: Number(m.overall_score),
      title: String(m.found_title),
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
// Main Agent Orchestrator
// ============================================================

function extractCategoryFromMessage(msg: string): string {
  const m = msg.toLowerCase();
  if (/wallet|billfold|bifold|purse/.test(m)) return 'Wallet';
  if (/id\b|student id|badge|card|lanyard/.test(m)) return 'ID & Cards';
  if (/laptop|macbook|phone|iphone|airpod|earbud|charger|ipad|tablet|electronic/.test(m)) return 'Electronics';
  if (/bottle|flask|hydro|tumbler/.test(m)) return 'Bottle & Drinkware';
  if (/key|keychain|fob/.test(m)) return 'Keys';
  if (/backpack|bag|tote/.test(m)) return 'Bag & Backpack';
  if (/glass|sunglass|eyewear/.test(m)) return 'Eyewear';
  return 'Accessories';
}

function extractColorFromMessage(msg: string): string {
  const colors = ['black', 'brown', 'space gray', 'silver', 'navy', 'blue', 'white', 'red', 'green', 'tan', 'gray'];
  const lower = msg.toLowerCase();
  for (const c of colors) {
    if (lower.includes(c)) return c.charAt(0).toUpperCase() + c.slice(1);
  }
  return '';
}

function extractLocationFromMessage(msg: string): string {
  const areas = [
    'Central Library',
    'Library Cafe',
    'Student Union',
    'Engineering Hall',
    'Innovation Center',
    'North Plaza',
    'Recreation & Fitness Center',
    'Science Complex',
    'Transit Hub',
  ];
  const lower = msg.toLowerCase();
  for (const area of areas) {
    if (lower.includes(area.toLowerCase())) return area;
  }
  if (lower.includes('library')) return 'Central Library';
  if (lower.includes('cafe') || lower.includes('coffee')) return 'Library Cafe';
  if (lower.includes('gym')) return 'Recreation & Fitness Center';
  if (lower.includes('union') || lower.includes('food')) return 'Student Union';
  if (lower.includes('lab') || lower.includes('engineering')) return 'Engineering Hall';
  return '';
}

export async function processAssistantTurn(params: {
  user: AuthUser;
  message: string;
  uploadedFilePath?: string | null;
  uploadedFileName?: string;
  confirmAction?: { action: string; payload: Record<string, unknown> };
}): Promise<AgentResponsePayload> {
  const { user, message, uploadedFilePath, uploadedFileName, confirmAction } = params;
  const toolCalls: AgentToolResult[] = [];
  const lower = message.toLowerCase().trim();

  // Handle explicit user-confirmed action (safe execution gate)
  if (confirmAction) {
    if (confirmAction.action === 'create_lost_report') {
      const p = confirmAction.payload;
      const created = createLostReport(user, {
        title: String(p.title || 'Lost Item'),
        category: String(p.category || 'Accessories'),
        description: String(p.description || message),
        color: String(p.color || ''),
        location_area: String(p.location_area || 'Central Library'),
      });
      toolCalls.push({
        tool: 'createLostReport',
        label: 'Created lost item report',
        status: 'completed',
        summary: `Report saved and scanned against found inventory (${created.matchesCount} potential match${created.matchesCount === 1 ? '' : 'es'}).`,
      });
      const matches = findPotentialMatches(user, String(p.title || ''));
      return {
        content:
          created.matchesCount > 0
            ? `Your lost report for **${p.title}** is now live, and I already spotted **${created.matchesCount} promising match${created.matchesCount === 1 ? '' : 'es'}**! Review the details below or start ownership verification whenever you're ready.`
            : `Your lost report for **${p.title}** is now live. I'm continuously monitoring new found-item reports and will alert you immediately if a match appears.`,
        toolCalls,
        matches: matches.length ? matches : undefined,
        suggestedActions: [
          { label: 'View My Report', href: `/items/${created.reportId}` },
          { label: 'Explore Matches', href: '/matches' },
        ],
      };
    }
  }

  // 1. If user attached an image -> run real analyzeItemImage + cross-search found items!
  if (uploadedFilePath) {
    const vision = await analyzeItemImage(uploadedFilePath, uploadedFileName || '', message);
    toolCalls.push({
      tool: 'analyzeItemImage',
      label: 'Analyzed uploaded photo',
      status: 'completed',
      summary: `Detected ${vision.detectedColor} ${vision.suggestedCategory} (${vision.detectedMaterial}).`,
      data: vision,
    });

    const queryText = `${vision.suggestedTitle} ${vision.suggestedCategory} ${vision.detectedColor} ${vision.visualTags.join(' ')} ${message}`;
    const foundRows = db
      .prepare(`SELECT * FROM reports WHERE type = 'found' AND flagged = 0 AND is_demo = 0 AND status NOT IN ('recovered','closed')`)
      .all() as unknown as Array<ReportLike & { user_id: string; status: string }>;

    const pseudoLost: ReportLike = {
      id: 'query',
      type: 'lost',
      title: vision.suggestedTitle,
      category: vision.suggestedCategory,
      description: `${vision.summary} ${message}`.trim(),
      brand: '',
      color: vision.detectedColor,
      distinguishing_features: vision.visualTags.join(', '),
      location_campus: user.campus || 'North Innovation Campus',
      location_area: extractLocationFromMessage(message) || 'Central Library',
      event_date: new Date().toISOString(),
      ai_tags: vision.visualTags,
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

    toolCalls.push({
      tool: 'searchReports',
      label: 'Searched visual index',
      status: 'completed',
      summary: `Scanned ${foundRows.length} active found reports and ranked ${ranked.length} visual candidates.`,
    });

    const matches = ranked.map((r) => ({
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

    return {
      content:
        ranked.length > 0
          ? `I analyzed your photo and recognized a **${vision.detectedColor.toLowerCase()} ${vision.suggestedCategory.toLowerCase()}** (${vision.detectedMaterial.toLowerCase()}). I found **${ranked.length} visually compatible item${ranked.length === 1 ? '' : 's'}** in our found inventory — the closest match is at **${ranked[0].found.location_area}** (${ranked[0].score.overall_score}% compatibility).`
          : `I analyzed your photo and identified a **${vision.detectedColor.toLowerCase()} ${vision.suggestedCategory.toLowerCase()}** (${vision.detectedMaterial.toLowerCase()}). There isn't an immediate visual match yet — would you like me to publish a lost report so I can watch for incoming finds automatically?`,
      toolCalls,
      matches: matches.length ? matches : undefined,
      pendingConfirmation: {
        action: 'create_lost_report',
        title: `Publish lost report for "${vision.suggestedTitle}"`,
        description: `Category: ${vision.suggestedCategory} • Color: ${vision.detectedColor} • Area: ${extractLocationFromMessage(message) || 'Central Library'}`,
        payload: {
          title: vision.suggestedTitle,
          category: vision.suggestedCategory,
          color: vision.detectedColor,
          description: `${vision.summary} ${message}`.trim(),
          location_area: extractLocationFromMessage(message) || 'Central Library',
        },
      },
      suggestedActions: [
        { label: 'Review All Matches', href: '/matches' },
        { label: 'Open Full Report Form', href: '/report/lost' },
      ],
    };
  }

  // 2. Track active reports
  if (/track|my report|active report|status of my/.test(lower)) {
    const mine = db
      .prepare('SELECT * FROM reports WHERE user_id = ? ORDER BY created_at DESC LIMIT 8')
      .all(user.id) as unknown as Array<ReportLike & { status: string }>;

    toolCalls.push({
      tool: 'searchReports',
      label: 'Retrieved your active reports',
      status: 'completed',
      summary: `Found ${mine.length} report${mine.length === 1 ? '' : 's'} linked to your account.`,
    });

    const reports = mine.map((r) => ({
      id: r.id,
      type: r.type,
      title: r.title,
      category: r.category,
      status: r.status,
      location: `${r.location_area}, ${r.location_campus}`,
      date: r.event_date,
      imageUrl: getReportImages(r.id)[0]?.url || null,
    }));

    return {
      content:
        mine.length > 0
          ? `You currently have **${mine.length} report${mine.length === 1 ? '' : 's'}** on file. Here's their live recovery status — click any item to inspect matches or continue handover.`
          : `You haven't filed any lost or found reports yet. Tell me what you're missing (or upload a photo), and I'll search right away.`,
      toolCalls,
      reports,
      suggestedActions: [
        { label: 'Show possible matches', prompt: 'Show possible matches for my items' },
        { label: 'Report Lost Item', href: '/report/lost' },
      ],
    };
  }

  // 3. Show potential matches
  if (/match|possible match|found anything|check match|compare/.test(lower)) {
    const matches = findPotentialMatches(user, message);
    toolCalls.push({
      tool: 'findPotentialMatches',
      label: 'Evaluated AI match index',
      status: 'completed',
      summary: `Found ${matches.length} high-confidence candidate${matches.length === 1 ? '' : 's'}.`,
    });

    return {
      content:
        matches.length > 0
          ? `I pulled your top **${matches.length} AI match${matches.length === 1 ? '' : 'es'}** ranked by visual, semantic, location, and timing compatibility. Your strongest candidate is **${matches[0].title}** at **${matches[0].score}% compatibility**.`
          : `I checked our active found inventory and didn't find a confirmed match yet. Tell me a few more details — such as brand, color, or where you last had it — so I can broaden the search.`,
      toolCalls,
      matches: matches.length ? matches : undefined,
      suggestedActions: [
        ...(matches[0]
          ? [{ label: 'Verify Top Match', href: `/verify/${matches[0].matchId}` }]
          : []),
        { label: 'Open Match Discovery', href: '/matches' },
      ],
    };
  }

  // 4. Verify ownership request
  if (/verif|prove|claim|ownership/.test(lower)) {
    const matches = findPotentialMatches(user, message);
    toolCalls.push({
      tool: 'findPotentialMatches',
      label: 'Located match for verification',
      status: 'completed',
      summary: matches.length ? `Selected top match (${matches[0].score}%) for verification.` : 'No active match found.',
    });

    if (matches[0]) {
      const qs = generateVerificationQuestionsForMatch(user, matches[0].matchId);
      if (qs) {
        toolCalls.push({
          tool: 'generateVerificationQuestions',
          label: 'Prepared private verification prompts',
          status: 'completed',
          summary: `Generated ${qs.questions.length} ownership questions from finder's sealed details.`,
        });
        return {
          content: `I've prepared a private ownership check for **${matches[0].title}** (${matches[0].score}% match). For your security, the finder's private notes stay hidden until you verify. Launch the verification flow below to answer ${qs.questions.length} quick questions.`,
          toolCalls,
          matches: [matches[0]],
          suggestedActions: [
            { label: 'Start Verification Now', href: `/verify/${matches[0].matchId}` },
            { label: 'Inspect Match Details', href: `/items/${matches[0].foundReportId}` },
          ],
        };
      }
    }

    return {
      content: `To verify ownership, first select one of your matched items. Let me pull up your current matches or help you file a lost report.`,
      toolCalls,
      suggestedActions: [
        { label: 'Show possible matches', prompt: 'Show possible matches' },
        { label: 'Open Match Discovery', href: '/matches' },
      ],
    };
  }

  // 5. User says they lost or are looking for a specific item (wallet, ID, laptop, bottle, etc.)
  const detectedCategory = extractCategoryFromMessage(message);
  const detectedColor = extractColorFromMessage(message);
  const detectedArea = extractLocationFromMessage(message);

  const searchHits = searchReports(user, message, 'found');
  toolCalls.push({
    tool: 'searchReports',
    label: 'Searched found inventory',
    status: 'completed',
    summary: `Scanned active found reports for "${detectedCategory}" cues (${searchHits.length} relevant result${searchHits.length === 1 ? '' : 's'}).`,
  });

  const existingMatches = findPotentialMatches(user, `${detectedCategory} ${detectedColor}`);
  if (existingMatches.length > 0) {
    toolCalls.push({
      tool: 'findPotentialMatches',
      label: 'Cross-referenced AI match graph',
      status: 'completed',
      summary: `Found ${existingMatches.length} scored match candidate${existingMatches.length === 1 ? '' : 's'}.`,
    });
  }

  const missingInfo: string[] = [];
  if (!detectedColor) missingInfo.push('color or finish');
  if (!detectedArea) missingInfo.push('where you last saw it');

  const isLostIntent = /lost|missing|can't find|misplaced|left my|help me find|looking for/.test(lower);
  const proposedTitle = `${detectedColor ? `${detectedColor} ` : ''}${detectedCategory === 'ID & Cards' ? 'Student ID Card' : detectedCategory}`;

  let reply = '';
  if (existingMatches.length > 0) {
    reply = `I searched our found reports right away and spotted **${existingMatches[0].title}** near **${existingMatches[0].location}** with **${existingMatches[0].score}% compatibility**.\n\n${existingMatches[0].summaryReason}`;
    if (missingInfo.length > 0) {
      reply += `\n\nIf you can also share the **${missingInfo.join(' and ')}** (or upload a photo), I can narrow the confidence even further.`;
    }
  } else if (searchHits.length > 0) {
    reply = `I found **${searchHits.length} recent found item${searchHits.length === 1 ? '' : 's'}** that might be related to your **${detectedCategory.toLowerCase()}**. Take a look below — or share ${missingInfo.length ? `the ${missingInfo.join(' and ')}` : 'any distinguishing features'} so I can file a dedicated alert.`;
  } else {
    reply = `I've scanned all active found reports for your **${proposedTitle.toLowerCase()}**, and nothing matching has been turned in just yet.\n\nShare any extra details (${missingInfo.length ? missingInfo.join(', ') + ', or ' : ''}distinguishing marks / a photo), or confirm below to publish a lost report so I alert you the second it turns up.`;
  }

  return {
    content: reply,
    toolCalls,
    matches: existingMatches.length ? existingMatches : undefined,
    reports: !existingMatches.length && searchHits.length ? searchHits : undefined,
    pendingConfirmation: isLostIntent
      ? {
          action: 'create_lost_report',
          title: `Create lost report: "${proposedTitle}"`,
          description: `Category: ${detectedCategory}${detectedColor ? ` • Color: ${detectedColor}` : ''}${detectedArea ? ` • Area: ${detectedArea}` : ''}`,
          payload: {
            title: proposedTitle,
            category: detectedCategory,
            color: detectedColor || 'Black',
            description: message,
            location_area: detectedArea || 'Central Library',
          },
        }
      : undefined,
    suggestedActions: [
      ...(existingMatches[0]
        ? [{ label: 'Verify Ownership', href: `/verify/${existingMatches[0].matchId}` }]
        : []),
      { label: 'Track my active reports', prompt: 'Track my active reports' },
      { label: 'Open Full Lost Form', href: '/report/lost' },
    ],
  };
}
