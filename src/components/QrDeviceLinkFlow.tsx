import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Laptop,
  Lock,
  Mail,
  Monitor,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import {
  api,
  setAccessToken,
  type DeviceLinkCreateResponse,
} from '../services/api';
import type { DeviceLinkRequestPreview, UserProfile } from '../utils/chatLogic';

interface SecondaryQrLinkCardProps {
  onLinked: (user: UserProfile, requiresOnboarding: boolean) => Promise<void> | void;
  onBack?: () => void;
}

export function SecondaryQrLinkCard({ onLinked, onBack }: SecondaryQrLinkCardProps) {
  const [challenge, setChallenge] = useState<DeviceLinkCreateResponse | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [status, setStatus] = useState<'loading' | 'pending' | 'expired' | 'rejected' | 'approved' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const createChallenge = useCallback(async () => {
    setStatus('loading');
    setErrorMsg(null);
    try {
      const res = await api.createDeviceLink();
      setChallenge(res);
      setNowTick(Date.now());
      const dataUrl = await QRCode.toDataURL(res.qrPayload, {
        width: 240,
        margin: 2,
        color: {
          dark: '#172B3A',
          light: '#FFFFFF',
        },
      });
      setQrDataUrl(dataUrl);
      setStatus('pending');
    } catch (err) {
      setStatus('error');
      setErrorMsg(
        err instanceof Error ? err.message : 'Impossible de générer le QR Code de liaison.'
      );
    }
  }, []);

  useEffect(() => {
    void createChallenge();
  }, [createChallenge]);

  useEffect(() => {
    if (status !== 'pending' || !challenge) return;
    const tickTimer = window.setInterval(() => {
      const now = Date.now();
      setNowTick(now);
      if (challenge.expiresAt <= now) {
        setStatus('expired');
      }
    }, 1000);
    return () => window.clearInterval(tickTimer);
  }, [status, challenge]);

  useEffect(() => {
    if (status !== 'pending' || !challenge) return;
    let active = true;
    const poll = async () => {
      try {
        const res = await api.pollDeviceLinkStatus(challenge.linkId, challenge.pollToken);
        if (!active) return;
        if (res.status === 'approved') {
          setStatus('approved');
          setAccessToken(res.accessToken);
          await onLinked(res.user, res.requiresOnboarding);
          return;
        }
        if (res.status === 'expired' || res.status === 'rejected' || res.status === 'consumed') {
          setStatus(res.status === 'rejected' ? 'rejected' : 'expired');
        }
      } catch {
        // retry on next interval unless cancelled
      }
    };
    const timer = window.setInterval(() => {
      void poll();
    }, 1800);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [status, challenge, onLinked]);

  const remainingSec = challenge
    ? Math.max(0, Math.ceil((challenge.expiresAt - nowTick) / 1000))
    : 0;

  const handleCopyPayload = async () => {
    if (!challenge?.qrPayload) return;
    try {
      await navigator.clipboard.writeText(challenge.qrPayload);
      setCopiedPayload(true);
      window.setTimeout(() => setCopiedPayload(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="p-6 sm:p-10 max-w-2xl mx-auto space-y-5">
      <div className="flex items-center gap-3">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="Retour à l’accueil"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#202C33]"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        )}
        <div>
          <h1 className="text-xl font-bold text-[#172B3A] dark:text-[#E9EDEF]">
            Connecter un appareil par QR Code
          </h1>
          <p className="text-xs text-[#667085] dark:text-[#8696A0]">
            Scannez ce code depuis votre téléphone principal dans Paramètres &gt; Appareils connectés.
          </p>
        </div>
      </div>

      <div className="grid sm:grid-cols-12 gap-5 items-center rounded-2xl bg-[#F3F5F6] dark:bg-[#182229] border border-[#E2E8F0] dark:border-[#2A3942] p-5">
        <div className="sm:col-span-5 flex flex-col items-center justify-center gap-2.5">
          <div className="w-52 h-52 rounded-2xl bg-white p-3 shadow-sm border border-[#E2E8F0] flex items-center justify-center relative">
            {status === 'loading' ? (
              <div className="text-xs font-medium text-[#667085]">Génération du QR…</div>
            ) : qrDataUrl && status === 'pending' ? (
              <img
                src={qrDataUrl}
                alt="QR Code de connexion MasoloApp"
                className="w-full h-full object-contain"
              />
            ) : status === 'approved' ? (
              <div className="text-center space-y-2 text-[#087F69]">
                <CheckCircle2 className="w-10 h-10 mx-auto" />
                <div className="text-xs font-bold">Appareil autorisé !</div>
              </div>
            ) : (
              <div className="text-center space-y-2 p-2">
                <QrCode className="w-9 h-9 mx-auto text-[#667085]" />
                <p className="text-xs font-semibold text-[#172B3A]">
                  {status === 'rejected' ? 'Demande refusée' : 'QR Code expiré'}
                </p>
                <button
                  type="button"
                  onClick={() => void createChallenge()}
                  className="px-3 py-1.5 rounded-lg bg-[#087F69] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Renouveler</span>
                </button>
              </div>
            )}
          </div>

          {challenge && status === 'pending' && (
            <div className="flex items-center gap-2 text-xs text-[#667085] dark:text-[#AEBAC1] tabular-nums">
              <Clock className="w-3.5 h-3.5 text-[#087F69] dark:text-[#00A884]" />
              <span>
                Valable {Math.floor(remainingSec / 60)}:
                {String(remainingSec % 60).padStart(2, '0')}
              </span>
            </div>
          )}
        </div>

        <div className="sm:col-span-7 space-y-3.5">
          <ol className="space-y-2 text-xs text-[#172B3A] dark:text-[#E9EDEF] list-decimal list-inside leading-relaxed">
            <li>Ouvrez MasoloApp sur votre appareil principal déjà connecté.</li>
            <li>
              Accédez à <strong>Paramètres &gt; Appareils connectés</strong> puis touchez{' '}
              <strong>Connecter un appareil</strong>.
            </li>
            <li>
              Scannez ce QR code ou collez le code ci-dessous, puis confirmez l’autorisation.
            </li>
          </ol>

          {challenge && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-[#667085] dark:text-[#8696A0]">
                Code de liaison temporaire (copiable)
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  aria-label="Code de liaison QR MasoloApp"
                  data-testid="qr-link-payload"
                  value={challenge.qrPayload}
                  className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-white dark:bg-[#111B21] border border-[#E2E8F0] dark:border-[#2A3942] text-[11px] font-mono text-[#172B3A] dark:text-[#E9EDEF]"
                />
                <button
                  type="button"
                  onClick={() => void handleCopyPayload()}
                  className="px-3 h-9 rounded-lg bg-white dark:bg-[#111B21] border border-[#E2E8F0] dark:border-[#2A3942] text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF] inline-flex items-center gap-1.5 shrink-0 hover:bg-[#F3F5F6]"
                >
                  {copiedPayload ? (
                    <Check className="w-3.5 h-3.5 text-[#087F69]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedPayload ? 'Copié' : 'Copier'}</span>
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {errorMsg}
            </p>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-[#667085] dark:text-[#8696A0]">
              Usage unique · Chiffrement de session temporaire
            </span>
            <button
              type="button"
              onClick={() => void createChallenge()}
              className="text-xs font-semibold text-[#087F69] dark:text-[#00A884] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
              <span>Renouveler le QR</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ApproveQrDeviceModalProps {
  preview: DeviceLinkRequestPreview;
  secret: string;
  onApproved: (sessionId: string) => Promise<void> | void;
  onRejected: () => void;
  onClose: () => void;
}

export function ApproveQrDeviceModal({
  preview,
  secret,
  onApproved,
  onRejected,
  onClose,
}: ApproveQrDeviceModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const DeviceIcon =
    preview.deviceType === 'mobile'
      ? Smartphone
      : preview.deviceType === 'desktop'
        ? Monitor
        : Laptop;

  const handleApprove = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await api.approveDeviceLink(preview.linkId, secret);
      await onApproved(res.sessionId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Impossible d’autoriser cet appareil.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async () => {
    setSubmitting(true);
    try {
      await api.rejectDeviceLink(preview.linkId, secret);
    } catch {
      // ignore
    } finally {
      setSubmitting(false);
      onRejected();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Confirmer la connexion d’un appareil"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#111B21] border border-[#E2E8F0] dark:border-[#222E35] shadow-2xl overflow-hidden">
        <header className="px-5 py-4 border-b border-[#E2E8F0] dark:border-[#222E35] flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-[#172B3A] dark:text-[#E9EDEF]">
            <ShieldCheck className="w-5 h-5 text-[#087F69] dark:text-[#00A884]" />
            <span>Autoriser ce nouvel appareil ?</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#667085] hover:bg-[#F3F5F6] dark:hover:bg-[#202C33]"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="p-5 space-y-4">
          <div className="p-4 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] flex items-center justify-center shrink-0">
              <DeviceIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-1 text-xs">
              <div className="text-sm font-bold text-[#172B3A] dark:text-[#E9EDEF]">
                {preview.deviceName}
              </div>
              <div className="text-[#667085] dark:text-[#AEBAC1]">
                Système : <strong>{preview.osName}</strong> · Navigateur :{' '}
                <strong>{preview.browserName}</strong>
              </div>
              <div className="text-[#667085] dark:text-[#AEBAC1] font-mono-tabular">
                IP : {preview.ipAddress} · {new Date(preview.createdAt).toLocaleTimeString('fr-FR')}
              </div>
            </div>
          </div>

          <p className="text-xs text-[#667085] dark:text-[#8696A0] leading-relaxed">
            Cet appareil pourra consulter vos discussions, contacts et médias synchronisés. Vous
            pourrez le déconnecter à distance à tout moment.
          </p>

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-xs font-medium text-red-700 dark:text-red-300"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleReject()}
              className="px-4 h-10 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF] hover:bg-[#E5E9EC]"
            >
              Refuser
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleApprove()}
              className="px-5 h-10 rounded-xl bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-xs font-semibold hover:opacity-95 disabled:opacity-50"
            >
              {submitting ? 'Autorisation…' : 'Confirmer la connexion'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ReauthModalProps {
  profile: UserProfile;
  reason?: string;
  onSuccess: () => Promise<void> | void;
  onClose: () => void;
}

export function ReauthModal({ profile, reason, onSuccess, onClose }: ReauthModalProps) {
  const [method, setMethod] = useState<'password' | 'pin' | 'otp'>(
    profile.hasPassword ? 'password' : profile.twoFactorEnabled ? 'pin' : 'otp'
  );
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [otpChallengeId, setOtpChallengeId] = useState<string | null>(null);
  const [otpSandboxCode, setOtpSandboxCode] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const requestEmailOtp = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.reauthenticate({ requestOtp: true });
      if (res.challengeId) {
        setOtpChallengeId(res.challengeId);
        setOtpSandboxCode(res.sandboxCode ?? null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Envoi du code impossible.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const payload =
        method === 'password'
          ? { password }
          : method === 'pin'
            ? { pin }
            : { challengeId: otpChallengeId ?? undefined, code: otpCode };
      await api.reauthenticate(payload);
      await onSuccess();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Vérification refusée.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Vérification de sécurité requise"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#111B21] border border-[#E2E8F0] dark:border-[#222E35] shadow-2xl overflow-hidden">
        <header className="px-5 py-4 border-b border-[#E2E8F0] dark:border-[#222E35] flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-[#172B3A] dark:text-[#E9EDEF]">
            <ShieldAlert className="w-5 h-5 text-amber-600" />
            <span>Confirmation de sécurité requise</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#667085] hover:bg-[#F3F5F6] dark:hover:bg-[#202C33]"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="p-5 space-y-4">
          <p className="text-xs text-[#667085] dark:text-[#8696A0] leading-relaxed">
            {reason ||
              'Par sécurité, confirmez votre identité avant de réaliser cette opération sensible.'}
          </p>

          <div className="flex flex-wrap gap-1.5">
            {profile.hasPassword && (
              <button
                type="button"
                onClick={() => {
                  setMethod('password');
                  setErrorMsg(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                  method === 'password'
                    ? 'bg-[#DDF7E5] text-[#087F69]'
                    : 'bg-[#F3F5F6] dark:bg-[#202C33] text-[#667085]'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Mot de passe</span>
              </button>
            )}
            {profile.twoFactorEnabled && (
              <button
                type="button"
                onClick={() => {
                  setMethod('pin');
                  setErrorMsg(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                  method === 'pin'
                    ? 'bg-[#DDF7E5] text-[#087F69]'
                    : 'bg-[#F3F5F6] dark:bg-[#202C33] text-[#667085]'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Code PIN 2FA</span>
              </button>
            )}
            {profile.email && (
              <button
                type="button"
                onClick={() => {
                  setMethod('otp');
                  setErrorMsg(null);
                  if (!otpChallengeId) void requestEmailOtp();
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                  method === 'otp'
                    ? 'bg-[#DDF7E5] text-[#087F69]'
                    : 'bg-[#F3F5F6] dark:bg-[#202C33] text-[#667085]'
                }`}
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Code par e-mail</span>
              </button>
            )}
          </div>

          {method === 'password' && (
            <input
              type="password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSubmit();
              }}
              placeholder="Votre mot de passe actuel"
              className="w-full h-10 px-3.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
            />
          )}

          {method === 'pin' && (
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D+/g, ''))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSubmit();
              }}
              placeholder="Code PIN 2FA (4 à 6 chiffres)"
              className="w-full h-10 px-3.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
            />
          )}

          {method === 'otp' && (
            <div className="space-y-2.5">
              {!otpChallengeId ? (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void requestEmailOtp()}
                  className="w-full h-10 rounded-xl bg-[#DDF7E5] text-[#087F69] text-xs font-semibold"
                >
                  {loading ? 'Envoi…' : `Envoyer un code vers ${profile.email}`}
                </button>
              ) : (
                <>
                  {otpSandboxCode && (
                    <div className="p-2.5 rounded-lg bg-[#DDF7E5] text-xs text-[#087F69] flex items-center justify-between gap-2">
                      <span>
                        Aperçu code : <strong className="font-mono">{otpSandboxCode}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setOtpCode(otpSandboxCode)}
                        className="px-2 py-1 rounded bg-[#087F69] text-white text-[11px] font-semibold"
                      >
                        Remplir
                      </button>
                    </div>
                  )}
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D+/g, ''))}
                    placeholder="Code à 6 chiffres reçu par e-mail"
                    className="w-full h-10 px-3.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                  />
                </>
              )}
            </div>
          )}

          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {errorMsg}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 h-10 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF]"
            >
              Annuler
            </button>
            <button
              type="button"
              disabled={
                loading ||
                (method === 'password' && !password) ||
                (method === 'pin' && pin.length < 4) ||
                (method === 'otp' && (!otpChallengeId || otpCode.length !== 6))
              }
              onClick={() => void handleSubmit()}
              className="px-5 h-10 rounded-xl bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-xs font-semibold disabled:opacity-45"
            >
              {loading ? 'Vérification…' : 'Confirmer'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
