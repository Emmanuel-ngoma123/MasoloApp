export type MessageStatus = 'pending' | 'sent' | 'delivered' | 'read';
export type MessageKind = 'text' | 'image' | 'voice' | 'video' | 'document' | 'poll' | 'sticker';
export type ChatFilter = 'all' | 'unread' | 'favorites' | 'groups';
export type RailSection =
  | 'chats'
  | 'status'
  | 'calls'
  | 'contacts'
  | 'channels'
  | 'starred'
  | 'archived'
  | 'assistant'
  | 'settings'
  | 'admin';
export type ThemeMode = 'light' | 'dark';
export type WallpaperId = 'classic' | 'sage' | 'slate' | 'minimal';
export type TargetLanguage = 'fr' | 'en' | 'es' | 'de' | 'it' | 'pt' | 'ar' | 'ja';

export const LANGUAGE_LABELS: Record<TargetLanguage, string> = {
  fr: 'Français',
  en: 'Anglais',
  es: 'Espagnol',
  de: 'Allemand',
  it: 'Italien',
  pt: 'Portugais',
  ar: 'Arabe',
  ja: 'Japonais',
};

export interface BusinessProduct {
  id: string;
  title: string;
  price: string;
  description: string;
  imageUrl?: string;
}

export interface MessageTranslation {
  targetLanguage: TargetLanguage;
  detectedLanguage: string;
  translatedText: string;
  showingOriginal?: boolean;
}

export interface Reaction {
  emoji: string;
  userIds: string[];
}

export interface PollOption {
  id: string;
  label: string;
  voterIds: string[];
}

export interface PollData {
  question: string;
  allowMultiple: boolean;
  options: PollOption[];
}

export interface AttachmentData {
  url?: string;
  fileName?: string;
  fileSize?: string;
  mimeType?: string;
  caption?: string;
  durationSec?: number;
  waveform?: number[];
  transcription?: string;
  stickerEmoji?: string;
}

export interface ReplyQuote {
  messageId: string;
  senderName: string;
  previewText: string;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  kind: MessageKind;
  text: string;
  timestamp: number;
  dateLabel?: string;
  status: MessageStatus;
  reactions: Reaction[];
  starred?: boolean;
  replyTo?: ReplyQuote;
  attachment?: AttachmentData;
  poll?: PollData;
  deleted?: boolean;
  editedAt?: number;
  forwardedFrom?: string;
  expiresAt?: number;
  mentions?: string[];
  translation?: MessageTranslation;
  pendingOfflineId?: string;
}

export type PrivacyLevel = 'everyone' | 'contacts' | 'nobody';

export interface ConnectedSession {
  id: string;
  deviceName: string;
  deviceLabel?: string;
  deviceType: 'web' | 'mobile' | 'desktop';
  osName?: string;
  browserName?: string;
  ipAddress: string;
  createdAt: number;
  lastActiveAt: number;
  expiresAt?: number;
  isPrimary?: boolean;
  isCurrent: boolean;
}

export interface SecurityEventItem {
  id: string;
  eventType: string;
  summary: string;
  deviceName: string;
  ipAddress: string;
  createdAt: number;
}

export interface DeviceLinkRequestPreview {
  linkId: string;
  deviceName: string;
  deviceType: 'web' | 'mobile' | 'desktop';
  osName: string;
  browserName: string;
  ipAddress: string;
  createdAt: number;
  expiresAt: number;
}

export interface Participant {
  id: string;
  name: string;
  username?: string;
  avatarUrl?: string;
  initials: string;
  accentColor: string;
  phone: string;
  about: string;
  role?: string;
  isOnline?: boolean;
  lastSeen?: string;
  isContact?: boolean;
  blocked?: boolean;
  reported?: boolean;
  isBusiness?: boolean;
  businessCategory?: string;
  businessHours?: string;
  businessGreeting?: string;
  businessCatalog?: BusinessProduct[];
  qrToken?: string;
}

export interface Conversation {
  id: string;
  isGroup: boolean;
  name: string;
  avatarUrl?: string;
  initials: string;
  accentColor: string;
  phone?: string;
  username?: string;
  otherUserId?: string;
  blocked?: boolean;
  about: string;
  isOnline?: boolean;
  lastSeen?: string;
  participants: Participant[];
  messages: Message[];
  unreadCount: number;
  pinned: boolean;
  muted: boolean;
  favorite: boolean;
  archived: boolean;
  draft?: string;
  ephemeralSeconds?: number;
  pinnedMessageId?: string | null;
}

export interface StatusUpdate {
  id: string;
  authorId: string;
  authorName: string;
  avatarUrl?: string;
  initials: string;
  accentColor: string;
  text: string;
  backgroundColor: string;
  imageUrl?: string;
  timestamp: number;
  expiresAt?: number;
  viewsCount?: number;
  viewed: boolean;
}

export interface ChannelPost {
  id: string;
  text: string;
  timestamp: number;
  reactionsCount: number;
  reacted?: boolean;
}

export interface ChannelItem {
  id: string;
  name: string;
  description: string;
  followersLabel: string;
  initials: string;
  accentColor: string;
  verified: boolean;
  following: boolean;
  isCommunity?: boolean;
  posts: ChannelPost[];
}

export interface CallRecord {
  id: string;
  conversationId: string;
  peerUserId: string;
  peerName: string;
  peerAvatarUrl?: string;
  peerInitials: string;
  peerAccentColor: string;
  callType: 'audio' | 'video';
  direction: 'outgoing' | 'incoming';
  status: 'ringing' | 'active' | 'completed' | 'missed' | 'rejected';
  startedAt: number;
  answeredAt?: number;
  endedAt?: number;
  durationSec: number;
}

export interface AdminUserSummary {
  id: string;
  displayName: string;
  username?: string;
  phone: string;
  email?: string;
  role: 'user' | 'admin';
  accountStatus: 'active' | 'suspended';
  isBusiness: boolean;
  createdAt: number;
  lastSeen: string;
}

export interface AdminReportItem {
  id: string;
  reporterId: string;
  reporterName: string;
  targetUserId: string;
  targetName: string;
  targetUsername?: string;
  targetStatus: 'active' | 'suspended';
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: number;
}

export interface AdminAuditLog {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  targetId?: string;
  details: string;
  createdAt: number;
}

export interface UserProfile {
  id: string;
  name: string;
  firstName?: string;
  lastName?: string;
  username?: string;
  phone: string;
  countryCode?: string;
  about: string;
  email?: string;
  emailVerified?: boolean;
  birthDate?: string;
  avatarUrl: string;
  initials: string;
  accentColor?: string;
  privacyPhone?: PrivacyLevel;
  privacyProfile?: PrivacyLevel;
  privacyOnline?: PrivacyLevel;
  readReceipts?: boolean;
  onboardingCompleted?: boolean;
  contactsPermissionGranted?: boolean;
  role?: 'user' | 'admin';
  accountStatus?: 'active' | 'suspended';
  hasPassword?: boolean;
  twoFactorEnabled?: boolean;
  isBusiness?: boolean;
  businessCategory?: string;
  businessHours?: string;
  businessGreeting?: string;
  businessCatalog?: BusinessProduct[];
  qrToken?: string;
  maxLinkedDevices?: number;
  e2eeFingerprint?: string;
  biometricEnabled?: boolean;
  createdAt?: number;
}

export interface AppSettings {
  theme: ThemeMode;
  wallpaper: WallpaperId;
  soundEnabled: boolean;
  enterToSend: boolean;
  translationTargetLang: TargetLanguage;
  autoTranslateIncoming: boolean;
  dataSaver?: boolean;
  autoDownloadMedia?: boolean;
}

export interface StarredMessageEntry {
  conversationId: string;
  conversationName: string;
  conversationInitials: string;
  conversationAvatarUrl?: string;
  conversationAccentColor: string;
  message: Message;
}

export interface SharedMediaEntry {
  messageId: string;
  kind: 'image' | 'video' | 'document';
  url?: string;
  fileName?: string;
  fileSize?: string;
  caption?: string;
  senderName: string;
  timestamp: number;
}

export function getLastMessage(conversation: Conversation): Message | undefined {
  if (conversation.messages.length === 0) return undefined;
  return conversation.messages[conversation.messages.length - 1];
}

export function getMessagePreviewText(message?: Message): string {
  if (!message) return 'Aucun message pour le moment';
  if (message.deleted) return 'Ce message a été supprimé';
  switch (message.kind) {
    case 'image':
      return message.attachment?.caption
        ? `Photo · ${message.attachment.caption}`
        : 'Photo';
    case 'video':
      return message.attachment?.caption
        ? `Vidéo · ${message.attachment.caption}`
        : 'Vidéo';
    case 'voice':
      return `Message vocal (${formatDuration(message.attachment?.durationSec ?? 12)})`;
    case 'document':
      return `Document · ${message.attachment?.fileName ?? 'Fichier'}`;
    case 'poll':
      return `Sondage · ${message.poll?.question ?? 'Question'}`;
    case 'sticker':
      return `Sticker ${message.attachment?.stickerEmoji ?? '✨'}`;
    default:
      return message.text;
  }
}

export function filterConversations(
  conversations: Conversation[],
  options: {
    query: string;
    filter: ChatFilter;
    showArchived: boolean;
  }
): Conversation[] {
  const normalizedQuery = options.query.trim().toLowerCase();

  const filtered = conversations.filter((conv) => {
    if (options.showArchived) {
      if (!conv.archived) return false;
    } else if (conv.archived) {
      return false;
    }

    if (!options.showArchived) {
      if (options.filter === 'unread' && conv.unreadCount === 0) return false;
      if (options.filter === 'favorites' && !conv.favorite) return false;
      if (options.filter === 'groups' && !conv.isGroup) return false;
    }

    if (!normalizedQuery) return true;

    const inName = conv.name.toLowerCase().includes(normalizedQuery);
    const inPhone = (conv.phone ?? '').toLowerCase().includes(normalizedQuery);
    const inUsername = (conv.username ?? '').toLowerCase().includes(normalizedQuery.replace(/^@+/, ''));
    const inMessages = conv.messages.some(
      (msg) =>
        !msg.deleted &&
        (msg.text.toLowerCase().includes(normalizedQuery) ||
          (msg.attachment?.fileName ?? '').toLowerCase().includes(normalizedQuery) ||
          (msg.poll?.question ?? '').toLowerCase().includes(normalizedQuery))
    );
    return inName || inPhone || inUsername || inMessages;
  });

  return [...filtered].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    const aTime = getLastMessage(a)?.timestamp ?? 0;
    const bTime = getLastMessage(b)?.timestamp ?? 0;
    return bTime - aTime;
  });
}

export function searchMessagesInConversation(
  messages: Message[],
  query: string
): Message[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return messages
    .filter((msg) => {
      if (msg.deleted) return false;
      return (
        msg.text.toLowerCase().includes(q) ||
        (msg.attachment?.caption ?? '').toLowerCase().includes(q) ||
        (msg.attachment?.fileName ?? '').toLowerCase().includes(q) ||
        (msg.poll?.question ?? '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => b.timestamp - a.timestamp);
}

export function toggleMessageReaction(
  messages: Message[],
  messageId: string,
  emoji: string,
  userId: string
): Message[] {
  return messages.map((msg) => {
    if (msg.id !== messageId || msg.deleted) return msg;

    const existingSameEmoji = msg.reactions.find((r) => r.emoji === emoji);
    const alreadyReactedWithSame = existingSameEmoji?.userIds.includes(userId) ?? false;

    const cleanedReactions = msg.reactions
      .map((r) => ({
        ...r,
        userIds: r.userIds.filter((id) => id !== userId),
      }))
      .filter((r) => r.userIds.length > 0);

    if (alreadyReactedWithSame) {
      return { ...msg, reactions: cleanedReactions };
    }

    const targetIndex = cleanedReactions.findIndex((r) => r.emoji === emoji);
    if (targetIndex >= 0) {
      cleanedReactions[targetIndex] = {
        ...cleanedReactions[targetIndex],
        userIds: [...cleanedReactions[targetIndex].userIds, userId],
      };
    } else {
      cleanedReactions.push({ emoji, userIds: [userId] });
    }

    return { ...msg, reactions: cleanedReactions };
  });
}

export function editMessageInList(
  messages: Message[],
  messageId: string,
  nextText: string,
  editedAt: number = Date.now()
): Message[] {
  const cleaned = nextText.trim();
  if (!cleaned) return messages;
  return messages.map((msg) =>
    msg.id === messageId && !msg.deleted
      ? {
          ...msg,
          text: cleaned,
          editedAt,
          mentions: extractMentions(cleaned),
        }
      : msg
  );
}

export function isMessageExpired(message: Message, nowMs: number = Date.now()): boolean {
  return typeof message.expiresAt === 'number' && message.expiresAt > 0 && message.expiresAt <= nowMs;
}

export function filterActiveMessages(messages: Message[], nowMs: number = Date.now()): Message[] {
  return messages.filter((m) => !isMessageExpired(m, nowMs));
}

export function extractMentions(text: string): string[] {
  const matches = text.match(/@([a-z0-9_]{3,24})/gi);
  if (!matches) return [];
  return Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase())));
}

export function buildUserQrPayload(identifier: string, qrToken?: string): string {
  const cleanId = identifier.trim().replace(/^@+/, '');
  return qrToken ? `masolo://contact/${cleanId}?k=${qrToken}` : `masolo://contact/${cleanId}`;
}

export function buildWebInviteUrl(
  origin: string,
  identifier?: string,
  qrToken?: string
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  if (!identifier || !identifier.trim()) {
    return `${cleanOrigin}/`;
  }
  const clean = identifier.trim();
  const handle = clean.startsWith('usr_')
    ? clean
    : clean.startsWith('@')
      ? clean
      : `@${clean}`;
  const params = new URLSearchParams();
  params.set('invite', handle);
  if (qrToken && qrToken.trim()) {
    params.set('k', qrToken.trim());
  }
  return `${cleanOrigin}/?${params.toString()}`;
}

export function parseUserQrPayload(raw: string): { usernameOrId: string; qrToken?: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) {
    return null;
  }

  if (trimmed.startsWith('masolo://contact/')) {
    const rest = trimmed.slice('masolo://contact/'.length);
    const [pathPart, queryPart] = rest.split('?');
    const usernameOrId = (pathPart ?? '').trim().replace(/^@+/, '');
    if (!usernameOrId) return null;
    const params = new URLSearchParams(queryPart ?? '');
    const qrToken = params.get('k')?.trim() || undefined;
    return { usernameOrId, qrToken };
  }

  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/?') || trimmed.startsWith('?')) {
    try {
      const normalizedUrl = trimmed.startsWith('?')
        ? `https://masolo.app/${trimmed}`
        : trimmed.startsWith('/')
          ? `https://masolo.app${trimmed}`
          : trimmed;
      const parsed = new URL(normalizedUrl);
      const inviteParam = parsed.searchParams.get('invite')?.trim();
      const qrToken = parsed.searchParams.get('k')?.trim() || undefined;
      if (inviteParam) {
        const cleanInvite = inviteParam.replace(/^@+/, '').trim();
        return cleanInvite ? { usernameOrId: cleanInvite, qrToken } : null;
      }
      return null;
    } catch {
      return null;
    }
  }

  const clean = trimmed.replace(/^@+/, '').trim();
  if (!clean || /\s/.test(clean) || clean.includes('/')) {
    return null;
  }
  return { usernameOrId: clean };
}

export function parseDeviceLinkQrPayload(
  raw: string
): { linkId: string; secret: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) {
    return null;
  }

  if (trimmed.startsWith('masolo://link/')) {
    const rest = trimmed.slice('masolo://link/'.length);
    const [pathPart, queryPart] = rest.split('?');
    const linkId = (pathPart ?? '').trim();
    const params = new URLSearchParams(queryPart ?? '');
    const secret = params.get('s')?.trim() ?? '';
    if (!linkId || !secret) return null;
    return { linkId, secret };
  }

  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/?') || trimmed.startsWith('?')) {
    try {
      const normalizedUrl = trimmed.startsWith('?')
        ? `https://masolo.app/${trimmed}`
        : trimmed.startsWith('/')
          ? `https://masolo.app${trimmed}`
          : trimmed;
      const parsed = new URL(normalizedUrl);
      const linkId = parsed.searchParams.get('link')?.trim() ?? '';
      const secret = parsed.searchParams.get('s')?.trim() ?? '';
      if (linkId && secret) {
        return { linkId, secret };
      }
      return null;
    } catch {
      return null;
    }
  }

  return null;
}

export type ParsedQrPayload =
  | { kind: 'device_link'; linkId: string; secret: string }
  | { kind: 'contact'; usernameOrId: string; qrToken?: string };

export function parseQrPayload(raw: string): ParsedQrPayload | null {
  const link = parseDeviceLinkQrPayload(raw);
  if (link) {
    return { kind: 'device_link', linkId: link.linkId, secret: link.secret };
  }
  const contact = parseUserQrPayload(raw);
  if (contact) {
    return { kind: 'contact', usernameOrId: contact.usernameOrId, qrToken: contact.qrToken };
  }
  return null;
}

export function voteInPoll(
  messages: Message[],
  messageId: string,
  optionId: string,
  voterId: string
): Message[] {
  return messages.map((msg) => {
    if (msg.id !== messageId || !msg.poll) return msg;

    const allowMultiple = msg.poll.allowMultiple;
    const updatedOptions = msg.poll.options.map((opt) => {
      const hasVoted = opt.voterIds.includes(voterId);
      if (opt.id === optionId) {
        return {
          ...opt,
          voterIds: hasVoted
            ? opt.voterIds.filter((id) => id !== voterId)
            : [...opt.voterIds, voterId],
        };
      }
      if (!allowMultiple && hasVoted) {
        return {
          ...opt,
          voterIds: opt.voterIds.filter((id) => id !== voterId),
        };
      }
      return opt;
    });

    return {
      ...msg,
      poll: {
        ...msg.poll,
        options: updatedOptions,
      },
    };
  });
}

export function getTranslatableText(message: Message): string {
  if (message.deleted) return '';
  if (message.kind === 'image' || message.kind === 'video') {
    return (message.attachment?.caption ?? message.text ?? '').trim();
  }
  if (message.kind === 'text') return message.text.trim();
  return '';
}

export function shouldAutoTranslateMessage(
  message: Message,
  targetLanguage: TargetLanguage
): boolean {
  if (message.deleted || message.senderId === 'me') return false;
  const text = getTranslatableText(message);
  if (!text) return false;
  if (message.translation && message.translation.targetLanguage === targetLanguage) {
    return false;
  }
  return true;
}

export function applyMessageTranslation(
  messages: Message[],
  messageId: string,
  translation: MessageTranslation
): Message[] {
  return messages.map((msg) =>
    msg.id === messageId
      ? { ...msg, translation: { ...translation, showingOriginal: false } }
      : msg
  );
}

export function applyMessageTranslations(
  messages: Message[],
  translationsById: Record<string, MessageTranslation>
): Message[] {
  return messages.map((msg) => {
    const t = translationsById[msg.id];
    if (!t) return msg;
    return { ...msg, translation: { ...t, showingOriginal: false } };
  });
}

export function toggleMessageTranslationView(
  messages: Message[],
  messageId: string
): Message[] {
  return messages.map((msg) => {
    if (msg.id !== messageId || !msg.translation) return msg;
    return {
      ...msg,
      translation: {
        ...msg.translation,
        showingOriginal: !msg.translation.showingOriginal,
      },
    };
  });
}

export function getStarredMessages(
  conversations: Conversation[]
): StarredMessageEntry[] {
  const entries: StarredMessageEntry[] = [];
  for (const conv of conversations) {
    for (const msg of conv.messages) {
      if (msg.starred && !msg.deleted) {
        entries.push({
          conversationId: conv.id,
          conversationName: conv.name,
          conversationInitials: conv.initials,
          conversationAvatarUrl: conv.avatarUrl,
          conversationAccentColor: conv.accentColor,
          message: msg,
        });
      }
    }
  }
  return entries.sort((a, b) => b.message.timestamp - a.message.timestamp);
}

export function getSharedMedia(conversation: Conversation): SharedMediaEntry[] {
  const media: SharedMediaEntry[] = [];
  for (const msg of conversation.messages) {
    if (msg.deleted) continue;
    if ((msg.kind === 'image' || msg.kind === 'video') && msg.attachment?.url) {
      media.push({
        messageId: msg.id,
        kind: msg.kind,
        url: msg.attachment.url,
        caption: msg.attachment.caption,
        senderName: msg.senderName,
        timestamp: msg.timestamp,
      });
    } else if (msg.kind === 'document' && msg.attachment?.fileName) {
      media.push({
        messageId: msg.id,
        kind: 'document',
        fileName: msg.attachment.fileName,
        fileSize: msg.attachment.fileSize,
        senderName: msg.senderName,
        timestamp: msg.timestamp,
      });
    }
  }
  return media.sort((a, b) => b.timestamp - a.timestamp);
}

export function getTotalUnreadCount(conversations: Conversation[]): number {
  return conversations
    .filter((c) => !c.archived)
    .reduce((sum, c) => sum + c.unreadCount, 0);
}

export function formatTime24(timestamp: number): string {
  const date = new Date(timestamp);
  const hours = String(date.getHours()).padStart(2, '0');
  const mins = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${mins}`;
}

export function formatConversationTimestamp(
  timestamp: number,
  nowMs: number = Date.now()
): string {
  const date = new Date(timestamp);
  const now = new Date(nowMs);

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;

  if (timestamp >= startOfToday) {
    return formatTime24(timestamp);
  }
  if (timestamp >= startOfYesterday) {
    return 'Hier';
  }
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function generateContextualReply(
  conversation: Conversation,
  userMessageText: string
): { senderId: string; senderName: string; text: string } {
  const lower = userMessageText.toLowerCase();
  const responder = conversation.isGroup
    ? conversation.participants[0] ?? {
        id: 'member-1',
        name: 'Camille Laurent',
      }
    : conversation.participants[0] ?? {
        id: conversation.otherUserId ?? conversation.id,
        name: conversation.name,
      };

  if (conversation.id === 'elena') {
    if (lower.includes('hello') || lower.includes('hi') || lower.includes('bonjour') || lower.includes('salut')) {
      return {
        senderId: responder.id,
        senderName: responder.name,
        text: `Hi there! Great to hear from you — I just finished reviewing the European launch timeline on MasoloApp and everything looks on track.`,
      };
    }
    if (lower.includes('design') || lower.includes('figma') || lower.includes('maquette')) {
      return {
        senderId: responder.id,
        senderName: responder.name,
        text: `Thanks! The Berlin team loves the updated layout. Should we schedule a quick call tomorrow morning?`,
      };
    }
    return {
      senderId: responder.id,
      senderName: responder.name,
      text: `Got it, thanks for the update! Let me share this with our Berlin product squad right away.`,
    };
  }

  if (lower.includes('bonjour') || lower.includes('salut') || lower.includes('coucou')) {
    return {
      senderId: responder.id,
      senderName: responder.name,
      text: `Bonjour ! Tout roule de mon côté, tu voulais faire le point sur le dossier ?`,
    };
  }
  if (lower.includes('figma') || lower.includes('design') || lower.includes('maquette')) {
    return {
      senderId: responder.id,
      senderName: responder.name,
      text: `Parfait, je regarde la maquette tout de suite et je te fais un retour détaillé dans 5 minutes.`,
    };
  }
  if (lower.includes('merci') || lower.includes('top') || lower.includes('super')) {
    return {
      senderId: responder.id,
      senderName: responder.name,
      text: `Avec plaisir ! Dis-moi si tu as besoin d'autre chose avant la réunion.`,
    };
  }
  if (lower.includes('heure') || lower.includes('rdv') || lower.includes('demain') || lower.includes('réunion')) {
    return {
      senderId: responder.id,
      senderName: responder.name,
      text: `C'est noté dans mon agenda, on se retrouve comme prévu à 10h30 !`,
    };
  }
  if (lower.includes('?')) {
    return {
      senderId: responder.id,
      senderName: responder.name,
      text: `Oui, tout à fait ! Je te confirme ça dès que j'ai validé les derniers détails.`,
    };
  }

  return {
    senderId: responder.id,
    senderName: responder.name,
    text: `Bien reçu ! Je prends note de ton message et je reviens vers toi très vite.`,
  };
}
