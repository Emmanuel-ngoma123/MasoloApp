import {
  Archive,
  CircleDashed,
  MessageSquareText,
  Moon,
  Phone,
  Radio,
  Settings,
  ShieldAlert,
  Sparkles,
  Star,
  Sun,
  Users,
} from 'lucide-react';
import type { RailSection, ThemeMode, UserProfile } from '../utils/chatLogic';
import { Avatar } from './Avatar';
import { BrandLogo } from './BrandLogo';

interface NavRailProps {
  activeSection: RailSection;
  onSelectSection: (section: RailSection) => void;
  totalUnread: number;
  unviewedStatuses: number;
  missedCallsCount: number;
  archivedCount: number;
  starredCount: number;
  theme: ThemeMode;
  onToggleTheme: () => void;
  userProfile: UserProfile;
}

export function NavRail({
  activeSection,
  onSelectSection,
  totalUnread,
  unviewedStatuses,
  missedCallsCount,
  archivedCount,
  starredCount,
  theme,
  onToggleTheme,
  userProfile,
}: NavRailProps) {
  const navItems: {
    id: RailSection;
    label: string;
    icon: typeof MessageSquareText;
    badge?: number;
    hasAlertDot?: boolean;
  }[] = [
    {
      id: 'chats',
      label: 'Discussions',
      icon: MessageSquareText,
      badge: totalUnread,
    },
    {
      id: 'status',
      label: 'Statuts',
      icon: CircleDashed,
      hasAlertDot: unviewedStatuses > 0,
    },
    {
      id: 'calls',
      label: 'Appels',
      icon: Phone,
      badge: missedCallsCount > 0 ? missedCallsCount : undefined,
    },
    {
      id: 'contacts',
      label: 'Contacts & QR',
      icon: Users,
    },
    {
      id: 'channels',
      label: 'Chaînes & Communautés',
      icon: Radio,
    },
    {
      id: 'starred',
      label: 'Favoris',
      icon: Star,
      badge: starredCount > 0 ? starredCount : undefined,
    },
    {
      id: 'archived',
      label: 'Archives',
      icon: Archive,
      badge: archivedCount > 0 ? archivedCount : undefined,
    },
    {
      id: 'assistant',
      label: 'Assistant IA',
      icon: Sparkles,
    },
  ];

  return (
    <nav
      aria-label="Navigation principale MasoloApp"
      className="hidden md:flex flex-col items-center justify-between w-[68px] shrink-0 py-3 bg-[#F3F5F6] dark:bg-[#202C33] border-r border-[#E2E8F0] dark:border-[#222E35] select-none"
    >
      {/* Top logo + primary navigation */}
      <div className="flex flex-col items-center gap-1.5 w-full px-2">
        <button
          type="button"
          onClick={() => onSelectSection('chats')}
          title="MasoloApp — Les échanges qui nous rapprochent"
          className="mb-2 rounded-xl p-0.5 hover:opacity-90 transition-opacity focus-visible:outline-2 focus-visible:outline-[#087F69]"
        >
          <BrandLogo size={36} />
        </button>

        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              title={item.label}
              className={`relative w-11 h-11 rounded-xl flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#087F69] ${
                isActive
                  ? 'bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884]'
                  : 'text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E5E9EC] dark:hover:bg-[#2A3942]'
              }`}
            >
              <Icon className="w-5 h-5" strokeWidth={isActive ? 2.2 : 1.9} />
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-[10px] font-semibold flex items-center justify-center tabular-nums leading-none">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
              {item.hasAlertDot && !item.badge && (
                <span
                  aria-label="Nouveaux statuts disponibles"
                  className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#087F69] dark:bg-[#00A884] ring-2 ring-[#F3F5F6] dark:ring-[#202C33]"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Bottom utility controls */}
      <div className="flex flex-col items-center gap-1.5 w-full px-2">
        {userProfile.role === 'admin' && (
          <button
            type="button"
            onClick={() => onSelectSection('admin')}
            aria-label="Console Administration"
            aria-current={activeSection === 'admin' ? 'page' : undefined}
            title="Console Administration"
            className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#087F69] ${
              activeSection === 'admin'
                ? 'bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884]'
                : 'text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E5E9EC] dark:hover:bg-[#2A3942]'
            }`}
          >
            <ShieldAlert className="w-5 h-5" strokeWidth={1.9} />
          </button>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Passer au mode clair' : 'Passer au mode sombre'}
          title={theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
          className="w-11 h-11 rounded-xl flex items-center justify-center text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E5E9EC] dark:hover:bg-[#2A3942] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#087F69]"
        >
          {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
        </button>

        <button
          type="button"
          onClick={() => onSelectSection('settings')}
          aria-label="Paramètres"
          aria-current={activeSection === 'settings' ? 'page' : undefined}
          title="Paramètres"
          className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#087F69] ${
            activeSection === 'settings'
              ? 'bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884]'
              : 'text-[#667085] dark:text-[#AEBAC1] hover:bg-[#E5E9EC] dark:hover:bg-[#2A3942]'
          }`}
        >
          <Settings className="w-5 h-5" strokeWidth={1.9} />
        </button>

        <button
          type="button"
          onClick={() => onSelectSection('settings')}
          aria-label={`Profil de ${userProfile.name}`}
          title={userProfile.name}
          className="mt-1 rounded-full p-0.5 ring-2 ring-transparent hover:ring-[#087F69] dark:hover:ring-[#00A884] transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#087F69]"
        >
          <Avatar
            name={userProfile.name}
            initials={userProfile.initials}
            avatarUrl={userProfile.avatarUrl}
            accentColor={userProfile.accentColor}
            size="sm"
          />
        </button>
      </div>
    </nav>
  );
}
