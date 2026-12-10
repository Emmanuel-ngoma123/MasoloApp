import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import {
  createInitialChannels,
  DEFAULT_SETTINGS,
  ASSETS,
} from '../src/data/seedData.ts';
import { generateQrToken } from './auth.ts';

let dbInstance: DatabaseSync | null = null;

function isDirWritable(dir: string): boolean {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, `.write_probe_${process.pid}_${Date.now()}`);
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

export function resolveWritableDataDir(): string {
  const envDir = process.env.MASOLO_DATA_DIR?.trim();
  const projectDataDir = path.resolve(process.cwd(), 'data');
  const tmpDataDir = path.join(os.tmpdir(), 'masoloapp-data');
  const candidates = [envDir, projectDataDir, tmpDataDir].filter(
    (d): d is string => Boolean(d)
  );

  for (const dir of candidates) {
    if (!isDirWritable(dir)) continue;
    const candidateDb = path.join(dir, 'relais.db');
    if (fs.existsSync(candidateDb)) {
      try {
        fs.accessSync(candidateDb, fs.constants.R_OK | fs.constants.W_OK);
      } catch {
        continue;
      }
    } else if (dir === tmpDataDir) {
      const seedDb = path.join(projectDataDir, 'relais.db');
      if (fs.existsSync(seedDb)) {
        try {
          fs.copyFileSync(seedDb, candidateDb);
          fs.chmodSync(candidateDb, 0o644);
        } catch {
          // ignore copy failure and start fresh in tmpDataDir
        }
      }
    }
    return dir;
  }

  fs.mkdirSync(tmpDataDir, { recursive: true });
  return tmpDataDir;
}

function addColumnIfMissing(
  db: DatabaseSync,
  table: string,
  column: string,
  definition: string
): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

export function isConfiguredAdminIdentity(email?: string, phoneE164?: string): boolean {
  const adminEmails = (process.env.MASOLO_ADMIN_EMAIL || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const adminPhones = (process.env.MASOLO_ADMIN_PHONE || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (email && adminEmails.includes(email.trim().toLowerCase())) {
    return true;
  }
  if (phoneE164 && adminPhones.includes(phoneE164.trim())) {
    return true;
  }
  return false;
}

export function writeAuditLog(
  db: DatabaseSync,
  actorId: string,
  action: string,
  targetId: string | null,
  details: string
): void {
  db.prepare(
    `INSERT INTO audit_logs (id, actor_id, action, target_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(`aud_${crypto.randomUUID()}`, actorId, action, targetId, details.slice(0, 500), Date.now());
}

function openHealthyDatabase(dataDir: string, dbPath: string): DatabaseSync {
  const tryOpen = (): DatabaseSync => {
    let db: DatabaseSync | null = null;
    try {
      db = new DatabaseSync(dbPath);
      db.exec('PRAGMA busy_timeout = 5000;');
      db.exec('PRAGMA quick_check;');
      db.exec('PRAGMA journal_mode = DELETE;');
      db.exec('PRAGMA synchronous = NORMAL;');
      db.exec('PRAGMA foreign_keys = ON;');
      return db;
    } catch (err) {
      try {
        db?.close();
      } catch {
        // ignore close failure
      }
      throw err;
    }
  };

  try {
    return tryOpen();
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    const isCorrupt =
      msg.includes('malformed') ||
      msg.includes('disk image') ||
      msg.includes('corrupt');
    if (!isCorrupt) throw err;

    const backupDir = path.join(dataDir, `corrupt_backup_${Date.now()}`);
    fs.mkdirSync(backupDir, { recursive: true });
    for (const suffix of ['', '-wal', '-shm']) {
      const candidate = `${dbPath}${suffix}`;
      if (fs.existsSync(candidate)) {
        try {
          fs.renameSync(candidate, path.join(backupDir, `relais.db${suffix}`));
        } catch {
          try {
            fs.unlinkSync(candidate);
          } catch {
            // ignore
          }
        }
      }
    }
    return tryOpen();
  }
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const dataDir = resolveWritableDataDir();
  const dbPath = path.join(dataDir, 'relais.db');
  const db = openHealthyDatabase(dataDir, dbPath);

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      phone_e164 TEXT UNIQUE NOT NULL,
      country_code TEXT NOT NULL DEFAULT 'FR',
      username TEXT UNIQUE,
      first_name TEXT NOT NULL DEFAULT '',
      last_name TEXT NOT NULL DEFAULT '',
      display_name TEXT NOT NULL DEFAULT '',
      avatar_url TEXT NOT NULL DEFAULT '',
      initials TEXT NOT NULL DEFAULT 'MA',
      accent_color TEXT NOT NULL DEFAULT '#087F69',
      bio TEXT NOT NULL DEFAULT 'Disponible sur MasoloApp',
      email TEXT NOT NULL DEFAULT '',
      birth_date TEXT NOT NULL DEFAULT '',
      privacy_phone TEXT NOT NULL DEFAULT 'contacts',
      privacy_profile TEXT NOT NULL DEFAULT 'everyone',
      onboarding_completed INTEGER NOT NULL DEFAULT 0,
      contacts_permission_granted INTEGER NOT NULL DEFAULT 0,
      is_system_directory INTEGER NOT NULL DEFAULT 0,
      last_seen TEXT NOT NULL DEFAULT 'en ligne',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone_e164);
    CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);

    CREATE TABLE IF NOT EXISTS otp_challenges (
      id TEXT PRIMARY KEY,
      phone_e164 TEXT NOT NULL,
      purpose TEXT NOT NULL DEFAULT 'auth',
      otp_hash TEXT NOT NULL,
      otp_salt TEXT NOT NULL,
      attempts_used INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      expires_at INTEGER NOT NULL,
      resend_available_at INTEGER NOT NULL,
      consumed_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_otp_phone ON otp_challenges(phone_e164, created_at DESC);

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT UNIQUE NOT NULL,
      device_name TEXT NOT NULL,
      device_type TEXT NOT NULL DEFAULT 'web',
      user_agent TEXT NOT NULL DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      last_active_at INTEGER NOT NULL,
      revoked_at INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id, revoked_at);
    CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);

    CREATE TABLE IF NOT EXISTS contacts (
      owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      contact_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      alias_name TEXT NOT NULL DEFAULT '',
      blocked INTEGER NOT NULL DEFAULT 0,
      reported INTEGER NOT NULL DEFAULT 0,
      report_reason TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      PRIMARY KEY (owner_id, contact_user_id)
    );

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      is_group INTEGER NOT NULL DEFAULT 0,
      direct_key TEXT UNIQUE,
      name TEXT NOT NULL,
      about TEXT NOT NULL DEFAULT '',
      accent_color TEXT NOT NULL DEFAULT '#087F69',
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS conversation_members (
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'member',
      unread_count INTEGER NOT NULL DEFAULT 0,
      pinned INTEGER NOT NULL DEFAULT 0,
      muted INTEGER NOT NULL DEFAULT 0,
      favorite INTEGER NOT NULL DEFAULT 0,
      archived INTEGER NOT NULL DEFAULT 0,
      cleared_before INTEGER NOT NULL DEFAULT 0,
      deleted_for_user INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (conversation_id, user_id)
    );

    CREATE INDEX IF NOT EXISTS idx_conv_members_user ON conversation_members(user_id);

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL DEFAULT 'text',
      text TEXT NOT NULL DEFAULT '',
      timestamp INTEGER NOT NULL,
      date_label TEXT NOT NULL DEFAULT 'Aujourd’hui',
      status TEXT NOT NULL DEFAULT 'sent',
      reply_to_json TEXT,
      attachment_json TEXT,
      poll_json TEXT,
      reactions_json TEXT NOT NULL DEFAULT '[]',
      starred_by_json TEXT NOT NULL DEFAULT '[]',
      deleted INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_messages_conv_time ON messages(conversation_id, timestamp ASC);

    CREATE TABLE IF NOT EXISTS media_files (
      id TEXT PRIMARY KEY,
      uploader_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      mime_type TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      data_base64 TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS statuses (
      id TEXT PRIMARY KEY,
      author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      background_color TEXT NOT NULL,
      image_url TEXT,
      timestamp INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS status_views (
      status_id TEXT NOT NULL REFERENCES statuses(id) ON DELETE CASCADE,
      viewer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      viewed_at INTEGER NOT NULL,
      PRIMARY KEY (status_id, viewer_id)
    );

    CREATE TABLE IF NOT EXISTS user_preferences (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      settings_json TEXT NOT NULL,
      channels_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS calls (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      caller_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      callee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      call_type TEXT NOT NULL DEFAULT 'audio',
      status TEXT NOT NULL DEFAULT 'ringing',
      started_at INTEGER NOT NULL,
      answered_at INTEGER,
      ended_at INTEGER,
      duration_sec INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_calls_users ON calls(caller_id, callee_id, started_at DESC);

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      created_at INTEGER NOT NULL,
      resolved_at INTEGER,
      resolved_by TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      action TEXT NOT NULL,
      target_id TEXT,
      details TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);

    CREATE TABLE IF NOT EXISTS device_link_challenges (
      id TEXT PRIMARY KEY,
      secret_hash TEXT NOT NULL,
      poll_secret_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      issued_session_id TEXT,
      device_name TEXT NOT NULL,
      device_type TEXT NOT NULL DEFAULT 'web',
      os_name TEXT NOT NULL DEFAULT '',
      browser_name TEXT NOT NULL DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT '',
      encrypted_handoff TEXT NOT NULL DEFAULT '',
      handoff_iv TEXT NOT NULL DEFAULT '',
      handoff_tag TEXT NOT NULL DEFAULT '',
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_device_links_expires ON device_link_challenges(expires_at);

    CREATE TABLE IF NOT EXISTS security_events (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      event_type TEXT NOT NULL,
      summary TEXT NOT NULL,
      device_name TEXT NOT NULL DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sec_events_user ON security_events(user_id, created_at DESC);
  `);

  // Idempotent schema upgrades for MasoloApp features on existing DBs
  addColumnIfMissing(db, 'users', 'password_hash', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(db, 'users', 'password_salt', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(db, 'users', 'pin_hash', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(db, 'users', 'pin_salt', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(db, 'users', 'two_factor_enabled', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing(db, 'users', 'role', "TEXT NOT NULL DEFAULT 'user'");
  addColumnIfMissing(db, 'users', 'account_status', "TEXT NOT NULL DEFAULT 'active'");
  addColumnIfMissing(db, 'users', 'privacy_online', "TEXT NOT NULL DEFAULT 'everyone'");
  addColumnIfMissing(db, 'users', 'read_receipts', 'INTEGER NOT NULL DEFAULT 1');
  addColumnIfMissing(db, 'users', 'is_business', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing(db, 'users', 'business_category', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(db, 'users', 'business_hours', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(db, 'users', 'business_greeting', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(db, 'users', 'business_catalog_json', "TEXT NOT NULL DEFAULT '[]'");
  addColumnIfMissing(db, 'users', 'qr_token', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(db, 'users', 'email_verified', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing(db, 'users', 'max_linked_devices', 'INTEGER NOT NULL DEFAULT 5');
  addColumnIfMissing(db, 'users', 'biometric_credentials_json', "TEXT NOT NULL DEFAULT '[]'");
  addColumnIfMissing(db, 'users', 'e2ee_public_key', "TEXT NOT NULL DEFAULT ''");

  addColumnIfMissing(db, 'sessions', 'is_primary', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing(db, 'sessions', 'device_label', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(db, 'sessions', 'os_name', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(db, 'sessions', 'browser_name', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(db, 'sessions', 'expires_at', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing(db, 'sessions', 'last_reauth_at', 'INTEGER NOT NULL DEFAULT 0');

  db.exec(`
    UPDATE sessions SET expires_at = created_at + 2592000000 WHERE expires_at = 0;
    UPDATE sessions SET last_reauth_at = created_at WHERE last_reauth_at = 0;
  `);

  addColumnIfMissing(db, 'otp_challenges', 'email', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(db, 'otp_challenges', 'delivery_channel', "TEXT NOT NULL DEFAULT 'email'");

  addColumnIfMissing(db, 'conversations', 'ephemeral_seconds', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing(db, 'conversations', 'pinned_message_id', 'TEXT');

  addColumnIfMissing(db, 'messages', 'edited_at', 'INTEGER');
  addColumnIfMissing(db, 'messages', 'forwarded_from', 'TEXT');
  addColumnIfMissing(db, 'messages', 'hidden_for_json', "TEXT NOT NULL DEFAULT '[]'");
  addColumnIfMissing(db, 'messages', 'expires_at', 'INTEGER');

  addColumnIfMissing(db, 'statuses', 'expires_at', 'INTEGER');

  // Backfill QR tokens for existing users without one
  const missingQrUsers = db
    .prepare("SELECT id FROM users WHERE qr_token = '' OR qr_token IS NULL")
    .all() as Array<{ id: string }>;
  const updateQr = db.prepare('UPDATE users SET qr_token = ? WHERE id = ?');
  for (const row of missingQrUsers) {
    updateQr.run(generateQrToken(), row.id);
  }

  // Remove legacy fictional system directory seed accounts and starter template chats
  // while preserving all real registered user accounts and real user-to-user conversations.
  db.exec(`
    DELETE FROM conversations
    WHERE id LIKE 'camille__%'
       OR id LIKE 'thomas__%'
       OR id LIKE 'lea__%'
       OR id LIKE 'marc__%'
       OR id LIKE 'elena__%'
       OR id LIKE 'support-relais__%'
       OR id LIKE 'group-lyon__%'
       OR id LIKE 'group-dinner__%';
    DELETE FROM users WHERE is_system_directory = 1;
  `);

  dbInstance = db;
  return db;
}

export function ensureUserPreferences(db: DatabaseSync, userId: string): void {
  const existing = db
    .prepare('SELECT user_id FROM user_preferences WHERE user_id = ?')
    .get(userId) as { user_id: string } | undefined;
  if (!existing) {
    db.prepare(
      'INSERT INTO user_preferences (user_id, settings_json, channels_json) VALUES (?, ?, ?)'
    ).run(
      userId,
      JSON.stringify(DEFAULT_SETTINGS),
      JSON.stringify(createInitialChannels())
    );
  }
}

export function seedStarterWorkspaceForUser(
  db: DatabaseSync,
  userId: string,
  _displayName: string
): void {
  ensureUserPreferences(db, userId);
}

export { ASSETS };
