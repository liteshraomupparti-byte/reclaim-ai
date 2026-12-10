import { DatabaseSync } from 'node:sqlite';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dbPath = process.env.RECLAIM_DB_PATH
  ? path.resolve(process.env.RECLAIM_DB_PATH)
  : path.join(
      process.env.VERCEL ? path.join('/tmp', 'reclaim-data') : path.resolve(__dirname, '../data'),
      'reclaim.db'
    );
const dataDir = path.dirname(dbPath);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}
export const db = new DatabaseSync(dbPath);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      avatar_url TEXT,
      phone TEXT DEFAULT '',
      campus TEXT DEFAULT 'St. Mary''s Rehabilitation University',
      preferred_contact TEXT DEFAULT 'in_app',
      email_notifications INTEGER NOT NULL DEFAULT 1,
      push_notifications INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('lost', 'found')),
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      brand TEXT DEFAULT '',
      color TEXT DEFAULT '',
      distinguishing_features TEXT DEFAULT '',
      private_details TEXT DEFAULT '',
      location_campus TEXT NOT NULL,
      location_area TEXT NOT NULL,
      location_detail TEXT DEFAULT '',
      location_address TEXT DEFAULT '',
      location_lat REAL,
      location_lng REAL,
      location_geohash TEXT DEFAULT '',
      event_date TEXT NOT NULL,
      contact_preference TEXT DEFAULT 'in_app',
      handover_availability TEXT DEFAULT '',
      current_item_status TEXT DEFAULT 'with_finder',
      status TEXT NOT NULL DEFAULT 'reported',
      flagged INTEGER NOT NULL DEFAULT 0,
      flag_reason TEXT DEFAULT '',
      ai_tags TEXT DEFAULT '[]',
      ai_summary TEXT DEFAULT '',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS report_images (
      id TEXT PRIMARY KEY,
      report_id TEXT NOT NULL,
      url TEXT NOT NULL,
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      ai_vision_features TEXT DEFAULT '{}',
      created_at TEXT NOT NULL,
      FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ai_matches (
      id TEXT PRIMARY KEY,
      lost_report_id TEXT NOT NULL,
      found_report_id TEXT NOT NULL,
      overall_score INTEGER NOT NULL,
      image_score INTEGER NOT NULL,
      description_score INTEGER NOT NULL,
      location_score INTEGER NOT NULL,
      time_score INTEGER NOT NULL,
      category_score INTEGER NOT NULL,
      distance_meters INTEGER DEFAULT NULL,
      explanation TEXT NOT NULL DEFAULT '[]',
      summary_reason TEXT NOT NULL DEFAULT '',
      scoring_mode TEXT NOT NULL DEFAULT 'engine',
      status TEXT NOT NULL DEFAULT 'pending',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(lost_report_id, found_report_id),
      FOREIGN KEY (lost_report_id) REFERENCES reports(id) ON DELETE CASCADE,
      FOREIGN KEY (found_report_id) REFERENCES reports(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS verification_sessions (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      requester_user_id TEXT NOT NULL,
      finder_user_id TEXT NOT NULL,
      questions TEXT NOT NULL DEFAULT '[]',
      answers TEXT NOT NULL DEFAULT '[]',
      confidence_score INTEGER DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      evaluator_notes TEXT DEFAULT '',
      reviewed_by_admin_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (match_id) REFERENCES ai_matches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS recovery_cases (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL UNIQUE,
      verification_id TEXT,
      lost_report_id TEXT NOT NULL,
      found_report_id TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      finder_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ownership_verified',
      handover_location TEXT DEFAULT '',
      handover_time TEXT DEFAULT '',
      handover_notes TEXT DEFAULT '',
      owner_confirmed INTEGER NOT NULL DEFAULT 0,
      finder_confirmed INTEGER NOT NULL DEFAULT 0,
      timeline TEXT NOT NULL DEFAULT '[]',
      messages TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (match_id) REFERENCES ai_matches(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      action_label TEXT DEFAULT '',
      action_url TEXT DEFAULT '',
      related_id TEXT DEFAULT '',
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT 'Recovery Assistant',
      messages TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_user_id TEXT,
      actor_name TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT DEFAULT '',
      details TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS campus_locations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Building',
      description TEXT DEFAULT '',
      address TEXT DEFAULT '',
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      geohash TEXT NOT NULL DEFAULT '',
      google_place_id TEXT DEFAULT '',
      verified INTEGER NOT NULL DEFAULT 1,
      created_by TEXT DEFAULT 'system',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      code TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_reports_user ON reports(user_id);
    CREATE INDEX IF NOT EXISTS idx_reports_type_status ON reports(type, status);
    CREATE INDEX IF NOT EXISTS idx_matches_lost ON ai_matches(lost_report_id);
    CREATE INDEX IF NOT EXISTS idx_matches_found ON ai_matches(found_report_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, read);
    CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id);
    CREATE INDEX IF NOT EXISTS idx_reports_geohash ON reports(location_geohash);
    CREATE INDEX IF NOT EXISTS idx_reports_coords ON reports(location_lat, location_lng);
    CREATE INDEX IF NOT EXISTS idx_campus_locations_geohash ON campus_locations(geohash);
  `);

  // Safe idempotent column migrations for existing databases
  const safeAlter = (sql: string) => {
    try {
      db.exec(sql);
    } catch {
      // Column already exists
    }
  };
  safeAlter("ALTER TABLE reports ADD COLUMN location_address TEXT DEFAULT ''");
  safeAlter("ALTER TABLE reports ADD COLUMN location_geohash TEXT DEFAULT ''");
  safeAlter('ALTER TABLE ai_matches ADD COLUMN distance_meters INTEGER DEFAULT NULL');
}

export function createAuditLog(
  actorUserId: string | null,
  actorName: string,
  action: string,
  targetType: string,
  targetId = '',
  details = ''
): void {
  const id = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  db.prepare(
    `INSERT INTO audit_logs (id, actor_user_id, actor_name, action, target_type, target_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, actorUserId, actorName, action, targetType, targetId, details, new Date().toISOString());
}
