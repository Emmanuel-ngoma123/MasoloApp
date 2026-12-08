import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, Laptop, Smartphone, WifiOff } from 'lucide-react';
import { usePWAInstall } from '../utils/usePWAInstall';
import { useOnlineStatus } from '../utils/useOnlineStatus';

const SHARED_APP_ORIGIN = 'https://ais-pre-y5hpsktlblkh4ufzmqnd5x-281371536498.europe-west1.run.app';

export function getMasoloTestingUrls() {
  const origin =
    typeof window !== 'undefined' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
      ? window.location.origin
      : SHARED_APP_ORIGIN;
  return {
    webUrl: origin,
    mobileUrl: `${origin}/?mode=mobile`,
    localOrigin: typeof window !== 'undefined' ? window.location.origin : SHARED_APP_ORIGIN,
  };
}

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'card' }> = ({
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'card'
            ? 'w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#087F69] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#066855] transition cursor-pointer'
            : 'inline-flex items-center gap-1.5 rounded-lg bg-[#087F69] px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-[#066855] transition cursor-pointer'
        }
      >
        <Download className="w-4 h-4" />
        Installer l&apos;app (PWA)
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={
          variant === 'card'
            ? 'w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#087F69]/35 bg-[#E7F4F1] px-4 py-2.5 text-sm font-semibold text-[#066855] hover:bg-[#D5ECE6] transition cursor-pointer'
            : 'inline-flex items-center gap-1.5 rounded-lg border border-[#DCE3E8] bg-white px-3 py-1.5 text-xs font-medium text-[#172B3A] hover:bg-[#F5F7F8] transition cursor-pointer'
        }
      >
        <Download className="w-3.5 h-3.5 text-[#087F69]" />
        {isIOS ? 'Installer sur iOS' : 'Installer sur mobile'}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl border border-[#DCE3E8]">
            <h3 id="pwa-install-guide-title" className="text-base font-bold text-[#172B3A]">
              {isIOS ? 'Installer MasoloApp sur iPhone / iPad' : 'Installer MasoloApp (Android & PC)'}
            </h3>
            {isIOS ? (
              <ol className="mt-3 space-y-2 text-sm text-[#54656F] list-decimal list-inside">
                <li>
                  Appuyez sur le bouton <strong>Partager</strong> dans la barre Safari.
                </li>
                <li>
                  Faites défiler vers le bas puis touchez <strong>Sur l&apos;écran d&apos;accueil</strong>.
                </li>
                <li>Confirmez en appuyant sur <strong>Ajouter</strong>.</li>
              </ol>
            ) : (
              <ol className="mt-3 space-y-2 text-sm text-[#54656F] list-decimal list-inside">
                <li>Ouvrez MasoloApp dans Chrome, Edge ou Safari.</li>
                <li>
                  Appuyez sur le menu du navigateur puis sur{' '}
                  <strong>Installer l&apos;application</strong> ou{' '}
                  <strong>Ajouter à l&apos;écran d&apos;accueil</strong>.
                </li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-xl bg-[#087F69] py-2.5 text-sm font-semibold text-white hover:bg-[#066855] transition cursor-pointer"
            >
              Compris
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5" />
      Mode hors ligne — Données locales affichées
    </div>
  );
};

export const WebMobileLinksCard: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { webUrl, mobileUrl } = getMasoloTestingUrls();
  const [copiedKey, setCopiedKey] = useState<'web' | 'mobile' | null>(null);

  const copyLink = async (kind: 'web' | 'mobile', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(kind);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div
      className={`rounded-2xl border border-[#DCE3E8] bg-[#F8FAFB] ${
        compact ? 'p-3.5 space-y-2.5' : 'p-4 space-y-3'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-wider text-[#087F69]">
          Liens de test directs (Web &amp; Mobile)
        </p>
        <PWAInstallButton />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 rounded-xl bg-white border border-[#E6ECEF] px-3 py-2">
          <div className="min-w-0 flex items-center gap-2">
            <Laptop className="w-4 h-4 shrink-0 text-[#087F69]" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[#172B3A]">Lien Web / Desktop</p>
              <p className="text-[11px] text-[#667781] truncate">{webUrl}</p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => copyLink('web', webUrl)}
              aria-label="Copier le lien Web"
              className="rounded-lg border border-[#DCE3E8] px-2 py-1 text-[11px] font-medium text-[#172B3A] hover:bg-[#F5F7F8] inline-flex items-center gap-1 cursor-pointer"
            >
              {copiedKey === 'web' ? (
                <Check className="w-3 h-3 text-[#087F69]" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              {copiedKey === 'web' ? 'Copié' : 'Copier'}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-xl bg-white border border-[#E6ECEF] px-3 py-2">
          <div className="min-w-0 flex items-center gap-2">
            <Smartphone className="w-4 h-4 shrink-0 text-[#0284C7]" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[#172B3A]">
                Lien Mobile PWA (?mode=mobile)
              </p>
              <p className="text-[11px] text-[#667781] truncate">{mobileUrl}</p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <a
              href="/?mode=mobile"
              className="rounded-lg border border-[#DCE3E8] p-1.5 text-[#0284C7] hover:bg-[#F0F9FF]"
              title="Ouvrir la vue Mobile"
              aria-label="Ouvrir la vue Mobile"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={() => copyLink('mobile', mobileUrl)}
              aria-label="Copier le lien Mobile"
              className="rounded-lg border border-[#DCE3E8] px-2 py-1 text-[11px] font-medium text-[#172B3A] hover:bg-[#F5F7F8] inline-flex items-center gap-1 cursor-pointer"
            >
              {copiedKey === 'mobile' ? (
                <Check className="w-3 h-3 text-[#087F69]" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              {copiedKey === 'mobile' ? 'Copié' : 'Copier'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
