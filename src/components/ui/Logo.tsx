import { useId } from 'react';
import { cn } from '@/lib/utils';

interface LogoProps {
  className?: string;
  showWordmark?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function Logo({ className, showWordmark = true, size = 'md' }: LogoProps) {
  const uid = useId().replace(/:/g, '');
  const iconSizes = {
    sm: 'w-7 h-7 rounded-[8px]',
    md: 'w-8 h-8 rounded-[10px]',
    lg: 'w-10 h-10 rounded-[12px]',
  };
  const textSizes = {
    sm: 'text-[14px]',
    md: 'text-[15.5px]',
    lg: 'text-[19px]',
  };

  return (
    <div className={cn('group/logo inline-flex items-center gap-2.5 select-none', className)}>
      <div
        className={cn(
          'relative flex items-center justify-center overflow-hidden border border-white/[0.14] ' +
            'bg-gradient-to-br from-[#20202A] via-[#121217] to-[#09090C] ' +
            'shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_4px_16px_-4px_rgba(139,92,246,0.38)] ' +
            'transition-all duration-300 group-hover/logo:border-violet-400/45 group-hover/logo:shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_24px_-4px_rgba(139,92,246,0.58)]',
          iconSizes[size]
        )}
      >
        {/* Subtle internal top ambient glow */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 w-6 h-4 rounded-full bg-violet-400/35 blur-[6px]"
        />

        <svg viewBox="0 0 32 32" className="relative z-10 w-[72%] h-[72%]" fill="none">
          <defs>
            <linearGradient id={`rec-silver-${uid}`} x1="4" y1="4" x2="26" y2="26" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#CBD5E1" />
            </linearGradient>
            <linearGradient id={`rec-violet-${uid}`} x1="8" y1="26" x2="28" y2="6" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#6366F1" />
              <stop offset="52%" stopColor="#A78BFA" />
              <stop offset="100%" stopColor="#F0ABFC" />
            </linearGradient>
            <linearGradient id={`rec-core-${uid}`} x1="12" y1="10" x2="20" y2="22" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#DDD6FE" />
            </linearGradient>
          </defs>

          {/* Upper homing orbit arc (platinum) */}
          <path
            d="M6.5 16C6.5 10.7533 10.7533 6.5 16 6.5C19.62 6.5 22.77 8.53 24.36 11.52"
            stroke={`url(#rec-silver-${uid})`}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          {/* Homing arrowhead tip on top-right */}
          <path
            d="M21.4 11.45H24.65V8.2"
            stroke={`url(#rec-silver-${uid})`}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Lower return orbit arc (luminous violet-fuchsia) */}
          <path
            d="M25.5 16C25.5 21.2467 21.2467 25.5 16 25.5C12.38 25.5 9.23 23.47 7.64 20.48"
            stroke={`url(#rec-violet-${uid})`}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          {/* Return arrowhead tip on bottom-left */}
          <path
            d="M10.6 20.55H7.35V23.8"
            stroke={`url(#rec-violet-${uid})`}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Precision 4-point compass beacon core */}
          <path
            d="M16 11.2L17.35 14.65L20.8 16L17.35 17.35L16 20.8L14.65 17.35L11.2 16L14.65 14.65L16 11.2Z"
            fill={`url(#rec-core-${uid})`}
          />
        </svg>
      </div>

      {showWordmark && (
        <span className={cn('inline-flex items-baseline gap-1.5 font-display tracking-[-0.03em]', textSizes[size])}>
          <span className="font-semibold text-[#FAFAFA]">RECLAIM</span>
          <span className="font-semibold bg-gradient-to-r from-violet-300 via-fuchsia-300 to-indigo-300 bg-clip-text text-transparent">
            AI
          </span>
        </span>
      )}
    </div>
  );
}
