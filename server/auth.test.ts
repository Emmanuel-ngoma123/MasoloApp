import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Request } from 'express';
import {
  buildOtpEmailContent,
  decryptHandoffToken,
  deriveKeyFingerprint,
  encryptHandoffToken,
  generateOtpCode,
  generateOtpSalt,
  generateSessionToken,
  getEmailDeliveryMode,
  hashOtp,
  hashSessionToken,
  parseDeviceInfo,
  resolveSmtpConfig,
  SlidingWindowLimiter,
  verifyOtpHash,
} from './auth.ts';

describe('server auth & OTP security', () => {
  it('generates 6-digit OTPs and verifies only matching hashed codes', () => {
    const code = generateOtpCode();
    assert.match(code, /^\d{6}$/);
    const salt = generateOtpSalt();
    const hash = hashOtp(code, salt);

    assert.notEqual(hash, code);
    assert.equal(verifyOtpHash(code, salt, hash), true);
    assert.equal(verifyOtpHash('000000', salt, hash), code === '000000');
  });

  it('hashes session tokens irreversibly with SHA-256', () => {
    const token = generateSessionToken();
    const hashed = hashSessionToken(token);
    assert.notEqual(hashed, token);
    assert.equal(hashed.length, 64);
    assert.equal(hashSessionToken(token), hashed);
  });

  it('encrypts and decrypts temporary QR device handoff tokens and rejects tampering', () => {
    const plain = generateSessionToken();
    const encrypted = encryptHandoffToken(plain);
    assert.notEqual(encrypted.ciphertext, plain);
    assert.equal(decryptHandoffToken(encrypted.ciphertext, encrypted.iv, encrypted.tag), plain);

    assert.throws(() => {
      const tamperedTag = (encrypted.tag.startsWith('A') ? 'B' : 'A') + encrypted.tag.slice(1);
      decryptHandoffToken(encrypted.ciphertext, encrypted.iv, tamperedTag);
    });
  });

  it('derives deterministic 4-block E2EE safety fingerprints and parses OS/browser user agents', () => {
    const fp1 = deriveKeyFingerprint('user_123');
    const fp2 = deriveKeyFingerprint('user_123');
    const fpOther = deriveKeyFingerprint('user_456');
    assert.equal(fp1, fp2);
    assert.notEqual(fp1, fpOther);
    assert.match(fp1, /^\d{5} · \d{5} · \d{5} · \d{5}$/);

    const winChrome = parseDeviceInfo({
      headers: {
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
      },
    } as unknown as Request);
    assert.equal(winChrome.osName, 'Windows');
    assert.equal(winChrome.browserName, 'Google Chrome');
    assert.equal(winChrome.deviceType, 'web');

    const iphoneSafari = parseDeviceInfo({
      headers: {
        'user-agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
      },
    } as unknown as Request);
    assert.equal(iphoneSafari.osName, 'iPhone');
    assert.equal(iphoneSafari.browserName, 'Safari');
    assert.equal(iphoneSafari.deviceType, 'mobile');
  });

  it('enforces sliding window rate limits for brute-force protection', () => {
    const limiter = new SlidingWindowLimiter();
    for (let i = 0; i < 3; i += 1) {
      assert.equal(limiter.check('phone:+33600000001', 3, 60_000).allowed, true);
    }
    const blocked = limiter.check('phone:+33600000001', 3, 60_000);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSec >= 1);
  });

  it('detects Gmail SMTP config automatically and falls back to sandbox when unconfigured', () => {
    assert.equal(getEmailDeliveryMode({}), 'sandbox');
    assert.equal(getEmailDeliveryMode({ RESEND_API_KEY: 're_test_123' }), 'resend');

    const gmailCfg = resolveSmtpConfig({
      SMTP_USER: 'tangoemmanuel09@gmail.com',
      SMTP_PASS: 'app_password_test',
    });
    assert.ok(gmailCfg);
    assert.equal(gmailCfg.host, 'smtp.gmail.com');
    assert.equal(gmailCfg.port, 465);
    assert.equal(gmailCfg.secure, true);
    assert.equal(getEmailDeliveryMode({ SMTP_USER: 'a@gmail.com', SMTP_PASS: 'pw' }), 'smtp');
  });

  it('builds safe HTML and plain text OTP emails with escaped user input', () => {
    const mail = buildOtpEmailContent('+243 81 234 56 78 <script>', '482910', 'auth');
    assert.ok(mail.subject.includes('482910'));
    assert.ok(mail.text.includes('+243 81 234 56 78'));
    assert.ok(!mail.html.includes('<script>'));
    assert.ok(mail.html.includes('&lt;script&gt;'));

    const emailOnlyMail = buildOtpEmailContent('alice@exemple.fr', '123456', 'auth');
    assert.ok(emailOnlyMail.text.includes('alice@exemple.fr'));
    assert.ok(!emailOnlyMail.html.includes('associée au numéro'));
  });

  it('resolves a writable SQLite data directory with automatic fallback', async () => {
    const { resolveWritableDataDir } = await import('./db.ts');
    const prev = process.env.MASOLO_DATA_DIR;
    try {
      process.env.MASOLO_DATA_DIR = '/dev/null/masolo_ro_test';
      const resolved = resolveWritableDataDir();
      assert.ok(resolved.length > 0);
      assert.notEqual(resolved, '/dev/null/masolo_ro_test');
    } finally {
      if (prev === undefined) delete process.env.MASOLO_DATA_DIR;
      else process.env.MASOLO_DATA_DIR = prev;
    }
  });
});


