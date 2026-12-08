import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  AtSign,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  api,
  ApiError,
  type InvitePreviewResponse,
  type OtpRequestResponse,
  type TwoFactorChallengeResponse,
} from '../services/api';
import type { Participant, UserProfile } from '../utils/chatLogic';
import {
  COUNTRIES,
  findCountryByIso,
  normalizeToE164,
  validateOptionalEmail,
  validatePasswordStrength,
  validateUsername,
} from '../utils/phone';
import { ASSETS } from '../data/seedData';
import { Avatar } from './Avatar';
import { BrandLogo } from './BrandLogo';
import { QrScannerBox } from './QrScannerBox';
import { SecondaryQrLinkCard } from './QrDeviceLinkFlow';
import { WebMobileLinksCard } from './PWAInstallBanner';

export type OnboardingStep = 'welcome' | 'phone' | 'otp' | 'profile' | 'contacts' | 'qr_link';

interface OnboardingFlowProps {
  initialStep?: OnboardingStep;
  initialUser?: UserProfile | null;
  initialInvite?: InvitePreviewResponse['inviter'] | null;
  onInviteResolved?: (handle: string, qrToken?: string) => void;
  onComplete: (user: UserProfile) => void;
  onSwitchAccount?: () => void;
}

const AVATAR_PRESETS = [ASSETS.userSelf, ASSETS.camille, ASSETS.thomas, ASSETS.lea];

export function OnboardingFlow({
  initialStep = 'welcome',
  initialUser = null,
  initialInvite = null,
  onInviteResolved,
  onComplete,
  onSwitchAccount,
}: OnboardingFlowProps) {
  const [step, setStep] = useState<OnboardingStep>(initialStep);
  const [mode, setMode] = useState<'auth' | 'recovery' | 'password_reset'>('auth');
  const [authMethod, setAuthMethod] = useState<
    'email_otp' | 'phone_otp' | 'email_login' | 'email_register'
  >('email_otp');
  const [activeInvite, setActiveInvite] = useState<InvitePreviewResponse['inviter'] | null>(
    initialInvite
  );
  const [showWelcomeScanner, setShowWelcomeScanner] = useState(false);
  const [scannerStatus, setScannerStatus] = useState<string | null>(null);

  useEffect(() => {
    if (initialInvite) {
      setActiveInvite(initialInvite);
    }
  }, [initialInvite]);

  // Screen 2: Country, Phone & Email/Password
  const [countryIso, setCountryIso] = useState('FR');
  const [phoneInput, setPhoneInput] = useState('');
  const [emailOtpInput, setEmailOtpInput] = useState('');
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resetSuccessNotice, setResetSuccessNotice] = useState<string | null>(null);
  const [newResetPassword, setNewResetPassword] = useState('');

  // Email Registration direct fields
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regFirstName, setRegFirstName] = useState('');
  const [regLastName, setRegLastName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPhone, setRegPhone] = useState('');

  // Optional 2FA PIN challenge
  const [twoFactorState, setTwoFactorState] = useState<TwoFactorChallengeResponse | null>(null);
  const [pinInput, setPinInput] = useState('');

  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [submittingPhone, setSubmittingPhone] = useState(false);

  // Screen 3: OTP Challenge
  const [challenge, setChallenge] = useState<OtpRequestResponse | null>(null);
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  // Screen 4: Profile Setup
  const [authedUser, setAuthedUser] = useState<UserProfile | null>(initialUser);
  const [firstName, setFirstName] = useState(initialUser?.firstName ?? '');
  const [lastName, setLastName] = useState(initialUser?.lastName ?? '');
  const [username, setUsername] = useState(initialUser?.username ?? '');
  const [usernameStatus, setUsernameStatus] = useState<{
    checking: boolean;
    available: boolean | null;
    message?: string;
  }>({ checking: false, available: null });
  const [bio, setBio] = useState(initialUser?.about ?? 'Disponible sur MasoloApp');
  const [email, setEmail] = useState(initialUser?.email ?? '');
  const [birthDate, setBirthDate] = useState(initialUser?.birthDate ?? '');
  const [optionalPassword, setOptionalPassword] = useState('');
  const [avatarUrl, setAvatarUrl] = useState(initialUser?.avatarUrl ?? '');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);

  // Screen 5: Contacts permission
  const [suggestedContacts, setSuggestedContacts] = useState<Participant[]>([]);
  const [finishingContacts, setFinishingContacts] = useState(false);

  const selectedCountry = findCountryByIso(countryIso);
  const phonePreview = normalizeToE164(countryIso, phoneInput);

  useEffect(() => {
    if (step !== 'otp') return;
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [step]);

  useEffect(() => {
    if (step !== 'profile') return;
    const clean = username.trim();
    if (!clean) {
      setUsernameStatus({ checking: false, available: null });
      return;
    }

    const localCheck = validateUsername(clean);
    if (!localCheck.valid) {
      setUsernameStatus({ checking: false, available: false, message: localCheck.error });
      return;
    }

    let cancelled = false;
    setUsernameStatus({ checking: true, available: null });
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.checkUsernameAvailable(localCheck.normalized);
        if (!cancelled) {
          setUsernameStatus({
            checking: false,
            available: res.available,
            message: res.available
              ? `@${res.normalized} est disponible`
              : res.error ?? 'Nom d’utilisateur déjà utilisé.',
          });
        }
      } catch {
        if (!cancelled) {
          setUsernameStatus({ checking: false, available: null });
        }
      }
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username, step]);

  useEffect(() => {
    if (step !== 'contacts') return;
    api
      .fetchContacts()
      .then((res) => setSuggestedContacts(res.directory.slice(0, 4)))
      .catch(() => {});
  }, [step]);

  useEffect(() => {
    if (step !== 'profile') return;
    if (!email && (authedUser?.email || challenge?.email)) {
      setEmail(authedUser?.email || challenge?.email || '');
    }
  }, [step, email, authedUser?.email, challenge?.email]);

  useEffect(() => {
    if (initialInvite) {
      setActiveInvite(initialInvite);
    }
  }, [initialInvite]);

  const handleRequestOtp = async () => {
    setPhoneError(null);
    setResetSuccessNotice(null);

    const requiresPhone = mode === 'auth' && authMethod === 'phone_otp';
    const hasPhone = Boolean(phoneInput.trim());

    if (requiresPhone || hasPhone) {
      const check = normalizeToE164(countryIso, phoneInput);
      if (!check.valid) {
        setPhoneError(check.error ?? 'Numéro de téléphone invalide.');
        return;
      }
    }

    const emailCheck = validateOptionalEmail(emailOtpInput);
    if (!emailOtpInput.trim() || !emailCheck.valid) {
      setPhoneError(
        emailCheck.error ||
          'Veuillez saisir une adresse e-mail valide pour recevoir votre code à 6 chiffres.'
      );
      return;
    }

    setSubmittingPhone(true);
    try {
      const res = await api.requestOtp({
        countryCode: countryIso,
        phone: requiresPhone || hasPhone ? phoneInput.trim() : undefined,
        email: emailCheck.normalized,
        deliveryChannel: 'email',
        purpose: mode,
      });
      setChallenge(res);
      setOtpDigits(['', '', '', '', '', '']);
      setNewResetPassword('');
      setOtpError(null);
      setNowTick(Date.now());
      setStep('otp');
      window.setTimeout(() => otpInputRefs.current[0]?.focus(), 80);
    } catch (err) {
      setPhoneError(
        err instanceof ApiError ? err.message : 'Échec de l’envoi du code par e-mail.'
      );
    } finally {
      setSubmittingPhone(false);
    }
  };

  const handleEmailPasswordLogin = async () => {
    setPhoneError(null);
    if (!loginIdentifier.trim() || !loginPassword) {
      setPhoneError('Saisissez votre e-mail, téléphone ou @nom et votre mot de passe.');
      return;
    }
    setSubmittingPhone(true);
    try {
      const res = await api.loginWithPassword({
        identifier: loginIdentifier.trim(),
        password: loginPassword,
      });
      if ('requiresEmailVerification' in res && res.requiresEmailVerification) {
        setChallenge(res.otpChallenge);
        setOtpDigits(['', '', '', '', '', '']);
        setOtpError(null);
        setNowTick(Date.now());
        setMode('auth');
        setStep('otp');
        window.setTimeout(() => otpInputRefs.current[0]?.focus(), 80);
        return;
      }
      if ('requires2fa' in res && res.requires2fa) {
        setTwoFactorState(res);
        setPinInput('');
        return;
      }
      if ('user' in res) {
        setAuthedUser(res.user);
        if (res.requiresOnboarding) {
          setStep('profile');
        } else {
          onComplete(res.user);
        }
      }
    } catch (err) {
      setPhoneError(err instanceof Error ? err.message : 'Connexion impossible.');
    } finally {
      setSubmittingPhone(false);
    }
  };

  const handleEmailRegister = async () => {
    setPhoneError(null);
    const emailCheck = validateOptionalEmail(regEmail);
    if (!regEmail.trim() || !emailCheck.valid) {
      setPhoneError(emailCheck.error || 'Adresse e-mail valide requise.');
      return;
    }
    const pwdCheck = validatePasswordStrength(regPassword);
    if (!pwdCheck.valid) {
      setPhoneError(pwdCheck.error ?? 'Mot de passe trop faible.');
      return;
    }
    if (!regFirstName.trim() || !regLastName.trim()) {
      setPhoneError('Veuillez renseigner votre prénom et votre nom.');
      return;
    }
    const unameCheck = validateUsername(regUsername);
    if (!unameCheck.valid) {
      setPhoneError(unameCheck.error ?? 'Nom d’utilisateur invalide.');
      return;
    }

    setSubmittingPhone(true);
    try {
      const res = await api.registerByEmail({
        email: emailCheck.normalized,
        password: regPassword,
        firstName: regFirstName.trim(),
        lastName: regLastName.trim(),
        username: unameCheck.normalized,
        countryCode: countryIso,
        phone: regPhone.trim() || undefined,
      });
      if ('requiresEmailVerification' in res && res.requiresEmailVerification) {
        setChallenge(res.otpChallenge);
        setOtpDigits(['', '', '', '', '', '']);
        setOtpError(null);
        setNowTick(Date.now());
        setMode('auth');
        setStep('otp');
        window.setTimeout(() => otpInputRefs.current[0]?.focus(), 80);
        return;
      }
      if ('user' in res) {
        setAuthedUser(res.user);
        setStep('contacts');
      }
    } catch (err) {
      setPhoneError(err instanceof Error ? err.message : 'Création de compte impossible.');
    } finally {
      setSubmittingPhone(false);
    }
  };

  const handleVerifyTwoFactor = async () => {
    if (!twoFactorState) return;
    setPhoneError(null);
    setOtpError(null);
    setSubmittingPhone(true);
    try {
      const res = await api.verifyTwoFactor({
        twoFactorChallengeId: twoFactorState.twoFactorChallengeId,
        twoFactorToken: twoFactorState.twoFactorToken,
        pin: pinInput.trim(),
      });
      setTwoFactorState(null);
      setAuthedUser(res.user);
      if (res.requiresOnboarding) {
        setStep('profile');
      } else {
        onComplete(res.user);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Code PIN incorrect.';
      setPhoneError(msg);
      setOtpError(msg);
    } finally {
      setSubmittingPhone(false);
    }
  };

  const handleVerifyOtp = async (overrideCode?: string) => {
    if (!challenge) return;
    const code = overrideCode ?? otpDigits.join('');
    if (code.length !== 6) {
      setOtpError('Veuillez saisir les 6 chiffres du code reçu par e-mail.');
      return;
    }

    if (mode === 'password_reset') {
      const pwdCheck = validatePasswordStrength(newResetPassword);
      if (!pwdCheck.valid) {
        setOtpError(pwdCheck.error ?? 'Veuillez définir un nouveau mot de passe valide.');
        return;
      }
      setOtpError(null);
      setVerifyingOtp(true);
      try {
        await api.confirmPasswordReset({
          challengeId: challenge.challengeId,
          code,
          newPassword: newResetPassword,
        });
        setMode('auth');
        setAuthMethod('email_login');
        setLoginIdentifier(challenge.email || challenge.phoneE164);
        setLoginPassword('');
        setResetSuccessNotice(
          'Mot de passe réinitialisé avec succès. Connectez-vous avec votre nouveau mot de passe.'
        );
        setStep('phone');
      } catch (err) {
        setOtpError(err instanceof Error ? err.message : 'Impossible de réinitialiser le mot de passe.');
      } finally {
        setVerifyingOtp(false);
      }
      return;
    }

    setOtpError(null);
    setVerifyingOtp(true);
    try {
      const res = await api.verifyOtp({
        challengeId: challenge.challengeId,
        code,
        countryCode: countryIso,
      });
      if ('requires2fa' in res && res.requires2fa) {
        setTwoFactorState(res);
        setPinInput('');
        return;
      }
      if ('user' in res) {
        setAuthedUser(res.user);
        setEmail(res.user.email || challenge.email || '');
        if (res.requiresOnboarding) {
          setStep('profile');
        } else {
          onComplete(res.user);
        }
      }
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Code invalide.');
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleResendOtp = async () => {
    if (!challenge) return;
    setOtpError(null);
    setSubmittingPhone(true);
    try {
      const res = await api.requestOtp({
        countryCode: countryIso,
        phone: challenge.phoneFormatted ? phoneInput.trim() || challenge.phoneFormatted : undefined,
        email: challenge.email || emailOtpInput.trim(),
        deliveryChannel: 'email',
        purpose: authMethod === 'email_register' ? 'email_verify' : mode,
      });
      setChallenge(res);
      setOtpDigits(['', '', '', '', '', '']);
      setNowTick(Date.now());
      otpInputRefs.current[0]?.focus();
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Impossible de renvoyer le code.');
    } finally {
      setSubmittingPhone(false);
    }
  };

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 3.5 * 1024 * 1024) {
      setProfileError('La photo ne doit pas dépasser 3,5 Mo.');
      return;
    }

    setUploadingAvatar(true);
    setProfileError(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === 'string'
            ? resolve(reader.result)
            : reject(new Error('Lecture impossible'));
        reader.onerror = () => reject(new Error('Lecture impossible'));
        reader.readAsDataURL(file);
      });
      const uploaded = await api.uploadMedia(dataUrl, file.name);
      setAvatarUrl(uploaded.url);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Échec du téléversement.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async () => {
    setProfileError(null);
    if (!firstName.trim() || !lastName.trim()) {
      setProfileError('Veuillez renseigner votre prénom et votre nom.');
      return;
    }
    const unameCheck = validateUsername(username);
    if (!unameCheck.valid) {
      setProfileError(unameCheck.error ?? 'Nom d’utilisateur invalide.');
      return;
    }
    if (usernameStatus.available === false) {
      setProfileError(usernameStatus.message ?? 'Ce nom d’utilisateur est indisponible.');
      return;
    }
    const emailCheck = validateOptionalEmail(email);
    if (!emailCheck.valid) {
      setProfileError(emailCheck.error ?? 'Adresse e-mail invalide.');
      return;
    }
    if (optionalPassword.trim()) {
      const pwdCheck = validatePasswordStrength(optionalPassword);
      if (!pwdCheck.valid) {
        setProfileError(pwdCheck.error ?? 'Mot de passe trop faible.');
        return;
      }
    }

    setSavingProfile(true);
    try {
      const res = await api.completeProfile({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        username: unameCheck.normalized,
        bio: bio.trim(),
        email: emailCheck.normalized,
        birthDate: birthDate.trim(),
        avatarUrl,
      });
      let finalUser = res.user;
      if (optionalPassword.trim()) {
        const sec = await api.updateSecurity({ newPassword: optionalPassword });
        finalUser = sec.user;
      }
      setAuthedUser(finalUser);
      setStep('contacts');
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Erreur lors de la création du profil.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleFinishContactsStep = async (granted: boolean) => {
    setFinishingContacts(true);
    try {
      const res = await api.setContactsPermission(granted);
      onComplete(res.user);
    } catch {
      if (authedUser) onComplete(authedUser);
    } finally {
      setFinishingContacts(false);
    }
  };

  const resendRemainingSec = challenge
    ? Math.max(0, Math.ceil((challenge.resendAvailableAt - nowTick) / 1000))
    : 0;
  const expiresRemainingSec = challenge
    ? Math.max(0, Math.ceil((challenge.expiresAt - nowTick) / 1000))
    : 0;

  const stepNumber =
    step === 'welcome'
      ? 1
      : step === 'phone' || step === 'qr_link'
        ? 2
        : step === 'otp'
          ? 3
          : step === 'profile'
            ? 4
            : 5;

  return (
    <div className="min-h-screen w-full bg-[#F3F5F6] dark:bg-[#0B141A] flex flex-col items-center justify-center p-4 sm:p-6 overflow-y-auto">
      {/* Subtle Top Brand Bar */}
      <div className="w-full max-w-[940px] flex items-center justify-between gap-3 mb-4 px-1">
        <BrandLogo size={38} showWordmark subtitle="Les échanges qui nous rapprochent" />

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-medium text-[#667085] dark:text-[#8696A0] tabular-nums whitespace-nowrap shrink-0">
            Étape {stepNumber} / 5
          </span>
          <div className="flex items-center gap-1" aria-hidden="true">
            {[1, 2, 3, 4, 5].map((idx) => (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all ${
                  idx <= stepNumber
                    ? 'w-5 bg-[#087F69] dark:bg-[#00A884]'
                    : 'w-2 bg-[#D1D7DB] dark:bg-[#2A3942]'
                }`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Main Card */}
      <div className="w-full max-w-[940px] rounded-3xl bg-white dark:bg-[#111B21] border border-[#172B3A]/10 dark:border-[#2A3942] shadow-lg overflow-hidden">
        {/* Optional 2FA Verification Overlay Step */}
        {twoFactorState ? (
          <div className="p-6 sm:p-10 max-w-md mx-auto space-y-5 text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] flex items-center justify-center">
              <Lock className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#172B3A] dark:text-[#E9EDEF]">
                Vérification en deux étapes
              </h1>
              <p className="text-xs text-[#667085] dark:text-[#8696A0] mt-1">
                Saisissez votre code PIN de sécurité MasoloApp (4 à 6 chiffres).
              </p>
            </div>
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              autoFocus
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value.replace(/\D+/g, ''));
                setPhoneError(null);
                setOtpError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleVerifyTwoFactor();
              }}
              placeholder="••••"
              className="w-full h-12 text-center text-xl tracking-[0.4em] font-mono-tabular rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
            />
            {(phoneError || otpError) && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-xs font-medium text-red-700 dark:text-red-300">
                {phoneError || otpError}
              </div>
            )}
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setTwoFactorState(null)}
                className="px-4 h-11 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF]"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={submittingPhone || pinInput.length < 4}
                onClick={() => void handleVerifyTwoFactor()}
                className="flex-1 h-11 rounded-xl bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-sm font-semibold disabled:opacity-50"
              >
                {submittingPhone ? 'Vérification…' : 'Déverrouiller'}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* ================================================================ */}
            {/* ÉCRAN 1 : BIENVENUE SUR MASOLOAPP                                */}
            {/* ================================================================ */}
            {step === 'welcome' && (
              <div className="grid md:grid-cols-12">
                <div className="md:col-span-5 bg-[#087F69] dark:bg-[#182229] text-white p-8 sm:p-10 flex flex-col justify-between gap-8">
                  <div className="space-y-4">
                    <div className="w-14 h-14 rounded-2xl bg-white/15 backdrop-blur-xs flex items-center justify-center">
                      <ShieldCheck className="w-8 h-8 text-white" />
                    </div>
                    <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight">
                      Bienvenue sur MasoloApp
                    </h1>
                    <p className="text-sm text-white/90 leading-relaxed">
                      <strong>Les échanges qui nous rapprochent.</strong> Messagerie temps réel,
                      appels audio/vidéo WebRTC, traduction multilingue instantanée et Assistant IA
                      Gemini intégré.
                    </p>
                  </div>

                  <div className="space-y-3 text-xs text-white/90 border-t border-white/15 pt-5">
                    <div className="flex items-center gap-2.5">
                      <Mail className="w-4 h-4 shrink-0 text-[#DDF7E5]" />
                      <span>Accès immédiat par adresse e-mail (sans numéro obligatoire)</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <QrCode className="w-4 h-4 shrink-0 text-[#DDF7E5]" />
                      <span>Connexion rapide via QR code ou lien d’invitation partagé</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Smartphone className="w-4 h-4 shrink-0 text-[#DDF7E5]" />
                      <span>Discutez avec tous les comptes inscrits par e-mail ou téléphone</span>
                    </div>
                  </div>
                </div>

                <div className="md:col-span-7 p-8 sm:p-10 flex flex-col justify-center space-y-5">
                  {activeInvite && (
                    <div
                      data-testid="invite-preview-banner"
                      className="p-3.5 rounded-2xl bg-[#DDF7E5] dark:bg-[#00A884]/15 border border-[#087F69]/30 flex items-center gap-3"
                    >
                      <Avatar
                        name={activeInvite.name}
                        initials={activeInvite.initials}
                        avatarUrl={activeInvite.avatarUrl}
                        accentColor={activeInvite.accentColor}
                        size="md"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-[#087F69] dark:text-[#00A884]">
                          Invitation MasoloApp
                        </div>
                        <div className="text-sm font-bold text-[#172B3A] dark:text-[#E9EDEF] truncate">
                          {activeInvite.name}
                          {activeInvite.username ? ` (@${activeInvite.username})` : ''}
                        </div>
                        <p className="text-xs text-[#667085] dark:text-[#AEBAC1]">
                          Créez votre compte par e-mail pour démarrer la discussion automatiquement.
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#087F69] dark:text-[#00A884]">
                      Votre espace de communication
                    </span>
                    <h2 className="text-xl sm:text-2xl font-bold text-[#172B3A] dark:text-[#E9EDEF]">
                      Rejoignez vos proches en un instant
                    </h2>
                    <p className="text-sm text-[#667085] dark:text-[#8696A0] leading-relaxed">
                      Créez votre compte ou connectez-vous avec votre adresse e-mail, ou scannez un
                      QR code d’invitation pour échanger immédiatement avec les membres existants.
                    </p>
                  </div>

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('auth');
                        setAuthMethod('email_otp');
                        setPhoneError(null);
                        setResetSuccessNotice(null);
                        setStep('phone');
                      }}
                      className="w-full h-12 px-5 rounded-xl bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] font-semibold text-sm flex items-center justify-center gap-2 hover:opacity-95 transition-opacity"
                    >
                      <Mail className="w-4 h-4" />
                      <span>
                        {activeInvite
                          ? `Continuer par e-mail avec ${activeInvite.name}`
                          : 'Accéder par adresse e-mail'}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </button>

                    <div className="grid sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setShowWelcomeScanner(false);
                          setStep('qr_link');
                        }}
                        className="h-11 px-4 rounded-xl bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] font-semibold text-xs hover:opacity-90 transition-opacity flex items-center justify-center gap-2"
                      >
                        <QrCode className="w-4 h-4 shrink-0" />
                        <span>Connecter un appareil (QR)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMode('auth');
                          setAuthMethod('email_login');
                          setPhoneError(null);
                          setResetSuccessNotice(null);
                          setStep('phone');
                        }}
                        className="h-11 px-4 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-[#172B3A] dark:text-[#E9EDEF] font-medium text-xs hover:bg-[#E5E9EC] dark:hover:bg-[#2A3942] transition-colors flex items-center justify-center gap-2"
                      >
                        <Lock className="w-4 h-4 text-[#087F69] dark:text-[#00A884]" />
                        <span>Connexion par mot de passe</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setShowWelcomeScanner((v) => !v);
                          setScannerStatus(null);
                        }}
                        aria-expanded={showWelcomeScanner}
                        className="text-xs font-medium text-[#667085] dark:text-[#AEBAC1] hover:text-[#087F69] dark:hover:text-[#00A884] inline-flex items-center gap-1.5"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>Scanner QR / lien d’invitation contact</span>
                      </button>
                    </div>
                  </div>

                  {showWelcomeScanner && (
                    <div className="p-4 rounded-2xl bg-[#F3F5F6] dark:bg-[#182229] border border-[#E2E8F0] dark:border-[#2A3942] space-y-2.5">
                      <div className="text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
                        Scanner un QR code MasoloApp ou coller un lien partagé
                      </div>
                      <QrScannerBox
                        compact
                        submitLabel="Ouvrir"
                        onCancel={() => setShowWelcomeScanner(false)}
                        onResolved={(parsed) => {
                          setScannerStatus('Vérification de l’invitation…');
                          void api
                            .getInvitePreview(parsed.usernameOrId, parsed.qrToken)
                            .then((res) => {
                              if (res.valid && res.inviter) {
                                setActiveInvite(res.inviter);
                                onInviteResolved?.(
                                  res.inviter.username
                                    ? `@${res.inviter.username}`
                                    : res.inviter.id,
                                  parsed.qrToken
                                );
                                setShowWelcomeScanner(false);
                                setScannerStatus(null);
                              } else {
                                setScannerStatus(
                                  'Invitation introuvable ou profil masqué. Vérifiez le lien ou créez votre compte par e-mail.'
                                );
                              }
                            })
                            .catch(() => {
                              setScannerStatus(
                                'Impossible de vérifier ce lien d’invitation pour le moment.'
                              );
                            });
                        }}
                      />
                      {scannerStatus && (
                        <p className="text-xs text-[#667085] dark:text-[#AEBAC1]">{scannerStatus}</p>
                      )}
                    </div>
                  )}

                  <WebMobileLinksCard compact />

                  <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] dark:border-[#222E35] text-xs text-[#667085] dark:text-[#8696A0]">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('auth');
                        setAuthMethod('phone_otp');
                        setPhoneError(null);
                        setResetSuccessNotice(null);
                        setStep('phone');
                      }}
                      className="text-[#667085] dark:text-[#8696A0] hover:text-[#087F69] dark:hover:text-[#00A884] font-medium inline-flex items-center gap-1"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>Ou avec mon numéro de téléphone</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('recovery');
                        setPhoneError(null);
                        setResetSuccessNotice(null);
                        setStep('phone');
                      }}
                      className="text-[#087F69] dark:text-[#00A884] font-semibold hover:underline inline-flex items-center gap-1"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Récupérer un compte</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ================================================================ */}
            {/* ÉCRAN 1B : CONNEXION D'UN APPAREIL SECONDAIRE PAR QR CODE        */}
            {/* ================================================================ */}
            {step === 'qr_link' && (
              <SecondaryQrLinkCard
                onBack={() => setStep('welcome')}
                onLinked={(linkedUser, requiresOnboarding) => {
                  setAuthedUser(linkedUser);
                  if (requiresOnboarding) {
                    setStep('profile');
                  } else {
                    onComplete(linkedUser);
                  }
                }}
              />
            )}

            {/* ================================================================ */}
            {/* ÉCRAN 2 : AUTHENTIFICATION (E-MAIL OTP / TÉLÉPHONE / MOT DE PASSE) */}
            {/* ================================================================ */}
            {step === 'phone' && (
              <div className="p-6 sm:p-10 max-w-xl mx-auto space-y-5">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setStep('welcome')}
                    aria-label="Retour à l’accueil"
                    className="w-9 h-9 rounded-full flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#202C33]"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <div>
                    <h1 className="text-xl font-bold text-[#172B3A] dark:text-[#E9EDEF]">
                      {mode === 'recovery'
                        ? 'Récupération de compte'
                        : mode === 'password_reset'
                          ? 'Réinitialiser le mot de passe'
                          : authMethod === 'email_otp'
                            ? 'Accès par adresse e-mail'
                            : authMethod === 'email_login'
                              ? 'Connexion MasoloApp'
                              : authMethod === 'email_register'
                                ? 'Inscription avec mot de passe'
                                : 'Téléphone & e-mail de confirmation'}
                    </h1>
                    <p className="text-xs text-[#667085] dark:text-[#8696A0]">
                      {mode === 'recovery'
                        ? 'Saisissez votre e-mail (et votre numéro si associé) pour recevoir un code à 6 chiffres.'
                        : mode === 'password_reset'
                          ? 'Recevez un code à 6 chiffres par e-mail pour choisir un nouveau mot de passe.'
                          : authMethod === 'email_otp'
                            ? 'Recevez un code de vérification à 6 chiffres directement par e-mail pour créer votre compte ou vous connecter.'
                            : authMethod === 'phone_otp'
                              ? 'Renseignez votre numéro de téléphone : le code de confirmation est envoyé gratuitement par e-mail.'
                              : 'Accès sécurisé multi-appareils à votre espace MasoloApp.'}
                    </p>
                  </div>
                </div>

                {resetSuccessNotice && (
                  <div className="p-3 rounded-xl bg-[#DDF7E5] dark:bg-[#00A884]/20 border border-[#087F69]/30 text-xs font-medium text-[#087F69] dark:text-[#00A884]">
                    {resetSuccessNotice}
                  </div>
                )}

                {mode === 'auth' && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33]">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMethod('email_otp');
                        setPhoneError(null);
                      }}
                      className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors ${
                        authMethod === 'email_otp'
                          ? 'bg-white dark:bg-[#111B21] text-[#087F69] dark:text-[#00A884] shadow-xs'
                          : 'text-[#667085] dark:text-[#AEBAC1]'
                      }`}
                    >
                      E-mail (Code)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMethod('email_register');
                        setPhoneError(null);
                      }}
                      className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors ${
                        authMethod === 'email_register'
                          ? 'bg-white dark:bg-[#111B21] text-[#087F69] dark:text-[#00A884] shadow-xs'
                          : 'text-[#667085] dark:text-[#AEBAC1]'
                      }`}
                    >
                      Inscription directe
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMethod('email_login');
                        setPhoneError(null);
                      }}
                      className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors ${
                        authMethod === 'email_login'
                          ? 'bg-white dark:bg-[#111B21] text-[#087F69] dark:text-[#00A884] shadow-xs'
                          : 'text-[#667085] dark:text-[#AEBAC1]'
                      }`}
                    >
                      Mot de passe
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMethod('phone_otp');
                        setPhoneError(null);
                      }}
                      className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors ${
                        authMethod === 'phone_otp'
                          ? 'bg-white dark:bg-[#111B21] text-[#087F69] dark:text-[#00A884] shadow-xs'
                          : 'text-[#667085] dark:text-[#AEBAC1]'
                      }`}
                    >
                      Téléphone + E-mail
                    </button>
                  </div>
                )}

                {/* Email-Only OTP Form */}
                {mode === 'auth' && authMethod === 'email_otp' && (
                  <div className="space-y-4">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-[#667085] dark:text-[#8696A0]">
                        Votre adresse e-mail *
                      </span>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-[#8696A0] absolute left-3.5 top-3.5 pointer-events-none" />
                        <input
                          type="email"
                          autoFocus
                          aria-label="Adresse e-mail"
                          value={emailOtpInput}
                          onChange={(e) => {
                            setEmailOtpInput(e.target.value);
                            setPhoneError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleRequestOtp();
                          }}
                          placeholder="vous@exemple.com"
                          className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] border border-transparent focus:border-[#087F69] focus:bg-white dark:focus:bg-[#111B21] focus:outline-none"
                        />
                      </div>
                      <p className="text-[11px] text-[#667085] dark:text-[#8696A0]">
                        Aucun numéro de téléphone requis. Vous pourrez échanger avec tous les membres inscrits par e-mail ou par téléphone.
                      </p>
                    </label>
                  </div>
                )}

                {/* Phone + Email OTP / Recovery / Password Reset Form */}
                {(mode === 'recovery' || mode === 'password_reset' || authMethod === 'phone_otp') && (
                  <div className="space-y-4">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-[#667085] dark:text-[#8696A0]">
                        Pays / Indicatif téléphonique
                      </span>
                      <div className="relative">
                        <select
                          aria-label="Pays"
                          value={countryIso}
                          onChange={(e) => {
                            setCountryIso(e.target.value);
                            setPhoneError(null);
                          }}
                          className="w-full h-11 pl-3.5 pr-9 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm font-medium text-[#172B3A] dark:text-[#E9EDEF] border border-transparent focus:border-[#087F69] focus:bg-white dark:focus:bg-[#111B21] focus:outline-none appearance-none"
                        >
                          {COUNTRIES.map((c) => (
                            <option key={c.iso} value={c.iso}>
                              {c.flag} {c.name} ({c.dialCode})
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-4 h-4 text-[#667085] absolute right-3.5 top-3.5 pointer-events-none" />
                      </div>
                    </label>

                    <div className="space-y-1.5">
                      <span className="text-xs font-semibold text-[#667085] dark:text-[#8696A0]">
                        {mode === 'auth'
                          ? 'Votre vrai numéro de téléphone *'
                          : 'Numéro de téléphone (optionnel si compte e-mail)'}
                      </span>
                      <div className="flex items-center gap-2">
                        <div className="h-11 px-3.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm font-semibold text-[#172B3A] dark:text-[#E9EDEF] flex items-center gap-1.5 shrink-0 font-mono-tabular">
                          <span>{selectedCountry.flag}</span>
                          <span>{selectedCountry.dialCode}</span>
                        </div>
                        <div className="relative flex-1">
                          <Phone className="w-4 h-4 text-[#8696A0] absolute left-3.5 top-3.5 pointer-events-none" />
                          <input
                            type="tel"
                            inputMode="tel"
                            autoFocus
                            aria-label="Numéro de téléphone"
                            value={phoneInput}
                            onChange={(e) => {
                              setPhoneInput(e.target.value);
                              setPhoneError(null);
                            }}
                            placeholder={selectedCountry.placeholder}
                            className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] border border-transparent focus:border-[#087F69] focus:bg-white dark:focus:bg-[#111B21] focus:outline-none font-mono-tabular"
                          />
                        </div>
                      </div>
                      {phonePreview.valid && (
                        <div className="text-xs text-[#087F69] dark:text-[#00A884] font-medium flex items-center gap-1.5 pt-0.5">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Format international : {phonePreview.formatted}</span>
                        </div>
                      )}
                    </div>

                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-[#667085] dark:text-[#8696A0]">
                        Adresse e-mail de confirmation *
                      </span>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-[#8696A0] absolute left-3.5 top-3.5 pointer-events-none" />
                        <input
                          type="email"
                          aria-label="Adresse e-mail de confirmation"
                          value={emailOtpInput}
                          onChange={(e) => {
                            setEmailOtpInput(e.target.value);
                            setPhoneError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleRequestOtp();
                          }}
                          placeholder="vous@exemple.com"
                          className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] border border-transparent focus:border-[#087F69] focus:bg-white dark:focus:bg-[#111B21] focus:outline-none"
                        />
                      </div>
                      <p className="text-[11px] text-[#667085] dark:text-[#8696A0]">
                        Le code de confirmation à 6 chiffres est envoyé gratuitement sur cet e-mail (aucun frais SMS).
                      </p>
                    </label>
                  </div>
                )}

                {/* Email & Password Login */}
                {mode === 'auth' && authMethod === 'email_login' && (
                  <div className="space-y-4">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-[#667085] dark:text-[#8696A0]">
                        E-mail, téléphone ou @nom_utilisateur
                      </span>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-[#8696A0] absolute left-3.5 top-3.5 pointer-events-none" />
                        <input
                          type="text"
                          autoFocus
                          value={loginIdentifier}
                          onChange={(e) => {
                            setLoginIdentifier(e.target.value);
                            setPhoneError(null);
                          }}
                          placeholder="claire@exemple.fr ou @claire"
                          className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                        />
                      </div>
                    </label>

                    <div className="block space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="masolo-login-password"
                          className="text-xs font-semibold text-[#667085] dark:text-[#8696A0]"
                        >
                          Mot de passe
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setMode('password_reset');
                            setPhoneError(null);
                            setResetSuccessNotice(null);
                          }}
                          className="text-[11px] font-semibold text-[#087F69] dark:text-[#00A884] hover:underline"
                        >
                          Mot de passe oublié ?
                        </button>
                      </div>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-[#8696A0] absolute left-3.5 top-3.5 pointer-events-none" />
                        <input
                          id="masolo-login-password"
                          type={showPassword ? 'text' : 'password'}
                          value={loginPassword}
                          onChange={(e) => {
                            setLoginPassword(e.target.value);
                            setPhoneError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleEmailPasswordLogin();
                          }}
                          placeholder="Votre mot de passe"
                          className="w-full h-11 pl-10 pr-10 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label="Afficher ou masquer le mot de passe"
                          className="absolute right-3 top-3 text-[#667085]"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Email Registration */}
                {mode === 'auth' && authMethod === 'email_register' && (
                  <div className="grid sm:grid-cols-2 gap-3.5">
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-[#667085] dark:text-[#8696A0]">
                        Prénom *
                      </span>
                      <input
                        type="text"
                        value={regFirstName}
                        onChange={(e) => {
                          setRegFirstName(e.target.value);
                          setPhoneError(null);
                        }}
                        placeholder="Ex : Nadia"
                        className="w-full h-10 px-3.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-[#667085] dark:text-[#8696A0]">
                        Nom *
                      </span>
                      <input
                        type="text"
                        value={regLastName}
                        onChange={(e) => {
                          setRegLastName(e.target.value);
                          setPhoneError(null);
                        }}
                        placeholder="Ex : Kabila"
                        className="w-full h-10 px-3.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-[#667085] dark:text-[#8696A0]">
                        Nom d’utilisateur *
                      </span>
                      <input
                        type="text"
                        value={regUsername}
                        onChange={(e) => {
                          setRegUsername(e.target.value.replace(/^@+/, '').toLowerCase());
                          setPhoneError(null);
                        }}
                        placeholder="nadia_k"
                        className="w-full h-10 px-3.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-[#667085] dark:text-[#8696A0]">
                        Téléphone (optionnel)
                      </span>
                      <input
                        type="tel"
                        value={regPhone}
                        onChange={(e) => {
                          setRegPhone(e.target.value);
                          setPhoneError(null);
                        }}
                        placeholder="+243 81 234 56 78"
                        className="w-full h-10 px-3.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                      />
                    </label>
                    <label className="sm:col-span-2 block space-y-1">
                      <span className="text-xs font-semibold text-[#667085] dark:text-[#8696A0]">
                        Adresse e-mail *
                      </span>
                      <input
                        type="email"
                        value={regEmail}
                        onChange={(e) => {
                          setRegEmail(e.target.value);
                          setPhoneError(null);
                        }}
                        placeholder="nadia@exemple.fr"
                        className="w-full h-10 px-3.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                      />
                    </label>
                    <label className="sm:col-span-2 block space-y-1">
                      <span className="text-xs font-semibold text-[#667085] dark:text-[#8696A0]">
                        Mot de passe (8+ caractères, lettre + chiffre) *
                      </span>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={regPassword}
                        onChange={(e) => {
                          setRegPassword(e.target.value);
                          setPhoneError(null);
                        }}
                        placeholder="••••••••"
                        className="w-full h-10 px-3.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                      />
                    </label>
                  </div>
                )}

                {phoneError && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300"
                  >
                    {phoneError}
                  </div>
                )}

                <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setMode((m) => (m === 'auth' ? 'recovery' : 'auth'));
                      setPhoneError(null);
                    }}
                    className="text-xs font-medium text-[#667085] dark:text-[#8696A0] hover:text-[#087F69] dark:hover:text-[#00A884] text-left"
                  >
                    {mode === 'auth'
                      ? 'Problème de connexion ? Récupérer un compte'
                      : 'Revenir à la connexion standard'}
                  </button>

                  {mode === 'auth' && authMethod === 'email_login' ? (
                    <button
                      type="button"
                      disabled={submittingPhone}
                      onClick={() => void handleEmailPasswordLogin()}
                      className="w-full sm:w-auto px-6 h-11 rounded-xl bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-sm font-semibold hover:opacity-95 disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <span>{submittingPhone ? 'Connexion…' : 'Se connecter'}</span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </button>
                  ) : mode === 'auth' && authMethod === 'email_register' ? (
                    <button
                      type="button"
                      disabled={submittingPhone}
                      onClick={() => void handleEmailRegister()}
                      className="w-full sm:w-auto px-6 h-11 rounded-xl bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-sm font-semibold hover:opacity-95 disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <span>{submittingPhone ? 'Création…' : 'Créer mon compte'}</span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={submittingPhone}
                      onClick={() => void handleRequestOtp()}
                      className="w-full sm:w-auto px-6 h-11 rounded-xl bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-sm font-semibold hover:opacity-95 disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <span>
                        {submittingPhone ? 'Envoi par e-mail…' : 'Recevoir le code par e-mail'}
                      </span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* ================================================================ */}
            {/* ÉCRAN 3 : VÉRIFICATION DU CODE OTP PAR E-MAIL                    */}
            {/* ================================================================ */}
            {step === 'otp' && challenge && (
              <div className="p-6 sm:p-10 max-w-xl mx-auto space-y-6">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setStep('phone')}
                    aria-label="Modifier les coordonnées"
                    className="w-9 h-9 rounded-full flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#202C33]"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <div>
                    <h1 className="text-xl font-bold text-[#172B3A] dark:text-[#E9EDEF]">
                      {mode === 'password_reset'
                        ? 'Code de réinitialisation'
                        : 'Vérifiez votre code reçu par e-mail'}
                    </h1>
                    <p className="text-xs text-[#667085] dark:text-[#8696A0] leading-relaxed">
                      Code à 6 chiffres envoyé à{' '}
                      <strong className="text-[#172B3A] dark:text-[#E9EDEF]">
                        {challenge.email || emailOtpInput}
                      </strong>
                      {challenge.phoneFormatted && (
                        <>
                          {' '}
                          pour le numéro{' '}
                          <strong className="text-[#172B3A] dark:text-[#E9EDEF] font-mono-tabular">
                            {challenge.phoneFormatted}
                          </strong>
                        </>
                      )}
                      {authMethod === 'email_register'
                        ? ' · Validation de votre e-mail'
                        : challenge.isExistingAccount
                          ? ' · Compte existant détecté'
                          : ' · Nouveau compte MasoloApp'}
                    </p>
                  </div>
                </div>

                {challenge.deliveredVia === 'email' && (
                  <div className="p-3.5 rounded-xl bg-[#DDF7E5] dark:bg-[#005C4B]/40 border border-[#087F69]/30 flex items-start gap-2.5 text-xs text-[#172B3A] dark:text-[#E9EDEF]">
                    <Mail className="w-4 h-4 text-[#087F69] dark:text-[#00A884] shrink-0 mt-0.5" />
                    <span>
                      Un e-mail vient d’être envoyé à{' '}
                      <strong>{challenge.email || emailOtpInput}</strong>. Saisissez le code à 6
                      chiffres (pensez à vérifier le dossier Spams / Courrier indésirable).
                    </span>
                  </div>
                )}

                {(challenge.sandboxCode || challenge.sandboxSmsCode) && (
                  <div
                    data-testid="sandbox-otp-banner"
                    className="p-3.5 rounded-xl bg-[#DDF7E5] dark:bg-[#005C4B]/40 border border-[#087F69]/30 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-[#087F69] dark:text-[#00A884]">
                        Code e-mail MasoloApp (mode aperçu testeur)
                      </div>
                      <div className="text-xs text-[#172B3A] dark:text-[#E9EDEF]">
                        Code généré pour <strong>{challenge.email || emailOtpInput}</strong> :{' '}
                        <strong
                          className="font-mono text-sm tracking-widest"
                          data-testid="sandbox-otp-code"
                        >
                          {challenge.sandboxCode || challenge.sandboxSmsCode}
                        </strong>
                      </div>
                      <div className="text-[11px] text-[#667085] dark:text-[#AEBAC1]">
                        Ajoutez SMTP_USER &amp; SMTP_PASS (ou RESEND_API_KEY) dans Secrets pour envoyer de vrais e-mails.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const codeVal = (challenge.sandboxCode || challenge.sandboxSmsCode)!;
                        setOtpDigits(codeVal.split(''));
                        if (mode !== 'password_reset') {
                          void handleVerifyOtp(codeVal);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-xs font-semibold hover:opacity-95"
                    >
                      {mode === 'password_reset' ? 'Remplir le code' : 'Remplir et valider'}
                    </button>
                  </div>
                )}

                <div className="space-y-3">
                  <div className="flex items-center justify-center gap-2 sm:gap-3">
                    {otpDigits.map((digit, idx) => (
                      <input
                        key={idx}
                        ref={(el) => {
                          otpInputRefs.current[idx] = el;
                        }}
                        type="text"
                        inputMode="numeric"
                        autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                        maxLength={6}
                        aria-label={`Chiffre ${idx + 1} du code OTP`}
                        value={digit}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/\D+/g, '');
                          if (raw.length > 1) {
                            const pasted = raw.slice(0, 6).split('');
                            const next = [...otpDigits];
                            for (let i = 0; i < 6; i += 1) {
                              next[i] = pasted[i] ?? '';
                            }
                            setOtpDigits(next);
                            setOtpError(null);
                            const focusIdx = Math.min(5, pasted.length - 1);
                            otpInputRefs.current[focusIdx]?.focus();
                            return;
                          }
                          const next = [...otpDigits];
                          next[idx] = raw;
                          setOtpDigits(next);
                          setOtpError(null);
                          if (raw && idx < 5) {
                            otpInputRefs.current[idx + 1]?.focus();
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Backspace' && !otpDigits[idx] && idx > 0) {
                            otpInputRefs.current[idx - 1]?.focus();
                          } else if (e.key === 'Enter' && mode !== 'password_reset') {
                            void handleVerifyOtp();
                          }
                        }}
                        className="w-11 h-13 sm:w-13 sm:h-14 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] border-2 border-transparent focus:border-[#087F69] dark:focus:border-[#00A884] focus:bg-white dark:focus:bg-[#111B21] text-center text-xl font-bold text-[#172B3A] dark:text-[#E9EDEF] font-mono-tabular focus:outline-none transition-colors"
                      />
                    ))}
                  </div>

                  {mode === 'password_reset' && (
                    <label className="block space-y-1.5 pt-1">
                      <span className="text-xs font-semibold text-[#667085] dark:text-[#8696A0]">
                        Nouveau mot de passe (8+ caractères, lettre + chiffre)
                      </span>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={newResetPassword}
                        onChange={(e) => {
                          setNewResetPassword(e.target.value);
                          setOtpError(null);
                        }}
                        placeholder="Votre nouveau mot de passe"
                        className="w-full h-11 px-3.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                      />
                    </label>
                  )}

                  <div className="flex items-center justify-between text-xs text-[#667085] dark:text-[#8696A0] px-1">
                    <span className="tabular-nums">
                      {expiresRemainingSec > 0
                        ? `Expire dans ${Math.floor(expiresRemainingSec / 60)}:${String(expiresRemainingSec % 60).padStart(2, '0')}`
                        : 'Code expiré'}
                    </span>

                    <button
                      type="button"
                      disabled={resendRemainingSec > 0 || submittingPhone}
                      onClick={() => void handleResendOtp()}
                      className="inline-flex items-center gap-1.5 font-semibold text-[#087F69] dark:text-[#00A884] disabled:text-[#8696A0] disabled:cursor-not-allowed hover:underline"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>
                        {resendRemainingSec > 0
                          ? `Renvoyer dans ${resendRemainingSec}s`
                          : 'Renvoyer le code par e-mail'}
                      </span>
                    </button>
                  </div>

                  {otpError && (
                    <div
                      role="alert"
                      className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300"
                    >
                      {otpError}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setStep('phone')}
                    className="text-xs font-medium text-[#667085] dark:text-[#8696A0] hover:underline"
                  >
                    Modifier numéro ou e-mail
                  </button>

                  <button
                    type="button"
                    disabled={verifyingOtp || otpDigits.join('').length !== 6}
                    onClick={() => void handleVerifyOtp()}
                    className="px-6 h-11 rounded-xl bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-sm font-semibold hover:opacity-95 disabled:opacity-45 inline-flex items-center gap-2"
                  >
                    <span>
                      {verifyingOtp
                        ? 'Vérification…'
                        : mode === 'password_reset'
                          ? 'Réinitialiser'
                          : 'Valider le code'}
                    </span>
                    <Check className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* ================================================================ */}
            {/* ÉCRAN 4 : CRÉATION DU PROFIL UTILISATEUR                         */}
            {/* ================================================================ */}
            {step === 'profile' && (
              <div className="p-6 sm:p-10 max-w-2xl mx-auto space-y-6">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h1 className="text-xl font-bold text-[#172B3A] dark:text-[#E9EDEF]">
                      Configurez votre profil MasoloApp
                    </h1>
                    <p className="text-xs text-[#667085] dark:text-[#8696A0]">
                      Identifiant vérifié :{' '}
                      {(authedUser?.phone || challenge?.phoneFormatted) ? (
                        <>
                          <span className="font-mono-tabular font-medium text-[#087F69] dark:text-[#00A884]">
                            {authedUser?.phone || challenge?.phoneFormatted}
                          </span>
                          {(authedUser?.email || challenge?.email) && (
                            <>
                              {' · '}
                              <span className="font-medium text-[#087F69] dark:text-[#00A884]">
                                {authedUser?.email || challenge?.email}
                              </span>
                            </>
                          )}
                        </>
                      ) : (
                        <span className="font-medium text-[#087F69] dark:text-[#00A884]">
                          {authedUser?.email || challenge?.email}
                        </span>
                      )}
                    </p>
                  </div>
                  {onSwitchAccount && (
                    <button
                      type="button"
                      onClick={onSwitchAccount}
                      className="text-xs font-medium text-[#667085] dark:text-[#8696A0] hover:underline"
                    >
                      Changer de compte
                    </button>
                  )}
                </div>

                {/* Avatar Picker */}
                <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-2xl bg-[#F3F5F6] dark:bg-[#182229] border border-[#E2E8F0] dark:border-[#222E35]">
                  <div className="relative">
                    <Avatar
                      name={`${firstName} ${lastName}`.trim() || 'MasoloApp'}
                      initials={
                        `${firstName.trim()[0] ?? ''}${lastName.trim()[0] ?? ''}`.toUpperCase() || 'MA'
                      }
                      avatarUrl={avatarUrl || undefined}
                      accentColor={authedUser?.accentColor ?? '#087F69'}
                      size="xl"
                    />
                    <button
                      type="button"
                      onClick={() => avatarFileInputRef.current?.click()}
                      disabled={uploadingAvatar}
                      aria-label="Importer une photo de profil"
                      className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] flex items-center justify-center shadow-md hover:opacity-95"
                    >
                      <Camera className="w-4 h-4" />
                    </button>
                    <input
                      ref={avatarFileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleAvatarUpload(e)}
                      className="hidden"
                    />
                  </div>

                  <div className="flex-1 space-y-2 text-center sm:text-left">
                    <div className="text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
                      Photo de profil {uploadingAvatar ? '(téléversement…)' : ''}
                    </div>
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                      <button
                        type="button"
                        onClick={() => avatarFileInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#2A3942] text-xs font-medium text-[#172B3A] dark:text-[#E9EDEF] hover:opacity-90 border border-[#E2E8F0] dark:border-transparent"
                      >
                        Choisir une image
                      </button>
                      {AVATAR_PRESETS.map((preset, idx) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setAvatarUrl(preset)}
                          aria-label={`Avatar prédéfini ${idx + 1}`}
                          className={`w-8 h-8 rounded-full overflow-hidden border-2 ${
                            avatarUrl === preset
                              ? 'border-[#087F69] dark:border-[#00A884]'
                              : 'border-transparent'
                          }`}
                        >
                          <img src={preset} alt="" className="w-full h-full object-cover" />
                        </button>
                      ))}
                      {avatarUrl && (
                        <button
                          type="button"
                          onClick={() => setAvatarUrl('')}
                          className="text-xs text-[#667085] dark:text-[#8696A0] hover:underline"
                        >
                          Initiales
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Fields */}
                <div className="grid sm:grid-cols-2 gap-4">
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-[#667085] dark:text-[#8696A0]">
                      Prénom *
                    </span>
                    <input
                      type="text"
                      value={firstName}
                      onChange={(e) => {
                        setFirstName(e.target.value);
                        setProfileError(null);
                      }}
                      placeholder="Ex : Camille"
                      className="w-full h-10 px-3.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-[#667085] dark:text-[#8696A0]">
                      Nom *
                    </span>
                    <input
                      type="text"
                      value={lastName}
                      onChange={(e) => {
                        setLastName(e.target.value);
                        setProfileError(null);
                      }}
                      placeholder="Ex : Laurent"
                      className="w-full h-10 px-3.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                    />
                  </label>

                  <div className="sm:col-span-2 space-y-1">
                    <label className="block">
                      <span className="text-xs font-semibold text-[#667085] dark:text-[#8696A0]">
                        Nom d’utilisateur unique (Username) *
                      </span>
                      <div className="relative mt-1">
                        <AtSign className="w-4 h-4 text-[#8696A0] absolute left-3.5 top-3 pointer-events-none" />
                        <input
                          type="text"
                          value={username}
                          onChange={(e) => {
                            setUsername(e.target.value.replace(/^@+/, '').toLowerCase());
                            setProfileError(null);
                          }}
                          placeholder="camille_laurent"
                          className="w-full h-10 pl-9 pr-3.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                        />
                      </div>
                    </label>
                    {usernameStatus.checking && (
                      <p className="text-xs text-[#667085] dark:text-[#8696A0]">
                        Vérification de disponibilité…
                      </p>
                    )}
                    {!usernameStatus.checking && usernameStatus.message && (
                      <p
                        className={`text-xs font-medium ${
                          usernameStatus.available
                            ? 'text-[#087F69] dark:text-[#00A884]'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {usernameStatus.message}
                      </p>
                    )}
                  </div>

                  <label className="sm:col-span-2 block space-y-1">
                    <span className="text-xs font-semibold text-[#667085] dark:text-[#8696A0]">
                      Description / information personnelle (facultative)
                    </span>
                    <input
                      type="text"
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Disponible sur MasoloApp"
                      className="w-full h-10 px-3.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-[#667085] dark:text-[#8696A0] flex items-center justify-between gap-2">
                      <span>Adresse e-mail</span>
                      {(authedUser?.emailVerified || (challenge?.email && email === challenge.email)) && (
                        <span className="text-[10px] font-semibold text-[#087F69] dark:text-[#00A884]">
                          E-mail vérifié ✓
                        </span>
                      )}
                    </span>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#8696A0] absolute left-3.5 top-3 pointer-events-none" />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="prenom@exemple.fr"
                        className="w-full h-10 pl-9 pr-3.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                      />
                    </div>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-[#667085] dark:text-[#8696A0]">
                      Date de naissance (facultative)
                    </span>
                    <div className="relative">
                      <Calendar className="w-4 h-4 text-[#8696A0] absolute left-3.5 top-3 pointer-events-none" />
                      <input
                        type="date"
                        value={birthDate}
                        onChange={(e) => setBirthDate(e.target.value)}
                        className="w-full h-10 pl-9 pr-3.5 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                      />
                    </div>
                  </label>

                  <label className="sm:col-span-2 block space-y-1">
                    <span className="text-xs font-semibold text-[#667085] dark:text-[#8696A0]">
                      Mot de passe de connexion rapide (facultatif · 8+ caractères)
                    </span>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-[#8696A0] absolute left-3.5 top-3 pointer-events-none" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={optionalPassword}
                        onChange={(e) => {
                          setOptionalPassword(e.target.value);
                          setProfileError(null);
                        }}
                        placeholder="Laisser vide ou définir un mot de passe pour d'autres appareils"
                        className="w-full h-10 pl-9 pr-10 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label="Afficher ou masquer le mot de passe"
                        className="absolute right-3 top-2.5 text-[#667085]"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </label>
                </div>

                {profileError && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs font-medium text-red-700 dark:text-red-300"
                  >
                    {profileError}
                  </div>
                )}

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    disabled={savingProfile}
                    onClick={() => void handleSaveProfile()}
                    className="px-6 h-11 rounded-xl bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-sm font-semibold hover:opacity-95 disabled:opacity-50 inline-flex items-center gap-2"
                  >
                    <span>{savingProfile ? 'Création du profil…' : 'Continuer'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* ================================================================ */}
            {/* ÉCRAN 5 : AUTORISATION FACULTATIVE D'ACCÈS AUX CONTACTS          */}
            {/* ================================================================ */}
            {step === 'contacts' && (
              <div className="p-6 sm:p-10 max-w-xl mx-auto space-y-6 text-center">
                <div className="w-16 h-16 mx-auto rounded-2xl bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] flex items-center justify-center">
                  <Users className="w-8 h-8" />
                </div>

                <div className="space-y-2">
                  <h1 className="text-xl sm:text-2xl font-bold text-[#172B3A] dark:text-[#E9EDEF]">
                    Retrouvez vos contacts sur MasoloApp
                  </h1>
                  <p className="text-sm text-[#667085] dark:text-[#8696A0] leading-relaxed">
                    Autorisez la synchronisation des contacts pour découvrir instantanément qui
                    utilise déjà MasoloApp. Vos données restent isolées et respectent les paramètres
                    de confidentialité de chacun.
                  </p>
                </div>

                {suggestedContacts.length > 0 ? (
                  <div className="text-left rounded-2xl bg-[#F3F5F6] dark:bg-[#182229] border border-[#E2E8F0] dark:border-[#222E35] p-4 space-y-2.5">
                    <div className="text-xs font-semibold text-[#667085] dark:text-[#8696A0] flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-[#087F69] dark:text-[#00A884]" />
                      <span>Proches déjà inscrits sur MasoloApp</span>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2.5">
                      {suggestedContacts.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center gap-2.5 p-2 rounded-xl bg-white dark:bg-[#111B21] border border-[#E2E8F0] dark:border-[#222E35]"
                        >
                          <Avatar
                            name={c.name}
                            initials={c.initials}
                            avatarUrl={c.avatarUrl}
                            accentColor={c.accentColor}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF] truncate">
                              {c.name}
                            </div>
                            <div className="text-[11px] text-[#667085] dark:text-[#8696A0] truncate">
                              @{c.username}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-[#F3F5F6] dark:bg-[#182229] border border-[#E2E8F0] dark:border-[#222E35] p-4 text-xs text-[#667085] dark:text-[#8696A0] leading-relaxed">
                    Une fois connecté, retrouvez vos proches par adresse e-mail, numéro de téléphone,
                    @nom ou partagez directement votre lien et QR code MasoloApp.
                  </div>
                )}

                <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    disabled={finishingContacts}
                    onClick={() => void handleFinishContactsStep(false)}
                    className="w-full sm:w-auto px-5 h-11 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] text-sm font-medium text-[#172B3A] dark:text-[#E9EDEF] hover:bg-[#E5E9EC] dark:hover:bg-[#2A3942]"
                  >
                    Plus tard
                  </button>
                  <button
                    type="button"
                    disabled={finishingContacts}
                    onClick={() => void handleFinishContactsStep(true)}
                    className="w-full sm:w-auto px-6 h-11 rounded-xl bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-sm font-semibold hover:opacity-95 inline-flex items-center justify-center gap-2"
                  >
                    <span>
                      {finishingContacts
                        ? 'Ouverture de MasoloApp…'
                        : 'Autoriser et accéder à MasoloApp'}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
