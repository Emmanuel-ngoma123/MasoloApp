import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Ban,
  Briefcase,
  Download,
  Link2,
  Mail,
  MessageSquarePlus,
  Phone,
  QrCode,
  Search,
  Share2,
  UserPlus,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import {
  buildWebInviteUrl,
  type Participant,
  type UserProfile,
} from '../utils/chatLogic';
import { COUNTRIES, findCountryByIso } from '../utils/phone';
import { Avatar } from './Avatar';
import { QrScannerBox } from './QrScannerBox';

interface ContactsPanelProps {
  userProfile: UserProfile;
  contacts: Participant[];
  onStartDirectChat: (contact: Participant) => void;
  onAddContact: (userId: string) => Promise<void>;
  onToggleBlock: (userId: string, blocked: boolean) => Promise<void>;
}

export function ContactsPanel({
  userProfile,
  contacts,
  onStartDirectChat,
  onAddContact,
  onToggleBlock,
}: ContactsPanelProps) {
  const [query, setQuery] = useState('');
  const [lookupMode, setLookupMode] = useState<'email' | 'phone'>('email');
  const [emailInput, setEmailInput] = useState('');
  const [lookingUpEmail, setLookingUpEmail] = useState(false);
  const [emailLookupResult, setEmailLookupResult] = useState<{
    found: boolean;
    searchedEmail: string;
    user?: Participant;
  } | null>(null);
  const [emailLookupError, setEmailLookupError] = useState<string | null>(null);
  const [phoneCountry, setPhoneCountry] = useState(userProfile.countryCode || 'FR');
  const [phoneInput, setPhoneInput] = useState('');
  const [lookingUpPhone, setLookingUpPhone] = useState(false);
  const [phoneLookupResult, setPhoneLookupResult] = useState<{
    found: boolean;
    searchedPhone: string;
    user?: Participant;
  } | null>(null);
  const [phoneLookupError, setPhoneLookupError] = useState<string | null>(null);
  const [directoryUsers, setDirectoryUsers] = useState<Participant[]>([]);
  const [remoteResults, setRemoteResults] = useState<Participant[]>([]);
  const [searching, setSearching] = useState(false);
  const [showQrBox, setShowQrBox] = useState(false);
  const [myQrDataUrl, setMyQrDataUrl] = useState<string>('');
  const [qrLookupUser, setQrLookupUser] = useState<Participant | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedPhoneCountry = findCountryByIso(phoneCountry);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const handle = userProfile.username ? `@${userProfile.username}` : userProfile.id;
  const myQrPayload = buildWebInviteUrl(origin, handle, userProfile.qrToken);
  const appUrl = buildWebInviteUrl(origin);

  useEffect(() => {
    let cancelled = false;
    api
      .fetchContacts()
      .then((res) => {
        if (!cancelled) setDirectoryUsers(res.directory ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!showQrBox) return;
    let cancelled = false;
    QRCode.toDataURL(myQrPayload, {
      width: 220,
      margin: 1,
      color: { dark: '#172B3A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setMyQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [showQrBox, myQrPayload]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setRemoteResults([]);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      api
        .searchUsers(trimmed, phoneCountry)
        .then((res) => {
          if (!cancelled) setRemoteResults(res.users);
        })
        .catch(() => {
          if (!cancelled) setRemoteResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, phoneCountry]);

  const handleEmailLookup = async () => {
    setEmailLookupError(null);
    setEmailLookupResult(null);
    if (!emailInput.trim()) {
      setEmailLookupError('Entrez une adresse e-mail.');
      return;
    }
    setLookingUpEmail(true);
    try {
      const res = await api.lookupByEmail(emailInput.trim());
      setEmailLookupResult(res);
    } catch (err) {
      setEmailLookupError(
        err instanceof Error ? err.message : 'Erreur lors de la recherche.'
      );
    } finally {
      setLookingUpEmail(false);
    }
  };

  const handlePhoneLookup = async () => {
    setPhoneLookupError(null);
    setPhoneLookupResult(null);
    if (!phoneInput.trim()) {
      setPhoneLookupError('Entrez un numéro de téléphone.');
      return;
    }
    setLookingUpPhone(true);
    try {
      const res = await api.lookupByPhone(phoneCountry, phoneInput);
      setPhoneLookupResult(res);
    } catch (err) {
      setPhoneLookupError(
        err instanceof Error ? err.message : 'Erreur lors de la recherche.'
      );
    } finally {
      setLookingUpPhone(false);
    }
  };

  const handleQrResolved = async (parsed: { usernameOrId: string; qrToken?: string }) => {
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await api.lookupQrProfile(parsed.usernameOrId, parsed.qrToken);
      setQrLookupUser(res.user);
    } catch (err) {
      setQrLookupUser(null);
      setErrorMsg(err instanceof Error ? err.message : 'Profil introuvable.');
    }
  };

  const handleCopyInviteLink = async () => {
    setErrorMsg(null);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(myQrPayload);
      }
      setNotice(`Lien d’invitation copié (${handle}). Envoyez-le à vos proches !`);
    } catch {
      setNotice(`Partagez ce lien : ${myQrPayload}`);
    }
  };

  const handleCopyAppLink = async () => {
    setErrorMsg(null);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(appUrl);
      }
      setNotice('Lien de l’application MasoloApp copié !');
    } catch {
      setNotice(`Partagez ce lien : ${appUrl}`);
    }
  };

  const qLower = query.trim().toLowerCase();
  const filteredContacts = contacts.filter(
    (c) =>
      !qLower ||
      c.name.toLowerCase().includes(qLower) ||
      c.phone.toLowerCase().includes(qLower) ||
      (c.username ?? '').toLowerCase().includes(qLower.replace(/^@+/, ''))
  );
  const contactIds = new Set(contacts.map((c) => c.id));
  const directoryMatches = remoteResults.filter((u) => !contactIds.has(u.id));
  const defaultDirectory = directoryUsers.filter((u) => !contactIds.has(u.id));

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#111B21]">
      <header className="h-16 px-4 flex items-center justify-between gap-2 border-b border-[#E2E8F0] dark:border-[#222E35] shrink-0">
        <h1 className="text-[21px] font-bold tracking-tight text-[#172B3A] dark:text-[#E9EDEF] truncate">
          Contacts &amp; QR
        </h1>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopyInviteLink()}
            title="Copier mon lien d’invitation MasoloApp"
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 bg-[#F3F5F6] dark:bg-[#202C33] text-[#172B3A] dark:text-[#E9EDEF] hover:bg-[#E5E9EC] dark:hover:bg-[#2A3942] transition-colors whitespace-nowrap"
          >
            <Share2 className="w-3.5 h-3.5 text-[#087F69] dark:text-[#00A884]" />
            <span>Inviter</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowQrBox((v) => !v);
              setErrorMsg(null);
            }}
            aria-expanded={showQrBox}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              showQrBox
                ? 'bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884]'
                : 'bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21]'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>Mon QR</span>
          </button>
        </div>
      </header>

      <div className="p-3 border-b border-[#E2E8F0] dark:border-[#222E35] space-y-2.5 shrink-0">
        {/* Direct Email / Phone Lookup */}
        <div className="p-2.5 rounded-xl bg-[#F3F5F6] dark:bg-[#182229] border border-[#E2E8F0] dark:border-[#2A3942] space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex rounded-lg bg-white dark:bg-[#111B21] p-0.5 border border-[#E2E8F0] dark:border-[#2A3942]">
              <button
                type="button"
                onClick={() => {
                  setLookupMode('email');
                  setPhoneLookupError(null);
                  setPhoneLookupResult(null);
                }}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 ${
                  lookupMode === 'email'
                    ? 'bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21]'
                    : 'text-[#667085] dark:text-[#AEBAC1]'
                }`}
              >
                <Mail className="w-3 h-3" />
                <span>Par e-mail</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setLookupMode('phone');
                  setEmailLookupError(null);
                  setEmailLookupResult(null);
                }}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 ${
                  lookupMode === 'phone'
                    ? 'bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21]'
                    : 'text-[#667085] dark:text-[#AEBAC1]'
                }`}
              >
                <Phone className="w-3 h-3" />
                <span>Par téléphone</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleCopyAppLink()}
              className="text-[11px] font-semibold text-[#087F69] dark:text-[#00A884] inline-flex items-center gap-1 hover:underline"
            >
              <Link2 className="w-3 h-3" />
              <span>Partager l’app</span>
            </button>
          </div>

          {lookupMode === 'email' ? (
            <>
              <div className="flex gap-1.5">
                <input
                  type="email"
                  value={emailInput}
                  onChange={(e) => {
                    setEmailInput(e.target.value);
                    setEmailLookupError(null);
                    setEmailLookupResult(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleEmailLookup();
                  }}
                  placeholder="proche@exemple.com"
                  aria-label="Adresse e-mail du proche"
                  className="flex-1 min-w-0 h-9 px-2.5 rounded-lg bg-white dark:bg-[#111B21] text-xs text-[#172B3A] dark:text-[#E9EDEF] border border-[#E2E8F0] dark:border-[#2A3942] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                />
                <button
                  type="button"
                  disabled={lookingUpEmail}
                  onClick={() => void handleEmailLookup()}
                  className="px-2.5 h-9 rounded-lg bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-xs font-semibold shrink-0 disabled:opacity-50"
                >
                  {lookingUpEmail ? '…' : 'OK'}
                </button>
              </div>
              {emailLookupError && (
                <p className="text-[11px] text-red-600 dark:text-red-400">{emailLookupError}</p>
              )}
              {emailLookupResult && emailLookupResult.found && emailLookupResult.user && (
                <div className="p-2 rounded-lg bg-white dark:bg-[#111B21] border border-[#087F69]/35 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar
                      name={emailLookupResult.user.name}
                      initials={emailLookupResult.user.initials}
                      avatarUrl={emailLookupResult.user.avatarUrl}
                      accentColor={emailLookupResult.user.accentColor}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF] truncate">
                        {emailLookupResult.user.name}
                      </div>
                      <div className="text-[11px] text-[#667085] dark:text-[#8696A0] truncate">
                        {emailLookupResult.user.username
                          ? `@${emailLookupResult.user.username}`
                          : emailLookupResult.searchedEmail}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartDirectChat(emailLookupResult.user!)}
                    className="px-2.5 py-1 rounded-lg bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-xs font-semibold shrink-0"
                  >
                    Discuter
                  </button>
                </div>
              )}
              {emailLookupResult && !emailLookupResult.found && (
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#667085] dark:text-[#8696A0]">
                  <span className="truncate">
                    {emailLookupResult.searchedEmail} n’a pas encore de compte.
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyInviteLink()}
                    className="text-[#087F69] dark:text-[#00A884] font-semibold hover:underline shrink-0"
                  >
                    Inviter
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="flex gap-1.5">
                <select
                  value={phoneCountry}
                  onChange={(e) => {
                    setPhoneCountry(e.target.value);
                    setPhoneLookupError(null);
                    setPhoneLookupResult(null);
                  }}
                  aria-label="Pays du numéro"
                  className="h-9 px-2 rounded-lg bg-white dark:bg-[#111B21] text-xs font-medium text-[#172B3A] dark:text-[#E9EDEF] border border-[#E2E8F0] dark:border-[#2A3942] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c.iso} value={c.iso}>
                      {c.flag} {c.dialCode}
                    </option>
                  ))}
                </select>
                <input
                  type="tel"
                  value={phoneInput}
                  onChange={(e) => {
                    setPhoneInput(e.target.value);
                    setPhoneLookupError(null);
                    setPhoneLookupResult(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handlePhoneLookup();
                  }}
                  placeholder={selectedPhoneCountry.placeholder}
                  aria-label="Numéro de téléphone du proche"
                  className="flex-1 min-w-0 h-9 px-2.5 rounded-lg bg-white dark:bg-[#111B21] text-xs text-[#172B3A] dark:text-[#E9EDEF] border border-[#E2E8F0] dark:border-[#2A3942] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                />
                <button
                  type="button"
                  disabled={lookingUpPhone}
                  onClick={() => void handlePhoneLookup()}
                  className="px-2.5 h-9 rounded-lg bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-xs font-semibold shrink-0 disabled:opacity-50"
                >
                  {lookingUpPhone ? '…' : 'OK'}
                </button>
              </div>
              {phoneLookupError && (
                <p className="text-[11px] text-red-600 dark:text-red-400">{phoneLookupError}</p>
              )}
              {phoneLookupResult && phoneLookupResult.found && phoneLookupResult.user && (
                <div className="p-2 rounded-lg bg-white dark:bg-[#111B21] border border-[#087F69]/35 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Avatar
                      name={phoneLookupResult.user.name}
                      initials={phoneLookupResult.user.initials}
                      avatarUrl={phoneLookupResult.user.avatarUrl}
                      accentColor={phoneLookupResult.user.accentColor}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF] truncate">
                        {phoneLookupResult.user.name}
                      </div>
                      <div className="text-[11px] text-[#667085] dark:text-[#8696A0] truncate">
                        {phoneLookupResult.user.phone}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartDirectChat(phoneLookupResult.user!)}
                    className="px-2.5 py-1 rounded-lg bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-xs font-semibold shrink-0"
                  >
                    Discuter
                  </button>
                </div>
              )}
              {phoneLookupResult && !phoneLookupResult.found && (
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#667085] dark:text-[#8696A0]">
                  <span className="truncate">
                    {phoneLookupResult.searchedPhone} n’est pas encore inscrit.
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyInviteLink()}
                    className="text-[#087F69] dark:text-[#00A884] font-semibold hover:underline shrink-0"
                  >
                    Inviter
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        <div className="relative flex items-center">
          <Search className="w-4 h-4 text-[#667085] dark:text-[#8696A0] absolute left-3 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nom, @username, e-mail ou téléphone…"
            aria-label="Rechercher un contact"
            className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] placeholder:text-[#667085] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
          />
        </div>

        {notice && (
          <div className="px-3 py-2 rounded-lg bg-[#DDF7E5] dark:bg-[#00A884]/20 text-xs font-medium text-[#087F69] dark:text-[#00A884] flex items-center justify-between gap-2">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label="Fermer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-[#F3F5F6] dark:divide-[#222E35]">
        {showQrBox && (
          <div className="p-4 bg-[#F3F5F6] dark:bg-[#182229] space-y-3">
            <div className="flex flex-col items-center text-center p-4 rounded-2xl bg-white dark:bg-[#111B21] border border-[#E2E8F0] dark:border-[#2A3942]">
              {myQrDataUrl && (
                <img
                  src={myQrDataUrl}
                  alt="Mon QR Code MasoloApp"
                  className="w-40 h-40 rounded-lg"
                />
              )}
              <div className="mt-2.5 text-sm font-bold text-[#172B3A] dark:text-[#E9EDEF]">
                {userProfile.name}
              </div>
              <div className="text-xs text-[#087F69] dark:text-[#00A884] font-medium">
                {handle}
              </div>
              <code className="mt-1.5 px-2 py-1 rounded bg-[#F3F5F6] dark:bg-[#202C33] text-[10px] text-[#667085] dark:text-[#AEBAC1] break-all">
                {myQrPayload}
              </code>
              <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopyInviteLink()}
                  className="px-2.5 py-1 rounded-lg bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  <Share2 className="w-3 h-3" />
                  <span>Copier mon lien</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyAppLink()}
                  className="px-2.5 py-1 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-[#172B3A] dark:text-[#E9EDEF] text-[11px] font-semibold inline-flex items-center gap-1"
                >
                  <Link2 className="w-3 h-3" />
                  <span>Lien de l’app</span>
                </button>
                {myQrDataUrl && (
                  <a
                    href={myQrDataUrl}
                    download={`masoloapp-${userProfile.username || 'qr'}.png`}
                    className="px-2.5 py-1 rounded-lg bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] text-[11px] font-semibold inline-flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    <span>Télécharger</span>
                  </a>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
                Scanner un QR code ou coller un lien d’invitation
              </div>
              <QrScannerBox
                compact
                submitLabel="Chercher"
                onResolved={(parsed) => void handleQrResolved(parsed)}
              />
              {errorMsg && <p className="text-xs text-red-600 dark:text-red-400">{errorMsg}</p>}
              {qrLookupUser && (
                <div className="mt-2 p-2.5 rounded-xl bg-white dark:bg-[#111B21] border border-[#087F69]/30 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar
                      name={qrLookupUser.name}
                      initials={qrLookupUser.initials}
                      avatarUrl={qrLookupUser.avatarUrl}
                      accentColor={qrLookupUser.accentColor}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#172B3A] dark:text-[#E9EDEF] truncate">
                        {qrLookupUser.name}
                      </div>
                      <div className="text-[11px] text-[#667085] dark:text-[#8696A0] truncate">
                        @{qrLookupUser.username}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {!contactIds.has(qrLookupUser.id) && (
                      <button
                        type="button"
                        onClick={() => {
                          void onAddContact(qrLookupUser.id).then(() => {
                            setNotice(`${qrLookupUser.name} ajouté à vos contacts.`);
                            setQrLookupUser(null);
                          });
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#DDF7E5] text-[#087F69] text-xs font-semibold"
                      >
                        Ajouter
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onStartDirectChat(qrLookupUser)}
                      className="px-2.5 py-1 rounded-lg bg-[#087F69] text-white text-xs font-semibold"
                    >
                      Discuter
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        <div>
          <div className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#667085] dark:text-[#8696A0] bg-[#F3F5F6] dark:bg-[#182229]">
            Mes contacts ({filteredContacts.length})
          </div>
          {filteredContacts.length === 0 ? (
            <p className="px-4 py-6 text-xs text-center text-[#667085] dark:text-[#8696A0]">
              Aucun contact trouvé.
            </p>
          ) : (
            filteredContacts.map((c) => (
              <div
                key={c.id}
                className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F3F5F6] dark:hover:bg-[#202C33]"
              >
                <button
                  type="button"
                  onClick={() => onStartDirectChat(c)}
                  className="flex-1 min-w-0 flex items-center gap-3 text-left"
                >
                  <Avatar
                    name={c.name}
                    initials={c.initials}
                    avatarUrl={c.avatarUrl}
                    accentColor={c.accentColor}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-[#172B3A] dark:text-[#E9EDEF] truncate">
                        {c.name}
                      </span>
                      {c.isBusiness && (
                        <span
                          title="Compte Business"
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[10px] font-semibold text-[#087F69] dark:text-[#00A884]"
                        >
                          <Briefcase className="w-2.5 h-2.5" />
                          <span>Pro</span>
                        </span>
                      )}
                      {c.blocked && (
                        <span className="px-1.5 py-0.5 rounded bg-red-100 text-[10px] font-semibold text-red-700">
                          Bloqué
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#667085] dark:text-[#8696A0] truncate">
                      {c.username ? `@${c.username} · ` : ''}
                      {c.isBusiness && c.businessCategory ? c.businessCategory : c.about}
                    </div>
                  </div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onStartDirectChat(c)}
                    aria-label={`Discuter avec ${c.name}`}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-[#087F69] dark:text-[#00A884] hover:bg-[#DDF7E5] dark:hover:bg-[#00A884]/20"
                  >
                    <MessageSquarePlus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void onToggleBlock(c.id, !c.blocked)}
                    aria-label={c.blocked ? `Débloquer ${c.name}` : `Bloquer ${c.name}`}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-[#667085] hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    <Ban className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {!query.trim() && defaultDirectory.length > 0 && (
          <div>
            <div className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#087F69] dark:text-[#00A884] bg-[#F3F5F6] dark:bg-[#182229]">
              Membres déjà sur MasoloApp ({defaultDirectory.length})
            </div>
            {defaultDirectory.map((u) => (
              <div
                key={u.id}
                className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F3F5F6] dark:hover:bg-[#202C33]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    name={u.name}
                    initials={u.initials}
                    avatarUrl={u.avatarUrl}
                    accentColor={u.accentColor}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#172B3A] dark:text-[#E9EDEF] truncate">
                      {u.name}
                    </div>
                    <div className="text-xs text-[#667085] dark:text-[#8696A0] truncate">
                      @{u.username} · {u.about}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      void onAddContact(u.id).then(() => {
                        setNotice(`${u.name} ajouté à vos contacts.`);
                      });
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Ajouter</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartDirectChat(u)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-xs font-semibold"
                  >
                    Discuter
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {query.trim().length > 0 && (
          <div>
            <div className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#087F69] dark:text-[#00A884] bg-[#F3F5F6] dark:bg-[#182229]">
              {searching
                ? 'Recherche dans l’annuaire MasoloApp…'
                : `Annuaire MasoloApp (${directoryMatches.length})`}
            </div>
            {directoryMatches.map((u) => (
              <div
                key={u.id}
                className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#F3F5F6] dark:hover:bg-[#202C33]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    name={u.name}
                    initials={u.initials}
                    avatarUrl={u.avatarUrl}
                    accentColor={u.accentColor}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#172B3A] dark:text-[#E9EDEF] truncate">
                      {u.name}
                    </div>
                    <div className="text-xs text-[#667085] dark:text-[#8696A0] truncate">
                      @{u.username} · {u.about}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void onAddContact(u.id).then(() => {
                      setNotice(`${u.name} ajouté à vos contacts.`);
                    });
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Ajouter</span>
                </button>
              </div>
            ))}
            {!searching && directoryMatches.length === 0 && (
              <div className="px-4 py-4 text-xs text-[#667085] dark:text-[#8696A0] flex items-center justify-between gap-2">
                <span>Aucun nouveau profil trouvé pour « {query.trim()} ».</span>
                <button
                  type="button"
                  onClick={() => void handleCopyInviteLink()}
                  className="text-[#087F69] dark:text-[#00A884] font-semibold hover:underline shrink-0"
                >
                  Inviter un proche
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
