import React from 'react';

interface BrandLogoProps {
  collapsed?: boolean;
  tone?: 'light' | 'dark';
  customLogoUrl?: string;
  companyName?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  collapsed = false,
  tone = 'light',
  customLogoUrl,
  companyName = 'EXPERT DIGITAL',
}) => {
  const textClass = tone === 'light' ? 'text-white' : 'text-[#111827] dark:text-white';
  const subClass = tone === 'light' ? 'text-[#D4AF37]' : 'text-[#B89422] dark:text-[#D4AF37]';

  return (
    <div className="flex items-center gap-3 select-none min-w-0">
      {customLogoUrl ? (
        <img
          src={customLogoUrl}
          alt={companyName}
          referrerPolicy="no-referrer"
          className="h-9 w-9 rounded-lg object-cover shrink-0 border border-[#D4AF37]/40"
        />
      ) : (
        <svg
          width="36"
          height="36"
          viewBox="0 0 36 36"
          fill="none"
          aria-hidden="true"
          className="shrink-0"
        >
          <rect width="36" height="36" rx="8" fill="#111827" stroke="#D4AF37" strokeWidth="1.25" />
          <path d="M18 6.5L28 18L18 29.5L8 18L18 6.5Z" stroke="#D4AF37" strokeWidth="1.5" />
          <path d="M14 14.5H22M14 18H20.5M14 21.5H22" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      )}
      {!collapsed && (
        <div className="flex flex-col leading-none min-w-0">
          <span
            className={`font-display text-[15px] font-bold tracking-[0.06em] whitespace-nowrap truncate ${textClass}`}
          >
            {companyName}
          </span>
          <span className={`mt-1 text-[10px] font-medium tracking-[0.16em] whitespace-nowrap ${subClass}`}>
            SAAS MANAGEMENT
          </span>
        </div>
      )}
    </div>
  );
};
