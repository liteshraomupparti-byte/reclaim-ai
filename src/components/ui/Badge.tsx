import React from 'react';
import { cn } from '@/lib/utils';

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: 'neutral' | 'violet' | 'green' | 'amber' | 'red';
  dot?: boolean;
}

export function Badge({ className, tone = 'neutral', dot, children, ...props }: BadgeProps) {
  const tones = {
    neutral: 'bg-white/[0.05] text-[#D4D4D8] border-white/[0.08]',
    violet: 'bg-violet-500/12 text-violet-300 border-violet-500/25',
    green: 'bg-emerald-500/12 text-emerald-300 border-emerald-500/25',
    amber: 'bg-amber-500/12 text-amber-300 border-amber-500/25',
    red: 'bg-red-500/12 text-red-300 border-red-500/25',
  };

  const dotColors = {
    neutral: 'bg-zinc-400',
    violet: 'bg-violet-400',
    green: 'bg-emerald-400',
    amber: 'bg-amber-400',
    red: 'bg-red-400',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12px] font-medium border',
        tones[tone],
        className
      )}
      {...props}
    >
      {dot && <span className={cn('w-1.5 h-1.5 rounded-full', dotColors[tone])} />}
      {children}
    </span>
  );
}

export function statusTone(status: string): 'neutral' | 'violet' | 'green' | 'amber' | 'red' {
  switch (status) {
    case 'recovered':
    case 'verified':
    case 'ownership_verified':
      return 'green';
    case 'match_found':
    case 'pending':
    case 'handover_scheduled':
      return 'violet';
    case 'verification_pending':
    case 'escalated':
    case 'reviewing':
      return 'amber';
    case 'disputed':
    case 'rejected':
      return 'red';
    default:
      return 'neutral';
  }
}
