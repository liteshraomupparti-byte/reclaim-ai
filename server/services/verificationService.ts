import { db } from '../db/database.js';
import { createNotification } from './matchingService.js';

export interface VerificationQuestion {
  id: string;
  question: string;
  hint: string;
  expectedKeywords: string[];
  weight: number;
}

interface PrivateVault {
  identifyingMark?: string;
  contents?: string;
  secretDetail?: string;
  serialOrCode?: string;
  notes?: string;
}

function parsePrivateDetails(raw: string): PrivateVault {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null) return parsed as PrivateVault;
    return { secretDetail: String(parsed) };
  } catch {
    return { secretDetail: raw };
  }
}

function extractKeywords(text: string): string[] {
  const stop = new Set(['the', 'and', 'with', 'that', 'this', 'from', 'inside', 'there', 'about', 'around', 'some', 'have', 'near', 'only', 'very', 'just', 'like']);
  return text
    .toLowerCase()
    .replace(/[^a-z0-9$\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !stop.has(w));
}

export function buildVerificationQuestions(foundReport: {
  category: string;
  brand: string;
  color: string;
  distinguishing_features: string;
  private_details: string;
}): VerificationQuestion[] {
  const vault = parsePrivateDetails(foundReport.private_details);
  const questions: VerificationQuestion[] = [];

  if (vault.contents) {
    const label =
      foundReport.category === 'Wallet'
        ? 'What specific cards, cash amount, or items were inside the wallet?'
        : foundReport.category === 'Bag & Backpack'
          ? 'What distinct items were stored inside the compartments?'
          : 'What specific contents or items were included with it?';
    questions.push({
      id: 'q_contents',
      question: label,
      hint: 'Include approximate amounts, card issuers, or notable items kept inside.',
      expectedKeywords: extractKeywords(vault.contents),
      weight: 0.4,
    });
  }

  if (vault.identifyingMark) {
    const label =
      foundReport.category === 'Electronics'
        ? 'Describe the lock-screen wallpaper, sticker, or unique physical mark on the device.'
        : 'Describe a unique mark, engraving, sticker, or wear pattern not shown publicly.';
    questions.push({
      id: 'q_mark',
      question: label,
      hint: 'Think of scratches, initials, stickers, or subtle wear only the owner would know.',
      expectedKeywords: extractKeywords(vault.identifyingMark),
      weight: 0.35,
    });
  }

  if (vault.serialOrCode) {
    const label =
      foundReport.category === 'ID & Cards'
        ? 'What are the last 4 digits of the ID number or department printed on the card?'
        : 'Can you share a partial serial number, monogram, or unique code associated with this item?';
    questions.push({
      id: 'q_code',
      question: label,
      hint: 'Exact or partial digits/initials help confirm ownership quickly.',
      expectedKeywords: extractKeywords(vault.serialOrCode),
      weight: 0.35,
    });
  }

  if (vault.secretDetail && questions.length < 3) {
    questions.push({
      id: 'q_secret',
      question: 'Is there any hidden detail, receipt, keychain charm, or personal note attached to the item?',
      hint: 'Mention any small personal detail only you would recognize.',
      expectedKeywords: extractKeywords(vault.secretDetail),
      weight: 0.3,
    });
  }

  // Always ensure at least 2 real questions derived from finder data
  if (questions.length < 2) {
    const combinedKeywords = extractKeywords(
      `${foundReport.brand} ${foundReport.distinguishing_features} ${foundReport.private_details}`
    );
    questions.push({
      id: 'q_distinguishing',
      question: `Describe the exact distinguishing feature or personal detail on this ${foundReport.category.toLowerCase()}.`,
      hint: 'Mention any brand marking, wear, attachment, or interior detail.',
      expectedKeywords: combinedKeywords.length ? combinedKeywords : extractKeywords(foundReport.color),
      weight: 0.5,
    });
  }

  // Normalize weights to sum to 1
  const totalW = questions.reduce((acc, q) => acc + q.weight, 0) || 1;
  return questions.map((q) => ({ ...q, weight: Number((q.weight / totalW).toFixed(3)) }));
}

export function evaluateVerificationAnswers(
  questions: VerificationQuestion[],
  answers: Array<{ questionId: string; answer: string }>
): { confidence: number; outcome: 'verified' | 'escalated' | 'rejected'; notes: string } {
  const answerMap = new Map(answers.map((a) => [a.questionId, (a.answer || '').trim()]));

  let weightedScore = 0;
  const matchedDetails: string[] = [];
  const missedDetails: string[] = [];

  for (const q of questions) {
    const ans = answerMap.get(q.id) || '';
    if (!ans) {
      missedDetails.push(q.id);
      continue;
    }

    const ansTokens = new Set(extractKeywords(ans));
    const expected = q.expectedKeywords;
    if (expected.length === 0) {
      weightedScore += q.weight * (ans.length >= 6 ? 0.7 : 0.3);
      continue;
    }

    let hits = 0;
    const ansLower = ans.toLowerCase();
    for (const kw of expected) {
      if (ansTokens.has(kw) || ansLower.includes(kw)) {
        hits += 1;
      } else if (kw.length >= 4 && Array.from(ansTokens).some((t) => t.startsWith(kw.slice(0, 4)) || kw.startsWith(t.slice(0, 4)))) {
        hits += 0.75;
      }
    }

    // Score scales generously when multiple key private facts match
    const ratio = Math.min(1, hits / Math.max(1, Math.min(expected.length, 3)));
    weightedScore += q.weight * ratio;
    if (ratio >= 0.45) matchedDetails.push(q.id);
    else missedDetails.push(q.id);
  }

  const confidence = Math.round(weightedScore * 100);

  if (confidence >= 68) {
    return {
      confidence,
      outcome: 'verified',
      notes: `Ownership confirmed (${confidence}% alignment with finder's private verification vault across ${matchedDetails.length}/${questions.length} prompts).`,
    };
  }
  if (confidence >= 38) {
    return {
      confidence,
      outcome: 'escalated',
      notes: `Partial match (${confidence}%). Escalated for quick reviewer confirmation to protect the item.`,
    };
  }
  return {
    confidence,
    outcome: 'rejected',
    notes: `Provided details did not match the finder's private verification criteria (${confidence}%).`,
  };
}

export function createRecoveryCaseForMatch(params: {
  matchId: string;
  verificationId: string;
  lostReportId: string;
  foundReportId: string;
  ownerId: string;
  finderId: string;
  defaultLocation: string;
  handoverAvailability: string;
}): string {
  const existing = db
    .prepare('SELECT id FROM recovery_cases WHERE match_id = ?')
    .get(params.matchId) as unknown as { id: string } | undefined;
  if (existing) return existing.id;

  const id = `rec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();
  const timeline = [
    { status: 'reported', label: 'Item reported', timestamp: now, actor: 'System' },
    { status: 'match_found', label: 'AI match discovered', timestamp: now, actor: 'RECLAIM AI' },
    { status: 'ownership_verified', label: 'Ownership verified', timestamp: now, actor: 'Verification Engine' },
  ];

  db.prepare(
    `INSERT INTO recovery_cases (
      id, match_id, verification_id, lost_report_id, found_report_id, owner_id, finder_id,
      status, handover_location, handover_time, handover_notes, owner_confirmed, finder_confirmed,
      timeline, messages, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'ownership_verified', ?, '', ?, 0, 0, ?, '[]', ?, ?)`
  ).run(
    id,
    params.matchId,
    params.verificationId,
    params.lostReportId,
    params.foundReportId,
    params.ownerId,
    params.finderId,
    params.defaultLocation,
    params.handoverAvailability || 'Available at campus reception or mutually agreed public spot.',
    JSON.stringify(timeline),
    now,
    now
  );

  db.prepare(`UPDATE ai_matches SET status = 'verified', updated_at = ? WHERE id = ?`).run(now, params.matchId);
  db.prepare(`UPDATE reports SET status = 'ownership_verified', updated_at = ? WHERE id IN (?, ?)`).run(
    now,
    params.lostReportId,
    params.foundReportId
  );

  createNotification({
    userId: params.ownerId,
    type: 'verification_completed',
    title: 'Ownership verified!',
    body: 'Your verification answers matched. You can now coordinate a safe handover.',
    actionLabel: 'Coordinate Recovery',
    actionUrl: `/recovery/${id}`,
    relatedId: id,
  });

  createNotification({
    userId: params.finderId,
    type: 'verification_completed',
    title: 'Owner verified for your found item',
    body: 'The rightful owner passed verification. Coordinate a convenient handover location.',
    actionLabel: 'Open Handover',
    actionUrl: `/recovery/${id}`,
    relatedId: id,
  });

  return id;
}
