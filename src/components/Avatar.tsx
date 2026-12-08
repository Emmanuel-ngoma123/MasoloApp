import { useState } from 'react';
import { Users } from 'lucide-react';

interface AvatarProps {
  name: string;
  initials: string;
  avatarUrl?: string;
  accentColor?: string;
  isGroup?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-20 h-20 text-2xl',
};

export function Avatar({
  name,
  initials,
  avatarUrl,
  accentColor = '#008069',
  isGroup = false,
  size = 'md',
  className = '',
}: AvatarProps) {
  const [imgError, setImgError] = useState(false);

  const showImage = Boolean(avatarUrl) && !imgError;

  return (
    <div
      className={`relative shrink-0 rounded-full overflow-hidden flex items-center justify-center font-display font-semibold select-none ${SIZE_CLASSES[size]} ${className}`}
      style={
        showImage
          ? undefined
          : {
              backgroundColor: accentColor,
              color: '#FFFFFF',
            }
      }
    >
      {showImage ? (
        <img
          src={avatarUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      ) : isGroup ? (
        <Users className={size === 'xl' ? 'w-8 h-8' : size === 'sm' ? 'w-4 h-4' : 'w-5 h-5'} />
      ) : (
        <span>{initials}</span>
      )}
    </div>
  );
}
