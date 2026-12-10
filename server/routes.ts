import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response, type Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import {
  clearSessionCookie,
  decryptHandoffToken,
  deriveKeyFingerprint,
  dispatchEmailOtp,
  dispatchSmsOtp,
  encryptHandoffToken,
  extractAuthToken,
  generateOtpCode,
  generateOtpSalt,
  generateQrToken,
  generateSessionToken,
  getClientIp,
  getEmailDeliveryMode,
  hashOtp,
  hashSecret,
  hashSessionToken,
  type OtpPurpose,
  parseDeviceInfo,
  REAUTH_WINDOW_MS,
  SESSION_MAX_AGE_MS,
  setSessionCookie,
  SlidingWindowLimiter,
  verifyCsrfForCookieRequest,
  verifyOtpHash,
  verifySecretHash,
} from './auth.ts';
import {
  ensureUserPreferences,
  isConfiguredAdminIdentity,
  seedStarterWorkspaceForUser,
  writeAuditLog,
} from './db.ts';
import type { RealtimeHub } from './realtime.ts';
import {
  buildPhoneSearchVariants,
  computeInitials,
  extractSearchPhoneDigits,
  formatPhoneDisplay,
  maskPhoneNumber,
  normalizeToE164,
  validateOptionalEmail,
  validatePasswordStrength,
  validateSecurityPin,
  validateUsername,
} from '../src/utils/phone.ts';
import {
  extractMentions,
  generateContextualReply,
  type AdminAuditLog,
  type AdminReportItem,
  type AdminUserSummary,
  type AppSettings,
  type BusinessProduct,
  type CallRecord,
  type ChannelItem,
  type Conversation,
  type Message,
  type Participant,
  type PrivacyLevel,
  type StatusUpdate,
  type UserProfile,
} from '../src/utils/chatLogic.ts';
import { createInitialChannels, DEFAULT_SETTINGS } from '../src/data/seedData.ts';

interface DbUserRow {
  id: string;
  phone_e164: string;
  country_code: string;
  username: string | null;
  first_name: string;
  last_name: string;
  display_name: string;
  avatar_url: string;
  initials: string;
  accent_color: string;
  bio: string;
  email: string;
  email_verified?: number;
  birth_date: string;
  privacy_phone: PrivacyLevel;
  privacy_profile: PrivacyLevel;
  privacy_online: PrivacyLevel;
  read_receipts: number;
  onboarding_completed: number;
  contacts_permission_granted: number;
  is_system_directory: number;
  last_seen: string;
  password_hash: string;
  password_salt: string;
  pin_hash: string;
  pin_salt: string;
  two_factor_enabled: number;
  role: 'user' | 'admin';
  account_status: 'active' | 'suspended';
  is_business: number;
  business_category: string;
  business_hours: string;
  business_greeting: string;
  business_catalog_json: string;
  qr_token: string;
  max_linked_devices?: number;
  biometric_credentials_json?: string;
  e2ee_public_key?: string;
  created_at: number;
  updated_at: number;
}

interface DbMessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  kind: string;
  text: string;
  timestamp: number;
  date_label: string;
  status: string;
  reply_to_json: string | null;
  attachment_json: string | null;
  poll_json: string | null;
  reactions_json: string;
  starred_by_json: string;
  deleted: number;
  edited_at?: number | null;
  forwarded_from?: string | null;
  hidden_for_json?: string;
  expires_at?: number | null;
}

interface AuthContext {
  userId: string;
  sessionId: string;
  token: string;
  isPrimary: boolean;
  expiresAt: number;
  lastReauthAt: number;
  user: DbUserRow;
}

type AuthedRequest = Request & { auth?: AuthContext };

const AVATAR_ACCENT_COLORS = [
  '#087F69',
  '#1E6091',
  '#7C3AED',
  '#0F766E',
  '#B45309',
  '#0369A1',
  '#BE185D',
];

function pickAccentColor(seed: string): string {
  let sum = 0;
  for (let i = 0; i < seed.length; i += 1) {
    sum = (sum + seed.charCodeAt(i)) % AVATAR_ACCENT_COLORS.length;
  }
  return AVATAR_ACCENT_COLORS[sum] ?? '#087F69';
}

function safeFormatUserPhone(phoneE164: string): string {
  if (!phoneE164 || phoneE164.startsWith('email:')) return '';
  return formatPhoneDisplay(phoneE164);
}

function safeMaskUserPhone(phoneE164: string): string {
  if (!phoneE164 || phoneE164.startsWith('email:')) return 'Compte e-mail';
  return maskPhoneNumber(phoneE164);
}

function parseBusinessCatalog(raw: string | undefined): BusinessProduct[] {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? (parsed as BusinessProduct[]) : [];
  } catch {
    return [];
  }
}

function toUserProfile(row: DbUserRow): UserProfile {
  return {
    id: row.id,
    name:
      row.display_name ||
      `${row.first_name} ${row.last_name}`.trim() ||
      safeFormatUserPhone(row.phone_e164) ||
      row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    username: row.username ?? undefined,
    phone: safeFormatUserPhone(row.phone_e164),
    countryCode: row.country_code,
    about: row.bio,
    email: row.email || undefined,
    emailVerified: row.email_verified === 1,
    birthDate: row.birth_date || undefined,
    avatarUrl: row.avatar_url,
    initials: row.initials,
    accentColor: row.accent_color,
    privacyPhone: row.privacy_phone,
    privacyProfile: row.privacy_profile,
    privacyOnline: row.privacy_online || 'everyone',
    readReceipts: row.read_receipts !== 0,
    onboardingCompleted: row.onboarding_completed === 1,
    contactsPermissionGranted: row.contacts_permission_granted === 1,
    role: row.role === 'admin' ? 'admin' : 'user',
    accountStatus: row.account_status === 'suspended' ? 'suspended' : 'active',
    hasPassword: Boolean(row.password_hash),
    twoFactorEnabled: row.two_factor_enabled === 1,
    isBusiness: row.is_business === 1,
    businessCategory: row.business_category || undefined,
    businessHours: row.business_hours || undefined,
    businessGreeting: row.business_greeting || undefined,
    businessCatalog: parseBusinessCatalog(row.business_catalog_json),
    qrToken: row.qr_token || undefined,
    maxLinkedDevices: Math.min(10, Math.max(1, row.max_linked_devices ?? 5)),
    e2eeFingerprint: deriveKeyFingerprint(row.e2ee_public_key || row.id),
    biometricEnabled: (() => {
      try {
        const parsed = JSON.parse(row.biometric_credentials_json || '[]');
        return Array.isArray(parsed) && parsed.length > 0;
      } catch {
        return false;
      }
    })(),
    createdAt: row.created_at,
  };
}

function toDirectoryParticipant(
  db: DatabaseSync,
  hub: RealtimeHub,
  viewerId: string,
  target: DbUserRow,
  contactInfo?: { alias_name: string; blocked: number; reported: number },
  memberRole?: string
): Participant {
  const viewerSavedByTarget = Boolean(
    db
      .prepare('SELECT 1 FROM contacts WHERE owner_id = ? AND contact_user_id = ?')
      .get(target.id, viewerId)
  );
  const mutualOrStarter = Boolean(contactInfo) || viewerSavedByTarget || target.is_system_directory === 1;

  const canSeePhone =
    target.privacy_phone === 'everyone' ||
    (target.privacy_phone === 'contacts' && mutualOrStarter);

  const canSeeProfile =
    target.privacy_profile === 'everyone' ||
    (target.privacy_profile === 'contacts' && mutualOrStarter);

  const onlinePref = target.privacy_online || 'everyone';
  const canSeeOnline =
    onlinePref === 'everyone' || (onlinePref === 'contacts' && mutualOrStarter);

  const liveOnline =
    target.is_system_directory === 1
      ? target.last_seen === 'en ligne'
      : hub.isUserOnline(target.id) || target.last_seen === 'en ligne';

  const displayName =
    contactInfo?.alias_name?.trim() ||
    target.display_name ||
    (target.username ? `@${target.username}` : safeMaskUserPhone(target.phone_e164));

  return {
    id: target.id,
    name: displayName,
    username: target.username ?? undefined,
    avatarUrl: canSeeProfile && target.avatar_url ? target.avatar_url : undefined,
    initials: target.initials,
    accentColor: target.accent_color,
    phone: canSeePhone ? safeFormatUserPhone(target.phone_e164) || 'Compte e-mail' : safeMaskUserPhone(target.phone_e164),
    about: canSeeProfile ? target.bio : 'Profil privé',
    role: memberRole,
    isOnline: canSeeOnline ? liveOnline : false,
    lastSeen: canSeeOnline ? (liveOnline ? 'en ligne' : target.last_seen) : 'statut masqué',
    isContact: Boolean(contactInfo),
    blocked: contactInfo?.blocked === 1,
    reported: contactInfo?.reported === 1,
    isBusiness: target.is_business === 1,
    businessCategory: target.business_category || undefined,
    businessHours: target.business_hours || undefined,
    businessGreeting: target.business_greeting || undefined,
    businessCatalog: target.is_business === 1 ? parseBusinessCatalog(target.business_catalog_json) : undefined,
    qrToken: target.qr_token || undefined,
  };
}

function serializeMessageRow(
  row: DbMessageRow,
  senderName: string,
  viewerId: string
): Message {
  const reactions = (JSON.parse(row.reactions_json || '[]') as Array<{
    emoji: string;
    userIds: string[];
  }>).map((r) => ({
    emoji: r.emoji,
    userIds: r.userIds.map((uid) => (uid === viewerId ? 'me' : uid)),
  }));

  const starredBy = JSON.parse(row.starred_by_json || '[]') as string[];

  let poll = row.poll_json
    ? (JSON.parse(row.poll_json) as NonNullable<Message['poll']>)
    : undefined;
  if (poll) {
    poll = {
      ...poll,
      options: poll.options.map((o) => ({
        ...o,
        voterIds: o.voterIds.map((uid) => (uid === viewerId ? 'me' : uid)),
      })),
    };
  }

  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id === viewerId ? 'me' : row.sender_id,
    senderName,
    kind: row.kind as Message['kind'],
    text: row.text,
    timestamp: row.timestamp,
    dateLabel: row.date_label,
    status: row.status as Message['status'],
    reactions,
    starred: starredBy.includes(viewerId),
    replyTo: row.reply_to_json ? JSON.parse(row.reply_to_json) : undefined,
    attachment: row.attachment_json ? JSON.parse(row.attachment_json) : undefined,
    poll,
    deleted: row.deleted === 1,
    editedAt: row.edited_at ?? undefined,
    forwardedFrom: row.forwarded_from ?? undefined,
    expiresAt: row.expires_at ?? undefined,
    mentions: extractMentions(row.text),
  };
}

function getConversationForUser(
  db: DatabaseSync,
  hub: RealtimeHub,
  conversationId: string,
  viewerId: string
): Conversation | null {
  const membership = db
    .prepare(
      `SELECT c.id, c.is_group, c.name, c.about, c.accent_color,
              c.ephemeral_seconds, c.pinned_message_id,
              cm.unread_count, cm.pinned, cm.muted, cm.favorite, cm.archived,
              cm.cleared_before, cm.deleted_for_user
       FROM conversations c
       JOIN conversation_members cm ON cm.conversation_id = c.id
       WHERE c.id = ? AND cm.user_id = ? AND cm.deleted_for_user = 0`
    )
    .get(conversationId, viewerId) as
    | {
        id: string;
        is_group: number;
        name: string;
        about: string;
        accent_color: string;
        ephemeral_seconds: number;
        pinned_message_id: string | null;
        unread_count: number;
        pinned: number;
        muted: number;
        favorite: number;
        archived: number;
        cleared_before: number;
        deleted_for_user: number;
      }
    | undefined;

  if (!membership) return null;

  const memberUsers = db
    .prepare(
      `SELECT u.*, cm.role as member_role, c.alias_name, c.blocked, c.reported
       FROM conversation_members cm
       JOIN users u ON u.id = cm.user_id
       LEFT JOIN contacts c ON c.owner_id = ? AND c.contact_user_id = u.id
       WHERE cm.conversation_id = ? AND u.id != ?`
    )
    .all(viewerId, conversationId, viewerId) as unknown as Array<
    DbUserRow & {
      member_role: string;
      alias_name: string | null;
      blocked: number | null;
      reported: number | null;
    }
  >;

  const participants: Participant[] = memberUsers.map((row) =>
    toDirectoryParticipant(
      db,
      hub,
      viewerId,
      row,
      row.alias_name !== null || row.blocked !== null
        ? {
            alias_name: row.alias_name ?? '',
            blocked: row.blocked ?? 0,
            reported: row.reported ?? 0,
          }
        : undefined,
      row.member_role
    )
  );

  const userNameMap = new Map<string, string>();
  const viewerRow = db.prepare('SELECT display_name FROM users WHERE id = ?').get(viewerId) as
    | { display_name: string }
    | undefined;
  userNameMap.set(viewerId, viewerRow?.display_name || 'Vous');
  for (const p of participants) {
    userNameMap.set(p.id, p.name);
  }

  const now = Date.now();
  const msgRows = db
    .prepare(
      `SELECT m.*, u.display_name as sender_display_name
       FROM messages m
       LEFT JOIN users u ON u.id = m.sender_id
       WHERE m.conversation_id = ? AND m.timestamp > ?
         AND (m.expires_at IS NULL OR m.expires_at > ?)
       ORDER BY m.timestamp ASC`
    )
    .all(conversationId, membership.cleared_before, now) as unknown as Array<
    DbMessageRow & { sender_display_name: string | null }
  >;

  const messages = msgRows
    .filter((row) => {
      try {
        const hiddenFor = JSON.parse(row.hidden_for_json || '[]') as string[];
        return !hiddenFor.includes(viewerId);
      } catch {
        return true;
      }
    })
    .map((row) =>
      serializeMessageRow(
        row,
        userNameMap.get(row.sender_id) ?? row.sender_display_name ?? 'Utilisateur',
        viewerId
      )
    );

  const isGroup = membership.is_group === 1;
  const directPartner = !isGroup ? participants[0] : undefined;

  return {
    id: membership.id,
    isGroup,
    name: isGroup ? membership.name : directPartner?.name ?? membership.name,
    avatarUrl: isGroup ? undefined : directPartner?.avatarUrl,
    initials: isGroup
      ? computeInitials(membership.name)
      : directPartner?.initials ?? computeInitials(membership.name),
    accentColor: isGroup
      ? membership.accent_color
      : directPartner?.accentColor ?? membership.accent_color,
    phone: isGroup ? undefined : directPartner?.phone,
    username: isGroup ? undefined : directPartner?.username,
    otherUserId: isGroup ? undefined : directPartner?.id,
    blocked: isGroup ? false : Boolean(directPartner?.blocked),
    about: isGroup ? membership.about : directPartner?.about ?? membership.about,
    isOnline: isGroup ? false : directPartner?.isOnline,
    lastSeen: isGroup ? undefined : directPartner?.lastSeen,
    participants,
    messages,
    unreadCount: membership.unread_count,
    pinned: membership.pinned === 1,
    muted: membership.muted === 1,
    favorite: membership.favorite === 1,
    archived: membership.archived === 1,
    ephemeralSeconds: membership.ephemeral_seconds || 0,
    pinnedMessageId: membership.pinned_message_id ?? null,
  };
}

function getAllConversationsForUser(
  db: DatabaseSync,
  hub: RealtimeHub,
  viewerId: string
): Conversation[] {
  const rows = db
    .prepare(
      `SELECT conversation_id
       FROM conversation_members
       WHERE user_id = ? AND deleted_for_user = 0`
    )
    .all(viewerId) as Array<{ conversation_id: string }>;

  const result: Conversation[] = [];
  for (const row of rows) {
    const conv = getConversationForUser(db, hub, row.conversation_id, viewerId);
    if (conv) result.push(conv);
  }
  result.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const aTime = a.messages[a.messages.length - 1]?.timestamp ?? 0;
    const bTime = b.messages[b.messages.length - 1]?.timestamp ?? 0;
    return bTime - aTime;
  });
  return result;
}

function getContactsForUser(
  db: DatabaseSync,
  hub: RealtimeHub,
  viewerId: string
): Participant[] {
  const rows = db
    .prepare(
      `SELECT u.*, c.alias_name, c.blocked, c.reported
       FROM contacts c
       JOIN users u ON u.id = c.contact_user_id
       WHERE c.owner_id = ?
       ORDER BY u.display_name ASC`
    )
    .all(viewerId) as unknown as Array<
    DbUserRow & { alias_name: string; blocked: number; reported: number }
  >;

  return rows.map((row) =>
    toDirectoryParticipant(db, hub, viewerId, row, {
      alias_name: row.alias_name,
      blocked: row.blocked,
      reported: row.reported,
    })
  );
}

function getStatusesForUser(db: DatabaseSync, viewerId: string): StatusUpdate[] {
  const now = Date.now();
  const minTs = now - 24 * 60 * 60 * 1000;
  const rows = db
    .prepare(
      `SELECT s.*, u.display_name, u.avatar_url, u.initials, u.accent_color,
              EXISTS(SELECT 1 FROM status_views sv WHERE sv.status_id = s.id AND sv.viewer_id = ?) as viewed_by_me,
              (SELECT COUNT(*) FROM status_views sv WHERE sv.status_id = s.id) as views_count
       FROM statuses s
       JOIN users u ON u.id = s.author_id
       WHERE ((s.expires_at IS NOT NULL AND s.expires_at > ?) OR (s.expires_at IS NULL AND s.timestamp > ?))
         AND (
           s.author_id = ?
           OR u.is_system_directory = 1
           OR EXISTS(SELECT 1 FROM contacts c WHERE c.owner_id = ? AND c.contact_user_id = s.author_id AND c.blocked = 0)
         )
       ORDER BY s.timestamp DESC
       LIMIT 40`
    )
    .all(viewerId, now, minTs, viewerId, viewerId) as Array<{
    id: string;
    author_id: string;
    text: string;
    background_color: string;
    image_url: string | null;
    timestamp: number;
    expires_at: number | null;
    display_name: string;
    avatar_url: string;
    initials: string;
    accent_color: string;
    viewed_by_me: number;
    views_count: number;
  }>;

  return rows.map((row) => ({
    id: row.id,
    authorId: row.author_id === viewerId ? 'me' : row.author_id,
    authorName: row.display_name,
    avatarUrl: row.avatar_url || undefined,
    initials: row.initials,
    accentColor: row.accent_color,
    text: row.text,
    backgroundColor: row.background_color,
    imageUrl: row.image_url || undefined,
    timestamp: row.timestamp,
    expiresAt: row.expires_at ?? row.timestamp + 24 * 60 * 60 * 1000,
    viewsCount: row.views_count,
    viewed: row.author_id === viewerId || row.viewed_by_me === 1,
  }));
}

function getCallsForUser(db: DatabaseSync, userId: string): CallRecord[] {
  const rows = db
    .prepare(
      `SELECT cl.*,
              caller.display_name as caller_name, caller.avatar_url as caller_avatar,
              caller.initials as caller_initials, caller.accent_color as caller_accent,
              callee.display_name as callee_name, callee.avatar_url as callee_avatar,
              callee.initials as callee_initials, callee.accent_color as callee_accent
       FROM calls cl
       JOIN users caller ON caller.id = cl.caller_id
       JOIN users callee ON callee.id = cl.callee_id
       WHERE cl.caller_id = ? OR cl.callee_id = ?
       ORDER BY cl.started_at DESC
       LIMIT 40`
    )
    .all(userId, userId) as Array<{
    id: string;
    conversation_id: string;
    caller_id: string;
    callee_id: string;
    call_type: 'audio' | 'video';
    status: CallRecord['status'];
    started_at: number;
    answered_at: number | null;
    ended_at: number | null;
    duration_sec: number;
    caller_name: string;
    caller_avatar: string;
    caller_initials: string;
    caller_accent: string;
    callee_name: string;
    callee_avatar: string;
    callee_initials: string;
    callee_accent: string;
  }>;

  return rows.map((r) => {
    const isOutgoing = r.caller_id === userId;
    return {
      id: r.id,
      conversationId: r.conversation_id,
      peerUserId: isOutgoing ? r.callee_id : r.caller_id,
      peerName: isOutgoing ? r.callee_name : r.caller_name,
      peerAvatarUrl: (isOutgoing ? r.callee_avatar : r.caller_avatar) || undefined,
      peerInitials: isOutgoing ? r.callee_initials : r.caller_initials,
      peerAccentColor: isOutgoing ? r.callee_accent : r.caller_accent,
      callType: r.call_type,
      direction: isOutgoing ? 'outgoing' : 'incoming',
      status: r.status,
      startedAt: r.started_at,
      answeredAt: r.answered_at ?? undefined,
      endedAt: r.ended_at ?? undefined,
      durationSec: r.duration_sec,
    };
  });
}

function recordSecurityEvent(
  db: DatabaseSync,
  hub: RealtimeHub,
  params: {
    userId: string;
    eventType: string;
    summary: string;
    deviceName?: string;
    ipAddress?: string;
    emitAlert?: boolean;
  }
): void {
  const id = `sec_${crypto.randomUUID()}`;
  const now = Date.now();
  const deviceName = (params.deviceName || '').slice(0, 80);
  const ipAddress = (params.ipAddress || '').slice(0, 64);
  const summary = params.summary.slice(0, 200);

  db.prepare(
    `INSERT INTO security_events (id, user_id, event_type, summary, device_name, ip_address, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, params.userId, params.eventType, summary, deviceName, ipAddress, now);

  if (params.emitAlert) {
    hub.broadcastToUser(params.userId, {
      type: 'security:alert',
      event: {
        id,
        eventType: params.eventType,
        summary,
        deviceName,
        ipAddress,
        createdAt: now,
      },
    });
  }
}

function getActiveSessionsList(
  db: DatabaseSync,
  userId: string,
  currentSessionId?: string
) {
  const now = Date.now();
  const rows = db
    .prepare(
      `SELECT id, device_name, device_label, device_type, os_name, browser_name,
              ip_address, created_at, last_active_at, expires_at, is_primary
       FROM sessions
       WHERE user_id = ? AND revoked_at IS NULL AND (expires_at = 0 OR expires_at > ?)
       ORDER BY is_primary DESC, last_active_at DESC`
    )
    .all(userId, now) as Array<{
    id: string;
    device_name: string;
    device_label: string;
    device_type: 'web' | 'mobile' | 'desktop';
    os_name: string;
    browser_name: string;
    ip_address: string;
    created_at: number;
    last_active_at: number;
    expires_at: number;
    is_primary: number;
  }>;

  return rows.map((r) => ({
    id: r.id,
    deviceName: r.device_name,
    deviceLabel: r.device_label || undefined,
    deviceType: r.device_type,
    osName: r.os_name || undefined,
    browserName: r.browser_name || undefined,
    ipAddress: r.ip_address,
    createdAt: r.created_at,
    lastActiveAt: r.last_active_at,
    expiresAt: r.expires_at || undefined,
    isPrimary: r.is_primary === 1,
    isCurrent: Boolean(currentSessionId && r.id === currentSessionId),
  }));
}

function createUserSession(
  db: DatabaseSync,
  hub: RealtimeHub,
  req: Request,
  res: Response,
  user: DbUserRow,
  deviceName?: string,
  deviceType?: string,
  options?: { isPrimary?: boolean; suppressAlert?: boolean; eventType?: string }
): { accessToken: string; sessionId: string; isPrimary: boolean; expiresAt: number; lastReauthAt: number } {
  const now = Date.now();
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const sessionId = `ses_${crypto.randomUUID()}`;
  const ip = getClientIp(req);
  const dev = parseDeviceInfo(req, deviceName, deviceType);
  const expiresAt = now + SESSION_MAX_AGE_MS;

  const activePrimaryCount = (
    db
      .prepare(
        'SELECT COUNT(*) as c FROM sessions WHERE user_id = ? AND revoked_at IS NULL AND is_primary = 1 AND (expires_at = 0 OR expires_at > ?)'
      )
      .get(user.id, now) as { c: number }
  ).c;

  const priorActiveCount = (
    db
      .prepare(
        'SELECT COUNT(*) as c FROM sessions WHERE user_id = ? AND revoked_at IS NULL AND (expires_at = 0 OR expires_at > ?)'
      )
      .get(user.id, now) as { c: number }
  ).c;

  const isPrimary = options?.isPrimary !== undefined ? options.isPrimary : activePrimaryCount === 0;

  db.prepare(
    `INSERT INTO sessions (
      id, user_id, token_hash, device_name, device_label, device_type, os_name, browser_name,
      user_agent, ip_address, is_primary, created_at, last_active_at, expires_at, last_reauth_at, revoked_at
    ) VALUES (?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`
  ).run(
    sessionId,
    user.id,
    tokenHash,
    dev.deviceName,
    dev.deviceType,
    dev.osName,
    dev.browserName,
    dev.userAgent,
    ip,
    isPrimary ? 1 : 0,
    now,
    now,
    expiresAt,
    now
  );

  setSessionCookie(req, res, token);

  const sessions = getActiveSessionsList(db, user.id);
  hub.broadcastToUser(user.id, { type: 'sessions:sync', sessions });

  if (priorActiveCount > 0 && !options?.suppressAlert) {
    recordSecurityEvent(db, hub, {
      userId: user.id,
      eventType: options?.eventType || 'login',
      summary: `Nouvelle connexion depuis ${dev.deviceName}`,
      deviceName: dev.deviceName,
      ipAddress: ip,
      emitAlert: true,
    });
  }

  return { accessToken: token, sessionId, isPrimary, expiresAt, lastReauthAt: now };
}

function syncAdminRoleIfConfigured(db: DatabaseSync, user: DbUserRow): DbUserRow {
  if (user.role !== 'admin' && isConfiguredAdminIdentity(user.email, user.phone_e164)) {
    db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(user.id);
    return { ...user, role: 'admin' };
  }
  return user;
}

export function createApiRouter(db: DatabaseSync, hub: RealtimeHub): Router {
  const router = express.Router();
  const otpIpLimiter = new SlidingWindowLimiter();
  const otpPhoneLimiter = new SlidingWindowLimiter();
  const otpEmailLimiter = new SlidingWindowLimiter();
  const verifyIpLimiter = new SlidingWindowLimiter();
  const phoneLookupLimiter = new SlidingWindowLimiter();

  const wrapAsync =
    (fn: (req: AuthedRequest, res: Response, next: NextFunction) => Promise<void>) =>
    (req: AuthedRequest, res: Response, next: NextFunction) => {
      Promise.resolve(fn(req, res, next)).catch((err) => {
        console.error('Async API error:', req.method, req.originalUrl, err instanceof Error ? err.message : err);
        if (!res.headersSent) {
          res.status(500).json({
            error: 'Une erreur serveur est survenue lors du traitement de votre demande. Veuillez réessayer.',
          });
        }
      });
    };

  const requireAuth = (req: AuthedRequest, res: Response, next: NextFunction) => {
    const { token, viaCookie } = extractAuthToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }

    if (viaCookie && !verifyCsrfForCookieRequest(req)) {
      res.status(403).json({ error: 'Requête non autorisée (vérification CSRF).' });
      return;
    }

    const tokenHash = hashSessionToken(token);
    const sessionRow = db
      .prepare(
        'SELECT id, user_id, revoked_at, expires_at, is_primary, last_reauth_at FROM sessions WHERE token_hash = ?'
      )
      .get(tokenHash) as
      | {
          id: string;
          user_id: string;
          revoked_at: number | null;
          expires_at: number;
          is_primary: number;
          last_reauth_at: number;
        }
      | undefined;

    const now = Date.now();
    if (
      !sessionRow ||
      sessionRow.revoked_at !== null ||
      (sessionRow.expires_at > 0 && sessionRow.expires_at < now)
    ) {
      clearSessionCookie(req, res);
      res.status(401).json({ error: 'Session expirée ou révoquée.' });
      return;
    }

    let user = db.prepare('SELECT * FROM users WHERE id = ?').get(sessionRow.user_id) as
      | DbUserRow
      | undefined;

    if (!user) {
      clearSessionCookie(req, res);
      res.status(401).json({ error: 'Compte introuvable.' });
      return;
    }

    if (user.account_status === 'suspended') {
      clearSessionCookie(req, res);
      res.status(403).json({ error: 'Ce compte est suspendu par la modération MasoloApp.' });
      return;
    }

    user = syncAdminRoleIfConfigured(db, user);

    db.prepare('UPDATE sessions SET last_active_at = ? WHERE id = ?').run(now, sessionRow.id);

    req.auth = {
      userId: user.id,
      sessionId: sessionRow.id,
      token,
      isPrimary: sessionRow.is_primary === 1,
      expiresAt: sessionRow.expires_at,
      lastReauthAt: sessionRow.last_reauth_at,
      user,
    };
    next();
  };

  const requireAdmin = (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.auth || req.auth.user.role !== 'admin') {
      res.status(403).json({ error: 'Accès réservé aux administrateurs MasoloApp.' });
      return;
    }
    next();
  };

  /* ======================================================================== */
  /* AUTHENTICATION: PHONE + EMAIL OTP, PASSWORD, 2FA, RECOVERY               */
  /* ======================================================================== */

  router.post('/auth/otp/request', wrapAsync(async (req: Request, res: Response) => {
    const body = req.body as {
      countryCode?: unknown;
      phone?: unknown;
      email?: unknown;
      deliveryChannel?: unknown;
      purpose?: unknown;
    } | undefined;

    const countryCode = typeof body?.countryCode === 'string' ? body.countryCode : 'FR';
    const rawPhone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    const rawEmail = typeof body?.email === 'string' ? body.email : '';
    const deliveryChannel: 'email' | 'sms' = body?.deliveryChannel === 'sms' ? 'sms' : 'email';
    const purpose: OtpPurpose =
      body?.purpose === 'recovery'
        ? 'recovery'
        : body?.purpose === 'password_reset'
          ? 'password_reset'
          : body?.purpose === 'email_verify'
            ? 'email_verify'
            : 'auth';

    const ip = getClientIp(req);
    const ipLimit = otpIpLimiter.check(`otp_ip:${ip}`, 18, 15 * 60 * 1000);
    if (!ipLimit.allowed) {
      res.status(429).json({
        error: `Trop de tentatives depuis cette adresse. Réessayez dans ${ipLimit.retryAfterSec} s.`,
      });
      return;
    }

    const isEmailOnly = deliveryChannel === 'email' && !rawPhone;

    if (deliveryChannel === 'sms' && !rawPhone) {
      res.status(400).json({ error: 'Numéro de téléphone requis pour l’envoi par SMS.' });
      return;
    }

    const normalized = isEmailOnly
      ? { valid: true as const, e164: '', formatted: '' }
      : normalizeToE164(countryCode, rawPhone);

    if (!normalized.valid) {
      res.status(400).json({ error: normalized.error ?? 'Numéro de téléphone invalide.' });
      return;
    }

    let verifiedTargetEmail = '';
    if (deliveryChannel === 'email') {
      const emailCheck = validateOptionalEmail(rawEmail);
      if (!emailCheck.valid || !emailCheck.normalized) {
        res.status(400).json({
          error: emailCheck.error || 'Veuillez saisir une adresse e-mail valide pour recevoir votre code.',
        });
        return;
      }
      verifiedTargetEmail = emailCheck.normalized;
    }

    const existingUser = isEmailOnly
      ? (db
          .prepare(
            'SELECT id, phone_e164, onboarding_completed, account_status, email, email_verified FROM users WHERE LOWER(email) = ?'
          )
          .get(verifiedTargetEmail) as
          | {
              id: string;
              phone_e164: string;
              onboarding_completed: number;
              account_status: string;
              email: string;
              email_verified: number;
            }
          | undefined)
      : (db
          .prepare(
            'SELECT id, phone_e164, onboarding_completed, account_status, email, email_verified FROM users WHERE phone_e164 = ?'
          )
          .get(normalized.e164) as
          | {
              id: string;
              phone_e164: string;
              onboarding_completed: number;
              account_status: string;
              email: string;
              email_verified: number;
            }
          | undefined);

    if ((purpose === 'recovery' || purpose === 'password_reset') && !existingUser) {
      res.status(404).json({
        error: isEmailOnly
          ? 'Aucun compte MasoloApp n’est associé à cette adresse e-mail.'
          : 'Aucun compte MasoloApp n’est associé à ce numéro de téléphone.',
      });
      return;
    }

    if (existingUser?.account_status === 'suspended') {
      res.status(403).json({ error: 'Ce compte est suspendu par la modération MasoloApp.' });
      return;
    }

    if (deliveryChannel === 'email' && !isEmailOnly) {
      const existingByEmail = db
        .prepare('SELECT id, phone_e164 FROM users WHERE LOWER(email) = ?')
        .get(verifiedTargetEmail) as { id: string; phone_e164: string } | undefined;

      if (purpose === 'recovery' || purpose === 'password_reset') {
        if (!existingUser || !existingUser.email || existingUser.email.toLowerCase() !== verifiedTargetEmail) {
          res.status(403).json({
            error: 'L’adresse e-mail saisie ne correspond pas à ce numéro de téléphone.',
          });
          return;
        }
      } else {
        if (
          existingUser &&
          existingUser.onboarding_completed === 1 &&
          existingUser.email &&
          existingUser.email.toLowerCase() !== verifiedTargetEmail
        ) {
          res.status(409).json({
            error: 'Ce numéro de téléphone est déjà associé à une autre adresse e-mail.',
          });
          return;
        }
        if (existingByEmail && existingByEmail.id !== existingUser?.id) {
          res.status(409).json({
            error: 'Cette adresse e-mail est déjà utilisée par un autre compte MasoloApp.',
          });
          return;
        }
      }
    }

    const targetChallengeKey = isEmailOnly
      ? existingUser?.phone_e164 || `email:${verifiedTargetEmail}`
      : normalized.e164;
    const targetFormatted = isEmailOnly
      ? safeFormatUserPhone(existingUser?.phone_e164 ?? '') || ''
      : normalized.formatted;

    const now = Date.now();
    const latestChallenge = db
      .prepare(
        'SELECT resend_available_at FROM otp_challenges WHERE phone_e164 = ? AND consumed_at IS NULL ORDER BY created_at DESC LIMIT 1'
      )
      .get(targetChallengeKey) as { resend_available_at: number } | undefined;

    if (latestChallenge && latestChallenge.resend_available_at > now) {
      const waitSec = Math.ceil((latestChallenge.resend_available_at - now) / 1000);
      res.status(429).json({
        error: `Veuillez patienter ${waitSec} s avant de demander un nouveau code.`,
        retryAfterSec: waitSec,
      });
      return;
    }

    const phoneLimit = otpPhoneLimiter.check(`otp_phone:${targetChallengeKey}`, 6, 15 * 60 * 1000);
    if (!phoneLimit.allowed) {
      res.status(429).json({
        error: isEmailOnly
          ? `Limite d’envoi atteinte pour cette adresse e-mail. Réessayez dans ${phoneLimit.retryAfterSec} s.`
          : `Limite d’envoi atteinte pour ce numéro. Réessayez dans ${phoneLimit.retryAfterSec} s.`,
        retryAfterSec: phoneLimit.retryAfterSec,
      });
      return;
    }

    if (verifiedTargetEmail) {
      const emailLimit = otpEmailLimiter.check(
        `otp_email:${verifiedTargetEmail}`,
        8,
        15 * 60 * 1000
      );
      if (!emailLimit.allowed) {
        res.status(429).json({
          error: `Trop d’envois vers cette adresse e-mail. Réessayez dans ${emailLimit.retryAfterSec} s.`,
          retryAfterSec: emailLimit.retryAfterSec,
        });
        return;
      }
    }

    db.prepare(
      'UPDATE otp_challenges SET consumed_at = ? WHERE phone_e164 = ? AND consumed_at IS NULL'
    ).run(now, targetChallengeKey);

    const code = generateOtpCode();
    const salt = generateOtpSalt();
    const otpHash = hashOtp(code, salt);
    const challengeId = `otp_${crypto.randomUUID()}`;
    const expiresAt = now + 5 * 60 * 1000;
    const resendAvailableAt = now + 45 * 1000;

    db.prepare(
      `INSERT INTO otp_challenges (
        id, phone_e164, email, delivery_channel, purpose, otp_hash, otp_salt,
        attempts_used, max_attempts, expires_at, resend_available_at, consumed_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 5, ?, ?, NULL, ?)`
    ).run(
      challengeId,
      targetChallengeKey,
      verifiedTargetEmail,
      deliveryChannel,
      purpose,
      otpHash,
      salt,
      expiresAt,
      resendAvailableAt,
      now
    );

    try {
      if (deliveryChannel === 'email') {
        const emailContextLabel = targetFormatted || verifiedTargetEmail;
        const delivery = await dispatchEmailOtp(
          verifiedTargetEmail,
          emailContextLabel,
          code,
          purpose
        );
        res.json({
          challengeId,
          phoneE164: targetChallengeKey,
          phoneFormatted: targetFormatted,
          email: verifiedTargetEmail,
          deliveryChannel: 'email',
          emailDeliveryMode: getEmailDeliveryMode(),
          isExistingAccount: Boolean(existingUser && existingUser.onboarding_completed === 1),
          expiresAt,
          resendAvailableAt,
          deliveredVia: delivery.deliveredVia,
          sandboxCode: delivery.sandboxCode,
        });
      } else {
        const delivery = await dispatchSmsOtp(normalized.e164, code, purpose);
        res.json({
          challengeId,
          phoneE164: normalized.e164,
          phoneFormatted: normalized.formatted,
          email: verifiedTargetEmail || undefined,
          deliveryChannel: 'sms',
          isExistingAccount: Boolean(existingUser && existingUser.onboarding_completed === 1),
          expiresAt,
          resendAvailableAt,
          deliveredVia: delivery.deliveredVia,
          sandboxCode: delivery.sandboxCode,
          sandboxSmsCode: delivery.sandboxCode,
        });
      }
    } catch {
      res.status(502).json({
        error:
          deliveryChannel === 'email'
            ? 'Impossible d’envoyer l’e-mail de confirmation pour le moment. Vérifiez la configuration SMTP.'
            : 'Impossible d’envoyer le SMS de vérification pour le moment.',
      });
    }
  }));

  router.post('/auth/otp/verify', (req: Request, res: Response) => {
    const body = req.body as {
      challengeId?: unknown;
      code?: unknown;
      pin?: unknown;
      deviceName?: unknown;
      deviceType?: unknown;
      countryCode?: unknown;
    } | undefined;

    const ip = getClientIp(req);
    const ipLimit = verifyIpLimiter.check(`verify_ip:${ip}`, 25, 15 * 60 * 1000);
    if (!ipLimit.allowed) {
      res.status(429).json({
        error: `Trop de tentatives de vérification. Réessayez dans ${ipLimit.retryAfterSec} s.`,
      });
      return;
    }

    const challengeId = typeof body?.challengeId === 'string' ? body.challengeId.trim() : '';
    const rawCode = typeof body?.code === 'string' ? body.code.replace(/\D+/g, '') : '';

    if (!challengeId || rawCode.length !== 6) {
      res.status(400).json({ error: 'Saisissez le code de vérification à 6 chiffres.' });
      return;
    }

    const challenge = db
      .prepare('SELECT * FROM otp_challenges WHERE id = ?')
      .get(challengeId) as
      | {
          id: string;
          phone_e164: string;
          email?: string;
          delivery_channel?: string;
          purpose: string;
          otp_hash: string;
          otp_salt: string;
          attempts_used: number;
          max_attempts: number;
          expires_at: number;
          consumed_at: number | null;
        }
      | undefined;

    if (!challenge || challenge.consumed_at !== null) {
      res.status(400).json({ error: 'Ce code de vérification n’est plus valide. Demandez un nouvel envoi.' });
      return;
    }

    const now = Date.now();
    if (challenge.expires_at < now) {
      res.status(400).json({ error: 'Ce code de confirmation a expiré. Cliquez sur Renvoyer le code.' });
      return;
    }

    if (challenge.attempts_used >= challenge.max_attempts) {
      res.status(429).json({
        error: 'Nombre maximal de tentatives atteint. Demandez un nouveau code.',
      });
      return;
    }

    const isValid = verifyOtpHash(rawCode, challenge.otp_salt, challenge.otp_hash);
    if (!isValid) {
      const nextAttempts = challenge.attempts_used + 1;
      db.prepare('UPDATE otp_challenges SET attempts_used = ? WHERE id = ?').run(
        nextAttempts,
        challenge.id
      );
      const remaining = Math.max(0, challenge.max_attempts - nextAttempts);
      res.status(401).json({
        error:
          remaining > 0
            ? `Code incorrect (${remaining} tentative${remaining > 1 ? 's' : ''} restante${remaining > 1 ? 's' : ''}).`
            : 'Code bloqué après trop d’essais. Demandez un nouveau code.',
      });
      return;
    }

    db.prepare('UPDATE otp_challenges SET consumed_at = ? WHERE id = ?').run(now, challenge.id);

    const challengeEmail = (challenge.email || '').trim().toLowerCase();
    let user = db
      .prepare('SELECT * FROM users WHERE phone_e164 = ?')
      .get(challenge.phone_e164) as DbUserRow | undefined;

    if (!user && challenge.phone_e164.startsWith('email:') && challengeEmail) {
      user = db
        .prepare('SELECT * FROM users WHERE LOWER(email) = ?')
        .get(challengeEmail) as DbUserRow | undefined;
    }

    if (user?.account_status === 'suspended') {
      res.status(403).json({ error: 'Ce compte est suspendu par la modération MasoloApp.' });
      return;
    }

    const countryCode =
      typeof body?.countryCode === 'string' && body.countryCode.trim()
        ? body.countryCode.trim().toUpperCase().slice(0, 4)
        : 'FR';

    const isEmailVerified = challenge.delivery_channel === 'email' && Boolean(challengeEmail) ? 1 : 0;

    if (!user) {
      const userId = `usr_${crypto.randomUUID()}`;
      const storedPhoneE164 = challenge.phone_e164.startsWith('email:')
        ? `email:${userId}`
        : challenge.phone_e164;
      const role = isConfiguredAdminIdentity(challengeEmail, storedPhoneE164) ? 'admin' : 'user';
      db.prepare(
        `INSERT INTO users (
          id, phone_e164, country_code, username, first_name, last_name, display_name,
          avatar_url, initials, accent_color, bio, email, email_verified, birth_date,
          privacy_phone, privacy_profile, onboarding_completed, contacts_permission_granted,
          is_system_directory, last_seen, role, qr_token, created_at, updated_at
        ) VALUES (?, ?, ?, NULL, '', '', '', '', 'MA', ?, 'Disponible sur MasoloApp', ?, ?, '', 'contacts', 'everyone', 0, 0, 0, 'en ligne', ?, ?, ?, ?)`
      ).run(
        userId,
        storedPhoneE164,
        countryCode,
        pickAccentColor(userId),
        challengeEmail,
        isEmailVerified,
        role,
        generateQrToken(),
        now,
        now
      );

      user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as unknown as DbUserRow;
    } else {
      if (isEmailVerified && (!user.email || user.email.toLowerCase() === challengeEmail)) {
        db.prepare('UPDATE users SET email = ?, email_verified = 1, updated_at = ? WHERE id = ?').run(
          challengeEmail,
          now,
          user.id
        );
        user = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as DbUserRow;
      }
      user = syncAdminRoleIfConfigured(db, user);
    }

    // If 2FA PIN enabled on existing user and not in recovery, validate or issue 2FA challenge
    if (user.two_factor_enabled === 1 && challenge.purpose === 'auth') {
      const providedPin = typeof body?.pin === 'string' ? body.pin.replace(/\D+/g, '') : '';
      if (!providedPin) {
        const twoFactorToken = generateSessionToken();
        const tfaChallengeId = `tfa_${crypto.randomUUID()}`;
        db.prepare(
          `INSERT INTO otp_challenges (
            id, phone_e164, purpose, otp_hash, otp_salt, attempts_used, max_attempts,
            expires_at, resend_available_at, consumed_at, created_at
          ) VALUES (?, ?, '2fa', ?, ?, 0, 5, ?, ?, NULL, ?)`
        ).run(tfaChallengeId, user.id, hashSessionToken(twoFactorToken), '', now + 5 * 60 * 1000, now, now);

        res.json({
          requires2fa: true,
          twoFactorChallengeId: tfaChallengeId,
          twoFactorToken,
        });
        return;
      }
      if (!verifySecretHash(providedPin, user.pin_salt, user.pin_hash)) {
        res.status(401).json({ error: 'Code PIN de double authentification incorrect.' });
        return;
      }
    }

    if (challenge.purpose === 'recovery') {
      const priorSessions = db
        .prepare('SELECT id FROM sessions WHERE user_id = ? AND revoked_at IS NULL')
        .all(user.id) as Array<{ id: string }>;
      db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(
        now,
        user.id
      );
      for (const s of priorSessions) {
        hub.revokeSession(s.id);
      }
    }

    const { accessToken, sessionId, isPrimary, expiresAt, lastReauthAt } = createUserSession(
      db,
      hub,
      req,
      res,
      user,
      typeof body?.deviceName === 'string' ? body.deviceName : undefined,
      typeof body?.deviceType === 'string' ? body.deviceType : undefined
    );

    if (isEmailVerified) {
      recordSecurityEvent(db, hub, {
        userId: user.id,
        eventType: 'email_verified',
        summary: `Adresse e-mail vérifiée (${challengeEmail})`,
        ipAddress: getClientIp(req),
      });
    }

    res.json({
      accessToken,
      sessionId,
      isPrimary,
      expiresAt,
      lastReauthAt,
      user: toUserProfile(user),
      requiresOnboarding: user.onboarding_completed !== 1,
    });
  });

  router.post('/auth/register-email', wrapAsync(async (req: Request, res: Response) => {
    const body = req.body as {
      email?: unknown;
      password?: unknown;
      firstName?: unknown;
      lastName?: unknown;
      username?: unknown;
      countryCode?: unknown;
      phone?: unknown;
      deviceName?: unknown;
      deviceType?: unknown;
    } | undefined;

    const ip = getClientIp(req);
    const ipLimit = verifyIpLimiter.check(`reg_email:${ip}`, 15, 15 * 60 * 1000);
    if (!ipLimit.allowed) {
      res.status(429).json({
        error: `Trop de tentatives. Réessayez dans ${ipLimit.retryAfterSec} s.`,
      });
      return;
    }

    const emailCheck = validateOptionalEmail(typeof body?.email === 'string' ? body.email : '');
    if (!emailCheck.valid || !emailCheck.normalized) {
      res.status(400).json({ error: emailCheck.error || 'Adresse e-mail requise.' });
      return;
    }

    const password = typeof body?.password === 'string' ? body.password : '';
    const pwdCheck = validatePasswordStrength(password);
    if (!pwdCheck.valid) {
      res.status(400).json({ error: pwdCheck.error });
      return;
    }

    const firstName = typeof body?.firstName === 'string' ? body.firstName.trim().slice(0, 50) : '';
    const lastName = typeof body?.lastName === 'string' ? body.lastName.trim().slice(0, 50) : '';
    if (!firstName || !lastName) {
      res.status(400).json({ error: 'Prénom et nom requis.' });
      return;
    }

    const unameCheck = validateUsername(typeof body?.username === 'string' ? body.username : '');
    if (!unameCheck.valid) {
      res.status(400).json({ error: unameCheck.error });
      return;
    }

    const existingEmail = db
      .prepare('SELECT id FROM users WHERE LOWER(email) = ?')
      .get(emailCheck.normalized) as { id: string } | undefined;
    if (existingEmail) {
      res.status(409).json({ error: 'Un compte utilise déjà cette adresse e-mail.' });
      return;
    }

    const existingUname = db
      .prepare('SELECT id FROM users WHERE username = ?')
      .get(unameCheck.normalized) as { id: string } | undefined;
    if (existingUname) {
      res.status(409).json({ error: 'Ce nom d’utilisateur est déjà pris.' });
      return;
    }

    const userId = `usr_${crypto.randomUUID()}`;
    let phoneE164 = `email:${userId}`;
    const countryCode =
      typeof body?.countryCode === 'string' && body.countryCode.trim()
        ? body.countryCode.trim().toUpperCase().slice(0, 4)
        : 'FR';

    if (typeof body?.phone === 'string' && body.phone.trim()) {
      const norm = normalizeToE164(countryCode, body.phone);
      if (!norm.valid) {
        res.status(400).json({ error: norm.error });
        return;
      }
      const existingPhone = db
        .prepare('SELECT id FROM users WHERE phone_e164 = ?')
        .get(norm.e164) as { id: string } | undefined;
      if (existingPhone) {
        res.status(409).json({ error: 'Un compte existe déjà avec ce numéro de téléphone.' });
        return;
      }
      phoneE164 = norm.e164;
    }

    const now = Date.now();
    const salt = generateOtpSalt();
    const pwdHash = hashSecret(password, salt);
    const displayName = `${firstName} ${lastName}`.trim();
    const initials = computeInitials(displayName);
    const role = isConfiguredAdminIdentity(emailCheck.normalized, phoneE164) ? 'admin' : 'user';

    db.prepare(
      `INSERT INTO users (
        id, phone_e164, country_code, username, first_name, last_name, display_name,
        avatar_url, initials, accent_color, bio, email, email_verified, birth_date,
        privacy_phone, privacy_profile, onboarding_completed, contacts_permission_granted,
        is_system_directory, last_seen, password_hash, password_salt, role, qr_token,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?, 'Disponible sur MasoloApp', ?, 0, '', 'contacts', 'everyone', 1, 0, 0, 'en ligne', ?, ?, ?, ?, ?, ?)`
    ).run(
      userId,
      phoneE164,
      countryCode,
      unameCheck.normalized,
      firstName,
      lastName,
      displayName,
      initials,
      pickAccentColor(userId),
      emailCheck.normalized,
      pwdHash,
      salt,
      role,
      generateQrToken(),
      now,
      now
    );

    seedStarterWorkspaceForUser(db, userId, displayName);

    // Mandatory email verification OTP challenge before activating session
    const code = generateOtpCode();
    const otpSalt = generateOtpSalt();
    const otpHash = hashOtp(code, otpSalt);
    const challengeId = `otp_${crypto.randomUUID()}`;
    const expiresAt = now + 5 * 60 * 1000;
    const resendAvailableAt = now + 45 * 1000;

    db.prepare(
      `INSERT INTO otp_challenges (
        id, phone_e164, email, delivery_channel, purpose, otp_hash, otp_salt,
        attempts_used, max_attempts, expires_at, resend_available_at, consumed_at, created_at
      ) VALUES (?, ?, ?, 'email', 'email_verify', ?, ?, 0, 5, ?, ?, NULL, ?)`
    ).run(challengeId, phoneE164, emailCheck.normalized, otpHash, otpSalt, expiresAt, resendAvailableAt, now);

    const formattedPhone = safeFormatUserPhone(phoneE164);
    try {
      const delivery = await dispatchEmailOtp(
        emailCheck.normalized,
        formattedPhone || emailCheck.normalized,
        code,
        'email_verify'
      );
      res.status(201).json({
        requiresEmailVerification: true,
        email: emailCheck.normalized,
        otpChallenge: {
          challengeId,
          phoneE164,
          phoneFormatted: formattedPhone,
          email: emailCheck.normalized,
          deliveryChannel: 'email',
          emailDeliveryMode: getEmailDeliveryMode(),
          isExistingAccount: true,
          expiresAt,
          resendAvailableAt,
          deliveredVia: delivery.deliveredVia,
          sandboxCode: delivery.sandboxCode,
        },
      });
    } catch {
      res.status(201).json({
        requiresEmailVerification: true,
        email: emailCheck.normalized,
        otpChallenge: {
          challengeId,
          phoneE164,
          phoneFormatted: formattedPhone,
          email: emailCheck.normalized,
          deliveryChannel: 'email',
          emailDeliveryMode: 'sandbox',
          isExistingAccount: true,
          expiresAt,
          resendAvailableAt,
          deliveredVia: 'sandbox',
          sandboxCode: code,
        },
      });
    }
  }));

  router.post('/auth/login-password', wrapAsync(async (req: Request, res: Response) => {
    const body = req.body as {
      identifier?: unknown;
      password?: unknown;
      pin?: unknown;
      deviceName?: unknown;
      deviceType?: unknown;
    } | undefined;

    const ip = getClientIp(req);
    const ipLimit = verifyIpLimiter.check(`login_pwd:${ip}`, 20, 15 * 60 * 1000);
    if (!ipLimit.allowed) {
      res.status(429).json({
        error: `Trop de tentatives de connexion. Réessayez dans ${ipLimit.retryAfterSec} s.`,
      });
      return;
    }

    const identifier = typeof body?.identifier === 'string' ? body.identifier.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!identifier || !password) {
      res.status(400).json({ error: 'Identifiant et mot de passe requis.' });
      return;
    }

    let user: DbUserRow | undefined;
    if (identifier.includes('@') && identifier.includes('.')) {
      user = db
        .prepare('SELECT * FROM users WHERE LOWER(email) = ?')
        .get(identifier.toLowerCase()) as DbUserRow | undefined;
    } else if (identifier.startsWith('@') || /^[a-z0-9_]{3,24}$/i.test(identifier)) {
      const uname = identifier.replace(/^@+/, '').toLowerCase();
      user = db
        .prepare('SELECT * FROM users WHERE username = ?')
        .get(uname) as DbUserRow | undefined;
    } else {
      const norm = normalizeToE164('FR', identifier);
      const candidate = norm.valid ? norm.e164 : identifier.replace(/[^\d+]/g, '');
      user = db
        .prepare('SELECT * FROM users WHERE phone_e164 = ?')
        .get(candidate) as DbUserRow | undefined;
    }

    if (!user || !user.password_hash || !verifySecretHash(password, user.password_salt, user.password_hash)) {
      res.status(401).json({ error: 'Identifiants ou mot de passe incorrects.' });
      return;
    }

    if (user.account_status === 'suspended') {
      res.status(403).json({ error: 'Ce compte est suspendu par la modération MasoloApp.' });
      return;
    }

    user = syncAdminRoleIfConfigured(db, user);

    // Mandatory email verification gate for unverified email-registered accounts
    if (user.email && user.email_verified !== 1) {
      const now = Date.now();
      const code = generateOtpCode();
      const otpSalt = generateOtpSalt();
      const otpHash = hashOtp(code, otpSalt);
      const challengeId = `otp_${crypto.randomUUID()}`;
      const expiresAt = now + 5 * 60 * 1000;
      const resendAvailableAt = now + 45 * 1000;

      db.prepare(
        'UPDATE otp_challenges SET consumed_at = ? WHERE phone_e164 = ? AND consumed_at IS NULL'
      ).run(now, user.phone_e164);

      db.prepare(
        `INSERT INTO otp_challenges (
          id, phone_e164, email, delivery_channel, purpose, otp_hash, otp_salt,
          attempts_used, max_attempts, expires_at, resend_available_at, consumed_at, created_at
        ) VALUES (?, ?, ?, 'email', 'email_verify', ?, ?, 0, 5, ?, ?, NULL, ?)`
      ).run(challengeId, user.phone_e164, user.email, otpHash, otpSalt, expiresAt, resendAvailableAt, now);

      const formattedPhone = safeFormatUserPhone(user.phone_e164);
      let delivery: { deliveredVia: 'email' | 'sandbox'; sandboxCode?: string } = {
        deliveredVia: 'sandbox',
        sandboxCode: code,
      };
      try {
        delivery = await dispatchEmailOtp(
          user.email,
          formattedPhone || user.email,
          code,
          'email_verify'
        );
      } catch {
        // fallback to sandboxCode
      }

      res.json({
        requiresEmailVerification: true,
        email: user.email,
        otpChallenge: {
          challengeId,
          phoneE164: user.phone_e164,
          phoneFormatted: formattedPhone,
          email: user.email,
          deliveryChannel: 'email',
          emailDeliveryMode: getEmailDeliveryMode(),
          isExistingAccount: true,
          expiresAt,
          resendAvailableAt,
          deliveredVia: delivery.deliveredVia,
          sandboxCode: delivery.sandboxCode,
        },
      });
      return;
    }

    if (user.two_factor_enabled === 1) {
      const providedPin = typeof body?.pin === 'string' ? body.pin.replace(/\D+/g, '') : '';
      if (!providedPin) {
        const now = Date.now();
        const twoFactorToken = generateSessionToken();
        const tfaChallengeId = `tfa_${crypto.randomUUID()}`;
        db.prepare(
          `INSERT INTO otp_challenges (
            id, phone_e164, purpose, otp_hash, otp_salt, attempts_used, max_attempts,
            expires_at, resend_available_at, consumed_at, created_at
          ) VALUES (?, ?, '2fa', ?, '', 0, 5, ?, ?, NULL, ?)`
        ).run(tfaChallengeId, user.id, hashSessionToken(twoFactorToken), now + 5 * 60 * 1000, now, now);

        res.json({
          requires2fa: true,
          twoFactorChallengeId: tfaChallengeId,
          twoFactorToken,
        });
        return;
      }

      if (!verifySecretHash(providedPin, user.pin_salt, user.pin_hash)) {
        res.status(401).json({ error: 'Code PIN 2FA incorrect.' });
        return;
      }
    }

    const { accessToken, sessionId, isPrimary, expiresAt, lastReauthAt } = createUserSession(
      db,
      hub,
      req,
      res,
      user,
      typeof body?.deviceName === 'string' ? body.deviceName : undefined,
      typeof body?.deviceType === 'string' ? body.deviceType : undefined
    );

    res.json({
      accessToken,
      sessionId,
      isPrimary,
      expiresAt,
      lastReauthAt,
      user: toUserProfile(user),
      requiresOnboarding: user.onboarding_completed !== 1,
    });
  }));

  router.post('/auth/2fa/verify', (req: Request, res: Response) => {
    const body = req.body as {
      twoFactorChallengeId?: unknown;
      twoFactorToken?: unknown;
      pin?: unknown;
      deviceName?: unknown;
      deviceType?: unknown;
    } | undefined;

    const challengeId =
      typeof body?.twoFactorChallengeId === 'string' ? body.twoFactorChallengeId.trim() : '';
    const token = typeof body?.twoFactorToken === 'string' ? body.twoFactorToken.trim() : '';
    const pin = typeof body?.pin === 'string' ? body.pin.replace(/\D+/g, '') : '';

    if (!challengeId || !token || !pin) {
      res.status(400).json({ error: 'Code PIN de double authentification requis.' });
      return;
    }

    const challenge = db
      .prepare("SELECT * FROM otp_challenges WHERE id = ? AND purpose = '2fa' AND consumed_at IS NULL")
      .get(challengeId) as
      | {
          id: string;
          phone_e164: string; // stores userId for 2fa challenges
          otp_hash: string;
          attempts_used: number;
          max_attempts: number;
          expires_at: number;
        }
      | undefined;

    if (!challenge || challenge.expires_at < Date.now()) {
      res.status(400).json({ error: 'Session 2FA expirée. Reconnectez-vous.' });
      return;
    }

    if (challenge.attempts_used >= challenge.max_attempts) {
      res.status(429).json({ error: 'Trop de tentatives PIN erronées.' });
      return;
    }

    if (hashSessionToken(token) !== challenge.otp_hash) {
      res.status(403).json({ error: 'Jeton 2FA invalide.' });
      return;
    }

    let user = db.prepare('SELECT * FROM users WHERE id = ?').get(challenge.phone_e164) as
      | DbUserRow
      | undefined;
    if (!user || user.account_status === 'suspended') {
      res.status(403).json({ error: 'Compte introuvable ou suspendu.' });
      return;
    }

    if (!verifySecretHash(pin, user.pin_salt, user.pin_hash)) {
      db.prepare('UPDATE otp_challenges SET attempts_used = attempts_used + 1 WHERE id = ?').run(
        challenge.id
      );
      res.status(401).json({ error: 'Code PIN 2FA incorrect.' });
      return;
    }

    db.prepare('UPDATE otp_challenges SET consumed_at = ? WHERE id = ?').run(Date.now(), challenge.id);
    user = syncAdminRoleIfConfigured(db, user);

    const { accessToken, sessionId, isPrimary, expiresAt, lastReauthAt } = createUserSession(
      db,
      hub,
      req,
      res,
      user,
      typeof body?.deviceName === 'string' ? body.deviceName : undefined,
      typeof body?.deviceType === 'string' ? body.deviceType : undefined
    );

    res.json({
      accessToken,
      sessionId,
      isPrimary,
      expiresAt,
      lastReauthAt,
      user: toUserProfile(user),
      requiresOnboarding: user.onboarding_completed !== 1,
    });
  });

  router.post('/auth/password/reset-confirm', (req: Request, res: Response) => {
    const body = req.body as {
      challengeId?: unknown;
      code?: unknown;
      newPassword?: unknown;
    } | undefined;

    const challengeId = typeof body?.challengeId === 'string' ? body.challengeId.trim() : '';
    const code = typeof body?.code === 'string' ? body.code.replace(/\D+/g, '') : '';
    const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';

    const pwdCheck = validatePasswordStrength(newPassword);
    if (!pwdCheck.valid) {
      res.status(400).json({ error: pwdCheck.error });
      return;
    }

    const challenge = db
      .prepare(
        "SELECT * FROM otp_challenges WHERE id = ? AND purpose = 'password_reset' AND consumed_at IS NULL"
      )
      .get(challengeId) as
      | {
          id: string;
          phone_e164: string;
          email?: string;
          otp_hash: string;
          otp_salt: string;
          attempts_used: number;
          max_attempts: number;
          expires_at: number;
        }
      | undefined;

    if (!challenge || challenge.expires_at < Date.now() || challenge.attempts_used >= challenge.max_attempts) {
      res.status(400).json({ error: 'Code de réinitialisation expiré ou invalide.' });
      return;
    }

    if (!verifyOtpHash(code, challenge.otp_salt, challenge.otp_hash)) {
      db.prepare('UPDATE otp_challenges SET attempts_used = attempts_used + 1 WHERE id = ?').run(
        challenge.id
      );
      res.status(401).json({ error: 'Code OTP incorrect.' });
      return;
    }

    let user = db
      .prepare('SELECT * FROM users WHERE phone_e164 = ?')
      .get(challenge.phone_e164) as DbUserRow | undefined;
    if (!user && challenge.phone_e164.startsWith('email:') && challenge.email) {
      user = db
        .prepare('SELECT * FROM users WHERE LOWER(email) = ?')
        .get(challenge.email.trim().toLowerCase()) as DbUserRow | undefined;
    }
    if (!user) {
      res.status(404).json({ error: 'Compte introuvable.' });
      return;
    }

    const now = Date.now();
    const salt = generateOtpSalt();
    const pwdHash = hashSecret(newPassword, salt);
    db.prepare('UPDATE otp_challenges SET consumed_at = ? WHERE id = ?').run(now, challenge.id);
    db.prepare('UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?').run(
      pwdHash,
      salt,
      now,
      user.id
    );

    const priorSessions = db
      .prepare('SELECT id FROM sessions WHERE user_id = ? AND revoked_at IS NULL')
      .all(user.id) as Array<{ id: string }>;
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(
      now,
      user.id
    );
    for (const s of priorSessions) hub.revokeSession(s.id);

    recordSecurityEvent(db, hub, {
      userId: user.id,
      eventType: 'password_changed',
      summary: 'Mot de passe réinitialisé par code e-mail',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true });
  });

  router.post('/auth/reauth', requireAuth, wrapAsync(async (req: AuthedRequest, res: Response) => {
    const body = req.body as {
      password?: unknown;
      pin?: unknown;
      requestOtp?: unknown;
      challengeId?: unknown;
      code?: unknown;
    } | undefined;

    const user = req.auth!.user;
    const now = Date.now();

    if (body?.requestOtp) {
      if (!user.email) {
        res.status(400).json({ error: 'Aucune adresse e-mail configurée pour la vérification.' });
        return;
      }
      const code = generateOtpCode();
      const salt = generateOtpSalt();
      const otpHash = hashOtp(code, salt);
      const challengeId = `otp_${crypto.randomUUID()}`;
      const expiresAt = now + 5 * 60 * 1000;
      const resendAvailableAt = now + 45 * 1000;
      db.prepare(
        `INSERT INTO otp_challenges (
          id, phone_e164, email, delivery_channel, purpose, otp_hash, otp_salt,
          attempts_used, max_attempts, expires_at, resend_available_at, consumed_at, created_at
        ) VALUES (?, ?, ?, 'email', 'reauth', ?, ?, 0, 5, ?, ?, NULL, ?)`
      ).run(challengeId, user.id, user.email, otpHash, salt, expiresAt, resendAvailableAt, now);

      try {
        const delivery = await dispatchEmailOtp(user.email, user.email, code, 'reauth');
        res.json({
          otpRequired: true,
          challengeId,
          email: user.email,
          deliveredVia: delivery.deliveredVia,
          sandboxCode: delivery.sandboxCode,
        });
      } catch {
        res.json({
          otpRequired: true,
          challengeId,
          email: user.email,
          deliveredVia: 'sandbox',
          sandboxCode: code,
        });
      }
      return;
    }

    let verified = false;
    if (typeof body?.password === 'string' && body.password && user.password_hash) {
      verified = verifySecretHash(body.password, user.password_salt, user.password_hash);
    } else if (typeof body?.pin === 'string' && body.pin && user.two_factor_enabled === 1) {
      verified = verifySecretHash(body.pin.replace(/\D+/g, ''), user.pin_salt, user.pin_hash);
    } else if (typeof body?.challengeId === 'string' && typeof body?.code === 'string') {
      const challenge = db
        .prepare("SELECT * FROM otp_challenges WHERE id = ? AND phone_e164 = ? AND purpose = 'reauth' AND consumed_at IS NULL")
        .get(body.challengeId, user.id) as
        | { id: string; otp_hash: string; otp_salt: string; expires_at: number; attempts_used: number; max_attempts: number }
        | undefined;
      if (challenge && challenge.expires_at >= now && challenge.attempts_used < challenge.max_attempts) {
        if (verifyOtpHash(body.code.replace(/\D+/g, ''), challenge.otp_salt, challenge.otp_hash)) {
          db.prepare('UPDATE otp_challenges SET consumed_at = ? WHERE id = ?').run(now, challenge.id);
          verified = true;
        } else {
          db.prepare('UPDATE otp_challenges SET attempts_used = attempts_used + 1 WHERE id = ?').run(challenge.id);
        }
      }
    }

    if (!verified) {
      res.status(401).json({ error: 'Vérification refusée. Vérifiez vos identifiants.' });
      return;
    }

    db.prepare('UPDATE sessions SET last_reauth_at = ? WHERE id = ?').run(now, req.auth!.sessionId);
    recordSecurityEvent(db, hub, {
      userId: user.id,
      eventType: 'reauth',
      summary: 'Identité re-vérifiée pour opération sensible',
      ipAddress: getClientIp(req),
    });

    res.json({ ok: true, lastReauthAt: now });
  }));

  router.patch('/auth/security', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = req.body as {
      currentPassword?: unknown;
      newPassword?: unknown;
      enable2fa?: unknown;
      pin?: unknown;
    } | undefined;

    const user = req.auth!.user;
    const now = Date.now();
    const recentReauth = now - req.auth!.lastReauthAt <= REAUTH_WINDOW_MS;
    const hasCurrentPwd =
      typeof body?.currentPassword === 'string' &&
      Boolean(user.password_hash) &&
      verifySecretHash(body.currentPassword, user.password_salt, user.password_hash);

    if (!recentReauth && !hasCurrentPwd) {
      res.status(428).json({
        error: 'Nouvelle vérification de sécurité requise pour modifier les paramètres sensibles.',
        code: 'REAUTH_REQUIRED',
      });
      return;
    }

    if (typeof body?.newPassword === 'string') {
      if (user.password_hash && !recentReauth) {
        const currentPwd = typeof body.currentPassword === 'string' ? body.currentPassword : '';
        if (!verifySecretHash(currentPwd, user.password_salt, user.password_hash)) {
          res.status(401).json({ error: 'Mot de passe actuel incorrect.' });
          return;
        }
      }
      const check = validatePasswordStrength(body.newPassword);
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }
      const salt = generateOtpSalt();
      const hash = hashSecret(body.newPassword, salt);
      db.prepare('UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?').run(
        hash,
        salt,
        now,
        user.id
      );
      recordSecurityEvent(db, hub, {
        userId: user.id,
        eventType: 'password_changed',
        summary: 'Mot de passe mis à jour',
        ipAddress: getClientIp(req),
      });
    }

    if (typeof body?.enable2fa === 'boolean') {
      if (body.enable2fa) {
        const pinCheck = validateSecurityPin(typeof body.pin === 'string' ? body.pin : '');
        if (!pinCheck.valid) {
          res.status(400).json({ error: pinCheck.error });
          return;
        }
        const salt = generateOtpSalt();
        const hash = hashSecret(pinCheck.normalized, salt);
        db.prepare(
          'UPDATE users SET two_factor_enabled = 1, pin_hash = ?, pin_salt = ?, updated_at = ? WHERE id = ?'
        ).run(hash, salt, now, user.id);
      } else {
        db.prepare(
          "UPDATE users SET two_factor_enabled = 0, pin_hash = '', pin_salt = '', updated_at = ? WHERE id = ?"
        ).run(now, user.id);
      }
    }

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as DbUserRow;
    const profile = toUserProfile(updated);
    hub.broadcastToUser(user.id, { type: 'profile:updated', user: profile });
    res.json({ user: profile });
  });

  router.delete('/auth/account', requireAuth, (req: AuthedRequest, res: Response) => {
    const now = Date.now();
    if (now - req.auth!.lastReauthAt > REAUTH_WINDOW_MS) {
      res.status(428).json({
        error: 'Confirmez votre identité avant de supprimer définitivement votre compte.',
        code: 'REAUTH_REQUIRED',
      });
      return;
    }

    const userId = req.auth!.userId;
    const sessions = db
      .prepare('SELECT id FROM sessions WHERE user_id = ? AND revoked_at IS NULL')
      .all(userId) as Array<{ id: string }>;

    for (const s of sessions) {
      hub.revokeSession(s.id);
    }
    writeAuditLog(db, userId, 'account_self_deleted', userId, 'Compte supprimé par son propriétaire');
    db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // Identifier Unification: Link and verify a phone number or email onto the SAME account ID
  router.post('/auth/identifiers/link-request', requireAuth, wrapAsync(async (req: AuthedRequest, res: Response) => {
    const body = req.body as {
      type?: unknown;
      countryCode?: unknown;
      phone?: unknown;
      email?: unknown;
    } | undefined;

    const user = req.auth!.user;
    const linkType = body?.type === 'phone' ? 'phone' : 'email';
    const now = Date.now();

    if (linkType === 'phone') {
      const countryCode = typeof body?.countryCode === 'string' ? body.countryCode : 'FR';
      const rawPhone = typeof body?.phone === 'string' ? body.phone.trim() : '';
      const norm = normalizeToE164(countryCode, rawPhone);
      if (!norm.valid) {
        res.status(400).json({ error: norm.error ?? 'Numéro de téléphone invalide.' });
        return;
      }

      const owner = db
        .prepare('SELECT id FROM users WHERE phone_e164 = ? AND id != ?')
        .get(norm.e164, user.id) as { id: string } | undefined;
      if (owner) {
        res.status(409).json({
          error:
            'Ce numéro est déjà lié à un autre compte MasoloApp. Connectez-vous avec ce numéro pour éviter tout doublon.',
        });
        return;
      }

      const targetEmail = user.email;
      const code = generateOtpCode();
      const salt = generateOtpSalt();
      const otpHash = hashOtp(code, salt);
      const challengeId = `otp_${crypto.randomUUID()}`;
      const expiresAt = now + 5 * 60 * 1000;
      const resendAvailableAt = now + 45 * 1000;

      db.prepare(
        `INSERT INTO otp_challenges (
          id, phone_e164, email, delivery_channel, purpose, otp_hash, otp_salt,
          attempts_used, max_attempts, expires_at, resend_available_at, consumed_at, created_at
        ) VALUES (?, ?, ?, ?, 'link_identifier', ?, ?, 0, 5, ?, ?, NULL, ?)`
      ).run(
        challengeId,
        `${norm.e164}|${countryCode.toUpperCase().slice(0, 4)}`,
        targetEmail || '',
        targetEmail ? 'email' : 'sms',
        otpHash,
        salt,
        expiresAt,
        resendAvailableAt,
        now
      );

      let delivery: { deliveredVia: 'email' | 'webhook' | 'sandbox'; sandboxCode?: string } = {
        deliveredVia: 'sandbox',
        sandboxCode: code,
      };
      if (targetEmail) {
        try {
          delivery = await dispatchEmailOtp(targetEmail, norm.formatted, code, 'link_identifier');
        } catch {
          // fallback sandbox
        }
      } else {
        try {
          delivery = await dispatchSmsOtp(norm.e164, code, 'link_identifier');
        } catch {
          // fallback sandbox
        }
      }

      res.json({
        challengeId,
        type: 'phone',
        targetDisplay: norm.formatted,
        email: targetEmail || undefined,
        expiresAt,
        resendAvailableAt,
        deliveredVia: delivery.deliveredVia,
        sandboxCode: delivery.sandboxCode,
      });
      return;
    }

    const emailCheck = validateOptionalEmail(typeof body?.email === 'string' ? body.email : '');
    if (!emailCheck.valid || !emailCheck.normalized) {
      res.status(400).json({ error: emailCheck.error || 'Adresse e-mail valide requise.' });
      return;
    }

    const owner = db
      .prepare('SELECT id FROM users WHERE LOWER(email) = ? AND id != ?')
      .get(emailCheck.normalized, user.id) as { id: string } | undefined;
    if (owner) {
      res.status(409).json({
        error: 'Cette adresse e-mail est déjà associée à un autre compte MasoloApp.',
      });
      return;
    }

    const code = generateOtpCode();
    const salt = generateOtpSalt();
    const otpHash = hashOtp(code, salt);
    const challengeId = `otp_${crypto.randomUUID()}`;
    const expiresAt = now + 5 * 60 * 1000;
    const resendAvailableAt = now + 45 * 1000;

    db.prepare(
      `INSERT INTO otp_challenges (
        id, phone_e164, email, delivery_channel, purpose, otp_hash, otp_salt,
        attempts_used, max_attempts, expires_at, resend_available_at, consumed_at, created_at
      ) VALUES (?, ?, ?, 'email', 'link_identifier', ?, ?, 0, 5, ?, ?, NULL, ?)`
    ).run(challengeId, user.id, emailCheck.normalized, otpHash, salt, expiresAt, resendAvailableAt, now);

    let delivery: { deliveredVia: 'email' | 'sandbox'; sandboxCode?: string } = {
      deliveredVia: 'sandbox',
      sandboxCode: code,
    };
    try {
      delivery = await dispatchEmailOtp(emailCheck.normalized, emailCheck.normalized, code, 'link_identifier');
    } catch {
      // fallback sandbox
    }

    res.json({
      challengeId,
      type: 'email',
      targetDisplay: emailCheck.normalized,
      email: emailCheck.normalized,
      expiresAt,
      resendAvailableAt,
      deliveredVia: delivery.deliveredVia,
      sandboxCode: delivery.sandboxCode,
    });
  }));

  router.post('/auth/identifiers/link-verify', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = req.body as { challengeId?: unknown; code?: unknown } | undefined;
    const challengeId = typeof body?.challengeId === 'string' ? body.challengeId.trim() : '';
    const code = typeof body?.code === 'string' ? body.code.replace(/\D+/g, '') : '';
    if (!challengeId || code.length !== 6) {
      res.status(400).json({ error: 'Code de vérification à 6 chiffres requis.' });
      return;
    }

    const challenge = db
      .prepare("SELECT * FROM otp_challenges WHERE id = ? AND purpose = 'link_identifier' AND consumed_at IS NULL")
      .get(challengeId) as
      | {
          id: string;
          phone_e164: string;
          email: string;
          otp_hash: string;
          otp_salt: string;
          attempts_used: number;
          max_attempts: number;
          expires_at: number;
        }
      | undefined;

    const now = Date.now();
    if (!challenge || challenge.expires_at < now || challenge.attempts_used >= challenge.max_attempts) {
      res.status(400).json({ error: 'Code expiré ou invalide.' });
      return;
    }

    if (!verifyOtpHash(code, challenge.otp_salt, challenge.otp_hash)) {
      db.prepare('UPDATE otp_challenges SET attempts_used = attempts_used + 1 WHERE id = ?').run(challenge.id);
      res.status(401).json({ error: 'Code à 6 chiffres incorrect.' });
      return;
    }

    db.prepare('UPDATE otp_challenges SET consumed_at = ? WHERE id = ?').run(now, challenge.id);

    const userId = req.auth!.userId;
    if (challenge.phone_e164.startsWith('+') && challenge.phone_e164.includes('|')) {
      const [phoneE164, countryCode] = challenge.phone_e164.split('|');
      const existing = db
        .prepare('SELECT id FROM users WHERE phone_e164 = ? AND id != ?')
        .get(phoneE164, userId) as { id: string } | undefined;
      if (existing) {
        res.status(409).json({ error: 'Ce numéro appartient déjà à un autre compte.' });
        return;
      }
      db.prepare('UPDATE users SET phone_e164 = ?, country_code = ?, updated_at = ? WHERE id = ?').run(
        phoneE164,
        countryCode || 'FR',
        now,
        userId
      );
      recordSecurityEvent(db, hub, {
        userId,
        eventType: 'phone_linked',
        summary: `Numéro ${safeFormatUserPhone(phoneE164)} associé au compte`,
        ipAddress: getClientIp(req),
      });
    } else if (challenge.email) {
      const existing = db
        .prepare('SELECT id FROM users WHERE LOWER(email) = ? AND id != ?')
        .get(challenge.email.toLowerCase(), userId) as { id: string } | undefined;
      if (existing) {
        res.status(409).json({ error: 'Cette adresse e-mail appartient déjà à un autre compte.' });
        return;
      }
      db.prepare('UPDATE users SET email = ?, email_verified = 1, updated_at = ? WHERE id = ?').run(
        challenge.email.toLowerCase(),
        now,
        userId
      );
      recordSecurityEvent(db, hub, {
        userId,
        eventType: 'email_verified',
        summary: `E-mail ${challenge.email.toLowerCase()} vérifié et associé`,
        ipAddress: getClientIp(req),
      });
    }

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as unknown as DbUserRow;
    const profile = toUserProfile(updated);
    hub.broadcastToUser(userId, { type: 'profile:updated', user: profile });
    res.json({ user: profile });
  });

  router.get('/auth/username-available', requireAuth, (req: AuthedRequest, res: Response) => {
    const raw = typeof req.query.username === 'string' ? req.query.username : '';
    const check = validateUsername(raw);
    if (!check.valid) {
      res.json({ available: false, normalized: check.normalized, error: check.error });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM users WHERE username = ? AND id != ?')
      .get(check.normalized, req.auth!.userId) as { id: string } | undefined;

    res.json({
      available: !existing,
      normalized: check.normalized,
      error: existing ? 'Ce nom d’utilisateur est déjà pris.' : undefined,
    });
  });

  router.post('/auth/profile', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = req.body as {
      firstName?: unknown;
      lastName?: unknown;
      username?: unknown;
      bio?: unknown;
      email?: unknown;
      birthDate?: unknown;
      avatarUrl?: unknown;
      privacyPhone?: unknown;
      privacyProfile?: unknown;
    } | undefined;

    const firstName = typeof body?.firstName === 'string' ? body.firstName.trim() : '';
    const lastName = typeof body?.lastName === 'string' ? body.lastName.trim() : '';
    const rawUsername = typeof body?.username === 'string' ? body.username : '';
    const bio = typeof body?.bio === 'string' ? body.bio.trim().slice(0, 180) : '';
    const rawEmail = typeof body?.email === 'string' ? body.email : '';
    const birthDate = typeof body?.birthDate === 'string' ? body.birthDate.trim().slice(0, 20) : '';
    const avatarUrl = typeof body?.avatarUrl === 'string' ? body.avatarUrl.trim() : '';

    if (firstName.length < 1 || firstName.length > 50 || lastName.length < 1 || lastName.length > 50) {
      res.status(400).json({ error: 'Veuillez renseigner votre prénom et votre nom.' });
      return;
    }

    const uname = validateUsername(rawUsername);
    if (!uname.valid) {
      res.status(400).json({ error: uname.error });
      return;
    }

    const existingUname = db
      .prepare('SELECT id FROM users WHERE username = ? AND id != ?')
      .get(uname.normalized, req.auth!.userId) as { id: string } | undefined;
    if (existingUname) {
      res.status(409).json({ error: 'Ce nom d’utilisateur est déjà utilisé par un autre compte.' });
      return;
    }

    const emailCheck = validateOptionalEmail(rawEmail);
    if (!emailCheck.valid) {
      res.status(400).json({ error: emailCheck.error });
      return;
    }

    if (emailCheck.normalized) {
      const existingEmailOwner = db
        .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
        .get(emailCheck.normalized, req.auth!.userId) as { id: string } | undefined;
      if (existingEmailOwner) {
        res.status(409).json({
          error: 'Cette adresse e-mail est déjà associée à un autre compte MasoloApp.',
        });
        return;
      }
    }

    if (
      avatarUrl &&
      !avatarUrl.startsWith('/api/v1/media/') &&
      !avatarUrl.startsWith('/src/assets/') &&
      !avatarUrl.startsWith('data:image/')
    ) {
      res.status(400).json({ error: 'URL de photo de profil non autorisée.' });
      return;
    }

    const privacyPhone: PrivacyLevel =
      body?.privacyPhone === 'everyone' ||
      body?.privacyPhone === 'contacts' ||
      body?.privacyPhone === 'nobody'
        ? body.privacyPhone
        : req.auth!.user.privacy_phone;

    const privacyProfile: PrivacyLevel =
      body?.privacyProfile === 'everyone' ||
      body?.privacyProfile === 'contacts' ||
      body?.privacyProfile === 'nobody'
        ? body.privacyProfile
        : req.auth!.user.privacy_profile;

    const displayName = `${firstName} ${lastName}`.trim();
    const initials = computeInitials(displayName);
    const now = Date.now();
    const nextEmailVerified =
      emailCheck.normalized && emailCheck.normalized === req.auth!.user.email
        ? req.auth!.user.email_verified ?? 0
        : 0;
    const nextRole =
      req.auth!.user.role === 'admin' ||
      isConfiguredAdminIdentity(emailCheck.normalized, req.auth!.user.phone_e164)
        ? 'admin'
        : 'user';

    db.prepare(
      `UPDATE users SET
        username = ?, first_name = ?, last_name = ?, display_name = ?,
        avatar_url = ?, initials = ?, bio = ?, email = ?, email_verified = ?, birth_date = ?,
        privacy_phone = ?, privacy_profile = ?, role = ?, onboarding_completed = 1, updated_at = ?
      WHERE id = ?`
    ).run(
      uname.normalized,
      firstName,
      lastName,
      displayName,
      avatarUrl,
      initials,
      bio || 'Disponible sur MasoloApp',
      emailCheck.normalized,
      nextEmailVerified,
      birthDate,
      privacyPhone,
      privacyProfile,
      nextRole,
      now,
      req.auth!.userId
    );

    seedStarterWorkspaceForUser(db, req.auth!.userId, displayName);

    const updated = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(req.auth!.userId) as unknown as DbUserRow;

    const profile = toUserProfile(updated);
    hub.broadcastToUser(req.auth!.userId, { type: 'profile:updated', user: profile });

    res.json({ user: profile, requiresOnboarding: false });
  });

  router.post('/auth/contacts-permission', requireAuth, (req: AuthedRequest, res: Response) => {
    const granted = Boolean((req.body as { granted?: unknown } | undefined)?.granted);
    db.prepare(
      'UPDATE users SET contacts_permission_granted = ?, updated_at = ? WHERE id = ?'
    ).run(granted ? 1 : 0, Date.now(), req.auth!.userId);

    const updated = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(req.auth!.userId) as unknown as DbUserRow;
    res.json({ user: toUserProfile(updated) });
  });

  router.post('/auth/recovery/verify-email', (_req: Request, res: Response) => {
    res.status(400).json({
      error:
        'La récupération de compte nécessite désormais la saisie du code de confirmation à 6 chiffres envoyé par e-mail.',
    });
  });

  router.get('/auth/invite-preview', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const rate = phoneLookupLimiter.check(`invite_preview:${ip}`, 40, 10 * 60 * 1000);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Trop de vérifications d’invitation. Réessayez dans ${rate.retryAfterSec} s.`,
      });
      return;
    }

    const rawInvite = typeof req.query.invite === 'string' ? req.query.invite.trim() : '';
    const tokenParam = typeof req.query.k === 'string' ? req.query.k.trim() : '';
    if (!rawInvite && !tokenParam) {
      res.json({ valid: false });
      return;
    }

    const cleanUsername = rawInvite.replace(/^@+/, '').toLowerCase();
    const target = db
      .prepare(
        `SELECT id, display_name, username, initials, accent_color, avatar_url, privacy_profile
         FROM users
         WHERE is_system_directory = 0
           AND onboarding_completed = 1
           AND account_status = 'active'
           AND (
             (? != '' AND (id = ? OR LOWER(COALESCE(username, '')) = ?))
             OR (? != '' AND qr_token = ?)
           )
         LIMIT 1`
      )
      .get(rawInvite, rawInvite, cleanUsername, tokenParam, tokenParam) as
      | {
          id: string;
          display_name: string;
          username: string | null;
          initials: string;
          accent_color: string;
          avatar_url: string;
          privacy_profile: PrivacyLevel;
        }
      | undefined;

    if (!target || target.privacy_profile === 'nobody') {
      res.json({ valid: false });
      return;
    }

    res.json({
      valid: true,
      inviter: {
        id: target.id,
        name: target.display_name || (target.username ? `@${target.username}` : 'Membre MasoloApp'),
        username: target.username || undefined,
        initials: target.initials,
        accentColor: target.accent_color,
        avatarUrl: target.privacy_profile === 'everyone' && target.avatar_url ? target.avatar_url : undefined,
      },
    });
  });

  router.get('/auth/session', (req: Request, res: Response) => {
    const { token } = extractAuthToken(req);
    if (!token) {
      res.json({ authenticated: false });
      return;
    }

    const tokenHash = hashSessionToken(token);
    const sessionRow = db
      .prepare(
        'SELECT id, user_id, revoked_at, expires_at, is_primary, last_reauth_at FROM sessions WHERE token_hash = ?'
      )
      .get(tokenHash) as
      | {
          id: string;
          user_id: string;
          revoked_at: number | null;
          expires_at: number;
          is_primary: number;
          last_reauth_at: number;
        }
      | undefined;

    const now = Date.now();
    if (
      !sessionRow ||
      sessionRow.revoked_at !== null ||
      (sessionRow.expires_at > 0 && sessionRow.expires_at < now)
    ) {
      clearSessionCookie(req, res);
      res.json({ authenticated: false });
      return;
    }

    let user = db.prepare('SELECT * FROM users WHERE id = ?').get(sessionRow.user_id) as
      | DbUserRow
      | undefined;
    if (!user || user.account_status === 'suspended') {
      clearSessionCookie(req, res);
      res.json({ authenticated: false });
      return;
    }

    user = syncAdminRoleIfConfigured(db, user);

    db.prepare('UPDATE sessions SET last_active_at = ? WHERE id = ?').run(now, sessionRow.id);

    res.json({
      authenticated: true,
      accessToken: token,
      sessionId: sessionRow.id,
      isPrimary: sessionRow.is_primary === 1,
      expiresAt: sessionRow.expires_at,
      lastReauthAt: sessionRow.last_reauth_at,
      user: toUserProfile(user),
      requiresOnboarding: user.onboarding_completed !== 1,
    });
  });

  router.post('/auth/session/refresh', requireAuth, (req: AuthedRequest, res: Response) => {
    const now = Date.now();
    const nextExpiresAt = now + SESSION_MAX_AGE_MS;
    db.prepare('UPDATE sessions SET expires_at = ?, last_active_at = ? WHERE id = ?').run(
      nextExpiresAt,
      now,
      req.auth!.sessionId
    );
    setSessionCookie(req, res, req.auth!.token);
    res.json({
      ok: true,
      expiresAt: nextExpiresAt,
      lastReauthAt: req.auth!.lastReauthAt,
    });
  });

  router.post('/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
    const now = Date.now();
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?').run(now, req.auth!.sessionId);
    hub.revokeSession(req.auth!.sessionId);
    hub.broadcastToUser(req.auth!.userId, {
      type: 'sessions:sync',
      sessions: getActiveSessionsList(db, req.auth!.userId),
    });
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  /* ======================================================================== */
  /* QR CODE MULTI-DEVICE LINKING (WHATSAPP WEB STYLE)                        */
  /* ======================================================================== */

  router.post('/device-links', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    const rate = otpIpLimiter.check(`qr_link_create:${ip}`, 30, 10 * 60 * 1000);
    if (!rate.allowed) {
      res.status(429).json({ error: `Trop de requêtes QR. Réessayez dans ${rate.retryAfterSec} s.` });
      return;
    }

    const body = req.body as { deviceName?: unknown; deviceType?: unknown } | undefined;
    const dev = parseDeviceInfo(
      req,
      typeof body?.deviceName === 'string' ? body.deviceName : undefined,
      typeof body?.deviceType === 'string' ? body.deviceType : undefined
    );

    const linkId = `lnk_${crypto.randomUUID()}`;
    const approveSecret = crypto.randomBytes(18).toString('base64url');
    const pollToken = crypto.randomBytes(24).toString('base64url');
    const now = Date.now();
    const expiresAt = now + 120 * 1000;

    db.prepare('DELETE FROM device_link_challenges WHERE expires_at < ?').run(now - 300_000);

    db.prepare(
      `INSERT INTO device_link_challenges (
        id, secret_hash, poll_secret_hash, status, user_id, issued_session_id,
        device_name, device_type, os_name, browser_name, ip_address,
        encrypted_handoff, handoff_iv, handoff_tag, expires_at, created_at
      ) VALUES (?, ?, ?, 'pending', NULL, NULL, ?, ?, ?, ?, ?, '', '', '', ?, ?)`
    ).run(
      linkId,
      hashSessionToken(approveSecret),
      hashSessionToken(pollToken),
      dev.deviceName,
      dev.deviceType,
      dev.osName,
      dev.browserName,
      ip,
      expiresAt,
      now
    );

    const qrPayload = `masolo://link/${linkId}?s=${approveSecret}`;
    res.status(201).json({
      linkId,
      pollToken,
      qrPayload,
      expiresAt,
      deviceName: dev.deviceName,
      osName: dev.osName,
      browserName: dev.browserName,
    });
  });

  router.get('/device-links/:linkId/inspect', requireAuth, (req: AuthedRequest, res: Response) => {
    const linkId = req.params.linkId;
    const secret = typeof req.query.s === 'string' ? req.query.s.trim() : '';
    if (!secret) {
      res.status(400).json({ error: 'Paramètre de sécurité QR manquant.' });
      return;
    }

    const row = db
      .prepare('SELECT * FROM device_link_challenges WHERE id = ?')
      .get(linkId) as
      | {
          id: string;
          secret_hash: string;
          status: string;
          device_name: string;
          device_type: 'web' | 'mobile' | 'desktop';
          os_name: string;
          browser_name: string;
          ip_address: string;
          expires_at: number;
          created_at: number;
        }
      | undefined;

    if (!row || hashSessionToken(secret) !== row.secret_hash) {
      res.status(404).json({ error: 'QR Code introuvable ou invalide.' });
      return;
    }

    const now = Date.now();
    if (row.expires_at < now || row.status !== 'pending') {
      res.status(410).json({ error: 'Ce QR Code a expiré ou a déjà été utilisé. Générez-en un nouveau.' });
      return;
    }

    res.json({
      linkId: row.id,
      deviceName: row.device_name,
      deviceType: row.device_type,
      osName: row.os_name,
      browserName: row.browser_name,
      ipAddress: row.ip_address,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
    });
  });

  router.post('/device-links/:linkId/approve', requireAuth, (req: AuthedRequest, res: Response) => {
    const linkId = req.params.linkId;
    const secret =
      typeof (req.body as { secret?: unknown } | undefined)?.secret === 'string'
        ? (req.body as { secret: string }).secret.trim()
        : '';

    const row = db
      .prepare('SELECT * FROM device_link_challenges WHERE id = ?')
      .get(linkId) as
      | {
          id: string;
          secret_hash: string;
          status: string;
          device_name: string;
          device_type: 'web' | 'mobile' | 'desktop';
          os_name: string;
          browser_name: string;
          ip_address: string;
          expires_at: number;
        }
      | undefined;

    if (!row || !secret || hashSessionToken(secret) !== row.secret_hash) {
      res.status(403).json({ error: 'QR Code de liaison invalide.' });
      return;
    }

    const now = Date.now();
    if (row.status !== 'pending' || row.expires_at < now) {
      res.status(410).json({ error: 'Ce QR Code a expiré ou a déjà été utilisé.' });
      return;
    }

    const user = req.auth!.user;
    const maxLinked = Math.min(10, Math.max(1, user.max_linked_devices ?? 5));
    const currentLinked = (
      db
        .prepare(
          'SELECT COUNT(*) as c FROM sessions WHERE user_id = ? AND revoked_at IS NULL AND is_primary = 0 AND (expires_at = 0 OR expires_at > ?)'
        )
        .get(user.id, now) as { c: number }
    ).c;

    if (currentLinked >= maxLinked) {
      res.status(409).json({
        error: `Limite de ${maxLinked} appareils secondaires atteinte. Déconnectez un appareil existant avant d’en lier un nouveau.`,
      });
      return;
    }

    const secondaryToken = generateSessionToken();
    const tokenHash = hashSessionToken(secondaryToken);
    const sessionId = `ses_${crypto.randomUUID()}`;
    const expiresAt = now + SESSION_MAX_AGE_MS;

    db.prepare(
      `INSERT INTO sessions (
        id, user_id, token_hash, device_name, device_label, device_type, os_name, browser_name,
        user_agent, ip_address, is_primary, created_at, last_active_at, expires_at, last_reauth_at, revoked_at
      ) VALUES (?, ?, ?, ?, '', ?, ?, ?, '', ?, 0, ?, ?, ?, ?, NULL)`
    ).run(
      sessionId,
      user.id,
      tokenHash,
      row.device_name,
      row.device_type,
      row.os_name,
      row.browser_name,
      row.ip_address,
      now,
      now,
      expiresAt,
      now
    );

    const enc = encryptHandoffToken(secondaryToken);
    const updateRes = db
      .prepare(
        `UPDATE device_link_challenges
         SET status = 'approved', user_id = ?, issued_session_id = ?,
             encrypted_handoff = ?, handoff_iv = ?, handoff_tag = ?
         WHERE id = ? AND status = 'pending'`
      )
      .run(user.id, sessionId, enc.ciphertext, enc.iv, enc.tag, row.id);

    if (updateRes.changes === 0) {
      db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
      res.status(409).json({ error: 'Ce QR Code a déjà été consommé.' });
      return;
    }

    hub.broadcastToUser(user.id, {
      type: 'sessions:sync',
      sessions: getActiveSessionsList(db, user.id),
    });

    recordSecurityEvent(db, hub, {
      userId: user.id,
      eventType: 'qr_link',
      summary: `Appareil lié par QR Code : ${row.device_name}`,
      deviceName: row.device_name,
      ipAddress: row.ip_address,
      emitAlert: true,
    });

    res.json({ ok: true, sessionId });
  });

  router.post('/device-links/:linkId/reject', requireAuth, (req: AuthedRequest, res: Response) => {
    const linkId = req.params.linkId;
    const secret =
      typeof (req.body as { secret?: unknown } | undefined)?.secret === 'string'
        ? (req.body as { secret: string }).secret.trim()
        : '';

    const row = db
      .prepare('SELECT id, secret_hash, status FROM device_link_challenges WHERE id = ?')
      .get(linkId) as { id: string; secret_hash: string; status: string } | undefined;

    if (!row || !secret || hashSessionToken(secret) !== row.secret_hash) {
      res.status(403).json({ error: 'QR Code invalide.' });
      return;
    }

    db.prepare("UPDATE device_link_challenges SET status = 'rejected' WHERE id = ? AND status = 'pending'").run(
      row.id
    );
    res.json({ ok: true });
  });

  router.get('/device-links/:linkId/status', (req: Request, res: Response) => {
    const linkId = req.params.linkId;
    const pollTokenHeader = req.headers['x-link-poll-token'];
    const pollToken =
      typeof pollTokenHeader === 'string' && pollTokenHeader.trim()
        ? pollTokenHeader.trim()
        : typeof req.query.pollToken === 'string'
          ? req.query.pollToken.trim()
          : '';

    if (!pollToken) {
      res.status(401).json({ error: 'Jeton de suivi manquant.' });
      return;
    }

    const row = db
      .prepare('SELECT * FROM device_link_challenges WHERE id = ?')
      .get(linkId) as
      | {
          id: string;
          poll_secret_hash: string;
          status: string;
          user_id: string | null;
          issued_session_id: string | null;
          encrypted_handoff: string;
          handoff_iv: string;
          handoff_tag: string;
          expires_at: number;
        }
      | undefined;

    if (!row || hashSessionToken(pollToken) !== row.poll_secret_hash) {
      res.status(403).json({ error: 'Jeton de suivi invalide.' });
      return;
    }

    const now = Date.now();
    if (row.status === 'pending' && row.expires_at < now) {
      db.prepare("UPDATE device_link_challenges SET status = 'expired' WHERE id = ?").run(row.id);
      res.json({ status: 'expired' });
      return;
    }

    if (row.status === 'pending' || row.status === 'rejected' || row.status === 'expired' || row.status === 'consumed') {
      res.json({ status: row.status });
      return;
    }

    if (row.status === 'approved' && row.encrypted_handoff && row.user_id && row.issued_session_id) {
      const consumeRes = db
        .prepare(
          "UPDATE device_link_challenges SET status = 'consumed', encrypted_handoff = '', handoff_iv = '', handoff_tag = '' WHERE id = ? AND status = 'approved'"
        )
        .run(row.id);
      if (consumeRes.changes === 0) {
        res.json({ status: 'consumed' });
        return;
      }

      const plainToken = decryptHandoffToken(row.encrypted_handoff, row.handoff_iv, row.handoff_tag);
      let user = db.prepare('SELECT * FROM users WHERE id = ?').get(row.user_id) as DbUserRow | undefined;
      if (!user || user.account_status === 'suspended') {
        res.status(403).json({ error: 'Compte indisponible.' });
        return;
      }
      user = syncAdminRoleIfConfigured(db, user);
      setSessionCookie(req, res, plainToken);

      res.json({
        status: 'approved',
        accessToken: plainToken,
        sessionId: row.issued_session_id,
        isPrimary: false,
        user: toUserProfile(user),
        requiresOnboarding: user.onboarding_completed !== 1,
      });
      return;
    }

    res.json({ status: row.status });
  });

  /* ======================================================================== */
  /* CONNECTED DEVICES & SESSION MANAGEMENT                                   */
  /* ======================================================================== */

  router.get('/sessions', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({
      sessions: getActiveSessionsList(db, req.auth!.userId, req.auth!.sessionId),
    });
  });

  router.patch('/sessions/:sessionId', requireAuth, (req: AuthedRequest, res: Response) => {
    const sessionId = req.params.sessionId;
    const rawLabel = (req.body as { deviceLabel?: unknown } | undefined)?.deviceLabel;
    const deviceLabel = typeof rawLabel === 'string' ? rawLabel.trim().slice(0, 64) : '';
    if (!deviceLabel) {
      res.status(400).json({ error: 'Veuillez saisir un nom pour cet appareil.' });
      return;
    }

    const result = db
      .prepare('UPDATE sessions SET device_label = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL')
      .run(deviceLabel, sessionId, req.auth!.userId);

    if (result.changes === 0) {
      res.status(404).json({ error: 'Appareil introuvable.' });
      return;
    }

    const sessions = getActiveSessionsList(db, req.auth!.userId, req.auth!.sessionId);
    hub.broadcastToUser(req.auth!.userId, { type: 'sessions:sync', sessions });
    res.json({ ok: true, sessions });
  });

  router.delete('/sessions/:sessionId', requireAuth, (req: AuthedRequest, res: Response) => {
    const sessionId = req.params.sessionId;
    const row = db
      .prepare('SELECT id, device_name FROM sessions WHERE id = ? AND user_id = ? AND revoked_at IS NULL')
      .get(sessionId, req.auth!.userId) as { id: string; device_name: string } | undefined;

    if (!row) {
      res.status(404).json({ error: 'Appareil ou session introuvable.' });
      return;
    }

    db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?').run(Date.now(), sessionId);
    hub.revokeSession(sessionId);

    if (sessionId === req.auth!.sessionId) {
      clearSessionCookie(req, res);
    } else {
      recordSecurityEvent(db, hub, {
        userId: req.auth!.userId,
        eventType: 'device_revoked',
        summary: `Session déconnectée à distance (${row.device_name})`,
        deviceName: row.device_name,
        ipAddress: getClientIp(req),
      });
    }

    hub.broadcastToUser(req.auth!.userId, {
      type: 'sessions:sync',
      sessions: getActiveSessionsList(db, req.auth!.userId),
    });

    res.json({ ok: true, revokedCurrent: sessionId === req.auth!.sessionId });
  });

  router.post('/sessions/revoke-others', requireAuth, (req: AuthedRequest, res: Response) => {
    const now = Date.now();
    if (now - req.auth!.lastReauthAt > REAUTH_WINDOW_MS) {
      res.status(428).json({
        error: 'Confirmez votre identité avant de déconnecter tous les autres appareils.',
        code: 'REAUTH_REQUIRED',
      });
      return;
    }

    const others = db
      .prepare('SELECT id FROM sessions WHERE user_id = ? AND id != ? AND revoked_at IS NULL')
      .all(req.auth!.userId, req.auth!.sessionId) as Array<{ id: string }>;

    db.prepare(
      'UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id != ? AND revoked_at IS NULL'
    ).run(now, req.auth!.userId, req.auth!.sessionId);

    for (const s of others) {
      hub.revokeSession(s.id);
    }

    recordSecurityEvent(db, hub, {
      userId: req.auth!.userId,
      eventType: 'device_revoked',
      summary: `${others.length} autre(s) appareil(s) déconnecté(s) à distance`,
      ipAddress: getClientIp(req),
    });

    hub.broadcastToUser(req.auth!.userId, {
      type: 'sessions:sync',
      sessions: getActiveSessionsList(db, req.auth!.userId),
    });

    res.json({ ok: true, revokedCount: others.length });
  });

  router.get('/security/events', requireAuth, (req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT id, event_type, summary, device_name, ip_address, created_at
         FROM security_events
         WHERE user_id = ?
         ORDER BY created_at DESC
         LIMIT 25`
      )
      .all(req.auth!.userId) as Array<{
      id: string;
      event_type: string;
      summary: string;
      device_name: string;
      ip_address: string;
      created_at: number;
    }>;

    res.json({
      events: rows.map((r) => ({
        id: r.id,
        eventType: r.event_type,
        summary: r.summary,
        deviceName: r.device_name,
        ipAddress: r.ip_address,
        createdAt: r.created_at,
      })),
    });
  });

  router.patch('/auth/max-devices', requireAuth, (req: AuthedRequest, res: Response) => {
    const now = Date.now();
    if (now - req.auth!.lastReauthAt > REAUTH_WINDOW_MS) {
      res.status(428).json({
        error: 'Nouvelle vérification requise pour modifier le nombre maximal d’appareils.',
        code: 'REAUTH_REQUIRED',
      });
      return;
    }

    const max = Number((req.body as { maxLinkedDevices?: unknown } | undefined)?.maxLinkedDevices);
    if (!Number.isInteger(max) || max < 1 || max > 10) {
      res.status(400).json({ error: 'La limite doit être comprise entre 1 et 10 appareils.' });
      return;
    }

    db.prepare('UPDATE users SET max_linked_devices = ?, updated_at = ? WHERE id = ?').run(
      max,
      now,
      req.auth!.userId
    );
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.auth!.userId) as unknown as DbUserRow;
    const profile = toUserProfile(updated);
    hub.broadcastToUser(req.auth!.userId, { type: 'profile:updated', user: profile });
    res.json({ user: profile });
  });

  router.post('/auth/biometric/register', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = req.body as { credentialId?: unknown; label?: unknown } | undefined;
    const credentialId = typeof body?.credentialId === 'string' ? body.credentialId.trim().slice(0, 200) : '';
    if (!credentialId) {
      res.status(400).json({ error: 'Identifiant biométrique manquant.' });
      return;
    }
    const label = typeof body?.label === 'string' && body.label.trim() ? body.label.trim().slice(0, 64) : 'Verrouillage appareil';
    let list: Array<{ id: string; label: string; createdAt: number }> = [];
    try {
      const parsed = JSON.parse(req.auth!.user.biometric_credentials_json || '[]');
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      list = [];
    }
    if (!list.some((x) => x.id === credentialId)) {
      list.push({ id: credentialId, label, createdAt: Date.now() });
    }
    db.prepare('UPDATE users SET biometric_credentials_json = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(list.slice(-5)),
      Date.now(),
      req.auth!.userId
    );
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.auth!.userId) as unknown as DbUserRow;
    const profile = toUserProfile(updated);
    res.json({ user: profile });
  });

  router.delete('/auth/biometric', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare("UPDATE users SET biometric_credentials_json = '[]', updated_at = ? WHERE id = ?").run(
      Date.now(),
      req.auth!.userId
    );
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.auth!.userId) as unknown as DbUserRow;
    res.json({ user: toUserProfile(updated) });
  });

  /* ======================================================================== */
  /* PROFILE, PRIVACY, BUSINESS & QR                                          */
  /* ======================================================================== */

  router.patch('/users/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = req.body as {
      name?: unknown;
      firstName?: unknown;
      lastName?: unknown;
      username?: unknown;
      about?: unknown;
      email?: unknown;
      birthDate?: unknown;
      avatarUrl?: unknown;
      privacyPhone?: unknown;
      privacyProfile?: unknown;
      privacyOnline?: unknown;
      readReceipts?: unknown;
      isBusiness?: unknown;
      businessCategory?: unknown;
      businessHours?: unknown;
      businessGreeting?: unknown;
      businessCatalog?: unknown;
    } | undefined;

    const current = req.auth!.user;
    let firstName = current.first_name;
    let lastName = current.last_name;
    let displayName = current.display_name;

    if (typeof body?.firstName === 'string' || typeof body?.lastName === 'string') {
      firstName =
        typeof body?.firstName === 'string' ? body.firstName.trim().slice(0, 50) : firstName;
      lastName =
        typeof body?.lastName === 'string' ? body.lastName.trim().slice(0, 50) : lastName;
      displayName = `${firstName} ${lastName}`.trim();
    } else if (typeof body?.name === 'string' && body.name.trim()) {
      displayName = body.name.trim().slice(0, 80);
      const parts = displayName.split(/\s+/);
      firstName = parts[0] ?? displayName;
      lastName = parts.slice(1).join(' ');
    }

    let username = current.username;
    if (typeof body?.username === 'string') {
      const check = validateUsername(body.username);
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }
      const conflict = db
        .prepare('SELECT id FROM users WHERE username = ? AND id != ?')
        .get(check.normalized, current.id) as { id: string } | undefined;
      if (conflict) {
        res.status(409).json({ error: 'Ce nom d’utilisateur est déjà pris.' });
        return;
      }
      username = check.normalized;
    }

    let email = current.email;
    let emailVerified = current.email_verified ?? 0;
    if (typeof body?.email === 'string') {
      const check = validateOptionalEmail(body.email);
      if (!check.valid) {
        res.status(400).json({ error: check.error });
        return;
      }
      if (check.normalized) {
        const conflictEmail = db
          .prepare('SELECT id FROM users WHERE email = ? AND id != ?')
          .get(check.normalized, current.id) as { id: string } | undefined;
        if (conflictEmail) {
          res.status(409).json({
            error: 'Cette adresse e-mail est déjà utilisée par un autre compte.',
          });
          return;
        }
      }
      if (check.normalized !== current.email) {
        emailVerified = 0;
      }
      email = check.normalized;
    }

    const bio =
      typeof body?.about === 'string' ? body.about.trim().slice(0, 180) || current.bio : current.bio;
    const birthDate =
      typeof body?.birthDate === 'string' ? body.birthDate.trim().slice(0, 20) : current.birth_date;

    let avatarUrl = current.avatar_url;
    if (typeof body?.avatarUrl === 'string') {
      const candidate = body.avatarUrl.trim();
      if (
        candidate &&
        !candidate.startsWith('/api/v1/media/') &&
        !candidate.startsWith('/src/assets/') &&
        !candidate.startsWith('data:image/')
      ) {
        res.status(400).json({ error: 'URL d’avatar invalide.' });
        return;
      }
      avatarUrl = candidate;
    }

    const privacyPhone: PrivacyLevel =
      body?.privacyPhone === 'everyone' ||
      body?.privacyPhone === 'contacts' ||
      body?.privacyPhone === 'nobody'
        ? body.privacyPhone
        : current.privacy_phone;

    const privacyProfile: PrivacyLevel =
      body?.privacyProfile === 'everyone' ||
      body?.privacyProfile === 'contacts' ||
      body?.privacyProfile === 'nobody'
        ? body.privacyProfile
        : current.privacy_profile;

    const privacyOnline: PrivacyLevel =
      body?.privacyOnline === 'everyone' ||
      body?.privacyOnline === 'contacts' ||
      body?.privacyOnline === 'nobody'
        ? body.privacyOnline
        : current.privacy_online || 'everyone';

    const readReceipts =
      typeof body?.readReceipts === 'boolean' ? (body.readReceipts ? 1 : 0) : current.read_receipts;

    const isBusiness =
      typeof body?.isBusiness === 'boolean' ? (body.isBusiness ? 1 : 0) : current.is_business;
    const businessCategory =
      typeof body?.businessCategory === 'string'
        ? body.businessCategory.trim().slice(0, 60)
        : current.business_category;
    const businessHours =
      typeof body?.businessHours === 'string'
        ? body.businessHours.trim().slice(0, 80)
        : current.business_hours;
    const businessGreeting =
      typeof body?.businessGreeting === 'string'
        ? body.businessGreeting.trim().slice(0, 200)
        : current.business_greeting;

    let businessCatalogJson = current.business_catalog_json || '[]';
    if (Array.isArray(body?.businessCatalog)) {
      const sanitized = body.businessCatalog
        .filter((p): p is BusinessProduct => Boolean(p && typeof p === 'object'))
        .slice(0, 12)
        .map((p, idx) => ({
          id: typeof p.id === 'string' && p.id ? p.id : `prod-${idx + 1}`,
          title: String(p.title ?? '').trim().slice(0, 80),
          price: String(p.price ?? '').trim().slice(0, 30),
          description: String(p.description ?? '').trim().slice(0, 200),
        }))
        .filter((p) => p.title.length > 0);
      businessCatalogJson = JSON.stringify(sanitized);
    }

    const initials = computeInitials(displayName || 'MasoloApp');

    db.prepare(
      `UPDATE users SET
        username = ?, first_name = ?, last_name = ?, display_name = ?,
        avatar_url = ?, initials = ?, bio = ?, email = ?, email_verified = ?, birth_date = ?,
        privacy_phone = ?, privacy_profile = ?, privacy_online = ?, read_receipts = ?,
        is_business = ?, business_category = ?, business_hours = ?, business_greeting = ?, business_catalog_json = ?,
        updated_at = ?
       WHERE id = ?`
    ).run(
      username,
      firstName,
      lastName,
      displayName,
      avatarUrl,
      initials,
      bio,
      email,
      emailVerified,
      birthDate,
      privacyPhone,
      privacyProfile,
      privacyOnline,
      readReceipts,
      isBusiness,
      businessCategory,
      businessHours,
      businessGreeting,
      businessCatalogJson,
      Date.now(),
      current.id
    );

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(current.id) as unknown as DbUserRow;
    const profile = toUserProfile(updated);
    hub.broadcastToUser(current.id, { type: 'profile:updated', user: profile });
    res.json({ user: profile });
  });

  router.get('/users/qr/:identifier', requireAuth, (req: AuthedRequest, res: Response) => {
    const raw = req.params.identifier.trim();
    const cleanUsername = raw.replace(/^@+/, '').toLowerCase();
    const tokenParam = typeof req.query.k === 'string' ? req.query.k.trim() : '';

    const target = db
      .prepare(
        `SELECT u.*, c.alias_name, c.blocked, c.reported
         FROM users u
         LEFT JOIN contacts c ON c.owner_id = ? AND c.contact_user_id = u.id
         WHERE u.onboarding_completed = 1
           AND u.account_status = 'active'
           AND (
             u.id = ?
             OR LOWER(COALESCE(u.username, '')) = ?
             OR (? != '' AND u.qr_token = ?)
           )
         LIMIT 1`
      )
      .get(req.auth!.userId, raw, cleanUsername, tokenParam, tokenParam) as
      | (DbUserRow & { alias_name: string | null; blocked: number | null; reported: number | null })
      | undefined;

    if (!target) {
      res.status(404).json({ error: 'Profil QR MasoloApp introuvable.' });
      return;
    }

    res.json({
      user: toDirectoryParticipant(
        db,
        hub,
        req.auth!.userId,
        target,
        target.alias_name !== null || target.blocked !== null
          ? {
              alias_name: target.alias_name ?? '',
              blocked: target.blocked ?? 0,
              reported: target.reported ?? 0,
            }
          : undefined
      ),
    });
  });

  /* ======================================================================== */
  /* CONTACTS, USER DIRECTORY SEARCH, BLOCK & REPORT                          */
  /* ======================================================================== */

  router.get('/contacts', requireAuth, (req: AuthedRequest, res: Response) => {
    const contacts = getContactsForUser(db, hub, req.auth!.userId);
    const directory = db
      .prepare(
        `SELECT u.*, c.alias_name, c.blocked, c.reported
         FROM users u
         LEFT JOIN contacts c ON c.owner_id = ? AND c.contact_user_id = u.id
         WHERE u.id != ?
           AND u.is_system_directory = 0
           AND u.onboarding_completed = 1
           AND u.account_status = 'active'
           AND u.privacy_profile != 'nobody'
         ORDER BY u.display_name ASC
         LIMIT 60`
      )
      .all(req.auth!.userId, req.auth!.userId) as unknown as Array<
      DbUserRow & { alias_name: string | null; blocked: number | null; reported: number | null }
    >;

    const suggested = directory.map((row) =>
      toDirectoryParticipant(
        db,
        hub,
        req.auth!.userId,
        row,
        row.alias_name !== null || row.blocked !== null
          ? {
              alias_name: row.alias_name ?? '',
              blocked: row.blocked ?? 0,
              reported: row.reported ?? 0,
            }
          : undefined
      )
    );

    res.json({ contacts, directory: suggested });
  });

  router.post('/users/lookup-phone', requireAuth, (req: AuthedRequest, res: Response) => {
    const rate = phoneLookupLimiter.check(`lookup:${req.auth!.userId}`, 30, 10 * 60 * 1000);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Trop de recherches effectuées. Réessayez dans ${rate.retryAfterSec} s.`,
      });
      return;
    }

    const body = req.body as { countryCode?: unknown; phone?: unknown } | undefined;
    const rawPhone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    const countryCode =
      typeof body?.countryCode === 'string' && body.countryCode.trim()
        ? body.countryCode.trim().toUpperCase()
        : req.auth!.user.country_code || 'FR';

    const variants = buildPhoneSearchVariants(countryCode, rawPhone);
    if (variants.digitCount < 7 || variants.e164Candidates.length === 0) {
      res.status(400).json({
        error: 'Veuillez saisir un numéro de téléphone complet (au moins 7 chiffres).',
      });
      return;
    }

    if (variants.e164Candidates.includes(req.auth!.user.phone_e164)) {
      res.status(400).json({
        error: 'Ce numéro correspond déjà à votre propre compte MasoloApp.',
      });
      return;
    }

    const placeholders = variants.e164Candidates.map(() => '?').join(', ');
    const target = db
      .prepare(
        `SELECT u.*, c.alias_name, c.blocked, c.reported
         FROM users u
         LEFT JOIN contacts c ON c.owner_id = ? AND c.contact_user_id = u.id
         WHERE u.id != ?
           AND u.is_system_directory = 0
           AND u.onboarding_completed = 1
           AND u.account_status = 'active'
           AND u.phone_e164 IN (${placeholders})
         LIMIT 1`
      )
      .get(req.auth!.userId, req.auth!.userId, ...variants.e164Candidates) as
      | (DbUserRow & { alias_name: string | null; blocked: number | null; reported: number | null })
      | undefined;

    const searchedPhone = variants.e164Candidates[0];
    if (!target || target.privacy_phone === 'nobody') {
      res.json({ found: false, searchedPhone });
      return;
    }

    const blockedByTarget = Boolean(
      db
        .prepare('SELECT 1 FROM contacts WHERE owner_id = ? AND contact_user_id = ? AND blocked = 1')
        .get(target.id, req.auth!.userId)
    );
    if (blockedByTarget) {
      res.json({ found: false, searchedPhone });
      return;
    }

    const participant = toDirectoryParticipant(
      db,
      hub,
      req.auth!.userId,
      target,
      target.alias_name !== null || target.blocked !== null
        ? {
            alias_name: target.alias_name ?? '',
            blocked: target.blocked ?? 0,
            reported: target.reported ?? 0,
          }
        : undefined
    );

    // The caller already supplied the exact E.164 phone number, so display its formatted form cleanly
    res.json({
      found: true,
      searchedPhone,
      user: {
        ...participant,
        phone: safeFormatUserPhone(target.phone_e164) || participant.phone,
      },
    });
  });

  router.post('/users/lookup-email', requireAuth, (req: AuthedRequest, res: Response) => {
    const rate = phoneLookupLimiter.check(`lookup:${req.auth!.userId}`, 30, 10 * 60 * 1000);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Trop de recherches effectuées. Réessayez dans ${rate.retryAfterSec} s.`,
      });
      return;
    }

    const body = req.body as { email?: unknown } | undefined;
    const rawEmail = typeof body?.email === 'string' ? body.email : '';
    const emailCheck = validateOptionalEmail(rawEmail);
    if (!rawEmail.trim() || !emailCheck.valid || !emailCheck.normalized) {
      res.status(400).json({
        error: emailCheck.error || 'Veuillez saisir une adresse e-mail valide.',
      });
      return;
    }

    const searchedEmail = emailCheck.normalized;
    if (req.auth!.user.email && req.auth!.user.email.toLowerCase() === searchedEmail) {
      res.status(400).json({
        error: 'Cette adresse e-mail correspond déjà à votre propre compte MasoloApp.',
      });
      return;
    }

    const target = db
      .prepare(
        `SELECT u.*, c.alias_name, c.blocked, c.reported
         FROM users u
         LEFT JOIN contacts c ON c.owner_id = ? AND c.contact_user_id = u.id
         WHERE u.id != ?
           AND u.is_system_directory = 0
           AND u.onboarding_completed = 1
           AND u.account_status = 'active'
           AND LOWER(COALESCE(u.email, '')) = ?
         LIMIT 1`
      )
      .get(req.auth!.userId, req.auth!.userId, searchedEmail) as
      | (DbUserRow & { alias_name: string | null; blocked: number | null; reported: number | null })
      | undefined;

    if (!target || target.privacy_profile === 'nobody') {
      res.json({ found: false, searchedEmail });
      return;
    }

    const blockedByTarget = Boolean(
      db
        .prepare('SELECT 1 FROM contacts WHERE owner_id = ? AND contact_user_id = ? AND blocked = 1')
        .get(target.id, req.auth!.userId)
    );
    if (blockedByTarget) {
      res.json({ found: false, searchedEmail });
      return;
    }

    const participant = toDirectoryParticipant(
      db,
      hub,
      req.auth!.userId,
      target,
      target.alias_name !== null || target.blocked !== null
        ? {
            alias_name: target.alias_name ?? '',
            blocked: target.blocked ?? 0,
            reported: target.reported ?? 0,
          }
        : undefined
    );

    res.json({
      found: true,
      searchedEmail,
      user: participant,
    });
  });

  router.get('/users/search', requireAuth, (req: AuthedRequest, res: Response) => {
    const rate = phoneLookupLimiter.check(`search:${req.auth!.userId}`, 60, 5 * 60 * 1000);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Trop de recherches effectuées. Réessayez dans ${rate.retryAfterSec} s.`,
      });
      return;
    }

    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q) {
      res.json({ users: [] });
      return;
    }

    const countryCode =
      typeof req.query.countryCode === 'string' && req.query.countryCode.trim()
        ? req.query.countryCode.trim().toUpperCase()
        : req.auth!.user.country_code || 'FR';

    const cleanUsername = q.replace(/^@+/, '').toLowerCase();
    const cleanEmail = q.includes('@') && q.includes('.') ? q.toLowerCase() : '';
    const variants = buildPhoneSearchVariants(countryCode, q);
    const digitVariants = extractSearchPhoneDigits(q);
    const primaryDigits = digitVariants[0] ?? '';
    const altDigits = digitVariants[1] ?? primaryDigits;

    const e164Candidates = variants.e164Candidates;
    const e164Clause =
      e164Candidates.length > 0
        ? `OR u.phone_e164 IN (${e164Candidates.map(() => '?').join(', ')})`
        : '';

    const rows = db
      .prepare(
        `SELECT u.*, c.alias_name, c.blocked, c.reported
         FROM users u
         LEFT JOIN contacts c ON c.owner_id = ? AND c.contact_user_id = u.id
         WHERE u.id != ?
           AND u.is_system_directory = 0
           AND u.onboarding_completed = 1
           AND u.account_status = 'active'
           AND NOT EXISTS(
             SELECT 1 FROM contacts bc WHERE bc.owner_id = u.id AND bc.contact_user_id = ? AND bc.blocked = 1
           )
           AND (
             LOWER(COALESCE(u.username, '')) LIKE ?
             OR LOWER(u.display_name) LIKE ?
             OR (? != '' AND LOWER(COALESCE(u.email, '')) = ?)
             ${e164Clause}
             OR (? != '' AND REPLACE(u.phone_e164, '+', '') LIKE ?)
             OR (? != '' AND REPLACE(u.phone_e164, '+', '') LIKE ?)
           )
         ORDER BY
           CASE WHEN LOWER(COALESCE(u.username, '')) = ? OR (? != '' AND LOWER(COALESCE(u.email, '')) = ?) THEN 0 ELSE 1 END,
           u.display_name ASC
         LIMIT 25`
      )
      .all(
        req.auth!.userId,
        req.auth!.userId,
        req.auth!.userId,
        `%${cleanUsername}%`,
        `%${q.toLowerCase()}%`,
        cleanEmail,
        cleanEmail,
        ...e164Candidates,
        primaryDigits,
        `%${primaryDigits}%`,
        altDigits,
        `%${altDigits}%`,
        cleanUsername,
        cleanEmail,
        cleanEmail
      ) as unknown as Array<
      DbUserRow & { alias_name: string | null; blocked: number | null; reported: number | null }
    >;

    const e164Set = new Set(e164Candidates);
    const results = rows
      .filter((row) => {
        const matchedEmail = Boolean(cleanEmail && (row.email ?? '').toLowerCase() === cleanEmail);
        const matchedNameOrHandle =
          row.display_name.toLowerCase().includes(q.toLowerCase()) ||
          (row.username ?? '').toLowerCase().includes(cleanUsername);
        if (matchedEmail || matchedNameOrHandle) {
          return row.privacy_profile !== 'nobody';
        }

        if (row.privacy_phone === 'nobody') return false;

        // Exact phone match works even when privacy_phone === 'contacts' (caller already owns the full number)
        if (e164Set.has(row.phone_e164)) {
          return true;
        }

        const viewerIsContact = Boolean(
          db
            .prepare('SELECT 1 FROM contacts WHERE owner_id = ? AND contact_user_id = ?')
            .get(row.id, req.auth!.userId)
        );
        if (row.privacy_phone === 'contacts' && !viewerIsContact) {
          return false;
        }
        return true;
      })
      .map((row) => {
        const mapped = toDirectoryParticipant(
          db,
          hub,
          req.auth!.userId,
          row,
          row.alias_name !== null || row.blocked !== null
            ? {
                alias_name: row.alias_name ?? '',
                blocked: row.blocked ?? 0,
                reported: row.reported ?? 0,
              }
            : undefined
        );
        if (e164Set.has(row.phone_e164)) {
          return {
            ...mapped,
            phone: safeFormatUserPhone(row.phone_e164) || mapped.phone,
          };
        }
        return mapped;
      });

    res.json({ users: results });
  });

  router.post('/contacts', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = req.body as {
      userId?: unknown;
      phone?: unknown;
      countryCode?: unknown;
      username?: unknown;
      email?: unknown;
      aliasName?: unknown;
    } | undefined;

    let target: DbUserRow | undefined;
    if (typeof body?.userId === 'string' && body.userId.trim()) {
      target = db
        .prepare(
          "SELECT * FROM users WHERE id = ? AND is_system_directory = 0 AND onboarding_completed = 1 AND account_status = 'active'"
        )
        .get(body.userId.trim()) as DbUserRow | undefined;
    } else if (typeof body?.email === 'string' && body.email.trim()) {
      const check = validateOptionalEmail(body.email);
      if (check.valid && check.normalized) {
        target = db
          .prepare(
            "SELECT * FROM users WHERE LOWER(COALESCE(email, '')) = ? AND is_system_directory = 0 AND onboarding_completed = 1 AND account_status = 'active' AND privacy_profile != 'nobody' LIMIT 1"
          )
          .get(check.normalized) as DbUserRow | undefined;
      }
    } else if (typeof body?.username === 'string' && body.username.trim()) {
      const clean = body.username.trim().replace(/^@+/, '').toLowerCase();
      target = db
        .prepare(
          "SELECT * FROM users WHERE username = ? AND is_system_directory = 0 AND onboarding_completed = 1 AND account_status = 'active'"
        )
        .get(clean) as DbUserRow | undefined;
    } else if (typeof body?.phone === 'string' && body.phone.trim()) {
      const countryCode =
        typeof body?.countryCode === 'string' && body.countryCode.trim()
          ? body.countryCode.trim().toUpperCase()
          : req.auth!.user.country_code || 'FR';
      const variants = buildPhoneSearchVariants(countryCode, body.phone);
      const candidates =
        variants.e164Candidates.length > 0 ? variants.e164Candidates : [body.phone.trim()];
      const placeholders = candidates.map(() => '?').join(', ');
      target = db
        .prepare(
          `SELECT * FROM users
           WHERE phone_e164 IN (${placeholders})
             AND is_system_directory = 0
             AND onboarding_completed = 1
             AND account_status = 'active'
           LIMIT 1`
        )
        .get(...candidates) as DbUserRow | undefined;
    }

    if (!target) {
      res.status(404).json({ error: 'Utilisateur MasoloApp introuvable.' });
      return;
    }
    if (target.id === req.auth!.userId) {
      res.status(400).json({ error: 'Vous ne pouvez pas vous ajouter vous-même.' });
      return;
    }

    const aliasName = typeof body?.aliasName === 'string' ? body.aliasName.trim().slice(0, 60) : '';
    db.prepare(
      `INSERT INTO contacts (owner_id, contact_user_id, alias_name, blocked, reported, report_reason, created_at)
       VALUES (?, ?, ?, 0, 0, '', ?)
       ON CONFLICT(owner_id, contact_user_id) DO UPDATE SET alias_name = COALESCE(NULLIF(excluded.alias_name, ''), contacts.alias_name)`
    ).run(req.auth!.userId, target.id, aliasName, Date.now());

    const contacts = getContactsForUser(db, hub, req.auth!.userId);
    hub.broadcastToUser(req.auth!.userId, { type: 'contacts:sync', contacts });
    res.json({
      contacts,
      added: toDirectoryParticipant(db, hub, req.auth!.userId, target, {
        alias_name: aliasName,
        blocked: 0,
        reported: 0,
      }),
    });
  });

  router.post('/contacts/:userId/block', requireAuth, (req: AuthedRequest, res: Response) => {
    const targetId = req.params.userId;
    const blocked = Boolean((req.body as { blocked?: unknown } | undefined)?.blocked);
    const target = db.prepare('SELECT id FROM users WHERE id = ?').get(targetId) as
      | { id: string }
      | undefined;
    if (!target || targetId === req.auth!.userId) {
      res.status(404).json({ error: 'Contact introuvable.' });
      return;
    }

    db.prepare(
      `INSERT INTO contacts (owner_id, contact_user_id, alias_name, blocked, reported, report_reason, created_at)
       VALUES (?, ?, '', ?, 0, '', ?)
       ON CONFLICT(owner_id, contact_user_id) DO UPDATE SET blocked = excluded.blocked`
    ).run(req.auth!.userId, targetId, blocked ? 1 : 0, Date.now());

    const contacts = getContactsForUser(db, hub, req.auth!.userId);
    hub.broadcastToUser(req.auth!.userId, { type: 'contacts:sync', contacts });

    // Sync any direct conversation with this contact so blocked banner reflects immediately
    const sharedConvs = db
      .prepare(
        `SELECT c.id FROM conversations c
         JOIN conversation_members cm1 ON cm1.conversation_id = c.id AND cm1.user_id = ?
         JOIN conversation_members cm2 ON cm2.conversation_id = c.id AND cm2.user_id = ?
         WHERE c.is_group = 0`
      )
      .all(req.auth!.userId, targetId) as Array<{ id: string }>;

    for (const sc of sharedConvs) {
      const conv = getConversationForUser(db, hub, sc.id, req.auth!.userId);
      if (conv) {
        hub.broadcastToUser(req.auth!.userId, { type: 'conversation:sync', conversation: conv });
      }
    }

    res.json({ ok: true, blocked, contacts });
  });

  router.post('/contacts/:userId/report', requireAuth, (req: AuthedRequest, res: Response) => {
    const targetId = req.params.userId;
    const reason =
      typeof (req.body as { reason?: unknown } | undefined)?.reason === 'string'
        ? (req.body as { reason: string }).reason.trim().slice(0, 240)
        : 'Comportement inapproprié';
    const blockToo = Boolean((req.body as { blockToo?: unknown } | undefined)?.blockToo);

    const target = db.prepare('SELECT id FROM users WHERE id = ?').get(targetId) as
      | { id: string }
      | undefined;
    if (!target || targetId === req.auth!.userId) {
      res.status(404).json({ error: 'Utilisateur introuvable.' });
      return;
    }

    const now = Date.now();
    db.prepare(
      `INSERT INTO contacts (owner_id, contact_user_id, alias_name, blocked, reported, report_reason, created_at)
       VALUES (?, ?, '', ?, 1, ?, ?)
       ON CONFLICT(owner_id, contact_user_id) DO UPDATE SET
         reported = 1,
         report_reason = excluded.report_reason,
         blocked = CASE WHEN excluded.blocked = 1 THEN 1 ELSE contacts.blocked END`
    ).run(req.auth!.userId, targetId, blockToo ? 1 : 0, reason, now);

    db.prepare(
      `INSERT INTO reports (id, reporter_id, target_user_id, reason, status, created_at)
       VALUES (?, ?, ?, ?, 'open', ?)`
    ).run(`rep_${crypto.randomUUID()}`, req.auth!.userId, targetId, reason, now);

    const contacts = getContactsForUser(db, hub, req.auth!.userId);
    res.json({ ok: true, contacts });
  });

  /* ======================================================================== */
  /* WORKSPACE, CONVERSATIONS, MESSAGES, STATUSES, CALLS, MEDIA               */
  /* ======================================================================== */

  router.get('/workspace', requireAuth, (req: AuthedRequest, res: Response) => {
    ensureUserPreferences(db, req.auth!.userId);
    if (req.auth!.user.onboarding_completed === 1) {
      seedStarterWorkspaceForUser(db, req.auth!.userId, req.auth!.user.display_name);
    }

    const prefRow = db
      .prepare('SELECT settings_json, channels_json FROM user_preferences WHERE user_id = ?')
      .get(req.auth!.userId) as { settings_json: string; channels_json: string } | undefined;

    const settings: AppSettings = prefRow
      ? { ...DEFAULT_SETTINGS, ...(JSON.parse(prefRow.settings_json) as Partial<AppSettings>) }
      : DEFAULT_SETTINGS;
    const channels: ChannelItem[] = prefRow
      ? (JSON.parse(prefRow.channels_json) as ChannelItem[])
      : createInitialChannels();

    const conversations = getAllConversationsForUser(db, hub, req.auth!.userId);
    const contacts = getContactsForUser(db, hub, req.auth!.userId);
    const statuses = getStatusesForUser(db, req.auth!.userId);
    const calls = getCallsForUser(db, req.auth!.userId);

    res.json({
      user: toUserProfile(req.auth!.user),
      conversations,
      contacts,
      statuses,
      channels,
      calls,
      settings,
    });
  });

  router.patch('/preferences', requireAuth, (req: AuthedRequest, res: Response) => {
    ensureUserPreferences(db, req.auth!.userId);
    const prefRow = db
      .prepare('SELECT settings_json, channels_json FROM user_preferences WHERE user_id = ?')
      .get(req.auth!.userId) as { settings_json: string; channels_json: string };

    const body = req.body as { settings?: Partial<AppSettings>; channels?: ChannelItem[] } | undefined;
    const nextSettings = body?.settings
      ? { ...(JSON.parse(prefRow.settings_json) as AppSettings), ...body.settings }
      : (JSON.parse(prefRow.settings_json) as AppSettings);
    const nextChannels = Array.isArray(body?.channels)
      ? body.channels
      : (JSON.parse(prefRow.channels_json) as ChannelItem[]);

    db.prepare(
      'UPDATE user_preferences SET settings_json = ?, channels_json = ? WHERE user_id = ?'
    ).run(JSON.stringify(nextSettings), JSON.stringify(nextChannels), req.auth!.userId);

    hub.broadcastToUser(req.auth!.userId, {
      type: 'preferences:updated',
      settings: nextSettings,
      channels: nextChannels,
    });

    res.json({ settings: nextSettings, channels: nextChannels });
  });

  router.post('/conversations/direct', requireAuth, (req: AuthedRequest, res: Response) => {
    const targetUserId =
      typeof (req.body as { userId?: unknown } | undefined)?.userId === 'string'
        ? (req.body as { userId: string }).userId.trim()
        : '';

    if (!targetUserId || targetUserId === req.auth!.userId) {
      res.status(400).json({ error: 'Destinataire invalide.' });
      return;
    }

    const target = db
      .prepare("SELECT * FROM users WHERE id = ? AND onboarding_completed = 1 AND account_status = 'active'")
      .get(targetUserId) as DbUserRow | undefined;
    if (!target) {
      res.status(404).json({ error: 'Utilisateur introuvable.' });
      return;
    }

    const blockedRow = db
      .prepare(
        `SELECT 1 FROM contacts
         WHERE ((owner_id = ? AND contact_user_id = ?) OR (owner_id = ? AND contact_user_id = ?))
           AND blocked = 1`
      )
      .get(req.auth!.userId, targetUserId, targetUserId, req.auth!.userId);
    if (blockedRow) {
      res.status(403).json({ error: 'Impossible de démarrer une discussion avec un compte bloqué.' });
      return;
    }

    const now = Date.now();
    const directKey =
      target.is_system_directory === 1
        ? `starter:${req.auth!.userId}:${target.id}`
        : `dm:${[req.auth!.userId, target.id].sort().join(':')}`;

    const existingConv = db
      .prepare('SELECT id FROM conversations WHERE direct_key = ?')
      .get(directKey) as { id: string } | undefined;

    let convId: string;
    if (existingConv) {
      convId = existingConv.id;
      db.prepare(
        'UPDATE conversation_members SET deleted_for_user = 0, archived = 0 WHERE conversation_id = ? AND user_id = ?'
      ).run(convId, req.auth!.userId);
    } else {
      convId = `dm_${crypto.randomUUID()}`;
      db.prepare(
        `INSERT INTO conversations (id, is_group, direct_key, name, about, accent_color, created_by, created_at)
         VALUES (?, 0, ?, ?, ?, ?, ?, ?)`
      ).run(convId, directKey, target.display_name, target.bio, target.accent_color, req.auth!.userId, now);

      db.prepare(
        `INSERT INTO conversation_members (conversation_id, user_id, role, unread_count, pinned, muted, favorite, archived)
         VALUES (?, ?, 'member', 0, 0, 0, 0, 0)`
      ).run(convId, req.auth!.userId);
      db.prepare(
        `INSERT INTO conversation_members (conversation_id, user_id, role, unread_count, pinned, muted, favorite, archived)
         VALUES (?, ?, 'member', 0, 0, 0, 0, 0)`
      ).run(convId, target.id);
    }

    const convForMe = getConversationForUser(db, hub, convId, req.auth!.userId)!;
    hub.broadcastToUser(req.auth!.userId, { type: 'conversation:sync', conversation: convForMe });

    if (target.is_system_directory === 0) {
      const convForOther = getConversationForUser(db, hub, convId, target.id);
      if (convForOther) {
        hub.broadcastToUser(target.id, { type: 'conversation:sync', conversation: convForOther });
      }
    }

    res.json({ conversation: convForMe });
  });

  router.post('/conversations/group', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = req.body as { name?: unknown; memberIds?: unknown } | undefined;
    const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 80) : '';
    const rawMemberIds = Array.isArray(body?.memberIds)
      ? body.memberIds.filter((id): id is string => typeof id === 'string' && id !== req.auth!.userId)
      : [];

    if (!name || rawMemberIds.length === 0) {
      res.status(400).json({ error: 'Nom du groupe et au moins un membre requis.' });
      return;
    }

    const uniqueMemberIds = Array.from(new Set(rawMemberIds)).slice(0, 40);
    const validMembers: DbUserRow[] = [];
    for (const mid of uniqueMemberIds) {
      const row = db
        .prepare("SELECT * FROM users WHERE id = ? AND onboarding_completed = 1 AND account_status = 'active'")
        .get(mid) as DbUserRow | undefined;
      if (row) validMembers.push(row);
    }

    if (validMembers.length === 0) {
      res.status(400).json({ error: 'Aucun membre valide sélectionné.' });
      return;
    }

    const now = Date.now();
    const convId = `grp_${crypto.randomUUID()}`;
    db.prepare(
      `INSERT INTO conversations (id, is_group, direct_key, name, about, accent_color, created_by, created_at)
       VALUES (?, 1, NULL, ?, ?, '#087F69', ?, ?)`
    ).run(convId, name, `Groupe créé par ${req.auth!.user.display_name}`, req.auth!.userId, now);

    db.prepare(
      `INSERT INTO conversation_members (conversation_id, user_id, role, unread_count, pinned, muted, favorite, archived)
       VALUES (?, ?, 'admin', 0, 0, 0, 0, 0)`
    ).run(convId, req.auth!.userId);

    for (const m of validMembers) {
      db.prepare(
        `INSERT INTO conversation_members (conversation_id, user_id, role, unread_count, pinned, muted, favorite, archived)
         VALUES (?, ?, 'member', 1, 0, 0, 0, 0)`
      ).run(convId, m.id);
    }

    const initMsgId = `msg_${crypto.randomUUID()}`;
    const initText = `Groupe « ${name} » créé avec ${validMembers
      .map((m) => m.display_name.split(' ')[0])
      .join(', ')}.`;

    db.prepare(
      `INSERT INTO messages (
        id, conversation_id, sender_id, kind, text, timestamp, date_label, status,
        reply_to_json, attachment_json, poll_json, reactions_json, starred_by_json, deleted
      ) VALUES (?, ?, ?, 'text', ?, ?, 'Aujourd’hui', 'read', NULL, NULL, NULL, '[]', '[]', 0)`
    ).run(initMsgId, convId, req.auth!.userId, initText, now);

    const convForMe = getConversationForUser(db, hub, convId, req.auth!.userId)!;
    hub.broadcastToUser(req.auth!.userId, { type: 'conversation:sync', conversation: convForMe });

    for (const m of validMembers) {
      if (m.is_system_directory === 0) {
        const convForMember = getConversationForUser(db, hub, convId, m.id);
        if (convForMember) {
          hub.broadcastToUser(m.id, { type: 'conversation:sync', conversation: convForMember });
        }
      }
    }

    res.json({ conversation: convForMe });
  });

  router.patch('/conversations/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const convId = req.params.id;
    const convRow = db.prepare('SELECT * FROM conversations WHERE id = ?').get(convId) as
      | { id: string; is_group: number; name: string; about: string }
      | undefined;

    if (!convRow || convRow.is_group !== 1) {
      res.status(404).json({ error: 'Groupe introuvable.' });
      return;
    }

    const actorMember = db
      .prepare('SELECT role FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
      .get(convId, req.auth!.userId) as { role: string } | undefined;

    if (!actorMember) {
      res.status(403).json({ error: 'Vous ne faites pas partie de ce groupe.' });
      return;
    }

    const body = req.body as {
      name?: unknown;
      about?: unknown;
      addMemberId?: unknown;
      removeMemberId?: unknown;
      promoteMemberId?: unknown;
      leaveGroup?: unknown;
    } | undefined;

    if (body?.leaveGroup) {
      db.prepare('DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?').run(
        convId,
        req.auth!.userId
      );
      hub.broadcastToUser(req.auth!.userId, { type: 'conversation:deleted', conversationId: convId });
      res.json({ ok: true, left: true });
      return;
    }

    if (typeof body?.name === 'string' && body.name.trim()) {
      db.prepare('UPDATE conversations SET name = ? WHERE id = ?').run(
        body.name.trim().slice(0, 80),
        convId
      );
    }

    if (typeof body?.about === 'string') {
      db.prepare('UPDATE conversations SET about = ? WHERE id = ?').run(
        body.about.trim().slice(0, 200),
        convId
      );
    }

    if (typeof body?.addMemberId === 'string' && body.addMemberId.trim()) {
      const targetUser = db
        .prepare("SELECT id FROM users WHERE id = ? AND onboarding_completed = 1 AND account_status = 'active'")
        .get(body.addMemberId.trim()) as { id: string } | undefined;
      if (targetUser) {
        db.prepare(
          `INSERT OR IGNORE INTO conversation_members (
            conversation_id, user_id, role, unread_count, pinned, muted, favorite, archived
          ) VALUES (?, ?, 'member', 0, 0, 0, 0, 0)`
        ).run(convId, targetUser.id);
      }
    }

    if (typeof body?.removeMemberId === 'string' && body.removeMemberId.trim() !== req.auth!.userId) {
      if (actorMember.role !== 'admin') {
        res.status(403).json({ error: 'Seul un administrateur du groupe peut retirer un membre.' });
        return;
      }
      db.prepare('DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?').run(
        convId,
        body.removeMemberId.trim()
      );
      hub.broadcastToUser(body.removeMemberId.trim(), {
        type: 'conversation:deleted',
        conversationId: convId,
      });
    }

    if (typeof body?.promoteMemberId === 'string' && body.promoteMemberId.trim()) {
      if (actorMember.role !== 'admin') {
        res.status(403).json({ error: 'Seul un administrateur peut modifier les rôles.' });
        return;
      }
      db.prepare(
        "UPDATE conversation_members SET role = CASE WHEN role = 'admin' THEN 'member' ELSE 'admin' END WHERE conversation_id = ? AND user_id = ?"
      ).run(convId, body.promoteMemberId.trim());
    }

    const remainingMembers = db
      .prepare(
        'SELECT cm.user_id FROM conversation_members cm JOIN users u ON u.id = cm.user_id WHERE cm.conversation_id = ? AND u.is_system_directory = 0'
      )
      .all(convId) as Array<{ user_id: string }>;

    for (const m of remainingMembers) {
      const updatedConv = getConversationForUser(db, hub, convId, m.user_id);
      if (updatedConv) {
        hub.broadcastToUser(m.user_id, { type: 'conversation:sync', conversation: updatedConv });
      }
    }

    res.json({ conversation: getConversationForUser(db, hub, convId, req.auth!.userId) });
  });

  router.patch('/conversations/:id/state', requireAuth, (req: AuthedRequest, res: Response) => {
    const convId = req.params.id;
    const member = db
      .prepare('SELECT * FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
      .get(convId, req.auth!.userId) as
      | {
          unread_count: number;
          pinned: number;
          muted: number;
          favorite: number;
          archived: number;
        }
      | undefined;

    if (!member) {
      res.status(404).json({ error: 'Conversation introuvable.' });
      return;
    }

    const body = req.body as {
      pinned?: boolean;
      muted?: boolean;
      favorite?: boolean;
      archived?: boolean;
      unreadCount?: number;
      clearMessages?: boolean;
      deleteForUser?: boolean;
      ephemeralSeconds?: number;
      pinnedMessageId?: string | null;
    } | undefined;

    if (body?.deleteForUser) {
      db.prepare(
        'UPDATE conversation_members SET deleted_for_user = 1 WHERE conversation_id = ? AND user_id = ?'
      ).run(convId, req.auth!.userId);
      hub.broadcastToUser(req.auth!.userId, { type: 'conversation:deleted', conversationId: convId });
      res.json({ ok: true });
      return;
    }

    if (body?.clearMessages) {
      db.prepare(
        'UPDATE conversation_members SET cleared_before = ?, unread_count = 0 WHERE conversation_id = ? AND user_id = ?'
      ).run(Date.now(), convId, req.auth!.userId);
    }

    let sharedChanged = false;
    if (typeof body?.ephemeralSeconds === 'number') {
      const allowedDurations = new Set([0, 86400, 604800, 2592000]);
      const safeDur = allowedDurations.has(body.ephemeralSeconds) ? body.ephemeralSeconds : 0;
      db.prepare('UPDATE conversations SET ephemeral_seconds = ? WHERE id = ?').run(safeDur, convId);
      sharedChanged = true;
    }

    if (body?.pinnedMessageId !== undefined) {
      if (body.pinnedMessageId === null || body.pinnedMessageId === '') {
        db.prepare('UPDATE conversations SET pinned_message_id = NULL WHERE id = ?').run(convId);
        sharedChanged = true;
      } else if (typeof body.pinnedMessageId === 'string') {
        const msgCheck = db
          .prepare('SELECT id FROM messages WHERE id = ? AND conversation_id = ? AND deleted = 0')
          .get(body.pinnedMessageId, convId) as { id: string } | undefined;
        if (msgCheck) {
          db.prepare('UPDATE conversations SET pinned_message_id = ? WHERE id = ?').run(
            msgCheck.id,
            convId
          );
          sharedChanged = true;
        }
      }
    }

    const pinned = typeof body?.pinned === 'boolean' ? (body.pinned ? 1 : 0) : member.pinned;
    const muted = typeof body?.muted === 'boolean' ? (body.muted ? 1 : 0) : member.muted;
    const favorite =
      typeof body?.favorite === 'boolean' ? (body.favorite ? 1 : 0) : member.favorite;
    const archived =
      typeof body?.archived === 'boolean' ? (body.archived ? 1 : 0) : member.archived;
    const unreadCount =
      typeof body?.unreadCount === 'number'
        ? Math.max(0, Math.floor(body.unreadCount))
        : member.unread_count;

    db.prepare(
      `UPDATE conversation_members
       SET pinned = ?, muted = ?, favorite = ?, archived = ?, unread_count = ?
       WHERE conversation_id = ? AND user_id = ?`
    ).run(pinned, muted, favorite, archived, unreadCount, convId, req.auth!.userId);

    // Real read receipts: mark incoming unread messages as 'read' and notify human senders
    if (unreadCount === 0 && req.auth!.user.read_receipts !== 0) {
      const toMarkRead = db
        .prepare(
          `SELECT * FROM messages
           WHERE conversation_id = ? AND sender_id != ? AND status != 'read' AND deleted = 0`
        )
        .all(convId, req.auth!.userId) as unknown as DbMessageRow[];

      if (toMarkRead.length > 0) {
        db.prepare(
          `UPDATE messages
           SET status = 'read'
           WHERE conversation_id = ? AND sender_id != ? AND status != 'read' AND deleted = 0`
        ).run(convId, req.auth!.userId);

        const otherHumans = db
          .prepare(
            'SELECT cm.user_id FROM conversation_members cm JOIN users u ON u.id = cm.user_id WHERE cm.conversation_id = ? AND cm.user_id != ? AND u.is_system_directory = 0'
          )
          .all(convId, req.auth!.userId) as Array<{ user_id: string }>;

        for (const msgRow of toMarkRead) {
          const updatedRow = { ...msgRow, status: 'read' };
          const senderRow = db
            .prepare('SELECT display_name FROM users WHERE id = ?')
            .get(msgRow.sender_id) as { display_name: string } | undefined;
          const senderName = senderRow?.display_name ?? 'Utilisateur';

          for (const m of otherHumans) {
            hub.broadcastToUser(m.user_id, {
              type: 'message:update',
              conversationId: convId,
              message: serializeMessageRow(updatedRow, senderName, m.user_id),
            });
          }
        }
      }
    }

    const updatedConv = getConversationForUser(db, hub, convId, req.auth!.userId);
    if (updatedConv) {
      hub.broadcastToUser(req.auth!.userId, {
        type: 'conversation:sync',
        conversation: updatedConv,
      });
    }

    if (sharedChanged) {
      const otherHumans = db
        .prepare(
          'SELECT cm.user_id FROM conversation_members cm JOIN users u ON u.id = cm.user_id WHERE cm.conversation_id = ? AND cm.user_id != ? AND u.is_system_directory = 0'
        )
        .all(convId, req.auth!.userId) as Array<{ user_id: string }>;
      for (const m of otherHumans) {
        const peerConv = getConversationForUser(db, hub, convId, m.user_id);
        if (peerConv) {
          hub.broadcastToUser(m.user_id, { type: 'conversation:sync', conversation: peerConv });
        }
      }
    }

    res.json({ conversation: updatedConv });
  });

  router.post('/conversations/:id/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    const convId = req.params.id;
    const member = db
      .prepare(
        'SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ? AND deleted_for_user = 0'
      )
      .get(convId, req.auth!.userId);

    if (!member) {
      res.status(404).json({ error: 'Conversation introuvable.' });
      return;
    }

    const otherMembers = db
      .prepare(
        `SELECT u.* FROM conversation_members cm
         JOIN users u ON u.id = cm.user_id
         WHERE cm.conversation_id = ? AND cm.user_id != ?`
      )
      .all(convId, req.auth!.userId) as unknown as DbUserRow[];

    const convMeta = db
      .prepare('SELECT is_group, ephemeral_seconds FROM conversations WHERE id = ?')
      .get(convId) as { is_group: number; ephemeral_seconds: number };

    if (convMeta.is_group === 0 && otherMembers[0]) {
      const blockedRow = db
        .prepare(
          `SELECT 1 FROM contacts
           WHERE ((owner_id = ? AND contact_user_id = ?) OR (owner_id = ? AND contact_user_id = ?))
             AND blocked = 1`
        )
        .get(req.auth!.userId, otherMembers[0].id, otherMembers[0].id, req.auth!.userId);
      if (blockedRow) {
        res.status(403).json({ error: 'Impossible d’envoyer un message : contact bloqué.' });
        return;
      }
    }

    const body = req.body as {
      kind?: Message['kind'];
      text?: unknown;
      replyTo?: Message['replyTo'];
      attachment?: Message['attachment'];
      poll?: Message['poll'];
    } | undefined;

    const kind: Message['kind'] =
      body?.kind === 'image' ||
      body?.kind === 'voice' ||
      body?.kind === 'video' ||
      body?.kind === 'document' ||
      body?.kind === 'poll' ||
      body?.kind === 'sticker'
        ? body.kind
        : 'text';

    const text = typeof body?.text === 'string' ? body.text.trim().slice(0, 4000) : '';
    if (kind === 'text' && !text) {
      res.status(400).json({ error: 'Le message ne peut pas être vide.' });
      return;
    }

    const now = Date.now();
    const expiresAt =
      convMeta.ephemeral_seconds && convMeta.ephemeral_seconds > 0
        ? now + convMeta.ephemeral_seconds * 1000
        : null;
    const msgId = `msg_${crypto.randomUUID()}`;
    const hasDirectoryMembersOnly =
      otherMembers.length > 0 && otherMembers.every((m) => m.is_system_directory === 1);

    db.prepare(
      `INSERT INTO messages (
        id, conversation_id, sender_id, kind, text, timestamp, date_label, status,
        reply_to_json, attachment_json, poll_json, reactions_json, starred_by_json, deleted, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'Aujourd’hui', ?, ?, ?, ?, '[]', '[]', 0, ?)`
    ).run(
      msgId,
      convId,
      req.auth!.userId,
      kind,
      text,
      now,
      hasDirectoryMembersOnly ? 'read' : 'delivered',
      body?.replyTo ? JSON.stringify(body.replyTo) : null,
      body?.attachment ? JSON.stringify(body.attachment) : null,
      body?.poll ? JSON.stringify(body.poll) : null,
      expiresAt
    );

    db.prepare(
      'UPDATE conversation_members SET unread_count = 0 WHERE conversation_id = ? AND user_id = ?'
    ).run(convId, req.auth!.userId);

    for (const recipient of otherMembers) {
      if (recipient.is_system_directory === 0) {
        db.prepare(
          `UPDATE conversation_members
           SET unread_count = unread_count + 1, deleted_for_user = 0
           WHERE conversation_id = ? AND user_id = ?`
        ).run(convId, recipient.id);
      }
    }

    const dbMsgRow = db.prepare('SELECT * FROM messages WHERE id = ?').get(msgId) as unknown as DbMessageRow;
    const msgForSender = serializeMessageRow(dbMsgRow, req.auth!.user.display_name, req.auth!.userId);

    hub.broadcastToUser(req.auth!.userId, {
      type: 'message:new',
      conversationId: convId,
      message: msgForSender,
    });

    for (const recipient of otherMembers) {
      if (recipient.is_system_directory === 0) {
        const convForRecipient = getConversationForUser(db, hub, convId, recipient.id);
        if (convForRecipient) {
          hub.broadcastToUser(recipient.id, {
            type: 'conversation:sync',
            conversation: convForRecipient,
          });
          hub.broadcastToUser(recipient.id, {
            type: 'notification',
            title: req.auth!.user.display_name,
            body:
              text ||
              body?.attachment?.caption ||
              body?.attachment?.fileName ||
              body?.poll?.question ||
              (kind === 'sticker' ? `Sticker ${body?.attachment?.stickerEmoji ?? ''}` : 'Nouveau message'),
            conversationId: convId,
          });
        }
      }
    }

    if (hasDirectoryMembersOnly && kind !== 'poll') {
      const convSnapshot = getConversationForUser(db, hub, convId, req.auth!.userId);
      const replyAuthor = otherMembers[0];
      if (convSnapshot && replyAuthor) {
        const promptText =
          text ||
          body?.attachment?.caption ||
          body?.attachment?.fileName ||
          (kind === 'sticker' ? 'Sticker' : 'Message vocal');
        const logicalConvId = replyAuthor.id === 'elena' ? 'elena' : convSnapshot.id;
        const replyData = generateContextualReply(
          { ...convSnapshot, id: logicalConvId },
          promptText
        );
        const safeSenderId = replyAuthor.id;
        const safeSenderName = replyAuthor.display_name || replyData.senderName;

        const recipientUserId = req.auth!.userId;
        setTimeout(() => {
          try {
            hub.broadcastToUser(recipientUserId, {
              type: 'typing',
              conversationId: convId,
              userId: safeSenderId,
              isTyping: true,
            });
          } catch {
            // ignore timer errors
          }
        }, 450);

        setTimeout(() => {
          try {
            hub.broadcastToUser(recipientUserId, {
              type: 'typing',
              conversationId: convId,
              userId: safeSenderId,
              isTyping: false,
            });

            const replyId = `msg_${crypto.randomUUID()}`;
            const replyTs = Date.now();
            const replyExpires =
              convMeta.ephemeral_seconds && convMeta.ephemeral_seconds > 0
                ? replyTs + convMeta.ephemeral_seconds * 1000
                : null;
            db.prepare(
              `INSERT INTO messages (
                id, conversation_id, sender_id, kind, text, timestamp, date_label, status,
                reply_to_json, attachment_json, poll_json, reactions_json, starred_by_json, deleted, expires_at
              ) VALUES (?, ?, ?, 'text', ?, ?, 'Aujourd’hui', 'read', NULL, NULL, NULL, '[]', '[]', 0, ?)`
            ).run(replyId, convId, safeSenderId, replyData.text, replyTs, replyExpires);

            const savedReply = db.prepare('SELECT * FROM messages WHERE id = ?').get(replyId) as unknown as DbMessageRow;
            const serializedReply = serializeMessageRow(savedReply, safeSenderName, recipientUserId);
            hub.broadcastToUser(recipientUserId, {
              type: 'message:new',
              conversationId: convId,
              message: serializedReply,
            });
          } catch (err) {
            console.error('Directory auto-reply error:', err);
          }
        }, 1250);
      }
    }

    res.status(201).json({ message: msgForSender });
  });

  router.patch('/messages/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const msgId = req.params.id;
    const text =
      typeof (req.body as { text?: unknown } | undefined)?.text === 'string'
        ? (req.body as { text: string }).text.trim().slice(0, 4000)
        : '';
    if (!text) {
      res.status(400).json({ error: 'Le message modifié ne peut pas être vide.' });
      return;
    }

    const msg = db
      .prepare(
        `SELECT m.* FROM messages m
         JOIN conversation_members cm ON cm.conversation_id = m.conversation_id
         WHERE m.id = ? AND cm.user_id = ? AND m.sender_id = ? AND m.deleted = 0`
      )
      .get(msgId, req.auth!.userId, req.auth!.userId) as DbMessageRow | undefined;

    if (!msg) {
      res.status(403).json({ error: 'Vous ne pouvez modifier que vos propres messages.' });
      return;
    }

    const editedAt = Date.now();
    db.prepare('UPDATE messages SET text = ?, edited_at = ? WHERE id = ?').run(text, editedAt, msgId);

    const updatedMsg: DbMessageRow = { ...msg, text, edited_at: editedAt };
    const members = db
      .prepare(
        'SELECT cm.user_id FROM conversation_members cm JOIN users u ON u.id = cm.user_id WHERE cm.conversation_id = ? AND u.is_system_directory = 0'
      )
      .all(msg.conversation_id) as Array<{ user_id: string }>;

    for (const m of members) {
      hub.broadcastToUser(m.user_id, {
        type: 'message:update',
        conversationId: msg.conversation_id,
        message: serializeMessageRow(updatedMsg, req.auth!.user.display_name, m.user_id),
      });
    }

    res.json({
      message: serializeMessageRow(updatedMsg, req.auth!.user.display_name, req.auth!.userId),
    });
  });

  router.patch('/messages/:id/transcription', requireAuth, (req: AuthedRequest, res: Response) => {
    const msgId = req.params.id;
    const transcription =
      typeof (req.body as { transcription?: unknown } | undefined)?.transcription === 'string'
        ? (req.body as { transcription: string }).transcription.trim().slice(0, 2000)
        : '';

    const msg = db
      .prepare(
        `SELECT m.* FROM messages m
         JOIN conversation_members cm ON cm.conversation_id = m.conversation_id
         WHERE m.id = ? AND cm.user_id = ? AND cm.deleted_for_user = 0`
      )
      .get(msgId, req.auth!.userId) as DbMessageRow | undefined;

    if (!msg) {
      res.status(404).json({ error: 'Message introuvable.' });
      return;
    }

    const attachment = msg.attachment_json ? JSON.parse(msg.attachment_json) : {};
    const nextAttachment = { ...attachment, transcription };
    db.prepare('UPDATE messages SET attachment_json = ? WHERE id = ?').run(
      JSON.stringify(nextAttachment),
      msgId
    );

    const updatedRow = { ...msg, attachment_json: JSON.stringify(nextAttachment) };
    const senderRow = db.prepare('SELECT display_name FROM users WHERE id = ?').get(msg.sender_id) as
      | { display_name: string }
      | undefined;
    const serialized = serializeMessageRow(
      updatedRow,
      senderRow?.display_name ?? 'Utilisateur',
      req.auth!.userId
    );
    res.json({ message: serialized });
  });

  router.post('/messages/:id/forward', requireAuth, (req: AuthedRequest, res: Response) => {
    const msgId = req.params.id;
    const targetConversationId =
      typeof (req.body as { targetConversationId?: unknown } | undefined)?.targetConversationId === 'string'
        ? (req.body as { targetConversationId: string }).targetConversationId.trim()
        : '';

    if (!targetConversationId) {
      res.status(400).json({ error: 'Conversation cible requise.' });
      return;
    }

    const source = db
      .prepare(
        `SELECT m.*, u.display_name as sender_display_name
         FROM messages m
         JOIN conversation_members cm ON cm.conversation_id = m.conversation_id
         LEFT JOIN users u ON u.id = m.sender_id
         WHERE m.id = ? AND cm.user_id = ? AND m.deleted = 0`
      )
      .get(msgId, req.auth!.userId) as
      | (DbMessageRow & { sender_display_name: string | null })
      | undefined;

    if (!source) {
      res.status(404).json({ error: 'Message source introuvable.' });
      return;
    }

    const targetMember = db
      .prepare(
        'SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ? AND deleted_for_user = 0'
      )
      .get(targetConversationId, req.auth!.userId);
    if (!targetMember) {
      res.status(403).json({ error: 'Accès refusé à la conversation cible.' });
      return;
    }

    const convMeta = db
      .prepare('SELECT ephemeral_seconds FROM conversations WHERE id = ?')
      .get(targetConversationId) as { ephemeral_seconds: number };
    const now = Date.now();
    const newMsgId = `msg_${crypto.randomUUID()}`;
    const expiresAt =
      convMeta?.ephemeral_seconds && convMeta.ephemeral_seconds > 0
        ? now + convMeta.ephemeral_seconds * 1000
        : null;
    const forwardedFrom = source.sender_display_name || 'Message transféré';

    db.prepare(
      `INSERT INTO messages (
        id, conversation_id, sender_id, kind, text, timestamp, date_label, status,
        reply_to_json, attachment_json, poll_json, reactions_json, starred_by_json, deleted, forwarded_from, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'Aujourd’hui', 'delivered', NULL, ?, ?, '[]', '[]', 0, ?, ?)`
    ).run(
      newMsgId,
      targetConversationId,
      req.auth!.userId,
      source.kind,
      source.text,
      now,
      source.attachment_json,
      source.poll_json,
      forwardedFrom,
      expiresAt
    );

    const inserted = db.prepare('SELECT * FROM messages WHERE id = ?').get(newMsgId) as unknown as DbMessageRow;
    const serialized = serializeMessageRow(inserted, req.auth!.user.display_name, req.auth!.userId);
    hub.broadcastToUser(req.auth!.userId, {
      type: 'message:new',
      conversationId: targetConversationId,
      message: serialized,
    });

    const otherHumans = db
      .prepare(
        `SELECT cm.user_id FROM conversation_members cm
         JOIN users u ON u.id = cm.user_id
         WHERE cm.conversation_id = ? AND cm.user_id != ? AND u.is_system_directory = 0`
      )
      .all(targetConversationId, req.auth!.userId) as Array<{ user_id: string }>;

    for (const m of otherHumans) {
      db.prepare(
        'UPDATE conversation_members SET unread_count = unread_count + 1, deleted_for_user = 0 WHERE conversation_id = ? AND user_id = ?'
      ).run(targetConversationId, m.user_id);
      const convPeer = getConversationForUser(db, hub, targetConversationId, m.user_id);
      if (convPeer) {
        hub.broadcastToUser(m.user_id, { type: 'conversation:sync', conversation: convPeer });
      }
    }

    res.status(201).json({ message: serialized });
  });

  router.patch('/messages/:id/react', requireAuth, (req: AuthedRequest, res: Response) => {
    const msgId = req.params.id;
    const emoji =
      typeof (req.body as { emoji?: unknown } | undefined)?.emoji === 'string'
        ? (req.body as { emoji: string }).emoji.trim().slice(0, 12)
        : '';
    if (!emoji) {
      res.status(400).json({ error: 'Emoji requis.' });
      return;
    }

    const msg = db
      .prepare(
        `SELECT m.* FROM messages m
         JOIN conversation_members cm ON cm.conversation_id = m.conversation_id
         WHERE m.id = ? AND cm.user_id = ? AND cm.deleted_for_user = 0`
      )
      .get(msgId, req.auth!.userId) as DbMessageRow | undefined;

    if (!msg || msg.deleted === 1) {
      res.status(404).json({ error: 'Message introuvable.' });
      return;
    }

    const current = JSON.parse(msg.reactions_json || '[]') as Array<{
      emoji: string;
      userIds: string[];
    }>;
    const existingSame = current.find((r) => r.emoji === emoji);
    const already = existingSame?.userIds.includes(req.auth!.userId) ?? false;

    const cleaned = current
      .map((r) => ({ ...r, userIds: r.userIds.filter((uid) => uid !== req.auth!.userId) }))
      .filter((r) => r.userIds.length > 0);

    if (!already) {
      const idx = cleaned.findIndex((r) => r.emoji === emoji);
      if (idx >= 0) {
        cleaned[idx].userIds.push(req.auth!.userId);
      } else {
        cleaned.push({ emoji, userIds: [req.auth!.userId] });
      }
    }

    db.prepare('UPDATE messages SET reactions_json = ? WHERE id = ?').run(
      JSON.stringify(cleaned),
      msgId
    );

    const members = db
      .prepare(
        'SELECT cm.user_id FROM conversation_members cm JOIN users u ON u.id = cm.user_id WHERE cm.conversation_id = ? AND u.is_system_directory = 0'
      )
      .all(msg.conversation_id) as Array<{ user_id: string }>;

    const updatedMsg = { ...msg, reactions_json: JSON.stringify(cleaned) };
    const senderRow = db.prepare('SELECT display_name FROM users WHERE id = ?').get(msg.sender_id) as
      | { display_name: string }
      | undefined;

    for (const m of members) {
      hub.broadcastToUser(m.user_id, {
        type: 'message:update',
        conversationId: msg.conversation_id,
        message: serializeMessageRow(updatedMsg, senderRow?.display_name ?? 'Utilisateur', m.user_id),
      });
    }

    res.json({
      message: serializeMessageRow(
        updatedMsg,
        senderRow?.display_name ?? 'Utilisateur',
        req.auth!.userId
      ),
    });
  });

  router.patch('/messages/:id/star', requireAuth, (req: AuthedRequest, res: Response) => {
    const msgId = req.params.id;
    const msg = db
      .prepare(
        `SELECT m.* FROM messages m
         JOIN conversation_members cm ON cm.conversation_id = m.conversation_id
         WHERE m.id = ? AND cm.user_id = ? AND cm.deleted_for_user = 0`
      )
      .get(msgId, req.auth!.userId) as
      | {
          id: string;
          conversation_id: string;
          starred_by_json: string;
        }
      | undefined;

    if (!msg) {
      res.status(404).json({ error: 'Message introuvable.' });
      return;
    }

    const starredBy = JSON.parse(msg.starred_by_json || '[]') as string[];
    const has = starredBy.includes(req.auth!.userId);
    const next = has
      ? starredBy.filter((uid) => uid !== req.auth!.userId)
      : [...starredBy, req.auth!.userId];

    db.prepare('UPDATE messages SET starred_by_json = ? WHERE id = ?').run(
      JSON.stringify(next),
      msgId
    );

    res.json({ starred: !has });
  });

  router.delete('/messages/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const msgId = req.params.id;
    const mode = req.query.mode === 'self' ? 'self' : 'all';

    if (mode === 'self') {
      const msg = db
        .prepare(
          `SELECT m.id, m.conversation_id, m.hidden_for_json FROM messages m
           JOIN conversation_members cm ON cm.conversation_id = m.conversation_id
           WHERE m.id = ? AND cm.user_id = ?`
        )
        .get(msgId, req.auth!.userId) as
        | { id: string; conversation_id: string; hidden_for_json: string }
        | undefined;

      if (!msg) {
        res.status(404).json({ error: 'Message introuvable.' });
        return;
      }

      const currentHidden = JSON.parse(msg.hidden_for_json || '[]') as string[];
      if (!currentHidden.includes(req.auth!.userId)) {
        currentHidden.push(req.auth!.userId);
      }
      db.prepare('UPDATE messages SET hidden_for_json = ? WHERE id = ?').run(
        JSON.stringify(currentHidden),
        msgId
      );
      hub.broadcastToUser(req.auth!.userId, {
        type: 'message:hidden',
        conversationId: msg.conversation_id,
        messageId: msgId,
      });
      res.json({ ok: true, mode: 'self' });
      return;
    }

    const msg = db
      .prepare(
        `SELECT m.* FROM messages m
         JOIN conversation_members cm ON cm.conversation_id = m.conversation_id
         WHERE m.id = ? AND cm.user_id = ? AND m.sender_id = ?`
      )
      .get(msgId, req.auth!.userId, req.auth!.userId) as
      | { id: string; conversation_id: string }
      | undefined;

    if (!msg) {
      res.status(403).json({ error: 'Vous ne pouvez supprimer pour tous que vos propres messages.' });
      return;
    }

    db.prepare(
      "UPDATE messages SET deleted = 1, reactions_json = '[]', starred_by_json = '[]' WHERE id = ?"
    ).run(msgId);

    const members = db
      .prepare(
        'SELECT cm.user_id FROM conversation_members cm JOIN users u ON u.id = cm.user_id WHERE cm.conversation_id = ? AND u.is_system_directory = 0'
      )
      .all(msg.conversation_id) as Array<{ user_id: string }>;

    for (const m of members) {
      hub.broadcastToUser(m.user_id, {
        type: 'message:deleted',
        conversationId: msg.conversation_id,
        messageId: msgId,
      });
    }

    res.json({ ok: true, mode: 'all' });
  });

  router.post('/messages/:id/vote', requireAuth, (req: AuthedRequest, res: Response) => {
    const msgId = req.params.id;
    const optionId =
      typeof (req.body as { optionId?: unknown } | undefined)?.optionId === 'string'
        ? (req.body as { optionId: string }).optionId
        : '';

    const msg = db
      .prepare(
        `SELECT m.* FROM messages m
         JOIN conversation_members cm ON cm.conversation_id = m.conversation_id
         WHERE m.id = ? AND cm.user_id = ? AND cm.deleted_for_user = 0`
      )
      .get(msgId, req.auth!.userId) as DbMessageRow | undefined;

    if (!msg || !msg.poll_json) {
      res.status(404).json({ error: 'Sondage introuvable.' });
      return;
    }

    const poll = JSON.parse(msg.poll_json) as NonNullable<Message['poll']>;
    const updatedPoll = {
      ...poll,
      options: poll.options.map((opt) => {
        const voted = opt.voterIds.includes(req.auth!.userId);
        if (opt.id === optionId) {
          return {
            ...opt,
            voterIds: voted
              ? opt.voterIds.filter((id) => id !== req.auth!.userId)
              : [...opt.voterIds, req.auth!.userId],
          };
        }
        if (!poll.allowMultiple && voted) {
          return {
            ...opt,
            voterIds: opt.voterIds.filter((id) => id !== req.auth!.userId),
          };
        }
        return opt;
      }),
    };

    const nextPollJson = JSON.stringify(updatedPoll);
    db.prepare('UPDATE messages SET poll_json = ? WHERE id = ?').run(nextPollJson, msgId);

    const members = db
      .prepare(
        'SELECT cm.user_id FROM conversation_members cm JOIN users u ON u.id = cm.user_id WHERE cm.conversation_id = ? AND u.is_system_directory = 0'
      )
      .all(msg.conversation_id) as Array<{ user_id: string }>;

    const updatedMsg = { ...msg, poll_json: nextPollJson };
    const senderRow = db.prepare('SELECT display_name FROM users WHERE id = ?').get(msg.sender_id) as
      | { display_name: string }
      | undefined;

    for (const m of members) {
      hub.broadcastToUser(m.user_id, {
        type: 'message:update',
        conversationId: msg.conversation_id,
        message: serializeMessageRow(updatedMsg, senderRow?.display_name ?? 'Utilisateur', m.user_id),
      });
    }

    res.json({
      message: serializeMessageRow(
        updatedMsg,
        senderRow?.display_name ?? 'Utilisateur',
        req.auth!.userId
      ),
    });
  });

  /* ======================================================================== */
  /* STATUSES (24H EXPIRY + IMAGE + VIEWS + REPLY)                            */
  /* ======================================================================== */

  router.post('/statuses', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = req.body as {
      text?: unknown;
      backgroundColor?: unknown;
      imageUrl?: unknown;
    } | undefined;
    const text = typeof body?.text === 'string' ? body.text.trim().slice(0, 320) : '';
    const bg =
      typeof body?.backgroundColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.backgroundColor)
        ? body.backgroundColor
        : '#087F69';
    const imageUrl =
      typeof body?.imageUrl === 'string' &&
      (body.imageUrl.startsWith('/api/v1/media/') || body.imageUrl.startsWith('/src/assets/'))
        ? body.imageUrl.trim()
        : null;

    if (!text && !imageUrl) {
      res.status(400).json({ error: 'Le texte ou une image est requis pour le statut.' });
      return;
    }

    const id = `st_${crypto.randomUUID()}`;
    const now = Date.now();
    const expiresAt = now + 24 * 60 * 60 * 1000;
    db.prepare(
      'INSERT INTO statuses (id, author_id, text, background_color, image_url, timestamp, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, req.auth!.userId, text, bg, imageUrl, now, expiresAt);

    const status: StatusUpdate = {
      id,
      authorId: 'me',
      authorName: req.auth!.user.display_name,
      avatarUrl: req.auth!.user.avatar_url || undefined,
      initials: req.auth!.user.initials,
      accentColor: req.auth!.user.accent_color,
      text,
      backgroundColor: bg,
      imageUrl: imageUrl ?? undefined,
      timestamp: now,
      expiresAt,
      viewsCount: 0,
      viewed: true,
    };

    res.status(201).json({ status });
  });

  router.post('/statuses/:id/view', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare(
      'INSERT OR IGNORE INTO status_views (status_id, viewer_id, viewed_at) VALUES (?, ?, ?)'
    ).run(req.params.id, req.auth!.userId, Date.now());
    const countRow = db
      .prepare('SELECT COUNT(*) as cnt FROM status_views WHERE status_id = ?')
      .get(req.params.id) as { cnt: number };
    res.json({ ok: true, viewsCount: countRow.cnt });
  });

  router.post('/statuses/:id/reply', requireAuth, (req: AuthedRequest, res: Response) => {
    const statusRow = db
      .prepare('SELECT id, author_id, text FROM statuses WHERE id = ?')
      .get(req.params.id) as { id: string; author_id: string; text: string } | undefined;

    const replyText =
      typeof (req.body as { text?: unknown } | undefined)?.text === 'string'
        ? (req.body as { text: string }).text.trim().slice(0, 2000)
        : '';

    if (!statusRow || !replyText) {
      res.status(400).json({ error: 'Statut ou réponse invalide.' });
      return;
    }

    if (statusRow.author_id === req.auth!.userId) {
      res.status(400).json({ error: 'Vous ne pouvez pas répondre à votre propre statut.' });
      return;
    }

    const author = db.prepare('SELECT * FROM users WHERE id = ?').get(statusRow.author_id) as
      | DbUserRow
      | undefined;
    if (!author) {
      res.status(404).json({ error: 'Auteur introuvable.' });
      return;
    }

    const directKey =
      author.is_system_directory === 1
        ? `starter:${req.auth!.userId}:${author.id}`
        : `dm:${[req.auth!.userId, author.id].sort().join(':')}`;

    const existingConv = db
      .prepare('SELECT id FROM conversations WHERE direct_key = ?')
      .get(directKey) as { id: string } | undefined;

    const now = Date.now();
    let convId = existingConv?.id ?? '';
    if (!convId) {
      convId = `dm_${crypto.randomUUID()}`;
      db.prepare(
        `INSERT INTO conversations (id, is_group, direct_key, name, about, accent_color, created_by, created_at)
         VALUES (?, 0, ?, ?, ?, ?, ?, ?)`
      ).run(convId, directKey, author.display_name, author.bio, author.accent_color, req.auth!.userId, now);
      db.prepare(
        `INSERT INTO conversation_members (conversation_id, user_id, role, unread_count, pinned, muted, favorite, archived)
         VALUES (?, ?, 'member', 0, 0, 0, 0, 0)`
      ).run(convId, req.auth!.userId);
      db.prepare(
        `INSERT INTO conversation_members (conversation_id, user_id, role, unread_count, pinned, muted, favorite, archived)
         VALUES (?, ?, 'member', 0, 0, 0, 0, 0)`
      ).run(convId, author.id);
    }

    const msgId = `msg_${crypto.randomUUID()}`;
    const replyQuote = {
      messageId: statusRow.id,
      senderName: `Statut · ${author.display_name}`,
      previewText: statusRow.text || 'Photo de statut',
    };
    db.prepare(
      `INSERT INTO messages (
        id, conversation_id, sender_id, kind, text, timestamp, date_label, status,
        reply_to_json, attachment_json, poll_json, reactions_json, starred_by_json, deleted
      ) VALUES (?, ?, ?, 'text', ?, ?, 'Aujourd’hui', 'delivered', ?, NULL, NULL, '[]', '[]', 0)`
    ).run(msgId, convId, req.auth!.userId, replyText, now, JSON.stringify(replyQuote));

    const conv = getConversationForUser(db, hub, convId, req.auth!.userId)!;
    hub.broadcastToUser(req.auth!.userId, { type: 'conversation:sync', conversation: conv });
    if (author.is_system_directory === 0) {
      db.prepare(
        'UPDATE conversation_members SET unread_count = unread_count + 1, deleted_for_user = 0 WHERE conversation_id = ? AND user_id = ?'
      ).run(convId, author.id);
      const authorConv = getConversationForUser(db, hub, convId, author.id);
      if (authorConv) {
        hub.broadcastToUser(author.id, { type: 'conversation:sync', conversation: authorConv });
      }
    }

    res.status(201).json({ conversation: conv });
  });

  /* ======================================================================== */
  /* CALLS & WEBRTC CALL SIGNALING PERSISTENCE                                */
  /* ======================================================================== */

  router.get('/calls', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ calls: getCallsForUser(db, req.auth!.userId) });
  });

  router.post('/calls', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = req.body as { conversationId?: unknown; callType?: unknown } | undefined;
    const conversationId = typeof body?.conversationId === 'string' ? body.conversationId.trim() : '';
    const callType: 'audio' | 'video' = body?.callType === 'video' ? 'video' : 'audio';

    if (!conversationId) {
      res.status(400).json({ error: 'Conversation requise.' });
      return;
    }

    const memberCheck = db
      .prepare('SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?')
      .get(conversationId, req.auth!.userId);
    if (!memberCheck) {
      res.status(403).json({ error: 'Accès refusé à cette conversation.' });
      return;
    }

    const peer = db
      .prepare(
        `SELECT u.* FROM conversation_members cm
         JOIN users u ON u.id = cm.user_id
         WHERE cm.conversation_id = ? AND cm.user_id != ?
         LIMIT 1`
      )
      .get(conversationId, req.auth!.userId) as DbUserRow | undefined;

    if (!peer) {
      res.status(400).json({ error: 'Aucun destinataire disponible pour cet appel.' });
      return;
    }

    const now = Date.now();
    const callId = `call_${crypto.randomUUID()}`;
    db.prepare(
      `INSERT INTO calls (id, conversation_id, caller_id, callee_id, call_type, status, started_at)
       VALUES (?, ?, ?, ?, ?, 'ringing', ?)`
    ).run(callId, conversationId, req.auth!.userId, peer.id, callType, now);

    const callerCallRecord: CallRecord = {
      id: callId,
      conversationId,
      peerUserId: peer.id,
      peerName: peer.display_name,
      peerAvatarUrl: peer.avatar_url || undefined,
      peerInitials: peer.initials,
      peerAccentColor: peer.accent_color,
      callType,
      direction: 'outgoing',
      status: 'ringing',
      startedAt: now,
      durationSec: 0,
    };

    if (peer.is_system_directory === 0) {
      const incomingCallRecord: CallRecord = {
        id: callId,
        conversationId,
        peerUserId: req.auth!.userId,
        peerName: req.auth!.user.display_name,
        peerAvatarUrl: req.auth!.user.avatar_url || undefined,
        peerInitials: req.auth!.user.initials,
        peerAccentColor: req.auth!.user.accent_color,
        callType,
        direction: 'incoming',
        status: 'ringing',
        startedAt: now,
        durationSec: 0,
      };
      hub.broadcastToUser(peer.id, { type: 'call:incoming', call: incomingCallRecord });
    }

    res.status(201).json({ call: callerCallRecord });
  });

  router.patch('/calls/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const callId = req.params.id;
    const action = (req.body as { action?: unknown } | undefined)?.action;

    const callRow = db
      .prepare('SELECT * FROM calls WHERE id = ? AND (caller_id = ? OR callee_id = ?)')
      .get(callId, req.auth!.userId, req.auth!.userId) as
      | {
          id: string;
          conversation_id: string;
          caller_id: string;
          callee_id: string;
          call_type: 'audio' | 'video';
          status: CallRecord['status'];
          started_at: number;
          answered_at: number | null;
          ended_at: number | null;
          duration_sec: number;
        }
      | undefined;

    if (!callRow) {
      res.status(404).json({ error: 'Appel introuvable.' });
      return;
    }

    const now = Date.now();
    let nextStatus: CallRecord['status'] = callRow.status;
    let answeredAt = callRow.answered_at;
    let endedAt = callRow.ended_at;
    let durationSec = callRow.duration_sec;

    if (action === 'accept') {
      nextStatus = 'active';
      answeredAt = answeredAt ?? now;
    } else if (action === 'reject') {
      nextStatus = 'rejected';
      endedAt = now;
      durationSec = 0;
    } else if (action === 'end') {
      endedAt = now;
      if (answeredAt) {
        nextStatus = 'completed';
        durationSec = Math.max(1, Math.round((now - answeredAt) / 1000));
      } else {
        nextStatus = 'missed';
        durationSec = 0;
      }
    } else {
      res.status(400).json({ error: 'Action d’appel invalide.' });
      return;
    }

    db.prepare(
      'UPDATE calls SET status = ?, answered_at = ?, ended_at = ?, duration_sec = ? WHERE id = ?'
    ).run(nextStatus, answeredAt, endedAt, durationSec, callId);

    const peerId = callRow.caller_id === req.auth!.userId ? callRow.callee_id : callRow.caller_id;
    hub.broadcastToUser(peerId, {
      type: 'call:state',
      callId,
      status: nextStatus,
      durationSec,
    });

    const list = getCallsForUser(db, req.auth!.userId);
    const updatedCall = list.find((c) => c.id === callId) ?? null;
    res.json({ call: updatedCall });
  });

  /* ======================================================================== */
  /* AUTHENTICATED MEDIA UPLOAD & SERVING                                     */
  /* ======================================================================== */

  const ALLOWED_MEDIA_MIME = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'video/mp4',
    'video/webm',
    'audio/webm',
    'audio/ogg',
    'audio/mp4',
    'audio/mpeg',
    'audio/wav',
    'application/pdf',
    'text/plain',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ]);

  router.post(
    '/media',
    express.json({ limit: '10mb' }),
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const body = req.body as {
        dataUrl?: unknown;
        fileName?: unknown;
        mimeType?: unknown;
      } | undefined;

      const dataUrl = typeof body?.dataUrl === 'string' ? body.dataUrl.trim() : '';
      const rawName = typeof body?.fileName === 'string' ? body.fileName.trim() : 'fichier';
      const safeName = rawName.replace(/[^\w.\-() ]+/g, '_').slice(0, 120) || 'fichier';

      const match = /^data:([a-zA-Z0-9/+.-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
      if (!match) {
        res.status(400).json({ error: 'Format de fichier invalide.' });
        return;
      }

      const mimeType = match[1].toLowerCase();
      const base64Data = match[2];
      if (!ALLOWED_MEDIA_MIME.has(mimeType)) {
        res.status(400).json({
          error: 'Type de fichier non pris en charge (Images, Audio, Vidéo MP4/WebM, PDF, Word, Excel).',
        });
        return;
      }

      const buffer = Buffer.from(base64Data, 'base64');
      if (buffer.byteLength === 0 || buffer.byteLength > 8 * 1024 * 1024) {
        res.status(400).json({ error: 'La taille du fichier doit être inférieure à 8 Mo.' });
        return;
      }

      const id = `med_${crypto.randomUUID()}`;
      db.prepare(
        `INSERT INTO media_files (id, uploader_id, mime_type, file_name, file_size, data_base64, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(id, req.auth!.userId, mimeType, safeName, buffer.byteLength, base64Data, Date.now());

      res.status(201).json({
        id,
        url: `/api/v1/media/${id}`,
        mimeType,
        fileName: safeName,
        fileSize: buffer.byteLength,
      });
    }
  );

  router.get('/media/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const file = db
      .prepare('SELECT mime_type, file_name, data_base64 FROM media_files WHERE id = ?')
      .get(req.params.id) as
      | { mime_type: string; file_name: string; data_base64: string }
      | undefined;

    if (!file) {
      res.status(404).json({ error: 'Média introuvable.' });
      return;
    }

    const buf = Buffer.from(file.data_base64, 'base64');
    res.setHeader('Content-Type', file.mime_type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.send(buf);
  });

  /* ======================================================================== */
  /* INDEPENDENT ADMIN CONSOLE (ROLE-GATED, ZERO PRIVATE MESSAGE EXPOSURE)    */
  /* ======================================================================== */

  router.get('/admin/overview', requireAuth, requireAdmin, (_req: AuthedRequest, res: Response) => {
    const totalUsers = (
      db.prepare("SELECT COUNT(*) as c FROM users WHERE is_system_directory = 0").get() as { c: number }
    ).c;
    const activeUsers = (
      db
        .prepare("SELECT COUNT(*) as c FROM users WHERE is_system_directory = 0 AND account_status = 'active'")
        .get() as { c: number }
    ).c;
    const suspendedUsers = totalUsers - activeUsers;
    const activeSessions = (
      db.prepare('SELECT COUNT(*) as c FROM sessions WHERE revoked_at IS NULL').get() as { c: number }
    ).c;
    const totalMessages = (db.prepare('SELECT COUNT(*) as c FROM messages').get() as { c: number }).c;
    const totalCalls = (db.prepare('SELECT COUNT(*) as c FROM calls').get() as { c: number }).c;
    const openReports = (
      db.prepare("SELECT COUNT(*) as c FROM reports WHERE status = 'open'").get() as { c: number }
    ).c;

    const userRows = db
      .prepare(
        `SELECT id, display_name, username, phone_e164, email, role, account_status, is_business, created_at, last_seen
         FROM users
         WHERE is_system_directory = 0
         ORDER BY created_at DESC
         LIMIT 100`
      )
      .all() as Array<{
      id: string;
      display_name: string;
      username: string | null;
      phone_e164: string;
      email: string;
      role: 'user' | 'admin';
      account_status: 'active' | 'suspended';
      is_business: number;
      created_at: number;
      last_seen: string;
    }>;

    const users: AdminUserSummary[] = userRows.map((u) => ({
      id: u.id,
      displayName: u.display_name || 'Compte en cours',
      username: u.username ?? undefined,
      phone: safeFormatUserPhone(u.phone_e164) || 'Compte e-mail',
      email: u.email || undefined,
      role: u.role === 'admin' ? 'admin' : 'user',
      accountStatus: u.account_status === 'suspended' ? 'suspended' : 'active',
      isBusiness: u.is_business === 1,
      createdAt: u.created_at,
      lastSeen: u.last_seen,
    }));

    const reportRows = db
      .prepare(
        `SELECT r.*, rep.display_name as reporter_name, tgt.display_name as target_name,
                tgt.username as target_username, tgt.account_status as target_status
         FROM reports r
         JOIN users rep ON rep.id = r.reporter_id
         JOIN users tgt ON tgt.id = r.target_user_id
         ORDER BY r.created_at DESC
         LIMIT 60`
      )
      .all() as Array<{
      id: string;
      reporter_id: string;
      reporter_name: string;
      target_user_id: string;
      target_name: string;
      target_username: string | null;
      target_status: 'active' | 'suspended';
      reason: string;
      status: 'open' | 'resolved' | 'dismissed';
      created_at: number;
    }>;

    const reports: AdminReportItem[] = reportRows.map((r) => ({
      id: r.id,
      reporterId: r.reporter_id,
      reporterName: r.reporter_name || 'Utilisateur',
      targetUserId: r.target_user_id,
      targetName: r.target_name || 'Utilisateur',
      targetUsername: r.target_username ?? undefined,
      targetStatus: r.target_status === 'suspended' ? 'suspended' : 'active',
      reason: r.reason,
      status: r.status,
      createdAt: r.created_at,
    }));

    const auditRows = db
      .prepare(
        `SELECT a.*, COALESCE(u.display_name, a.actor_id) as actor_name
         FROM audit_logs a
         LEFT JOIN users u ON u.id = a.actor_id
         ORDER BY a.created_at DESC
         LIMIT 50`
      )
      .all() as Array<{
      id: string;
      actor_id: string;
      actor_name: string;
      action: string;
      target_id: string | null;
      details: string;
      created_at: number;
    }>;

    const auditLogs: AdminAuditLog[] = auditRows.map((a) => ({
      id: a.id,
      actorId: a.actor_id,
      actorName: a.actor_name,
      action: a.action,
      targetId: a.target_id ?? undefined,
      details: a.details,
      createdAt: a.created_at,
    }));

    res.json({
      stats: {
        totalUsers,
        activeUsers,
        suspendedUsers,
        activeSessions,
        totalMessages,
        totalCalls,
        openReports,
      },
      users,
      reports,
      auditLogs,
    });
  });

  router.patch('/admin/users/:id/status', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const targetId = req.params.id;
    const status = (req.body as { status?: unknown } | undefined)?.status;
    if (status !== 'active' && status !== 'suspended') {
      res.status(400).json({ error: 'Statut invalide.' });
      return;
    }
    if (targetId === req.auth!.userId) {
      res.status(400).json({ error: 'Vous ne pouvez pas suspendre votre propre compte administrateur.' });
      return;
    }

    const target = db.prepare('SELECT id, display_name FROM users WHERE id = ?').get(targetId) as
      | { id: string; display_name: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'Utilisateur introuvable.' });
      return;
    }

    db.prepare('UPDATE users SET account_status = ?, updated_at = ? WHERE id = ?').run(
      status,
      Date.now(),
      targetId
    );

    if (status === 'suspended') {
      const sessions = db
        .prepare('SELECT id FROM sessions WHERE user_id = ? AND revoked_at IS NULL')
        .all(targetId) as Array<{ id: string }>;
      db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(
        Date.now(),
        targetId
      );
      for (const s of sessions) hub.revokeSession(s.id);
    }

    writeAuditLog(
      db,
      req.auth!.userId,
      status === 'suspended' ? 'user_suspended' : 'user_reactivated',
      targetId,
      `${target.display_name} (${status})`
    );

    res.json({ ok: true, status });
  });

  router.patch('/admin/reports/:id', requireAuth, requireAdmin, (req: AuthedRequest, res: Response) => {
    const reportId = req.params.id;
    const body = req.body as { status?: unknown; suspendTarget?: unknown } | undefined;
    const status = body?.status;
    if (status !== 'resolved' && status !== 'dismissed') {
      res.status(400).json({ error: 'Décision invalide.' });
      return;
    }

    const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(reportId) as
      | { id: string; target_user_id: string }
      | undefined;
    if (!report) {
      res.status(404).json({ error: 'Signalement introuvable.' });
      return;
    }

    const now = Date.now();
    db.prepare('UPDATE reports SET status = ?, resolved_at = ?, resolved_by = ? WHERE id = ?').run(
      status,
      now,
      req.auth!.userId,
      reportId
    );

    if (body?.suspendTarget && report.target_user_id !== req.auth!.userId) {
      db.prepare("UPDATE users SET account_status = 'suspended', updated_at = ? WHERE id = ?").run(
        now,
        report.target_user_id
      );
      const sessions = db
        .prepare('SELECT id FROM sessions WHERE user_id = ? AND revoked_at IS NULL')
        .all(report.target_user_id) as Array<{ id: string }>;
      db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(
        now,
        report.target_user_id
      );
      for (const s of sessions) hub.revokeSession(s.id);
    }

    writeAuditLog(
      db,
      req.auth!.userId,
      `report_${status}`,
      report.target_user_id,
      body?.suspendTarget ? 'Signalement clôturé avec suspension' : 'Signalement traité'
    );

    res.json({ ok: true });
  });

  return router;
}
