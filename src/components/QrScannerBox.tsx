import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Camera, Link2, QrCode, Upload, X } from 'lucide-react';
import { parseDeviceLinkQrPayload, parseUserQrPayload } from '../utils/chatLogic';

interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<Array<{ rawValue?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

interface QrScannerBoxProps {
  onResolved: (parsed: { usernameOrId: string; qrToken?: string }, rawValue: string) => void;
  acceptDeviceLinks?: boolean;
  onDeviceLinkDetected?: (parsed: { linkId: string; secret: string }, rawValue: string) => void;
  onCancel?: () => void;
  submitLabel?: string;
  placeholder?: string;
  compact?: boolean;
}

export function QrScannerBox({
  onResolved,
  acceptDeviceLinks = false,
  onDeviceLinkDetected,
  onCancel,
  submitLabel = 'Valider',
  placeholder = 'Coller un lien https://.../?invite=@nom ou @username',
  compact = false,
}: QrScannerBoxProps) {
  const [rawInput, setRawInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStatus, setCameraStatus] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = () => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const handleParsedValue = (value: string) => {
    if (acceptDeviceLinks && onDeviceLinkDetected) {
      const deviceLink = parseDeviceLinkQrPayload(value);
      if (deviceLink) {
        setErrorMsg(null);
        stopCamera();
        onDeviceLinkDetected(deviceLink, value);
        return true;
      }
    }
    const parsed = parseUserQrPayload(value);
    if (!parsed) {
      setErrorMsg(
        acceptDeviceLinks
          ? 'Code QR appareil non reconnu. Collez le code masolo://link/... affiché sur l’autre écran.'
          : 'Lien ou code QR non reconnu. Collez un lien d’invitation (?invite=...), masolo://contact/... ou un @nom_utilisateur.'
      );
      return false;
    }
    setErrorMsg(null);
    stopCamera();
    onResolved(parsed, value);
    return true;
  };

  const handleStartCamera = async () => {
    setErrorMsg(null);
    setCameraStatus(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg(
        'Caméra indisponible sur ce navigateur. Importez une image QR ou collez le lien ci-dessous.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);

      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      }, 40);

      if (typeof window.BarcodeDetector === 'function') {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        setCameraStatus('Placez le QR code MasoloApp face à la caméra…');
        scanTimerRef.current = window.setInterval(() => {
          const videoEl = videoRef.current;
          if (!videoEl || videoEl.readyState < 2) return;
          void detector
            .detect(videoEl)
            .then((codes) => {
              const hit = codes.find((c) => c.rawValue && c.rawValue.trim());
              if (hit?.rawValue) {
                setRawInput(hit.rawValue);
                handleParsedValue(hit.rawValue);
              }
            })
            .catch(() => {});
        }, 450);
      } else {
        setCameraStatus(
          'Caméra ouverte. La détection automatique QR n’est pas prise en charge par ce navigateur : utilisez l’appareil photo natif ou collez le lien.'
        );
      }
    } catch {
      setErrorMsg(
        'Accès caméra refusé ou indisponible. Vous pouvez importer une image QR ou coller le lien d’invitation.'
      );
    }
  };

  const handleImageFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);

    if (typeof window.BarcodeDetector !== 'function') {
      setErrorMsg(
        'Lecture d’image QR non supportée sur ce navigateur. Collez directement le lien d’invitation ci-dessous.'
      );
      return;
    }

    try {
      const bitmap = await createImageBitmap(file);
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      const codes = await detector.detect(bitmap);
      bitmap.close?.();
      const hit = codes.find((c) => c.rawValue && c.rawValue.trim());
      if (!hit?.rawValue) {
        setErrorMsg('Aucun code QR MasoloApp détecté dans cette image.');
        return;
      }
      setRawInput(hit.rawValue);
      handleParsedValue(hit.rawValue);
    } catch {
      setErrorMsg('Impossible de lire le code QR depuis cette image.');
    }
  };

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-3'}>
      <div className="flex flex-wrap items-center gap-2">
        {!cameraActive ? (
          <button
            type="button"
            onClick={() => void handleStartCamera()}
            className="px-3 h-9 rounded-lg bg-[#DDF7E5] dark:bg-[#00A884]/20 text-[#087F69] dark:text-[#00A884] text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Scanner avec la caméra</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={stopCamera}
            className="px-3 h-9 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <X className="w-3.5 h-3.5" />
            <span>Arrêter la caméra</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="px-3 h-9 rounded-lg bg-white dark:bg-[#111B21] border border-[#E2E8F0] dark:border-[#2A3942] text-xs font-medium text-[#172B3A] dark:text-[#E9EDEF] inline-flex items-center gap-1.5 hover:bg-[#F3F5F6] dark:hover:bg-[#202C33]"
        >
          <Upload className="w-3.5 h-3.5 text-[#087F69] dark:text-[#00A884]" />
          <span>Importer image QR</span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handleImageFile(e)}
          className="hidden"
        />

        {onCancel && (
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onCancel();
            }}
            className="ml-auto text-xs font-medium text-[#667085] dark:text-[#8696A0] hover:underline"
          >
            Fermer
          </button>
        )}
      </div>

      {cameraActive && (
        <div className="rounded-xl overflow-hidden bg-black border border-[#E2E8F0] dark:border-[#2A3942] space-y-1.5">
          <video
            ref={videoRef}
            muted
            playsInline
            className="w-full max-h-48 object-cover"
          />
          {cameraStatus && (
            <p className="px-3 pb-2 text-[11px] text-white/85 flex items-center gap-1.5">
              <QrCode className="w-3.5 h-3.5 shrink-0 text-[#00A884]" />
              <span>{cameraStatus}</span>
            </p>
          )}
        </div>
      )}

      <div className="flex gap-2">
        <div className="relative flex-1 min-w-0">
          <Link2 className="w-3.5 h-3.5 text-[#8696A0] absolute left-3 top-3 pointer-events-none" />
          <input
            type="text"
            value={rawInput}
            onChange={(e) => {
              setRawInput(e.target.value);
              setErrorMsg(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleParsedValue(rawInput);
              }
            }}
            placeholder={placeholder}
            aria-label="Lien d’invitation ou code QR MasoloApp"
            className="w-full h-9 pl-8 pr-3 rounded-lg bg-white dark:bg-[#111B21] text-xs text-[#172B3A] dark:text-[#E9EDEF] border border-[#E2E8F0] dark:border-[#2A3942] focus:outline-none focus:ring-2 focus:ring-[#087F69]"
          />
        </div>
        <button
          type="button"
          onClick={() => handleParsedValue(rawInput)}
          className="px-3 h-9 rounded-lg bg-[#087F69] dark:bg-[#00A884] text-white dark:text-[#111B21] text-xs font-semibold shrink-0 hover:opacity-95"
        >
          {submitLabel}
        </button>
      </div>

      {errorMsg && (
        <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
          {errorMsg}
        </p>
      )}
    </div>
  );
}
