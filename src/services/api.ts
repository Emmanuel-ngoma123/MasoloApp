import type {
  AdminAuditLog,
  AdminReportItem,
  AdminUserSummary,
  AppSettings,
  CallRecord,
  ChannelItem,
  ConnectedSession,
  Conversation,
  DeviceLinkRequestPreview,
  Message,
  Participant,
  PrivacyLevel,
  SecurityEventItem,
  StatusUpdate,
  UserProfile,
} from '../utils/chatLogic';

let inMemoryAccessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export class ApiError extends Error {
  status: number;
  retryAfterSec?: number;
  code?: string;

  constructor(message: string, status: number, retryAfterSec?: number, code?: string) {
    super(message);
    this.status = status;
    this.retryAfterSec = retryAfterSec;
    this.code = code;
  }
}

async function rawFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (inMemoryAccessToken) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }

  const res = await fetch(url, {
    ...init,
    headers,
    credentials: 'same-origin',
  });

  const text = await res.text();
  const contentType = res.headers.get('content-type') || '';
  const looksLikeHtml =
    contentType.includes('text/html') ||
    /^\s*<!doctype\s+html/i.test(text) ||
    /^\s*<html[\s>]/i.test(text);

  let data: Record<string, unknown> = {};
  if (text && !looksLikeHtml) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = {};
    }
  }

  if (res.ok && url.startsWith('/api/') && looksLikeHtml) {
    throw new ApiError(
      'Le serveur API MasoloApp n’est pas actif sur cet hébergement (réponse HTML reçue au lieu de JSON). Déployez le serveur Node.js avec npm start.',
      502
    );
  }

  if (!res.ok) {
    const fallbackError =
      res.status === 404 || res.status === 405
        ? `Service API introuvable sur cet hébergement (HTTP ${res.status}). Vérifiez que le serveur Node.js (server.ts) est bien démarré.`
        : res.status >= 500
          ? `Erreur serveur temporaire (HTTP ${res.status}). Veuillez réessayer dans quelques instants.`
          : `Erreur de communication avec le serveur (HTTP ${res.status}).`;

    throw new ApiError(
      typeof data.error === 'string' ? data.error : fallbackError,
      res.status,
      typeof data.retryAfterSec === 'number' ? data.retryAfterSec : undefined,
      typeof data.code === 'string' ? data.code : undefined
    );
  }

  return data as T;
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  return rawFetch<T>(`/api/v1${path}`, init);
}

export interface OtpRequestResponse {
  challengeId: string;
  phoneE164: string;
  phoneFormatted: string;
  email?: string;
  deliveryChannel: 'email' | 'sms';
  emailDeliveryMode?: 'smtp' | 'resend' | 'sandbox';
  isExistingAccount: boolean;
  expiresAt: number;
  resendAvailableAt: number;
  deliveredVia: 'email' | 'webhook' | 'sandbox';
  sandboxCode?: string;
  sandboxSmsCode?: string;
}

export interface AuthSessionResponse {
  accessToken: string;
  sessionId: string;
  isPrimary?: boolean;
  expiresAt?: number;
  lastReauthAt?: number;
  user: UserProfile;
  requiresOnboarding: boolean;
}

export interface EmailVerificationRequiredResponse {
  requiresEmailVerification: true;
  email: string;
  otpChallenge: OtpRequestResponse;
}

export interface DeviceLinkCreateResponse {
  linkId: string;
  pollToken: string;
  qrPayload: string;
  expiresAt: number;
  deviceName: string;
  osName: string;
  browserName: string;
}

export type DeviceLinkStatusResponse =
  | { status: 'pending' | 'expired' | 'rejected' | 'consumed' }
  | {
      status: 'approved';
      accessToken: string;
      sessionId: string;
      isPrimary: boolean;
      user: UserProfile;
      requiresOnboarding: boolean;
    };

export interface TwoFactorChallengeResponse {
  requires2fa: true;
  twoFactorChallengeId: string;
  twoFactorToken: string;
}

export interface WorkspaceResponse {
  user: UserProfile;
  conversations: Conversation[];
  contacts: Participant[];
  statuses: StatusUpdate[];
  channels: ChannelItem[];
  calls: CallRecord[];
  settings: AppSettings;
}

export interface AdminOverviewResponse {
  stats: {
    totalUsers: number;
    activeUsers: number;
    suspendedUsers: number;
    activeSessions: number;
    totalMessages: number;
    totalCalls: number;
    openReports: number;
  };
  users: AdminUserSummary[];
  reports: AdminReportItem[];
  auditLogs: AdminAuditLog[];
}

export interface InvitePreviewResponse {
  valid: boolean;
  inviter?: {
    id: string;
    name: string;
    username?: string;
    initials: string;
    accentColor: string;
    avatarUrl?: string;
  };
}

export const api = {
  async requestOtp(payload: {
    countryCode?: string;
    phone?: string;
    email?: string;
    deliveryChannel?: 'email' | 'sms';
    purpose: 'auth' | 'recovery' | 'password_reset' | 'email_verify';
  }): Promise<OtpRequestResponse> {
    return apiFetch<OtpRequestResponse>('/auth/otp/request', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getInvitePreview(invite: string, qrToken?: string): Promise<InvitePreviewResponse> {
    const params = new URLSearchParams();
    params.set('invite', invite);
    if (qrToken) params.set('k', qrToken);
    return apiFetch<InvitePreviewResponse>(`/auth/invite-preview?${params.toString()}`);
  },

  async verifyOtp(payload: {
    challengeId: string;
    code: string;
    countryCode: string;
    pin?: string;
    deviceName?: string;
    deviceType?: 'web' | 'mobile' | 'desktop';
  }): Promise<AuthSessionResponse | TwoFactorChallengeResponse> {
    const res = await apiFetch<AuthSessionResponse | TwoFactorChallengeResponse>('/auth/otp/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if ('accessToken' in res) {
      setAccessToken(res.accessToken);
    }
    return res;
  },

  async registerByEmail(payload: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    username: string;
    countryCode?: string;
    phone?: string;
  }): Promise<AuthSessionResponse | EmailVerificationRequiredResponse> {
    const res = await apiFetch<AuthSessionResponse | EmailVerificationRequiredResponse>(
      '/auth/register-email',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    if ('accessToken' in res) {
      setAccessToken(res.accessToken);
    }
    return res;
  },

  async loginWithPassword(payload: {
    identifier: string;
    password: string;
    pin?: string;
  }): Promise<
    AuthSessionResponse | TwoFactorChallengeResponse | EmailVerificationRequiredResponse
  > {
    const res = await apiFetch<
      AuthSessionResponse | TwoFactorChallengeResponse | EmailVerificationRequiredResponse
    >('/auth/login-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if ('accessToken' in res) {
      setAccessToken(res.accessToken);
    }
    return res;
  },

  async verifyTwoFactor(payload: {
    twoFactorChallengeId: string;
    twoFactorToken: string;
    pin: string;
  }): Promise<AuthSessionResponse> {
    const res = await apiFetch<AuthSessionResponse>('/auth/2fa/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setAccessToken(res.accessToken);
    return res;
  },

  async confirmPasswordReset(payload: {
    challengeId: string;
    code: string;
    newPassword: string;
  }): Promise<{ ok: boolean }> {
    return apiFetch('/auth/password/reset-confirm', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateSecurity(payload: {
    currentPassword?: string;
    newPassword?: string;
    enable2fa?: boolean;
    pin?: string;
  }): Promise<{ user: UserProfile }> {
    return apiFetch('/auth/security', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async deleteAccount(): Promise<void> {
    await apiFetch('/auth/account', { method: 'DELETE' });
    setAccessToken(null);
  },

  async recoverByEmail(payload: {
    countryCode: string;
    phone: string;
    email: string;
  }): Promise<AuthSessionResponse> {
    const res = await apiFetch<AuthSessionResponse>('/auth/recovery/verify-email', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setAccessToken(res.accessToken);
    return res;
  },

  async checkUsernameAvailable(username: string): Promise<{
    available: boolean;
    normalized: string;
    error?: string;
  }> {
    return apiFetch(`/auth/username-available?username=${encodeURIComponent(username)}`);
  },

  async completeProfile(payload: {
    firstName: string;
    lastName: string;
    username: string;
    bio: string;
    email: string;
    birthDate: string;
    avatarUrl: string;
    privacyPhone?: PrivacyLevel;
    privacyProfile?: PrivacyLevel;
  }): Promise<{ user: UserProfile; requiresOnboarding: boolean }> {
    return apiFetch('/auth/profile', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async setContactsPermission(granted: boolean): Promise<{ user: UserProfile }> {
    return apiFetch('/auth/contacts-permission', {
      method: 'POST',
      body: JSON.stringify({ granted }),
    });
  },

  async fetchSession(): Promise<AuthSessionResponse | null> {
    try {
      const res = await apiFetch<
        (AuthSessionResponse & { authenticated?: boolean }) | { authenticated: false }
      >('/auth/session');
      if ('authenticated' in res && res.authenticated === false) {
        setAccessToken(null);
        return null;
      }
      const authed = res as AuthSessionResponse;
      setAccessToken(authed.accessToken);
      return authed;
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setAccessToken(null);
        return null;
      }
      throw err;
    }
  },

  async refreshSession(): Promise<{ ok: boolean; expiresAt: number; lastReauthAt: number }> {
    return apiFetch('/auth/session/refresh', { method: 'POST' });
  },

  async reauthenticate(payload: {
    password?: string;
    pin?: string;
    requestOtp?: boolean;
    challengeId?: string;
    code?: string;
  }): Promise<{
    ok?: boolean;
    lastReauthAt?: number;
    otpRequired?: boolean;
    challengeId?: string;
    email?: string;
    deliveredVia?: 'email' | 'sandbox';
    sandboxCode?: string;
  }> {
    return apiFetch('/auth/reauth', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async requestIdentifierLink(payload: {
    type: 'phone' | 'email';
    countryCode?: string;
    phone?: string;
    email?: string;
  }): Promise<{
    challengeId: string;
    type: 'phone' | 'email';
    targetDisplay: string;
    email?: string;
    expiresAt: number;
    resendAvailableAt: number;
    deliveredVia: 'email' | 'webhook' | 'sandbox';
    sandboxCode?: string;
  }> {
    return apiFetch('/auth/identifiers/link-request', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async verifyIdentifierLink(payload: {
    challengeId: string;
    code: string;
  }): Promise<{ user: UserProfile }> {
    return apiFetch('/auth/identifiers/link-verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async createDeviceLink(payload?: {
    deviceName?: string;
    deviceType?: 'web' | 'mobile' | 'desktop';
  }): Promise<DeviceLinkCreateResponse> {
    return apiFetch('/device-links', {
      method: 'POST',
      body: JSON.stringify(payload ?? {}),
    });
  },

  async inspectDeviceLink(linkId: string, secret: string): Promise<DeviceLinkRequestPreview> {
    return apiFetch(
      `/device-links/${encodeURIComponent(linkId)}/inspect?s=${encodeURIComponent(secret)}`
    );
  },

  async approveDeviceLink(
    linkId: string,
    secret: string
  ): Promise<{ ok: boolean; sessionId: string }> {
    return apiFetch(`/device-links/${encodeURIComponent(linkId)}/approve`, {
      method: 'POST',
      body: JSON.stringify({ secret }),
    });
  },

  async rejectDeviceLink(linkId: string, secret: string): Promise<{ ok: boolean }> {
    return apiFetch(`/device-links/${encodeURIComponent(linkId)}/reject`, {
      method: 'POST',
      body: JSON.stringify({ secret }),
    });
  },

  async pollDeviceLinkStatus(linkId: string, pollToken: string): Promise<DeviceLinkStatusResponse> {
    return apiFetch(`/device-links/${encodeURIComponent(linkId)}/status`, {
      headers: {
        'X-Link-Poll-Token': pollToken,
      },
    });
  },

  async logout(): Promise<void> {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } finally {
      setAccessToken(null);
    }
  },

  async fetchSessions(): Promise<{ sessions: ConnectedSession[] }> {
    return apiFetch('/sessions');
  },

  async renameSession(
    sessionId: string,
    deviceLabel: string
  ): Promise<{ ok: boolean; sessions: ConnectedSession[] }> {
    return apiFetch(`/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ deviceLabel }),
    });
  },

  async revokeSession(sessionId: string): Promise<{ ok: boolean; revokedCurrent: boolean }> {
    return apiFetch(`/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' });
  },

  async revokeOtherSessions(): Promise<{ ok: boolean; revokedCount: number }> {
    return apiFetch('/sessions/revoke-others', { method: 'POST' });
  },

  async fetchSecurityEvents(): Promise<{ events: SecurityEventItem[] }> {
    return apiFetch('/security/events');
  },

  async updateMaxDevices(maxLinkedDevices: number): Promise<{ user: UserProfile }> {
    return apiFetch('/auth/max-devices', {
      method: 'PATCH',
      body: JSON.stringify({ maxLinkedDevices }),
    });
  },

  async registerBiometric(credentialId: string, label?: string): Promise<{ user: UserProfile }> {
    return apiFetch('/auth/biometric/register', {
      method: 'POST',
      body: JSON.stringify({ credentialId, label }),
    });
  },

  async removeBiometric(): Promise<{ user: UserProfile }> {
    return apiFetch('/auth/biometric', { method: 'DELETE' });
  },

  async fetchWorkspace(): Promise<WorkspaceResponse> {
    return apiFetch('/workspace');
  },

  async updateProfile(updates: Partial<UserProfile>): Promise<{ user: UserProfile }> {
    return apiFetch('/users/me', {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },

  async lookupQrProfile(identifier: string, qrToken?: string): Promise<{ user: Participant }> {
    const qs = qrToken ? `?k=${encodeURIComponent(qrToken)}` : '';
    return apiFetch(`/users/qr/${encodeURIComponent(identifier)}${qs}`);
  },

  async updatePreferences(payload: {
    settings?: Partial<AppSettings>;
    channels?: ChannelItem[];
  }): Promise<{ settings: AppSettings; channels: ChannelItem[] }> {
    return apiFetch('/preferences', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async fetchContacts(): Promise<{ contacts: Participant[]; directory: Participant[] }> {
    return apiFetch('/contacts');
  },

  async lookupByPhone(
    countryCode: string,
    phone: string
  ): Promise<{ found: boolean; searchedPhone: string; user?: Participant }> {
    return apiFetch('/users/lookup-phone', {
      method: 'POST',
      body: JSON.stringify({ countryCode, phone }),
    });
  },

  async lookupByEmail(
    email: string
  ): Promise<{ found: boolean; searchedEmail: string; user?: Participant }> {
    return apiFetch('/users/lookup-email', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async searchUsers(query: string, countryCode?: string): Promise<{ users: Participant[] }> {
    const qs = countryCode
      ? `q=${encodeURIComponent(query)}&countryCode=${encodeURIComponent(countryCode)}`
      : `q=${encodeURIComponent(query)}`;
    return apiFetch(`/users/search?${qs}`);
  },

  async addContact(payload: {
    userId?: string;
    phone?: string;
    countryCode?: string;
    username?: string;
    email?: string;
    aliasName?: string;
  }): Promise<{ contacts: Participant[]; added: Participant }> {
    return apiFetch('/contacts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async toggleBlockUser(
    userId: string,
    blocked: boolean
  ): Promise<{ ok: boolean; blocked: boolean; contacts: Participant[] }> {
    return apiFetch(`/contacts/${encodeURIComponent(userId)}/block`, {
      method: 'POST',
      body: JSON.stringify({ blocked }),
    });
  },

  async reportUser(
    userId: string,
    reason: string,
    blockToo: boolean
  ): Promise<{ ok: boolean; contacts: Participant[] }> {
    return apiFetch(`/contacts/${encodeURIComponent(userId)}/report`, {
      method: 'POST',
      body: JSON.stringify({ reason, blockToo }),
    });
  },

  async startDirectChat(userId: string): Promise<{ conversation: Conversation }> {
    return apiFetch('/conversations/direct', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    });
  },

  async createGroup(name: string, memberIds: string[]): Promise<{ conversation: Conversation }> {
    return apiFetch('/conversations/group', {
      method: 'POST',
      body: JSON.stringify({ name, memberIds }),
    });
  },

  async updateGroup(
    conversationId: string,
    payload: {
      name?: string;
      about?: string;
      addMemberId?: string;
      removeMemberId?: string;
      promoteMemberId?: string;
      leaveGroup?: boolean;
    }
  ): Promise<{ conversation?: Conversation; ok?: boolean; left?: boolean }> {
    return apiFetch(`/conversations/${encodeURIComponent(conversationId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async updateConversationState(
    conversationId: string,
    payload: {
      pinned?: boolean;
      muted?: boolean;
      favorite?: boolean;
      archived?: boolean;
      unreadCount?: number;
      clearMessages?: boolean;
      deleteForUser?: boolean;
      ephemeralSeconds?: number;
      pinnedMessageId?: string | null;
    }
  ): Promise<{ conversation?: Conversation; ok?: boolean }> {
    return apiFetch(`/conversations/${encodeURIComponent(conversationId)}/state`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async sendMessage(
    conversationId: string,
    payload: {
      text: string;
      kind?: Message['kind'];
      replyTo?: Message['replyTo'];
      attachment?: Message['attachment'];
      poll?: Message['poll'];
    }
  ): Promise<{ message: Message }> {
    return apiFetch(`/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async editMessage(messageId: string, text: string): Promise<{ message: Message }> {
    return apiFetch(`/messages/${encodeURIComponent(messageId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ text }),
    });
  },

  async forwardMessage(
    messageId: string,
    targetConversationId: string
  ): Promise<{ message: Message }> {
    return apiFetch(`/messages/${encodeURIComponent(messageId)}/forward`, {
      method: 'POST',
      body: JSON.stringify({ targetConversationId }),
    });
  },

  async toggleReaction(messageId: string, emoji: string): Promise<{ message: Message }> {
    return apiFetch(`/messages/${encodeURIComponent(messageId)}/react`, {
      method: 'PATCH',
      body: JSON.stringify({ emoji }),
    });
  },

  async toggleStar(messageId: string): Promise<{ starred: boolean }> {
    return apiFetch(`/messages/${encodeURIComponent(messageId)}/star`, {
      method: 'PATCH',
    });
  },

  async deleteMessage(messageId: string, mode: 'self' | 'all' = 'all'): Promise<{ ok: boolean }> {
    return apiFetch(`/messages/${encodeURIComponent(messageId)}?mode=${mode}`, {
      method: 'DELETE',
    });
  },

  async votePoll(messageId: string, optionId: string): Promise<{ message: Message }> {
    return apiFetch(`/messages/${encodeURIComponent(messageId)}/vote`, {
      method: 'POST',
      body: JSON.stringify({ optionId }),
    });
  },

  async createStatus(
    text: string,
    backgroundColor: string,
    imageUrl?: string
  ): Promise<{ status: StatusUpdate }> {
    return apiFetch('/statuses', {
      method: 'POST',
      body: JSON.stringify({ text, backgroundColor, imageUrl }),
    });
  },

  async markStatusViewed(statusId: string): Promise<{ ok: boolean; viewsCount: number }> {
    return apiFetch(`/statuses/${encodeURIComponent(statusId)}/view`, { method: 'POST' });
  },

  async replyToStatus(statusId: string, text: string): Promise<{ conversation: Conversation }> {
    return apiFetch(`/statuses/${encodeURIComponent(statusId)}/reply`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    });
  },

  async fetchCalls(): Promise<{ calls: CallRecord[] }> {
    return apiFetch('/calls');
  },

  async createCall(
    conversationId: string,
    callType: 'audio' | 'video'
  ): Promise<{ call: CallRecord }> {
    return apiFetch('/calls', {
      method: 'POST',
      body: JSON.stringify({ conversationId, callType }),
    });
  },

  async updateCall(
    callId: string,
    action: 'accept' | 'reject' | 'end'
  ): Promise<{ call: CallRecord | null }> {
    return apiFetch(`/calls/${encodeURIComponent(callId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ action }),
    });
  },

  async uploadMedia(dataUrl: string, fileName: string): Promise<{
    id: string;
    url: string;
    mimeType: string;
    fileName: string;
    fileSize: number;
  }> {
    return apiFetch('/media', {
      method: 'POST',
      body: JSON.stringify({ dataUrl, fileName }),
    });
  },

  async fetchAdminOverview(): Promise<AdminOverviewResponse> {
    return apiFetch('/admin/overview');
  },

  async updateAdminUserStatus(
    userId: string,
    status: 'active' | 'suspended'
  ): Promise<{ ok: boolean; status: 'active' | 'suspended' }> {
    return apiFetch(`/admin/users/${encodeURIComponent(userId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  async resolveAdminReport(
    reportId: string,
    status: 'resolved' | 'dismissed',
    suspendTarget: boolean
  ): Promise<{ ok: boolean }> {
    return apiFetch(`/admin/reports/${encodeURIComponent(reportId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, suspendTarget }),
    });
  },

  async aiAssist(payload: {
    mode: 'chat' | 'proofread' | 'reformulate' | 'summarize' | 'suggest_replies' | 'draft';
    prompt?: string;
    text?: string;
    contextMessages?: string[];
    tone?: string;
  }): Promise<{ result: string; suggestions?: string[] }> {
    return rawFetch('/api/ai/assist', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async aiTranscribe(payload: {
    audioDataUrl?: string;
    audioUrl?: string;
    messageId?: string;
  }): Promise<{ transcription: string }> {
    return rawFetch('/api/ai/transcribe', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};

export type RealtimeEvent =
  | { type: 'connected'; userId: string; sessionId: string }
  | { type: 'message:new'; conversationId: string; message: Message }
  | { type: 'message:update'; conversationId: string; message: Message }
  | { type: 'message:deleted'; conversationId: string; messageId: string }
  | { type: 'message:hidden'; conversationId: string; messageId: string }
  | { type: 'conversation:sync'; conversation: Conversation }
  | { type: 'conversation:deleted'; conversationId: string }
  | { type: 'typing'; conversationId: string; userId: string; isTyping: boolean }
  | { type: 'notification'; title: string; body: string; conversationId: string }
  | { type: 'profile:updated'; user: UserProfile }
  | { type: 'preferences:updated'; settings: AppSettings; channels: ChannelItem[] }
  | { type: 'contacts:sync'; contacts: Participant[] }
  | { type: 'call:incoming'; call: CallRecord }
  | { type: 'call:state'; callId: string; status: CallRecord['status']; durationSec: number }
  | { type: 'webrtc:offer'; callId: string; fromUserId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'webrtc:answer'; callId: string; fromUserId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'webrtc:ice'; callId: string; fromUserId: string; candidate: RTCIceCandidateInit }
  | { type: 'session:revoked'; sessionId: string }
  | { type: 'sessions:sync'; sessions: ConnectedSession[] }
  | { type: 'security:alert'; event: SecurityEventItem };

export function connectRealtimeSocket(onEvent: (event: RealtimeEvent) => void): {
  close: () => void;
  sendTyping: (conversationId: string, isTyping: boolean) => void;
  sendWebRtcSignal: (payload: {
    type: 'webrtc:offer' | 'webrtc:answer' | 'webrtc:ice';
    callId: string;
    sdp?: RTCSessionDescriptionInit;
    candidate?: RTCIceCandidateInit;
  }) => void;
} {
  let ws: WebSocket | null = null;
  let closed = false;
  let reconnectTimer: number | null = null;
  let attempt = 0;

  const open = () => {
    if (closed) return;
    const token = getAccessToken();
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const qs = token ? `?token=${encodeURIComponent(token)}` : '';
    ws = new WebSocket(`${proto}//${window.location.host}/ws${qs}`);

    ws.onopen = () => {
      attempt = 0;
    };

    ws.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.data)) as RealtimeEvent;
        onEvent(parsed);
      } catch {
        // ignore invalid frames
      }
    };

    ws.onclose = (ev) => {
      if (closed || ev.code === 4001) return;
      const delay = Math.min(8000, 800 * Math.pow(1.6, attempt));
      attempt += 1;
      reconnectTimer = window.setTimeout(open, delay);
    };
  };

  open();

  return {
    close: () => {
      closed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      try {
        ws?.close();
      } catch {
        // ignore
      }
    },
    sendTyping: (conversationId: string, isTyping: boolean) => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: isTyping ? 'typing:start' : 'typing:stop',
            conversationId,
          })
        );
      }
    },
    sendWebRtcSignal: (payload) => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
      }
    },
  };
}
