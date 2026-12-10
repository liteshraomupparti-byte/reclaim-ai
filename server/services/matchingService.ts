import { db } from '../db/database.js';
import { computeMatchScore, type ReportLike } from './aiEngine.js';

interface DbReportRow extends ReportLike {
  user_id: string;
  private_details: string;
  status: string;
  is_demo: number;
  created_at: string;
}

export function getReportImages(reportId: string): Array<{ id: string; url: string; ai_vision_features: string }> {
  return db
    .prepare('SELECT id, url, ai_vision_features FROM report_images WHERE report_id = ?')
    .all(reportId) as unknown as Array<{ id: string; url: string; ai_vision_features: string }>;
}

export function createNotification(params: {
  userId: string;
  type: string;
  title: string;
  body: string;
  actionLabel?: string;
  actionUrl?: string;
  relatedId?: string;
}): string {
  const id = `ntf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  db.prepare(
    `INSERT INTO notifications (id, user_id, type, title, body, action_label, action_url, related_id, read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    id,
    params.userId,
    params.type,
    params.title,
    params.body,
    params.actionLabel || '',
    params.actionUrl || '',
    params.relatedId || '',
    new Date().toISOString()
  );
  return id;
}

export function runMatchingForReport(reportId: string): Array<{ matchId: string; score: number }> {
  const source = db
    .prepare('SELECT * FROM reports WHERE id = ?')
    .get(reportId) as unknown as DbReportRow | undefined;

  if (!source) return [];

  const sourceImages = getReportImages(source.id);
  const oppositeType = source.type === 'lost' ? 'found' : 'lost';

  // Match against all active opposite-type real reports across all users
  const candidates = db
    .prepare(
      `SELECT * FROM reports
       WHERE type = ?
         AND status NOT IN ('recovered', 'closed')
         AND flagged = 0
         AND is_demo = ?
         AND user_id != ?`
    )
    .all(oppositeType, source.is_demo, source.user_id) as unknown as DbReportRow[];

  const createdOrUpdated: Array<{ matchId: string; score: number }> = [];
  const now = new Date().toISOString();

  for (const candidate of candidates) {
    const candidateImages = getReportImages(candidate.id);
    const lostReport: DbReportRow = source.type === 'lost' ? source : candidate;
    const foundReport: DbReportRow = source.type === 'found' ? source : candidate;

    const score = computeMatchScore(
      { ...lostReport, images: source.type === 'lost' ? sourceImages : candidateImages },
      { ...foundReport, images: source.type === 'found' ? sourceImages : candidateImages }
    );

    if (score.overall_score < 58) continue;

    const existing = db
      .prepare('SELECT id, status FROM ai_matches WHERE lost_report_id = ? AND found_report_id = ?')
      .get(lostReport.id, foundReport.id) as unknown as { id: string; status: string } | undefined;

    let matchId: string;
    if (existing) {
      matchId = existing.id;
      db.prepare(
        `UPDATE ai_matches
         SET overall_score = ?, image_score = ?, description_score = ?, location_score = ?,
             time_score = ?, category_score = ?, distance_meters = ?, explanation = ?, summary_reason = ?,
             scoring_mode = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        score.overall_score,
        score.image_score,
        score.description_score,
        score.location_score,
        score.time_score,
        score.category_score,
        score.distance_meters,
        JSON.stringify(score.explanation),
        score.summary_reason,
        score.scoring_mode,
        now,
        matchId
      );
    } else {
      matchId = `mtc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      db.prepare(
        `INSERT INTO ai_matches (
          id, lost_report_id, found_report_id, overall_score, image_score, description_score,
          location_score, time_score, category_score, distance_meters, explanation, summary_reason, scoring_mode,
          status, is_demo, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
      ).run(
        matchId,
        lostReport.id,
        foundReport.id,
        score.overall_score,
        score.image_score,
        score.description_score,
        score.location_score,
        score.time_score,
        score.category_score,
        score.distance_meters,
        JSON.stringify(score.explanation),
        score.summary_reason,
        score.scoring_mode,
        source.is_demo,
        now,
        now
      );

      // Update report statuses if still in 'reported'
      db.prepare(`UPDATE reports SET status = 'match_found', updated_at = ? WHERE id IN (?, ?) AND status = 'reported'`).run(
        now,
        lostReport.id,
        foundReport.id
      );

      // Notify owner about potential match
      createNotification({
        userId: lostReport.user_id,
        type: 'match_found',
        title: `Possible match found (${score.overall_score}%)`,
        body: `We spotted a found item near ${foundReport.location_area} that closely resembles your "${lostReport.title}".`,
        actionLabel: 'Review Match',
        actionUrl: `/matches?highlight=${matchId}`,
        relatedId: matchId,
      });

      // Notify finder about potential owner report
      createNotification({
        userId: foundReport.user_id,
        type: 'new_matching_report',
        title: 'Potential owner identified',
        body: `A lost item report matches the "${foundReport.title}" you found (${score.overall_score}% compatibility).`,
        actionLabel: 'View Match',
        actionUrl: `/matches?highlight=${matchId}`,
        relatedId: matchId,
      });
    }

    createdOrUpdated.push({ matchId, score: score.overall_score });
  }

  return createdOrUpdated.sort((a, b) => b.score - a.score);
}
