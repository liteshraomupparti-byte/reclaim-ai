import * as React from 'react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/components/ui/Toast';

export type AuthMode = 'login' | 'register' | 'forgot';

export interface ModernSignInProps {
  initialMode?: AuthMode;
  onSuccess?: () => void;
}

const COMMUNITY_AVATARS = [
  {
    src: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=96&h=96&fit=crop&crop=faces',
    alt: 'Campus member',
    initials: 'AN',
  },
  {
    src: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=96&h=96&fit=crop&crop=faces',
    alt: 'Campus member',
    initials: 'RK',
  },
  {
    src: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=96&h=96&fit=crop&crop=faces',
    alt: 'Campus member',
    initials: 'SM',
  },
  {
    src: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=96&h=96&fit=crop&crop=faces',
    alt: 'Campus member',
    initials: 'VD',
  },
];

function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function SignIn1({ initialMode = 'login', onSuccess }: ModernSignInProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const { user, login, register, loginWithGoogle, sendPasswordReset } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  React.useEffect(() => {
    if (user) {
      if (onSuccess) onSuccess();
      else navigate('/dashboard', { replace: true });
    }
  }, [user, navigate, onSuccess]);

  const switchMode = (next: AuthMode) => {
    setError('');
    setResetSent(false);
    setMode(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanEmail = email.trim();
    if (!cleanEmail || !validateEmail(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (mode === 'register' && name.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }

    if (mode !== 'forgot') {
      if (!password) {
        setError('Please enter your password.');
        return;
      }
      if (mode === 'register' && password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(cleanEmail, password);
        toast({
          title: 'Welcome back to RECLAIM AI',
          description: 'Your recovery workspace is ready.',
          tone: 'success',
        });
        if (onSuccess) onSuccess();
        else navigate('/dashboard');
      } else if (mode === 'register') {
        await register(name.trim(), cleanEmail, password);
        toast({
          title: 'Account created',
          description: 'Welcome to RECLAIM AI. Start reporting or discovering items.',
          tone: 'success',
        });
        if (onSuccess) onSuccess();
        else navigate('/dashboard');
      } else {
        await sendPasswordReset(cleanEmail);
        setResetSent(true);
        toast({
          title: 'Reset email sent',
          description: 'Check your inbox for a password reset link.',
          tone: 'info',
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setGoogleSubmitting(true);
    try {
      const signedIn = await loginWithGoogle();
      if (signedIn) {
        toast({
          title: 'Signed in with Google',
          description: `Welcome, ${signedIn.name}. Your workspace is ready.`,
          tone: 'success',
        });
        if (onSuccess) onSuccess();
        else navigate('/dashboard');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed. Please try again.');
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const passwordStrength =
    password.length === 0 ? 0 : password.length < 6 ? 1 : password.length < 10 ? 2 : 3;

  return (
    <div className="min-h-screen w-full flex flex-col justify-between bg-[#09090B] text-[#FAFAFA] relative overflow-hidden px-4 sm:px-8 py-6">
      {/* Subtle architectural ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[780px] h-[460px] rounded-full blur-[140px] opacity-25"
        style={{
          background:
            'radial-gradient(circle, rgba(139,92,246,0.55) 0%, rgba(139,92,246,0.12) 55%, transparent 75%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-subtle-grid opacity-45"
      />

      {/* Minimal Top Bar */}
      <header className="relative z-10 max-w-6xl w-full mx-auto flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="hover:opacity-90 transition-opacity"
        >
          <Logo />
        </button>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[13px] font-medium text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.06] transition-all"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to home
        </button>
      </header>

      {/* Centered Glassmorphic Auth Card */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center my-8">
        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-[430px] rounded-3xl bg-gradient-to-b from-white/[0.08] via-[#131318]/95 to-[#0E0E12]/98 backdrop-blur-xl border border-white/[0.1] shadow-[0_32px_100px_-16px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.14)] p-7 sm:p-9 flex flex-col items-center"
        >
          {/* Glowing Brand Emblem */}
          <div className="flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-b from-white/[0.14] to-white/[0.04] border border-white/[0.12] mb-5 shadow-[0_8px_30px_rgba(139,92,246,0.28),inset_0_1px_0_rgba(255,255,255,0.2)]">
            <Logo showWordmark={false} size="lg" />
          </div>

          {/* Mode Heading */}
          <AnimatePresence mode="wait">
            <motion.div
              key={mode}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              className="text-center mb-6"
            >
              <h1 className="font-display text-[26px] sm:text-[28px] font-semibold text-[#FAFAFA] leading-tight">
                {mode === 'login' && 'Welcome back'}
                {mode === 'register' && 'Join RECLAIM AI'}
                {mode === 'forgot' && 'Reset password'}
              </h1>
              <p className="text-[13.5px] text-[#A1A1AA] mt-1.5 leading-relaxed">
                {mode === 'login' && 'Sign in to track your reports, matches, and handovers.'}
                {mode === 'register' && 'Create your account to protect and recover belongings.'}
                {mode === 'forgot' && 'Enter your email and we will send recovery instructions.'}
              </p>
            </motion.div>
          </AnimatePresence>

          {/* Segmented Mode Switcher (Sign In / Sign Up) */}
          {mode !== 'forgot' && (
            <div className="w-full grid grid-cols-2 p-1 rounded-full bg-white/[0.05] border border-white/[0.08] mb-6">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`py-2 rounded-full text-[13px] font-medium transition-all duration-200 ${
                  mode === 'login'
                    ? 'bg-[#FAFAFA] text-[#09090B] shadow-sm'
                    : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`py-2 rounded-full text-[13px] font-medium transition-all duration-200 ${
                  mode === 'register'
                    ? 'bg-[#FAFAFA] text-[#09090B] shadow-sm'
                    : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                }`}
              >
                Create account
              </button>
            </div>
          )}

          {/* Reset Confirmation State */}
          {resetSent && mode === 'forgot' ? (
            <div className="w-full rounded-2xl bg-emerald-500/10 border border-emerald-500/25 p-5 text-center space-y-4">
              <CheckCircle2 className="w-9 h-9 text-emerald-400 mx-auto" />
              <p className="text-[13.5px] text-emerald-100 leading-relaxed">
                If an account matches <strong className="text-white">{email}</strong>, password reset instructions have been sent.
              </p>
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="w-full py-3 rounded-full bg-white/[0.1] hover:bg-white/[0.16] text-white text-[13.5px] font-medium transition-all hover:-translate-y-[1px]"
              >
                Return to sign in
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="w-full flex flex-col gap-3.5">
              {mode === 'register' && (
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-[#71717A] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    required
                    type="text"
                    autoComplete="name"
                    placeholder="Full name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full pl-11 pr-4 py-3 rounded-xl bg-white/[0.06] border border-white/[0.09] text-[#FAFAFA] placeholder:text-[#71717A] text-[14px] focus:outline-none focus:bg-white/[0.09] focus:border-violet-400/60 focus:ring-2 focus:ring-violet-500/20 transition-all"
                  />
                </div>
              )}

              <div className="relative">
                <Mail className="w-4 h-4 text-[#71717A] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  required
                  type="email"
                  autoComplete="email"
                  placeholder="Email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-11 pr-4 py-3 rounded-xl bg-white/[0.06] border border-white/[0.09] text-[#FAFAFA] placeholder:text-[#71717A] text-[14px] focus:outline-none focus:bg-white/[0.09] focus:border-violet-400/60 focus:ring-2 focus:ring-violet-500/20 transition-all"
                />
              </div>

              {mode !== 'forgot' && (
                <div className="space-y-1.5">
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#71717A] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      required
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      placeholder={mode === 'register' ? 'Password (min 8 characters)' : 'Password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-11 pr-11 py-3 rounded-xl bg-white/[0.06] border border-white/[0.09] text-[#FAFAFA] placeholder:text-[#71717A] text-[14px] focus:outline-none focus:bg-white/[0.09] focus:border-violet-400/60 focus:ring-2 focus:ring-violet-500/20 transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-[#FAFAFA] transition-colors p-0.5"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {mode === 'login' && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        className="text-[12px] text-[#A1A1AA] hover:text-violet-300 transition-colors"
                      >
                        Forgot password?
                      </button>
                    </div>
                  )}

                  {mode === 'register' && password.length > 0 && (
                    <div className="flex items-center gap-1.5 pt-1">
                      {[1, 2, 3].map((lvl) => (
                        <div
                          key={lvl}
                          className={`h-1 flex-1 rounded-full transition-colors ${
                            passwordStrength >= lvl
                              ? lvl === 1
                                ? 'bg-red-400'
                                : lvl === 2
                                  ? 'bg-amber-400'
                                  : 'bg-emerald-400'
                              : 'bg-white/10'
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {error && (
                <div className="px-3.5 py-2.5 rounded-xl bg-red-500/12 border border-red-500/30 text-[13px] text-red-300 text-left">
                  {error}
                </div>
              )}

              <div className="pt-2 space-y-2.5">
                <button
                  type="submit"
                  disabled={submitting}
                  className="group w-full flex items-center justify-center gap-2 bg-[#FAFAFA] text-[#09090B] font-semibold px-5 py-3 rounded-full shadow-[inset_0_1px_0_rgba(255,255,255,0.7),0_8px_24px_-6px_rgba(255,255,255,0.28)] hover:bg-white hover:-translate-y-[1.5px] hover:shadow-[0_14px_32px_-8px_rgba(255,255,255,0.38)] active:scale-[0.985] transition-all duration-200 disabled:opacity-60 text-[14px]"
                >
                  {submitting ? (
                    <span className="w-4 h-4 rounded-full border-2 border-[#09090B] border-t-transparent animate-spin" />
                  ) : (
                    <>
                      <span>
                        {mode === 'login' && 'Sign in'}
                        {mode === 'register' && 'Create free account'}
                        {mode === 'forgot' && 'Send recovery link'}
                      </span>
                      <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </>
                  )}
                </button>

                {mode !== 'forgot' && (
                  <>
                    <div className="relative flex items-center justify-center py-1">
                      <div className="w-full border-t border-white/[0.08]" />
                      <span className="px-3 text-[11.5px] text-[#71717A] bg-transparent shrink-0">or</span>
                      <div className="w-full border-t border-white/[0.08]" />
                    </div>

                    <button
                      type="button"
                      disabled={googleSubmitting || submitting}
                      onClick={handleGoogleSignIn}
                      className="w-full flex items-center justify-center gap-2.5 bg-gradient-to-b from-[#23252A] to-[#1A1B20] border border-white/[0.09] rounded-full px-5 py-3 font-medium text-[#FAFAFA] shadow-md hover:brightness-115 hover:border-white/[0.18] hover:-translate-y-[1.5px] active:scale-[0.985] disabled:opacity-60 transition-all duration-200 text-[13.5px]"
                    >
                      {googleSubmitting ? (
                        <span className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                      ) : (
                        <svg className="w-4.5 h-4.5" viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="#EA4335"
                            d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
                          />
                          <path
                            fill="#34A853"
                            d="M3.5 7.3l3.2 2.3C7.6 7.5 9.6 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 8.3 2.4 5.1 4.5 3.5 7.3z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M12 21.6c2.5 0 4.6-.8 6.2-2.3l-2.9-2.4c-.8.6-1.9 1-3.3 1-2.5 0-4.6-1.7-5.4-4l-3.3 2.5C5 19.4 8.2 21.6 12 21.6z"
                          />
                          <path
                            fill="#4285F4"
                            d="M21.2 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.4c-.3 1.4-1.1 2.5-2.1 3.2l2.9 2.4c1.7-1.6 3-4.1 3-7.9z"
                          />
                        </svg>
                      )}
                      <span>{googleSubmitting ? 'Connecting to Google...' : 'Continue with Google'}</span>
                    </button>
                  </>
                )}

                {mode === 'forgot' && (
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="w-full py-2.5 rounded-full text-[13px] text-[#A1A1AA] hover:text-white transition-colors"
                  >
                    Back to sign in
                  </button>
                )}
              </div>
            </form>
          )}
        </motion.div>

        {/* Community Trust & Avatar Strip */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.14 }}
          className="mt-9 flex flex-col items-center text-center"
        >
          <p className="text-[#A1A1AA] text-[13.5px] mb-3">
            Trusted by <span className="font-medium text-[#FAFAFA]">students &amp; campus communities</span> recovering lost belongings faster.
          </p>
          <div className="flex items-center -space-x-2">
            {COMMUNITY_AVATARS.map((av, idx) => (
              <img
                key={idx}
                src={av.src}
                alt={av.alt}
                loading="lazy"
                className="w-8 h-8 rounded-full border-2 border-[#09090B] object-cover bg-[#18181F]"
              />
            ))}
            <div className="w-8 h-8 rounded-full border-2 border-[#09090B] bg-violet-500/20 text-violet-200 text-[10.5px] font-mono font-semibold flex items-center justify-center">
              AI
            </div>
          </div>
        </motion.div>
      </main>

      {/* Privacy Footer */}
      <footer className="relative z-10 flex items-center justify-center gap-2 text-[12px] text-[#71717A]">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
        <span>Private verification vault protects identifying details until ownership is confirmed.</span>
      </footer>
    </div>
  );
}

export default SignIn1;
