import crypto from 'crypto';
import type { Request, Response } from 'express';
import nodemailer from 'nodemailer';

export const COOKIE_NAME = 'masolo_sid';
export const LEGACY_COOKIE_NAME = 'relais_sid';
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days
export const SESSION_MAX_AGE_MS = SESSION_MAX_AGE_SECONDS * 1000;
export const REAUTH_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

const EPHEMERAL_HANDOFF_SEED = crypto.randomBytes(32).toString('hex');

function getHandoffKey(): Buffer {
  const secret =
    process.env.MASOLO_HANDOFF_SECRET?.trim() ||
    process.env.SESSION_SECRET?.trim() ||
    EPHEMERAL_HANDOFF_SEED;
  return crypto.scryptSync(secret, 'masolo-device-handoff-v1', 32);
}

export function encryptHandoffToken(plainToken: string): {
  ciphertext: string;
  iv: string;
  tag: string;
} {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getHandoffKey(), iv);
  const enc = Buffer.concat([cipher.update(plainToken, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    ciphertext: enc.toString('base64url'),
    iv: iv.toString('base64url'),
    tag: tag.toString('base64url'),
  };
}

export function decryptHandoffToken(ciphertext: string, iv: string, tag: string): string {
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    getHandoffKey(),
    Buffer.from(iv, 'base64url')
  );
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  const dec = Buffer.concat([
    decipher.update(Buffer.from(ciphertext, 'base64url')),
    decipher.final(),
  ]);
  return dec.toString('utf8');
}

export function deriveKeyFingerprint(seed: string): string {
  const hex = crypto.createHash('sha256').update(`masolo-e2ee:${seed}`).digest('hex');
  const groups: string[] = [];
  for (let i = 0; i < 4; i += 1) {
    const slice = hex.slice(i * 6, i * 6 + 6);
    const num = parseInt(slice, 16) % 100000;
    groups.push(String(num).padStart(5, '0'));
  }
  return groups.join(' · ');
}

export function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function generateOtpSalt(): string {
  return crypto.randomBytes(16).toString('hex');
}

export function hashOtp(code: string, salt: string): string {
  return crypto.scryptSync(code, salt, 64).toString('hex');
}

export function verifyOtpHash(code: string, salt: string, expectedHex: string): boolean {
  if (!expectedHex) return false;
  const actualBuf = crypto.scryptSync(code, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export const hashSecret = hashOtp;
export const verifySecretHash = verifyOtpHash;

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateQrToken(): string {
  return crypto.randomBytes(12).toString('base64url');
}

export function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || '127.0.0.1';
}

export function parseDeviceInfo(
  req: Request,
  explicitName?: string,
  explicitType?: string
): {
  deviceName: string;
  deviceType: 'web' | 'mobile' | 'desktop';
  osName: string;
  browserName: string;
  userAgent: string;
} {
  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
  let deviceType: 'web' | 'mobile' | 'desktop' = 'web';
  if (explicitType === 'mobile' || explicitType === 'desktop' || explicitType === 'web') {
    deviceType = explicitType;
  } else if (/android|iphone|ipad|mobile/i.test(ua)) {
    deviceType = 'mobile';
  }

  let browser = 'Navigateur Web';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/Chrome\//i.test(ua)) browser = 'Google Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Mozilla Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) browser = 'Safari';

  let os = 'Appareil';
  if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Linux/i.test(ua)) os = 'Linux';

  if (explicitName && explicitName.trim().length >= 2) {
    return {
      deviceName: explicitName.trim().slice(0, 64),
      deviceType,
      osName: os,
      browserName: browser,
      userAgent: ua.slice(0, 240),
    };
  }

  return {
    deviceName: `${browser} · ${os}`,
    deviceType,
    osName: os,
    browserName: browser,
    userAgent: ua.slice(0, 240),
  };
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string') {
    return proto.split(',')[0].trim().toLowerCase() === 'https';
  }
  return false;
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const buildCleared = (name: string) => {
    const parts = [`${name}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
    if (isHttpsRequest(req)) {
      parts.push('Secure', 'SameSite=None', 'Partitioned');
    } else {
      parts.push('SameSite=Lax');
    }
    return parts.join('; ');
  };
  res.setHeader('Set-Cookie', [buildCleared(COOKIE_NAME), buildCleared(LEGACY_COOKIE_NAME)]);
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(value);
    } catch {
      result[key] = value;
    }
  }
  return result;
}

export function extractAuthToken(req: Request): {
  token: string | null;
  viaCookie: boolean;
} {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) {
      return { token: bearer, viaCookie: false };
    }
  }
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies[COOKIE_NAME] || cookies[LEGACY_COOKIE_NAME];
  if (cookieToken) {
    return { token: cookieToken, viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

export function verifyCsrfForCookieRequest(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  const xrw = req.headers['x-requested-with'];
  if (typeof xrw === 'string' && xrw.toLowerCase() === 'xmlhttprequest') {
    return true;
  }
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (typeof origin === 'string' && typeof host === 'string') {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

export class SlidingWindowLimiter {
  private buckets = new Map<string, number[]>();

  check(
    key: string,
    maxRequests: number,
    windowMs: number
  ): { allowed: boolean; retryAfterSec: number } {
    const now = Date.now();
    const cutoff = now - windowMs;
    const timestamps = (this.buckets.get(key) ?? []).filter((ts) => ts > cutoff);

    if (timestamps.length >= maxRequests) {
      const oldest = timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      this.buckets.set(key, timestamps);
      return { allowed: false, retryAfterSec };
    }

    timestamps.push(now);
    this.buckets.set(key, timestamps);
    return { allowed: true, retryAfterSec: 0 };
  }
}

export type OtpPurpose =
  | 'auth'
  | 'recovery'
  | 'password_reset'
  | 'email_verify'
  | 'link_identifier'
  | 'reauth';

export async function dispatchSmsOtp(
  phoneE164: string,
  code: string,
  purpose: OtpPurpose
): Promise<{ deliveredVia: 'webhook' | 'sandbox'; sandboxCode?: string }> {
  const webhookUrl = process.env.SMS_WEBHOOK_URL?.trim();
  const webhookToken = process.env.SMS_WEBHOOK_TOKEN?.trim();

  if (webhookUrl && /^https?:\/\//i.test(webhookUrl)) {
    const text =
      purpose === 'recovery' || purpose === 'password_reset'
        ? `MASOLOAPP : Votre code de récupération de compte est ${code}. Valable 5 minutes.`
        : `MASOLOAPP : Votre code de vérification est ${code}. Ne le partagez avec personne.`;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (webhookToken) {
      headers.Authorization = `Bearer ${webhookToken}`;
    }

    const resp = await fetch(webhookUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify({ to: phoneE164, message: text }),
    });
    if (!resp.ok) {
      throw new Error(`SMS_WEBHOOK_ERROR_${resp.status}`);
    }
    return { deliveredVia: 'webhook' };
  }

  return { deliveredVia: 'sandbox', sandboxCode: code };
}

export interface SmtpResolvedConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

export function resolveSmtpConfig(env: NodeJS.ProcessEnv = process.env): SmtpResolvedConfig | null {
  const user = env.SMTP_USER?.trim() ?? '';
  const pass = env.SMTP_PASS?.trim() ?? '';
  if (!user || !pass) return null;

  let host = env.SMTP_HOST?.trim() ?? '';
  if (!host && /@(gmail|googlemail)\.com$/i.test(user)) {
    host = 'smtp.gmail.com';
  }
  if (!host) return null;

  const parsedPort = Number(env.SMTP_PORT?.trim() || '465');
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 465;
  const secure = port === 465;
  const from = env.SMTP_FROM?.trim() || `MasoloApp <${user}>`;

  return { host, port, secure, user, pass, from };
}

export function getEmailDeliveryMode(
  env: NodeJS.ProcessEnv = process.env
): 'smtp' | 'resend' | 'sandbox' {
  if (resolveSmtpConfig(env)) return 'smtp';
  if (env.RESEND_API_KEY?.trim()) return 'resend';
  return 'sandbox';
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildOtpEmailContent(
  targetLabel: string,
  code: string,
  purpose: OtpPurpose
): { subject: string; text: string; html: string } {
  const actionLabel =
    purpose === 'password_reset'
      ? 'réinitialisation de mot de passe'
      : purpose === 'recovery'
        ? 'récupération de compte'
        : purpose === 'email_verify'
          ? 'vérification de votre adresse e-mail'
          : purpose === 'link_identifier'
            ? 'association d’un identifiant à votre compte'
            : purpose === 'reauth'
              ? 'vérification de sécurité'
              : 'confirmation de votre compte';

  const subject =
    purpose === 'password_reset'
      ? `MasoloApp · Code de réinitialisation : ${code}`
      : purpose === 'recovery'
        ? `MasoloApp · Code de récupération : ${code}`
        : purpose === 'email_verify'
          ? `MasoloApp · Vérifiez votre adresse e-mail : ${code}`
          : purpose === 'link_identifier'
            ? `MasoloApp · Code d’association de compte : ${code}`
            : `MasoloApp · Votre code de confirmation : ${code}`;

  const isEmailOnly = !targetLabel || targetLabel.includes('@') || targetLabel === 'Accès par adresse e-mail';
  const contextText = isEmailOnly
    ? targetLabel && targetLabel.includes('@')
      ? `pour votre adresse e-mail ${targetLabel}`
      : `pour votre accès MasoloApp par adresse e-mail`
    : `associée au numéro ${targetLabel}`;

  const text = [
    `Bonjour,`,
    ``,
    `Voici votre code de vérification MasoloApp pour la ${actionLabel} (${contextText}) :`,
    ``,
    `    ${code}`,
    ``,
    `Ce code est valable 5 minutes. Ne le partagez avec personne.`,
    ``,
    `MasoloApp · Les échanges qui nous rapprochent`,
  ].join('\n');

  const safeTarget = escapeHtml(targetLabel);
  const safeCode = escapeHtml(code);
  const safeAction = escapeHtml(actionLabel);
  const contextHtml = isEmailOnly
    ? targetLabel && targetLabel.includes('@')
      ? `pour votre adresse <strong style="font-family:monospace;">${safeTarget}</strong>`
      : `pour votre accès par <strong>adresse e-mail</strong>`
    : `associée au numéro <strong style="font-family:monospace;">${safeTarget}</strong>`;

  const html = `<!doctype html>
<html lang="fr">
  <body style="margin:0;padding:24px;background:#F3F5F6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#172B3A;">
    <div style="max-width:480px;margin:0 auto;background:#FFFFFF;border-radius:18px;overflow:hidden;border:1px solid #E2E8F0;">
      <div style="background:#087F69;padding:20px 24px;color:#FFFFFF;">
        <div style="font-size:18px;font-weight:700;letter-spacing:-0.02em;">MasoloApp</div>
        <div style="font-size:12px;opacity:0.9;margin-top:2px;">Les échanges qui nous rapprochent</div>
      </div>
      <div style="padding:24px;">
        <p style="margin:0 0 12px;font-size:14px;line-height:1.5;">
          Voici votre code de vérification à usage unique pour la <strong>${safeAction}</strong> ${contextHtml} :
        </p>
        <div style="margin:20px 0;padding:16px;border-radius:14px;background:#DDF7E5;border:1px solid #087F69;text-align:center;">
          <span style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:28px;font-weight:700;letter-spacing:0.25em;color:#087F69;">${safeCode}</span>
        </div>
        <p style="margin:0 0 8px;font-size:12px;color:#667085;line-height:1.5;">
          Ce code expire dans <strong>5 minutes</strong>. Si vous n’êtes pas à l’origine de cette demande, ignorez simplement cet e-mail.
        </p>
      </div>
    </div>
  </body>
</html>`;

  return { subject, text, html };
}

export async function dispatchEmailOtp(
  email: string,
  phoneFormatted: string,
  code: string,
  purpose: OtpPurpose
): Promise<{ deliveredVia: 'email' | 'sandbox'; sandboxCode?: string }> {
  const { subject, text, html } = buildOtpEmailContent(phoneFormatted, code, purpose);
  const smtp = resolveSmtpConfig();

  if (smtp) {
    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: {
        user: smtp.user,
        pass: smtp.pass,
      },
    });
    await transporter.sendMail({
      from: smtp.from,
      to: email,
      subject,
      text,
      html,
    });
    return { deliveredVia: 'email' };
  }

  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    const from = process.env.RESEND_FROM?.trim() || 'MasoloApp <onboarding@resend.dev>';
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [email],
        subject,
        text,
        html,
      }),
    });
    if (!resp.ok) {
      throw new Error(`RESEND_EMAIL_ERROR_${resp.status}`);
    }
    return { deliveredVia: 'email' };
  }

  return { deliveredVia: 'sandbox', sandboxCode: code };
}

