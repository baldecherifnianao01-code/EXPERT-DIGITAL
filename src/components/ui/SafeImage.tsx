import React, { useState } from 'react';
import { getInitials } from '../../utils/formatters.ts';

interface SafeImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackText?: string;
  fallbackVariant?: 'avatar' | 'banner';
  icon?: React.ReactNode;
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt,
  className = '',
  fallbackText,
  fallbackVariant = 'avatar',
  icon,
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    if (fallbackVariant === 'banner') {
      return (
        <div
          className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#111827] via-[#1F2937] to-[#0F172A] text-[#D4AF37] ${className}`}
          role="img"
          aria-label={alt}
        >
          {icon}
          {fallbackText && (
            <span className="mt-2 text-xs font-medium tracking-wider text-white/75">
              {fallbackText}
            </span>
          )}
        </div>
      );
    }
    return (
      <div
        className={`flex items-center justify-center bg-[#111827] text-[#D4AF37] font-display font-semibold text-xs border border-[#D4AF37]/25 ${className}`}
        role="img"
        aria-label={alt}
      >
        {icon || getInitials(fallbackText || alt)}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
};
