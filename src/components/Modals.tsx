import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Ban,
  Check,
  Download,
  Flag,
  Forward,
  Link2,
  Lock,
  Mail,
  Mic,
  MicOff,
  MonitorUp,
  Phone,
  PhoneOff,
  Plus,
  QrCode,
  Search,
  Share2,
  Trash2,
  UserPlus,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { api, type RealtimeEvent } from '../services/api';
import {
  buildWebInviteUrl,
  formatDuration,
  getMessagePreviewText,
  type CallRecord,
  type Conversation,
  type Message,
  type Participant,
  type UserProfile,
} from '../utils/chatLogic';
import { COUNTRIES, findCountryByIso } from '../utils/phone';
import { Avatar } from './Avatar';

/* ========================================================================== */
/* NEW CHAT / CONTACTS / NEW GROUP MODAL                                      */
/* ========================================================================== */

interface NewChatModalProps {
  initialTab: 'direct' | 'group';
  contacts: Participant[];
  userCountryCode?: string;
  userInviteHandle?: string;
  onClose: () => void;
  onStartDirectChat: (contact: Participant) => void;
  onCreateGroup: (groupName: string, memberIds: string[]) => void;
  onAddContact?: (userId: string) => Promise<void>;
  onToggleBlock?: (userId: string, blocked: boolean) => Promise<void>;
  onReportUser?: (userId: string, reason: string, blockToo: boolean) => Promise<void>;
}

export function NewChatModal({
  initialTab,
  contacts,
  userCountryCode = 'FR',
  userInviteHandle,
  onClose,
  onStartDirectChat,
  onCreateGroup,
  onAddContact,
  onToggleBlock,
  onReportUser,
}: NewChatModalProps) {
  const [tab, setTab] = useState<'direct' | 'group'>(initialTab);
  const [query, setQuery] = useState('');
  const [lookupMode, setLookupMode] = useState<'email' | 'phone'>('email');
  const [emailLookupInput, setEmailLookupInput] = useState('');
  const [lookingUpEmail, setLookingUpEmail] = useState(false);
  const [emailLookupResult, setEmailLookupResult] = useState<{
    found: boolean;
    searchedEmail: string;
    user?: Participant;
  } | null>(null);
  const [emailLookupError, setEmailLookupError] = useState<string | null>(null);
  const [phoneCountry, setPhoneCountry] = useState(userCountryCode || 'FR');
  const [phoneLookupInput, setPhoneLookupInput] = useState('');
  const [lookingUpPhone, setLookingUpPhone] = useState(false);
  const [phoneLookupResult, setPhoneLookupResult] = useState<{
    found: boolean;
    searchedPhone: string;
    user?: Participant;
  } | null>(null);
  const [phoneLookupError, setPhoneLookupError] = useState<string | null>(null);
  const [groupName, setGroupName] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [directoryUsers, setDirectoryUsers] = useState<Participant[]>([]);
  const [remoteResults, setRemoteResults] = useState<Participant[]>([]);
  const [searchingRemote, setSearchingRemote] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [reportingUserId, setReportingUserId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('Messages indésirables / spam');

  const selectedPhoneCountry = findCountryByIso(phoneCountry);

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

  const handleEmailLookup = async () => {
    setEmailLookupError(null);
    setEmailLookupResult(null);
    setActionNotice(null);
    const trimmed = emailLookupInput.trim();
    if (!trimmed) {
      setEmailLookupError('Entrez l’adresse e-mail de votre proche.');
      return;
    }
    setLookingUpEmail(true);
    try {
      const res = await api.lookupByEmail(trimmed);
      setEmailLookupResult(res);
    } catch (err) {
      setEmailLookupError(
        err instanceof Error ? err.message : 'Impossible de rechercher cette adresse e-mail.'
      );
    } finally {
      setLookingUpEmail(false);
    }
  };

  const handlePhoneLookup = async () => {
    setPhoneLookupError(null);
    setPhoneLookupResult(null);
    setActionNotice(null);
    if (!phoneLookupInput.trim()) {
      setPhoneLookupError('Entrez le numéro de téléphone de votre proche.');
      return;
    }
    setLookingUpPhone(true);
    try {
      const res = await api.lookupByPhone(phoneCountry, phoneLookupInput);
      setPhoneLookupResult(res);
    } catch (err) {
      setPhoneLookupError(
        err instanceof Error ? err.message : 'Impossible de rechercher ce numéro.'
      );
    } finally {
      setLookingUpPhone(false);
    }
  };

  const handleCopyInviteLink = async () => {
    const handle = userInviteHandle || 'masolo';
    const inviteUrl = buildWebInviteUrl(window.location.origin, handle);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(inviteUrl);
      }
      setActionNotice('Lien d’invitation MasoloApp copié. Envoyez-le à votre proche !');
    } catch {
      setActionNotice(`Partagez ce lien : ${inviteUrl}`);
    }
  };

  const handleCopyAppLink = async () => {
    const appUrl = buildWebInviteUrl(window.location.origin);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(appUrl);
      }
      setActionNotice('Lien de l’application MasoloApp copié !');
    } catch {
      setActionNotice(`Lien de l’application : ${appUrl}`);
    }
  };

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setRemoteResults([]);
      return;
    }

    let cancelled = false;
    setSearchingRemote(true);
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
          if (!cancelled) setSearchingRemote(false);
        });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, phoneCountry]);

  const normalizedQ = query.trim().toLowerCase();
  const filteredContacts = contacts.filter(
    (c) =>
      !normalizedQ ||
      c.name.toLowerCase().includes(normalizedQ) ||
      c.phone.toLowerCase().includes(normalizedQ) ||
      (c.username ?? '').toLowerCase().includes(normalizedQ.replace(/^@+/, ''))
  );

  const contactIds = new Set(contacts.map((c) => c.id));
  const externalMatches = remoteResults.filter((u) => !contactIds.has(u.id));
  const externalDirectory = directoryUsers.filter((u) => !contactIds.has(u.id));

  const toggleMember = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const renderContactRow = (contact: Participant, isExternal: boolean) => {
    const isSelected = selectedIds.includes(contact.id);
    const isBlocked = Boolean(contact.blocked);

    return (
      <div
        key={contact.id}
        className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-[#F3F5F6] dark:hover:bg-[#202C33]"
      >
        <button
          type="button"
          onClick={() => {
            if (isBlocked && tab === 'direct') return;
            if (tab === 'direct') {
              onStartDirectChat(contact);
            } else {
              toggleMember(contact.id);
            }
          }}
          className="flex-1 min-w-0 flex items-center gap-3 text-left"
        >
          <Avatar
            name={contact.name}
            initials={contact.initials}
            avatarUrl={contact.avatarUrl}
            accentColor={contact.accentColor}
            size="md"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-medium text-[#172B3A] dark:text-[#E9EDEF] truncate">
                {contact.name}
              </span>
              {contact.username && (
                <span className="text-xs text-[#087F69] dark:text-[#00A884] truncate">
                  @{contact.username}
                </span>
              )}
              {isBlocked && (
                <span className="px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-950/60 text-[10px] font-semibold text-red-700 dark:text-red-300">
                  Bloqué
                </span>
              )}
            </div>
            <div className="text-xs text-[#667085] dark:text-[#8696A0] truncate">
              {contact.phone ? `${contact.phone} · ` : ''}
              {contact.about}
            </div>
          </div>
        </button>

        {tab === 'group' ? (
          <button
            type="button"
            onClick={() => toggleMember(contact.id)}
            aria-label={`Sélectionner ${contact.name}`}
            className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 ${
              isSelected
                ? 'bg-[#087F69] dark:bg-[#00A884] border-transparent text-white dark:text-[#111B21]'
                : 'border-[#8696A0]'
            }`}
          >
            {isSelected && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
          </button>
        ) : (
          <div className="flex items-center gap-1 shrink-0">
            {isExternal && onAddContact && (
              <button
                type="button"
                onClick={() => {
                  void onAddContact(contact.id).then(() => {
                    setActionNotice(`${contact.name} ajouté à vos contacts.`);
                  });
                }}
                title="Ajouter aux contacts"
                aria-label={`Ajouter ${contact.name} aux contacts`}
                className="px-2.5 py-1.5 rounded-lg bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] text-xs font-semibold inline-flex items-center gap-1 hover:opacity-90"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Ajouter</span>
              </button>
            )}
            {onToggleBlock && (
              <button
                type="button"
                onClick={() => {
                  void onToggleBlock(contact.id, !isBlocked).then(() => {
                    setActionNotice(
                      !isBlocked
                        ? `${contact.name} a été bloqué.`
                        : `${contact.name} a été débloqué.`
                    );
                  });
                }}
                title={isBlocked ? 'Débloquer' : 'Bloquer'}
                aria-label={isBlocked ? `Débloquer ${contact.name}` : `Bloquer ${contact.name}`}
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                  isBlocked
                    ? 'bg-red-100 dark:bg-red-950/50 text-red-600 dark:text-red-400'
                    : 'text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E2E8F0] dark:hover:bg-[#2A3942]'
                }`}
              >
                <Ban className="w-4 h-4" />
              </button>
            )}
            {onReportUser && (
              <button
                type="button"
                onClick={() =>
                  setReportingUserId((curr) => (curr === contact.id ? null : contact.id))
                }
                title="Signaler"
                aria-label={`Signaler ${contact.name}`}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-amber-50 dark:hover:bg-amber-950/30 hover:text-amber-600"
              >
                <Flag className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Contacts et nouvelle discussion"
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#182229] shadow-xl border border-[#E2E8F0] dark:border-[#2A3942] overflow-hidden flex flex-col max-h-[85vh]">
        <header className="px-5 py-4 flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#222E35]">
          <h2 className="text-base font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
            {tab === 'direct' ? 'Contacts & Nouvelle discussion' : 'Créer un groupe'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942]"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Tabs */}
        <div className="px-5 pt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('direct')}
            className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'direct'
                ? 'bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884]'
                : 'bg-[#F3F5F6] dark:bg-[#202C33] text-[#667085] dark:text-[#AEBAC1]'
            }`}
          >
            Contacts &amp; Annuaire
          </button>
          <button
            type="button"
            onClick={() => setTab('group')}
            className={`flex-1 py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'group'
                ? 'bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884]'
                : 'bg-[#F3F5F6] dark:bg-[#202C33] text-[#667085] dark:text-[#AEBAC1]'
            }`}
          >
            Nouveau groupe
          </button>
        </div>

        <div className="p-4 space-y-3 border-b border-[#E2E8F0] dark:border-[#222E35]">
          {tab === 'direct' && (
            <div className="p-3 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] border border-[#E2E8F0] dark:border-[#2A3942] space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="inline-flex rounded-lg bg-white dark:bg-[#111B21] p-0.5 border border-[#E2E8F0] dark:border-[#2A3942]">
                  <button
                    type="button"
                    onClick={() => {
                      setLookupMode('email');
                      setPhoneLookupError(null);
                      setPhoneLookupResult(null);
                    }}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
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
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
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
                  className="text-xs font-semibold text-[#087F69] dark:text-[#00A884] inline-flex items-center gap-1 hover:underline"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Partager le lien de l’app</span>
                </button>
              </div>

              {lookupMode === 'email' ? (
                <>
                  <div className="flex gap-2">
                    <input
                      type="email"
                      value={emailLookupInput}
                      onChange={(e) => {
                        setEmailLookupInput(e.target.value);
                        setEmailLookupError(null);
                        setEmailLookupResult(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleEmailLookup();
                      }}
                      placeholder="proche@exemple.com"
                      aria-label="Adresse e-mail du proche"
                      className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-white dark:bg-[#111B21] text-sm text-[#172B3A] dark:text-[#E9EDEF] border border-[#E2E8F0] dark:border-[#2A3942] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                    />
                    <button
                      type="button"
                      disabled={lookingUpEmail}
                      onClick={() => void handleEmailLookup()}
                      className="px-3.5 h-10 rounded-lg bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-xs font-semibold hover:opacity-95 disabled:opacity-50 shrink-0"
                    >
                      {lookingUpEmail ? 'Recherche…' : 'Trouver'}
                    </button>
                  </div>

                  {emailLookupError && (
                    <p className="text-xs text-red-600 dark:text-red-400 font-medium">
                      {emailLookupError}
                    </p>
                  )}

                  {emailLookupResult && emailLookupResult.found && emailLookupResult.user && (
                    <div className="p-2.5 rounded-xl bg-white dark:bg-[#111B21] border border-[#087F69]/35 flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar
                          name={emailLookupResult.user.name}
                          initials={emailLookupResult.user.initials}
                          avatarUrl={emailLookupResult.user.avatarUrl}
                          accentColor={emailLookupResult.user.accentColor}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#172B3A] dark:text-[#E9EDEF] truncate">
                            {emailLookupResult.user.name}
                          </div>
                          <div className="text-xs text-[#667085] dark:text-[#8696A0] truncate">
                            {emailLookupResult.user.username
                              ? `@${emailLookupResult.user.username}`
                              : emailLookupResult.searchedEmail}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {onAddContact && !contactIds.has(emailLookupResult.user.id) && (
                          <button
                            type="button"
                            onClick={() => {
                              const foundUser = emailLookupResult.user!;
                              void onAddContact(foundUser.id).then(() => {
                                setActionNotice(`${foundUser.name} ajouté à vos contacts.`);
                              });
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] text-xs font-semibold"
                          >
                            Ajouter
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onStartDirectChat(emailLookupResult.user!)}
                          className="px-3 py-1.5 rounded-lg bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-xs font-semibold"
                        >
                          Discuter
                        </button>
                      </div>
                    </div>
                  )}

                  {emailLookupResult && !emailLookupResult.found && (
                    <div className="p-2.5 rounded-xl bg-white dark:bg-[#111B21] border border-[#E2E8F0] dark:border-[#2A3942] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="text-xs text-[#667085] dark:text-[#8696A0]">
                        Aucun compte trouvé pour{' '}
                        <strong className="text-[#172B3A] dark:text-[#E9EDEF]">
                          {emailLookupResult.searchedEmail}
                        </strong>
                        .
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopyInviteLink()}
                        className="px-2.5 py-1.5 rounded-lg bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Inviter sur MasoloApp</span>
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={phoneCountry}
                      onChange={(e) => {
                        setPhoneCountry(e.target.value);
                        setPhoneLookupError(null);
                        setPhoneLookupResult(null);
                      }}
                      aria-label="Indicatif pays du proche"
                      className="h-10 px-2.5 rounded-lg bg-white dark:bg-[#111B21] text-xs font-medium text-[#172B3A] dark:text-[#E9EDEF] border border-[#E2E8F0] dark:border-[#2A3942] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                    >
                      {COUNTRIES.map((c) => (
                        <option key={c.iso} value={c.iso}>
                          {c.flag} {c.dialCode} ({c.iso})
                        </option>
                      ))}
                    </select>
                    <div className="flex-1 flex gap-2">
                      <input
                        type="tel"
                        value={phoneLookupInput}
                        onChange={(e) => {
                          setPhoneLookupInput(e.target.value);
                          setPhoneLookupError(null);
                          setPhoneLookupResult(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handlePhoneLookup();
                        }}
                        placeholder={selectedPhoneCountry.placeholder}
                        aria-label="Numéro de téléphone du proche"
                        className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-white dark:bg-[#111B21] text-sm text-[#172B3A] dark:text-[#E9EDEF] border border-[#E2E8F0] dark:border-[#2A3942] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
                      />
                      <button
                        type="button"
                        disabled={lookingUpPhone}
                        onClick={() => void handlePhoneLookup()}
                        className="px-3.5 h-10 rounded-lg bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-xs font-semibold hover:opacity-95 disabled:opacity-50 shrink-0"
                      >
                        {lookingUpPhone ? 'Recherche…' : 'Trouver'}
                      </button>
                    </div>
                  </div>

                  {phoneLookupError && (
                    <p className="text-xs text-red-600 dark:text-red-400 font-medium">
                      {phoneLookupError}
                    </p>
                  )}

                  {phoneLookupResult && phoneLookupResult.found && phoneLookupResult.user && (
                    <div className="p-2.5 rounded-xl bg-white dark:bg-[#111B21] border border-[#087F69]/35 flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar
                          name={phoneLookupResult.user.name}
                          initials={phoneLookupResult.user.initials}
                          avatarUrl={phoneLookupResult.user.avatarUrl}
                          accentColor={phoneLookupResult.user.accentColor}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#172B3A] dark:text-[#E9EDEF] truncate">
                            {phoneLookupResult.user.name}
                          </div>
                          <div className="text-xs text-[#667085] dark:text-[#8696A0] truncate">
                            {phoneLookupResult.user.phone}
                            {phoneLookupResult.user.username
                              ? ` · @${phoneLookupResult.user.username}`
                              : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {onAddContact && !contactIds.has(phoneLookupResult.user.id) && (
                          <button
                            type="button"
                            onClick={() => {
                              const foundUser = phoneLookupResult.user!;
                              void onAddContact(foundUser.id).then(() => {
                                setActionNotice(`${foundUser.name} ajouté à vos contacts.`);
                              });
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] text-xs font-semibold"
                          >
                            Ajouter
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onStartDirectChat(phoneLookupResult.user!)}
                          className="px-3 py-1.5 rounded-lg bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-xs font-semibold"
                        >
                          Discuter
                        </button>
                      </div>
                    </div>
                  )}

                  {phoneLookupResult && !phoneLookupResult.found && (
                    <div className="p-2.5 rounded-xl bg-white dark:bg-[#111B21] border border-[#E2E8F0] dark:border-[#2A3942] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="text-xs text-[#667085] dark:text-[#8696A0]">
                        Aucun compte inscrit avec{' '}
                        <strong className="text-[#172B3A] dark:text-[#E9EDEF]">
                          {phoneLookupResult.searchedPhone}
                        </strong>
                        .
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopyInviteLink()}
                        className="px-2.5 py-1.5 rounded-lg bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Inviter sur MasoloApp</span>
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {tab === 'group' && (
            <input
              type="text"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Nom du groupe (ex : Famille Kinshasa)"
              aria-label="Nom du groupe"
              className="w-full h-10 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
            />
          )}

          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-[#667085] dark:text-[#8696A0] absolute left-3 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActionNotice(null);
              }}
              placeholder="Ou rechercher par nom, @username, e-mail ou numéro..."
              aria-label="Rechercher un utilisateur ou contact"
              className="w-full h-10 pl-9 pr-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
            />
          </div>

          {actionNotice && (
            <div className="px-3 py-2 rounded-lg bg-[#DDF7E5] dark:bg-[#00A884]/20 text-xs font-medium text-[#087F69] dark:text-[#00A884]">
              {actionNotice}
            </div>
          )}

          {reportingUserId && onReportUser && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 space-y-2">
              <div className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                Signaler ce compte à la modération MasoloApp
              </div>
              <input
                type="text"
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full h-8 px-2.5 rounded-lg bg-white dark:bg-[#111B21] text-xs text-[#172B3A] dark:text-[#E9EDEF] border border-amber-300 dark:border-amber-800"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReportingUserId(null)}
                  className="px-2.5 py-1 rounded text-xs text-[#667085] dark:text-[#AEBAC1]"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const targetId = reportingUserId;
                    setReportingUserId(null);
                    void onReportUser(targetId, reportReason, true).then(() => {
                      setActionNotice('Signalement enregistré et contact bloqué.');
                    });
                  }}
                  className="px-3 py-1 rounded-lg bg-amber-600 text-white text-xs font-semibold"
                >
                  Signaler &amp; bloquer
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-[#F3F5F6] dark:divide-[#222E35]">
          {filteredContacts.length > 0 && (
            <div>
              <div className="px-5 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#667085] dark:text-[#8696A0] bg-[#F3F5F6] dark:bg-[#111B21]">
                Mes contacts ({filteredContacts.length})
              </div>
              <div className="divide-y divide-[#F3F5F6] dark:divide-[#222E35]">
                {filteredContacts.map((c) => renderContactRow(c, false))}
              </div>
            </div>
          )}

          {query.trim().length > 0 && (
            <div>
              <div className="px-5 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#087F69] dark:text-[#00A884] bg-[#F3F5F6] dark:bg-[#111B21]">
                {searchingRemote
                  ? 'Recherche sur MasoloApp…'
                  : `Utilisateurs MasoloApp trouvés (${externalMatches.length})`}
              </div>
              {externalMatches.length === 0 && !searchingRemote ? (
                <p className="px-5 py-4 text-xs text-[#667085] dark:text-[#8696A0]">
                  Aucun autre utilisateur ne correspond à « {query.trim()} ».
                </p>
              ) : (
                <div className="divide-y divide-[#F3F5F6] dark:divide-[#222E35]">
                  {externalMatches.map((c) => renderContactRow(c, true))}
                </div>
              )}
            </div>
          )}

          {!query.trim() && tab === 'direct' && externalDirectory.length > 0 && (
            <div>
              <div className="px-5 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#087F69] dark:text-[#00A884] bg-[#F3F5F6] dark:bg-[#111B21]">
                Personnes déjà sur MasoloApp ({externalDirectory.length})
              </div>
              <div className="divide-y divide-[#F3F5F6] dark:divide-[#222E35]">
                {externalDirectory.map((c) => renderContactRow(c, true))}
              </div>
            </div>
          )}

          {filteredContacts.length === 0 && !query.trim() && externalDirectory.length === 0 && (
            <div className="px-6 py-10 text-center space-y-3">
              <p className="text-xs text-[#667085] dark:text-[#8696A0]">
                Recherchez un utilisateur par son adresse e-mail, son numéro ou son @username pour
                échanger directement, ou partagez le lien de l’application.
              </p>
              <button
                type="button"
                onClick={() => void handleCopyInviteLink()}
                className="px-3.5 py-2 rounded-lg bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Copier mon lien d’invitation</span>
              </button>
            </div>
          )}
        </div>

        {tab === 'group' && (
          <footer className="px-5 py-3.5 border-t border-[#E2E8F0] dark:border-[#222E35] flex items-center justify-between gap-3">
            <span className="text-xs text-[#667085] dark:text-[#8696A0] tabular-nums">
              {selectedIds.length} membre(s) sélectionné(s)
            </span>
            <button
              type="button"
              disabled={!groupName.trim() || selectedIds.length === 0}
              onClick={() => onCreateGroup(groupName.trim(), selectedIds)}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] disabled:opacity-40 inline-flex items-center gap-1.5"
            >
              <Users className="w-4 h-4" />
              <span>Créer le groupe</span>
            </button>
          </footer>
        )}
      </div>
    </div>
  );
}

/* ========================================================================== */
/* CREATE POLL MODAL                                                          */
/* ========================================================================== */

export function PollModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (question: string, options: string[]) => void;
}) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);

  const validOptions = options.map((o) => o.trim()).filter(Boolean);
  const canSubmit = question.trim().length > 0 && validOptions.length >= 2;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Créer un sondage"
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#182229] shadow-xl border border-[#E2E8F0] dark:border-[#2A3942] overflow-hidden">
        <header className="px-5 py-4 flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#222E35]">
          <h2 className="text-base font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
            Créer un sondage
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942]"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="p-5 space-y-4">
          <label className="block">
            <span className="text-xs font-semibold text-[#087F69] dark:text-[#00A884]">
              Question
            </span>
            <input
              type="text"
              autoFocus
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Poser une question..."
              className="mt-1.5 w-full h-10 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
            />
          </label>

          <div className="space-y-2">
            <span className="text-xs font-semibold text-[#667085] dark:text-[#8696A0]">
              Options de réponse
            </span>
            {options.map((opt, idx) => (
              <input
                key={idx}
                type="text"
                value={opt}
                onChange={(e) => {
                  const next = [...options];
                  next[idx] = e.target.value;
                  setOptions(next);
                }}
                placeholder={`Option ${idx + 1}`}
                className="w-full h-10 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
              />
            ))}
            {options.length < 5 && (
              <button
                type="button"
                onClick={() => setOptions((prev) => [...prev, ''])}
                className="text-xs font-medium text-[#087F69] dark:text-[#00A884] inline-flex items-center gap-1 pt-1 hover:underline"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ajouter une option</span>
              </button>
            )}
          </div>
        </div>

        <footer className="px-5 py-3.5 border-t border-[#E2E8F0] dark:border-[#222E35] flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-medium text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942]"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => onSubmit(question.trim(), validOptions)}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] disabled:opacity-40"
          >
            Envoyer le sondage
          </button>
        </footer>
      </div>
    </div>
  );
}

/* ========================================================================== */
/* REAL WEBRTC AUDIO / VIDEO CALL OVERLAY                                     */
/* ========================================================================== */

export function CallOverlay({
  call,
  contactName,
  initials,
  avatarUrl,
  accentColor,
  callType,
  isIncoming,
  latestSignal,
  onSendSignal,
  onAcceptIncoming,
  onRejectIncoming,
  onEndCall,
}: {
  call: CallRecord;
  contactName: string;
  initials: string;
  avatarUrl?: string;
  accentColor: string;
  callType: 'audio' | 'video';
  isIncoming: boolean;
  latestSignal: RealtimeEvent | null;
  onSendSignal: (payload: {
    type: 'webrtc:offer' | 'webrtc:answer' | 'webrtc:ice';
    callId: string;
    sdp?: RTCSessionDescriptionInit;
    candidate?: RTCIceCandidateInit;
  }) => void;
  onAcceptIncoming: () => void;
  onRejectIncoming: () => void;
  onEndCall: () => void;
}) {
  const [seconds, setSeconds] = useState(0);
  const [accepted, setAccepted] = useState(!isIncoming);
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(callType === 'video');
  const [sharingScreen, setSharingScreen] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [peerConnected, setPeerConnected] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);

  // Timer once accepted/outgoing
  useEffect(() => {
    if (!accepted) return;
    const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [accepted]);

  // Setup RTCPeerConnection
  useEffect(() => {
    if (!accepted) return;
    let cancelled = false;

    const startRtc = async () => {
      try {
        if (typeof RTCPeerConnection === 'undefined') {
          setMediaNotice('WebRTC non supporté sur ce navigateur.');
          return;
        }
        const pc = new RTCPeerConnection({
          iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
        });
        pcRef.current = pc;

        pc.onicecandidate = (ev) => {
          if (ev.candidate) {
            onSendSignal({
              type: 'webrtc:ice',
              callId: call.id,
              candidate: ev.candidate.toJSON(),
            });
          }
        };

        pc.ontrack = (ev) => {
          const [remoteStream] = ev.streams;
          if (remoteVideoRef.current && remoteStream) {
            remoteVideoRef.current.srcObject = remoteStream;
          }
          setPeerConnected(true);
        };

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'connected') {
            setPeerConnected(true);
          }
        };

        if (navigator.mediaDevices?.getUserMedia) {
          try {
            const stream = await navigator.mediaDevices.getUserMedia({
              audio: true,
              video: callType === 'video',
            });
            if (cancelled) {
              stream.getTracks().forEach((t) => t.stop());
              return;
            }
            localStreamRef.current = stream;
            if (localVideoRef.current) {
              localVideoRef.current.srcObject = stream;
            }
            stream.getTracks().forEach((track) => pc.addTrack(track, stream));
          } catch {
            setMediaNotice('Micro/caméra indisponible — session de signalisation active.');
          }
        }

        if (!isIncoming) {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          onSendSignal({
            type: 'webrtc:offer',
            callId: call.id,
            sdp: offer,
          });
        }
      } catch {
        setMediaNotice('Signalisation WebRTC en mode dégradé.');
      }
    };

    void startRtc();

    return () => {
      cancelled = true;
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      pcRef.current?.close();
      pcRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accepted, call.id]);

  // Process incoming WebRTC signaling frames
  useEffect(() => {
    const pc = pcRef.current;
    if (!pc || !latestSignal) return;
    if (
      latestSignal.type === 'webrtc:offer' &&
      latestSignal.callId === call.id
    ) {
      void (async () => {
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(latestSignal.sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          onSendSignal({ type: 'webrtc:answer', callId: call.id, sdp: answer });
          for (const c of pendingIceRef.current) {
            await pc.addIceCandidate(new RTCIceCandidate(c));
          }
          pendingIceRef.current = [];
        } catch {
          // ignore
        }
      })();
    } else if (
      latestSignal.type === 'webrtc:answer' &&
      latestSignal.callId === call.id
    ) {
      void (async () => {
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(latestSignal.sdp));
          for (const c of pendingIceRef.current) {
            await pc.addIceCandidate(new RTCIceCandidate(c));
          }
          pendingIceRef.current = [];
          setPeerConnected(true);
        } catch {
          // ignore
        }
      })();
    } else if (
      latestSignal.type === 'webrtc:ice' &&
      latestSignal.callId === call.id
    ) {
      if (pc.remoteDescription) {
        void pc.addIceCandidate(new RTCIceCandidate(latestSignal.candidate)).catch(() => {});
      } else {
        pendingIceRef.current.push(latestSignal.candidate);
      }
    }
  }, [latestSignal, call.id, onSendSignal]);

  const toggleMic = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
  };

  const toggleCam = () => {
    const nextCam = !cameraOn;
    setCameraOn(nextCam);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = nextCam;
    });
  };

  const toggleScreenShare = async () => {
    if (!navigator.mediaDevices?.getDisplayMedia || !pcRef.current) return;
    try {
      if (!sharingScreen) {
        const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
        const screenTrack = displayStream.getVideoTracks()[0];
        const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
        if (sender && screenTrack) {
          await sender.replaceTrack(screenTrack);
        } else if (screenTrack) {
          pcRef.current.addTrack(screenTrack, displayStream);
        }
        setSharingScreen(true);
        screenTrack.onended = () => setSharingScreen(false);
      } else {
        const camTrack = localStreamRef.current?.getVideoTracks()[0];
        const sender = pcRef.current.getSenders().find((s) => s.track?.kind === 'video');
        if (sender && camTrack) {
          await sender.replaceTrack(camTrack);
        }
        setSharingScreen(false);
      }
    } catch {
      setMediaNotice('Partage d’écran annulé ou non autorisé.');
    }
  };

  return (
    <div
      role="dialog"
      aria-label={`Appel ${callType === 'video' ? 'vidéo' : 'audio'} avec ${contactName}`}
      className="fixed bottom-5 right-5 z-50 w-84 rounded-2xl bg-[#172B3A] text-white shadow-2xl border border-white/15 overflow-hidden"
    >
      {callType === 'video' && accepted && (
        <div className="relative h-44 bg-[#0B141A] flex items-center justify-center">
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="w-full h-full object-cover"
          />
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className="absolute bottom-2 right-2 w-20 h-14 rounded-lg object-cover border border-white/25 bg-black"
          />
        </div>
      )}

      <div className="p-5 flex flex-col items-center text-center space-y-3">
        <div className="text-[11px] font-medium text-[#00A884] inline-flex items-center gap-1.5">
          <Lock className="w-3 h-3" />
          <span>WebRTC · Chiffré de bout en bout</span>
        </div>

        {(callType === 'audio' || !accepted) && (
          <Avatar
            name={contactName}
            initials={initials}
            avatarUrl={avatarUrl}
            accentColor={accentColor}
            size="xl"
          />
        )}

        <div>
          <div className="text-base font-semibold">{contactName}</div>
          <div className="text-xs text-white/70 tabular-nums mt-0.5">
            {!accepted
              ? `Appel ${callType === 'video' ? 'vidéo' : 'audio'} entrant…`
              : peerConnected || call.status === 'active'
              ? `${callType === 'video' ? 'Vidéo' : 'Audio'} · ${formatDuration(seconds)}`
              : `Sonnerie en cours · ${formatDuration(seconds)}`}
          </div>
          {mediaNotice && (
            <div className="text-[11px] text-amber-300 mt-1">{mediaNotice}</div>
          )}
        </div>

        {!accepted ? (
          <div className="pt-2 flex items-center gap-4">
            <button
              type="button"
              onClick={onRejectIncoming}
              aria-label="Refuser l’appel"
              className="w-12 h-12 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center"
            >
              <PhoneOff className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setAccepted(true);
                onAcceptIncoming();
              }}
              aria-label="Répondre à l’appel"
              className="w-12 h-12 rounded-full bg-[#087F69] hover:bg-[#00A884] text-white flex items-center justify-center"
            >
              <Phone className="w-5 h-5" />
            </button>
          </div>
        ) : (
          <div className="pt-2 flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleMic}
              aria-label={muted ? 'Activer le micro' : 'Couper le micro'}
              className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
                muted ? 'bg-white text-[#172B3A]' : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            {callType === 'video' && (
              <button
                type="button"
                onClick={toggleCam}
                aria-label={cameraOn ? 'Désactiver la caméra' : 'Activer la caméra'}
                className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
                  !cameraOn ? 'bg-white text-[#172B3A]' : 'bg-white/15 text-white hover:bg-white/25'
                }`}
              >
                {cameraOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
              </button>
            )}

            <button
              type="button"
              onClick={() => void toggleScreenShare()}
              aria-label="Partager l’écran"
              className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
                sharingScreen
                  ? 'bg-[#087F69] text-white'
                  : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              <MonitorUp className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={onEndCall}
              aria-label="Raccrocher"
              className="w-11 h-11 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center transition-colors"
            >
              <PhoneOff className="w-5 h-5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ========================================================================== */
/* MEDIA LIGHTBOX                                                             */
/* ========================================================================== */

export function MediaLightbox({
  url,
  caption,
  kind = 'image',
  onClose,
}: {
  url: string;
  caption?: string;
  kind?: 'image' | 'video';
  onClose: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Aperçu du média"
      className="fixed inset-0 z-50 bg-black/90 flex flex-col justify-between p-4 sm:p-6"
    >
      <div className="flex items-center justify-between text-white">
        <span className="text-sm font-medium truncate max-w-lg">
          {caption ?? 'Média partagé'}
        </span>
        <div className="flex items-center gap-2">
          <a
            href={url}
            download={kind === 'video' ? 'video-masoloapp.mp4' : 'image-masoloapp.jpg'}
            aria-label="Télécharger le média"
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
          >
            <Download className="w-5 h-5" />
          </a>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer l’aperçu"
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center min-h-0 py-4">
        {kind === 'video' ? (
          <video
            src={url}
            controls
            autoPlay
            className="max-h-full max-w-full rounded-xl shadow-2xl"
          />
        ) : (
          <img
            src={url}
            alt={caption ?? 'Aperçu'}
            referrerPolicy="no-referrer"
            className="max-h-full max-w-full rounded-xl object-contain shadow-2xl"
          />
        )}
      </div>
    </div>
  );
}

/* ========================================================================== */
/* REAL QR CODE LINK / CONTACT MODAL                                          */
/* ========================================================================== */

export function QrLockModal({
  userProfile,
  onClose,
}: {
  userProfile: UserProfile;
  onClose: () => void;
}) {
  const [qrMode, setQrMode] = useState<'invite' | 'app'>('invite');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copyNotice, setCopyNotice] = useState<string | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const handle = userProfile.username ? `@${userProfile.username}` : userProfile.id;
  const inviteUrl = buildWebInviteUrl(origin, handle, userProfile.qrToken);
  const appUrl = buildWebInviteUrl(origin);
  const payload = qrMode === 'invite' ? inviteUrl : appUrl;

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(payload, {
      width: 240,
      margin: 1,
      color: { dark: '#172B3A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [payload]);

  const copyUrl = async (url: string, label: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      }
      setCopyNotice(`${label} copié !`);
    } catch {
      setCopyNotice(url);
    }
  };

  const handleNativeShare = async () => {
    const shareTitle = 'Rejoins-moi sur MasoloApp';
    const shareText =
      qrMode === 'invite'
        ? `Crée ton compte MasoloApp et discutons ensemble (${handle}) :`
        : 'Accède à MasoloApp, crée ton compte et échange avec tes proches :';
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: shareTitle, text: shareText, url: payload });
        setCopyNotice('Lien partagé !');
        return;
      } catch {
        // fallback to copy below
      }
    }
    await copyUrl(payload, qrMode === 'invite' ? 'Lien d’invitation' : 'Lien de l’application');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="QR Code et partage MasoloApp"
      className="fixed inset-0 z-50 bg-[#F3F5F6]/95 dark:bg-[#0B141A]/95 flex flex-col items-center justify-center p-4 sm:p-6 overflow-y-auto"
    >
      <div className="w-full max-w-3xl rounded-3xl bg-white dark:bg-[#111B21] border border-[#E2E8F0] dark:border-[#2A3942] p-6 sm:p-9 shadow-sm">
        <div className="flex flex-col md:flex-row items-center justify-between gap-8">
          <div className="space-y-4 flex-1 min-w-0">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#172B3A] dark:text-[#E9EDEF] tracking-tight">
                QR Code &amp; Lien MasoloApp
              </h2>
              <p className="mt-1.5 text-sm text-[#667085] dark:text-[#8696A0]">
                Faites scanner ce QR code ou envoyez le lien : votre proche accède directement à l’application, crée son compte par e-mail et échange avec vous.
              </p>
            </div>

            <div className="inline-flex rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] p-1 border border-[#E2E8F0] dark:border-[#2A3942]">
              <button
                type="button"
                onClick={() => {
                  setQrMode('invite');
                  setCopyNotice(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  qrMode === 'invite'
                    ? 'bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21]'
                    : 'text-[#667085] dark:text-[#AEBAC1]'
                }`}
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>Mon QR d’invitation</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setQrMode('app');
                  setCopyNotice(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  qrMode === 'app'
                    ? 'bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21]'
                    : 'text-[#667085] dark:text-[#AEBAC1]'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>QR de l’application</span>
              </button>
            </div>

            <div className="p-3 rounded-xl bg-[#F3F5F6] dark:bg-[#202C33] border border-[#E2E8F0] dark:border-[#2A3942] space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#667085] dark:text-[#8696A0]">
                {qrMode === 'invite'
                  ? 'Lien direct vers votre profil'
                  : 'Lien général de l’application'}
              </div>
              <code className="block font-mono text-xs text-[#172B3A] dark:text-[#E9EDEF] break-all select-all">
                {payload}
              </code>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void copyUrl(inviteUrl, 'Lien d’invitation')}
                  className="px-3 py-1.5 rounded-lg bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Copier le lien d’invitation</span>
                </button>
                <button
                  type="button"
                  onClick={() => void copyUrl(appUrl, 'Lien de l’app')}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#111B21] text-[#172B3A] dark:text-[#E9EDEF] border border-[#E2E8F0] dark:border-[#2A3942] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Link2 className="w-3.5 h-3.5 text-[#087F69] dark:text-[#00A884]" />
                  <span>Copier le lien de l’app</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleNativeShare()}
                  className="px-3 py-1.5 rounded-lg bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Partager</span>
                </button>
              </div>
              {copyNotice && (
                <p className="text-xs font-medium text-[#087F69] dark:text-[#00A884]">
                  {copyNotice}
                </p>
              )}
            </div>

            <div className="pt-1 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] hover:opacity-95 transition-opacity"
              >
                Reprendre la session
              </button>
              <span className="inline-flex items-center gap-1.5 text-xs text-[#667085] dark:text-[#8696A0]">
                <Lock className="w-3.5 h-3.5" />
                <span>Session chiffrée</span>
              </span>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shrink-0 text-center space-y-2">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="Code QR MasoloApp"
                className="w-[200px] h-[200px] block mx-auto"
              />
            ) : (
              <div className="w-[200px] h-[200px] bg-[#F3F5F6] rounded-xl animate-pulse mx-auto" />
            )}
            <div className="text-xs font-semibold text-[#172B3A]">
              {qrMode === 'invite' ? handle : 'MasoloApp Web'}
            </div>
            {qrDataUrl && (
              <a
                href={qrDataUrl}
                download={qrMode === 'invite' ? `masoloapp-${userProfile.username || 'qr'}.png` : 'masoloapp-qr.png'}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#087F69] hover:underline"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Télécharger QR</span>
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ========================================================================== */
/* FORWARD MESSAGE MODAL                                                      */
/* ========================================================================== */

export function ForwardMessageModal({
  message,
  conversations,
  onForward,
  onClose,
}: {
  message: Message;
  conversations: Conversation[];
  onForward: (targetConversationId: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const candidates = conversations.filter(
    (c) => !c.archived && !c.blocked && (!q || c.name.toLowerCase().includes(q))
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Transférer le message"
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#182229] shadow-xl border border-[#E2E8F0] dark:border-[#2A3942] overflow-hidden flex flex-col max-h-[80vh]">
        <header className="px-5 py-4 flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#222E35]">
          <div className="flex items-center gap-2">
            <Forward className="w-4 h-4 text-[#087F69]" />
            <h2 className="text-base font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
              Transférer le message
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[#667085] hover:bg-[#F3F5F6] dark:hover:bg-[#2A3942]"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="p-4 border-b border-[#E2E8F0] dark:border-[#222E35] space-y-2.5">
          <div className="p-2.5 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-xs text-[#667085] dark:text-[#AEBAC1] truncate">
            {getMessagePreviewText(message)}
          </div>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Choisir une discussion…"
            className="w-full h-9 px-3 rounded-lg bg-[#F3F5F6] dark:bg-[#202C33] text-sm text-[#172B3A] dark:text-[#E9EDEF] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
          />
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-[#F3F5F6] dark:divide-[#222E35]">
          {candidates.map((conv) => (
            <button
              key={conv.id}
              type="button"
              onClick={() => onForward(conv.id)}
              className="w-full px-5 py-3 flex items-center gap-3 text-left hover:bg-[#F3F5F6] dark:hover:bg-[#202C33]"
            >
              <Avatar
                name={conv.name}
                initials={conv.initials}
                avatarUrl={conv.avatarUrl}
                accentColor={conv.accentColor}
                isGroup={conv.isGroup}
                size="sm"
              />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-[#172B3A] dark:text-[#E9EDEF] truncate">
                  {conv.name}
                </div>
                <div className="text-xs text-[#667085] dark:text-[#8696A0] truncate">
                  {conv.about}
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-[#DDF7E5] text-[#087F69] text-xs font-semibold">
                Envoyer
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ========================================================================== */
/* CUSTOM CONFIRMATION / DELETE CHOICE MODAL                                  */
/* ========================================================================== */

export function ConfirmActionModal({
  title,
  description,
  primaryLabel,
  secondaryLabel,
  destructive = false,
  onPrimary,
  onSecondary,
  onClose,
}: {
  title: string;
  description: string;
  primaryLabel: string;
  secondaryLabel?: string;
  destructive?: boolean;
  onPrimary: () => void;
  onSecondary?: () => void;
  onClose: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#182229] shadow-xl border border-[#E2E8F0] dark:border-[#2A3942] p-5 space-y-4">
        <div className="flex items-start gap-3">
          {destructive && (
            <div className="w-9 h-9 rounded-full bg-red-100 dark:bg-red-950/40 text-red-600 flex items-center justify-center shrink-0">
              <Trash2 className="w-4 h-4" />
            </div>
          )}
          <div>
            <h2 className="text-base font-semibold text-[#172B3A] dark:text-[#E9EDEF]">
              {title}
            </h2>
            <p className="mt-1 text-xs text-[#667085] dark:text-[#8696A0] leading-relaxed">
              {description}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onPrimary}
            className={`w-full py-2.5 rounded-xl text-xs font-semibold ${
              destructive
                ? 'bg-red-600 text-white hover:bg-red-700'
                : 'bg-[#087F69] text-white hover:opacity-95'
            }`}
          >
            {primaryLabel}
          </button>

          {secondaryLabel && onSecondary && (
            <button
              type="button"
              onClick={onSecondary}
              className="w-full py-2.5 rounded-xl text-xs font-semibold bg-[#F3F5F6] dark:bg-[#202C33] text-[#172B3A] dark:text-[#E9EDEF] hover:bg-[#E2E8F0]"
            >
              {secondaryLabel}
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2 rounded-xl text-xs font-medium text-[#667085] dark:text-[#AEBAC1] hover:bg-[#F3F5F6] dark:hover:bg-[#202C33]"
          >
            Annuler
          </button>
        </div>
      </div>
    </div>
  );
}
