import React from 'react';

interface BrandLogoProps {
  size?: number;
  className?: string;
  showWordmark?: boolean;
  subtitle?: string;
}

export const OFFICIAL_LOGO_SRC = '/assets/aistudio/MasoloApp2__2__1d77c3b3.png';

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 38,
  className = '',
  showWordmark = false,
  subtitle,
}) => {
  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <div
        style={{ width: size, height: size }}
        className="shrink-0 rounded-xl bg-white p-1 shadow-xs border border-[#E2E8F0]/80 dark:border-white/15 flex items-center justify-center overflow-hidden"
      >
        <img
          src={OFFICIAL_LOGO_SRC}
          alt="Logo MasoloApp"
          width={size}
          height={size}
          className="w-full h-full object-contain block"
        />
      </div>
      {showWordmark && (
        <div className="flex flex-col leading-tight">
          <span className="font-display text-lg font-extrabold tracking-tight text-[#172B3A] dark:text-[#E9EDEF]">
            Masolo<span className="text-[#087F69] dark:text-[#00A884]">App</span>
          </span>
          {subtitle && (
            <span className="text-[11px] font-medium text-[#667085] dark:text-[#8696A0]">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
