import { Router } from 'express';
import { z } from 'zod';
import { db, createAuditLog } from '../db/database.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';
import { createNotification, getReportImages } from '../services/matchingService.js';
import {
  buildVerificationQuestions,
  createRecoveryCaseForMatch,
  evaluateVerificationAnswers,
  type VerificationQuestion,
} from '../services/verificationService.js';

const router = Router();

// Start or fetch verification session for a match
router.get('/match/:matchId', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  const matchId = String(req.params.matchId);
  const match = db
    .prepare(
      `SELECT m.*,
              l.id AS l_id, l.title AS l_title, l.user_id AS l_user_id, l.location_area AS l_area,
              f.id AS f_id, f.title AS f_title, f.category AS f_category, f.brand AS f_brand,
              f.color AS f_color, f.distinguishing_features AS f_features, f.private_details AS f_private,
              f.location_area AS f_area, f.location_campus AS f_campus, f.event_date AS f_date,
              f.user_id AS f_user_id
       FROM ai_matches m
       JOIN reports l ON m.lost_report_id = l.id
       JOIN reports f ON m.found_report_id = f.id
       WHERE m.id = ?`
    )
    .get(matchId) as unknown as Record<string, unknown> | undefined;

  if (!match) {
    res.status(404).json({ error: 'Match not found' });
    return;
  }

  const isOwner = match.l_user_id === u.id;
  const isFinder = match.f_user_id === u.id;
  if (!isOwner && !isFinder && u.role !== 'admin') {
    res.status(403).json({ error: 'Not authorized to access this verification' });
    return;
  }

  let session = db
    .prepare('SELECT * FROM verification_sessions WHERE match_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(matchId) as unknown as Record<string, unknown> | undefined;

  if (!session && isOwner) {
    const questions = buildVerificationQuestions({
      category: String(match.f_category || ''),
      brand: String(match.f_brand || ''),
      color: String(match.f_color || ''),
      distinguishing_features: String(match.f_features || ''),
      private_details: String(match.f_private || ''),
    });

    const id = `ver_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO verification_sessions (
        id, match_id, requester_user_id, finder_user_id, questions, answers, confidence_score, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, '[]', 0, 'pending', ?, ?)`
    ).run(id, matchId, u.id, String(match.f_user_id), JSON.stringify(questions), now, now);

    db.prepare(`UPDATE reports SET status = 'verification_pending', updated_at = ? WHERE id IN (?, ?)`).run(
      now,
      String(match.l_id),
      String(match.f_id)
    );

    createNotification({
      userId: String(match.f_user_id),
      type: 'verification_requested',
      title: 'Ownership verification started',
      body: `A claimant is verifying ownership for "${match.f_title}". Your private details remain sealed.`,
      actionLabel: 'View Report',
      actionUrl: `/items/${match.f_id}`,
      relatedId: id,
    });

    session = db.prepare('SELECT * FROM verification_sessions WHERE id = ?').get(id) as unknown as Record<string, unknown>;
  }

  const parsedQuestions = session
    ? (JSON.parse(String(session.questions || '[]')) as VerificationQuestion[]).map(({ id, question, hint }) => ({
        id,
        question,
        hint,
      }))
    : [];

  const recovery = db
    .prepare('SELECT id, status FROM recovery_cases WHERE match_id = ?')
    .get(matchId) as unknown as { id: string; status: string } | undefined;

  const foundImgs = getReportImages(String(match.f_id));

  res.json({
    session: session
      ? {
          id: session.id,
          match_id: session.match_id,
          status: session.status,
          confidence_score: session.confidence_score,
          evaluator_notes: session.evaluator_notes,
          questions: parsedQuestions,
          answers: JSON.parse(String(session.answers || '[]')),
          updated_at: session.updated_at,
        }
      : null,
    match: {
      id: match.id,
      overall_score: match.overall_score,
      lost_title: match.l_title,
      found_title: match.f_title,
      category: match.f_category,
      location: `${match.f_area}, ${match.f_campus}`,
      date: match.f_date,
      image_url: foundImgs[0]?.url || null,
      can_submit: isOwner,
    },
    recoveryCaseId: recovery?.id || null,
  });
});

// Submit verification answers
router.post('/:sessionId/submit', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  const schema = z.object({
    answers: z
      .array(
        z.object({
          questionId: z.string(),
          answer: z.string().trim().min(1, 'Please answer all verification questions').max(600),
        })
      )
      .min(1),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please complete every question' });
    return;
  }

  const session = db.prepare('SELECT * FROM verification_sessions WHERE id = ?').get(String(req.params.sessionId)) as unknown as
    | Record<string, unknown>
    | undefined;
  if (!session) {
    res.status(404).json({ error: 'Verification session not found' });
    return;
  }
  if (session.requester_user_id !== u.id) {
    res.status(403).json({ error: 'Only the claimant can submit verification answers' });
    return;
  }

  const questions = JSON.parse(String(session.questions || '[]')) as VerificationQuestion[];
  const evaluation = evaluateVerificationAnswers(questions, parsed.data.answers);
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE verification_sessions
     SET answers = ?, confidence_score = ?, status = ?, evaluator_notes = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    JSON.stringify(parsed.data.answers),
    evaluation.confidence,
    evaluation.outcome,
    evaluation.notes,
    now,
    String(session.id)
  );

  let recoveryCaseId: string | null = null;
  if (evaluation.outcome === 'verified') {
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
      verificationId: String(session.id),
      lostReportId: String(match.lost_report_id),
      foundReportId: String(match.found_report_id),
      ownerId: u.id,
      finderId: String(session.finder_user_id),
      defaultLocation: `${match.location_area}, ${match.location_campus}`,
      handoverAvailability: String(match.handover_availability || ''),
    });
  } else if (evaluation.outcome === 'escalated') {
    createNotification({
      userId: u.id,
      type: 'verification_requested',
      title: 'Verification sent for human review',
      body: 'Some details partially matched. A campus recovery coordinator will review your submission shortly.',
      actionLabel: 'View Status',
      actionUrl: `/verify/${session.match_id}`,
      relatedId: String(session.id),
    });
  }

  createAuditLog(u.id, u.name, `verification_${evaluation.outcome}`, 'verification', String(session.id), `${evaluation.confidence}%`);

  res.json({
    status: evaluation.outcome,
    confidence: evaluation.confidence,
    notes: evaluation.notes,
    recoveryCaseId,
  });
});

export default router;
