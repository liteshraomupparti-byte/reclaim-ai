import { useId } from 'react';
import { cn } from '@/lib/utils';

interface AgentAvatarProps {
  size?: 'sm' | 'md' | 'lg';
  speaking?: boolean;
  className?: string;
}

/**
 * Bespoke luxury emblem for RECLAIM AI Agent — obsidian neural lens with
 * luminous orbital halo and faceted intelligence core.
 */
export function AgentAvatar({ size = 'lg', speaking = false, className }: AgentAvatarProps) {
  const uid = useId().replace(/:/g, '');

  const dims = {
    sm: 'w-8 h-8 rounded-xl',
    md: 'w-14 h-14 rounded-2xl',
    lg: 'w-24 h-24 rounded-[30px]',
  };

  return (
    <div
      className={cn(
        'relative inline-flex items-center justify-center select-none shrink-0',
        dims[size],
        className
      )}
    >
      {/* Ambient outer aura */}
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute -inset-2 rounded-full blur-xl transition-opacity duration-500',
          speaking ? 'opacity-80 animate-pulse' : 'opacity-45'
        )}
        style={{
          background:
            'radial-gradient(circle, rgba(139,92,246,0.55) 0%, rgba(56,189,248,0.22) 48%, transparent 72%)',
        }}
      />

      {/* Sculpted dark glass housing */}
      <div
        className={cn(
          'relative w-full h-full overflow-hidden border border-white/[0.15] flex items-center justify-center',
          dims[size],
          size === 'lg' ? 'animate-orb' : ''
        )}
        style={{
          background:
            'radial-gradient(circle at 50% 16%, rgba(167,139,250,0.42) 0%, rgba(30,27,46,0.92) 38%, #0B0B10 100%)',
          boxShadow:
            'inset 0 1px 1.5px rgba(255,255,255,0.28), inset 0 -12px 24px rgba(0,0,0,0.9), 0 16px 42px -12px rgba(124,58,237,0.45)',
        }}
      >
        {/* Top glass specular reflection */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[6%] left-[18%] right-[18%] h-[22%] rounded-full bg-gradient-to-b from-white/25 to-transparent blur-[1px]"
        />

        {/* Precision Neural Intelligence Prism SVG */}
        <svg viewBox="0 0 64 64" className="relative z-10 w-[72%] h-[72%]" fill="none">
          <defs>
            <linearGradient id={`ag-ring-a-${uid}`} x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="50%" stopColor="#A78BFA" />
              <stop offset="100%" stopColor="#F0ABFC" />
            </linearGradient>
            <linearGradient id={`ag-ring-b-${uid}`} x1="56" y1="10" x2="10" y2="54" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.85" />
              <stop offset="55%" stopColor="#8B5CF6" stopOpacity="0.6" />
              <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.15" />
            </linearGradient>
            <radialGradient id={`ag-core-${uid}`} cx="50%" cy="40%" r="60%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="55%" stopColor="#E9D5FF" />
              <stop offset="100%" stopColor="#8B5CF6" />
            </radialGradient>
          </defs>

          {/* Outer precision calibration ring */}
          <circle
            cx="32"
            cy="32"
            r="24.5"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="1"
            strokeDasharray="3 4"
          />

          {/* Dual tilted orbital intelligence arcs */}
          <ellipse
            cx="32"
            cy="32"
            rx="22"
            ry="10.5"
            transform="rotate(-32 32 32)"
            stroke={`url(#ag-ring-a-${uid})`}
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <ellipse
            cx="32"
            cy="32"
            rx="22"
            ry="10.5"
            transform="rotate(32 32 32)"
            stroke={`url(#ag-ring-b-${uid})`}
            strokeWidth="1.6"
            strokeLinecap="round"
          />

          {/* Orbiting neural sensor nodes */}
          <circle cx="50.2" cy="21" r="2.2" fill="#38BDF8" />
          <circle cx="13.8" cy="43" r="2.2" fill="#F0ABFC" />

          {/* Central luminous 4-point AI prism star */}
          <path
            d="M32 17.5L35.4 28.6L46.5 32L35.4 35.4L32 46.5L28.6 35.4L17.5 32L28.6 28.6L32 17.5Z"
            fill={`url(#ag-core-${uid})`}
          />
          <circle cx="32" cy="32" r="2.6" fill="#FFFFFF" />
        </svg>
      </div>
    </div>
  );
}
