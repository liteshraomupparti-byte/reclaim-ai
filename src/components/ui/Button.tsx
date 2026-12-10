import React from 'react';
import { cn } from '@/lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg' | 'icon';
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', loading, disabled, children, ...props }, ref) => {
    const base =
      'group inline-flex items-center justify-center gap-2 font-medium rounded-xl select-none whitespace-nowrap ' +
      'transition-all duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090B] ' +
      'disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98] active:translate-y-0';

    const variants = {
      primary:
        'bg-[#FAFAFA] text-[#09090B] shadow-[inset_0_1px_0_rgba(255,255,255,0.6),0_1px_2px_rgba(0,0,0,0.4)] ' +
        'hover:bg-white hover:-translate-y-[1.5px] hover:shadow-[0_10px_28px_-6px_rgba(255,255,255,0.28),0_2px_6px_rgba(0,0,0,0.3)]',
      accent:
        'bg-[#8B5CF6] text-white border border-violet-400/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_4px_14px_-4px_rgba(139,92,246,0.45)] ' +
        'hover:bg-[#7C3AED] hover:-translate-y-[1.5px] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_12px_30px_-6px_rgba(139,92,246,0.58)]',
      secondary:
        'bg-[#151519] text-[#FAFAFA] border border-[#27272A] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] ' +
        'hover:bg-[#1C1C22] hover:border-[#3F3F46] hover:-translate-y-[1.5px] hover:shadow-[0_8px_22px_-8px_rgba(0,0,0,0.7)]',
      ghost:
        'bg-transparent text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06] hover:-translate-y-[0.5px]',
      danger:
        'bg-red-500/12 text-red-400 border border-red-500/25 hover:bg-red-500/20 hover:border-red-500/40 hover:-translate-y-[1px]',
    };

    const sizes = {
      sm: 'h-9 px-3.5 text-[13px]',
      md: 'h-10 px-4.5 text-[14px]',
      lg: 'h-12 px-6 text-[15px]',
      icon: 'h-9 w-9 p-0',
    };

    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(base, variants[variant], sizes[size], className)}
        {...props}
      >
        {loading && (
          <span className="w-3.5 h-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" />
        )}
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';
