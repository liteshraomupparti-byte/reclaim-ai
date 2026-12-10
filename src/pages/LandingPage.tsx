import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Bell,
  ChevronRight,
  Eye,
  MapPin,
  MessageSquare,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { GlowButton } from '@/components/ui/glow-button';
import { AgentAvatar } from '@/components/ui/AgentAvatar';
import { useAuth } from '@/context/AuthContext';

const HERO_CASES = [
  {
    id: 'wallet',
    label: 'Black Leather Wallet',
    score: 94,
    lost: {
      title: 'Black Pebbled Leather Wallet',
      location: "St. Mary's Main Academic Wing",
      time: 'Lost 6h ago',
      meta: 'Bellroy • Silver corner stitch',
      image: '/demo-items/wallet-lost.jpg',
    },
    found: {
      title: 'Black Leather Bifold Wallet',
      location: 'Integrated Campus • 45m away',
      time: 'Found 4h ago',
      meta: 'Pebbled leather • Cards protected',
      image: '/demo-items/wallet-found.jpg',
    },
    signals: [
      { label: 'Visual', value: 92 },
      { label: 'Semantic', value: 95 },
      { label: 'Location', value: 97 },
      { label: 'Timing', value: 96 },
    ],
  },
  {
    id: 'id',
    label: 'Student ID & Lanyard',
    score: 92,
    lost: {
      title: 'Campus Student ID & Lanyard',
      location: 'SMEC Block • Ground Floor',
      time: 'Lost 18h ago',
      meta: 'Matte sleeve • Violet clasp',
      image: '/demo-items/student-id.jpg',
    },
    found: {
      title: 'Student ID on Woven Lanyard',
      location: 'Engineering Wing • Lobby',
      time: 'Found 15h ago',
      meta: 'Details sealed • Private check ready',
      image: '/demo-items/student-id.jpg',
    },
    signals: [
      { label: 'Visual', value: 94 },
      { label: 'Semantic', value: 91 },
      { label: 'Location', value: 98 },
      { label: 'Timing', value: 90 },
    ],
  },
  {
    id: 'laptop',
    label: '14" MacBook Pro',
    score: 91,
    lost: {
      title: '14" Space Gray MacBook Pro',
      location: 'Rehabilitation Center • Seminar 2B',
      time: 'Lost 1d ago',
      meta: 'Geometric mountain lid decal',
      image: '/demo-items/laptop.svg',
    },
    found: {
      title: 'Space Gray Aluminum Laptop',
      location: 'Integrated Campus • Desk Locker',
      time: 'Found 21h ago',
      meta: 'Secured at reception desk',
      image: '/demo-items/laptop.svg',
    },
    signals: [
      { label: 'Visual', value: 90 },
      { label: 'Semantic', value: 92 },
      { label: 'Location', value: 96 },
      { label: 'Timing', value: 89 },
    ],
  },
];

const CAPABILITIES = [
  {
    icon: Eye,
    title: 'Visual item recognition',
    description:
      'Upload a photo and let multimodal vision read shape, material, color tone, and subtle surface marks automatically.',
  },
  {
    icon: Sparkles,
    title: 'Semantic description matching',
    description:
      'Understands human language beyond exact words — connecting "billfold", "bifold", and "leather cardholder" effortlessly.',
  },
  {
    icon: MapPin,
    title: 'Satellite location discovery',
    description:
      'Zoom directly into campus buildings on high-res satellite imagery and pin exact coordinates for pinpoint matching.',
  },
  {
    icon: ShieldCheck,
    title: 'Private ownership verification',
    description:
      'Finder notes stay sealed until the claimant answers tailored ownership prompts — protecting personal belongings.',
  },
  {
    icon: Bell,
    title: 'Voice-enabled AI & instant alerts',
    description:
      'Speak naturally to your AI recovery assistant and receive instant alerts the second a compatible match enters the network.',
  },
];

const LUXURY_EASE = [0.22, 1, 0.36, 1] as const;

function LuxurySpotlightCard({
  children,
  className = '',
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  const [coords, setCoords] = useState({ x: 50, y: 50, active: false });

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setCoords({
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
      active: true,
    });
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 22 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.65, delay, ease: LUXURY_EASE }}
      onMouseMove={handleMove}
      onMouseLeave={() => setCoords((prev) => ({ ...prev, active: false }))}
      className={`group relative overflow-hidden rounded-2xl bg-[#101014] border border-white/[0.08] p-6 sm:p-7 transition-all duration-500 ease-out hover:-translate-y-1.5 hover:border-violet-400/35 hover:shadow-[0_24px_70px_-20px_rgba(139,92,246,0.28)] ${className}`}
    >
      {/* Smooth cursor-following radial sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-500"
        style={{
          opacity: coords.active ? 1 : 0,
          background: `radial-gradient(360px circle at ${coords.x}% ${coords.y}%, rgba(139, 92, 246, 0.14), transparent 65%)`,
        }}
      />
      <div className="relative z-10">{children}</div>
    </motion.div>
  );
}

export default function LandingPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [activeCaseIdx, setActiveCaseIdx] = useState(0);

  const activeCase = HERO_CASES[activeCaseIdx];

  const handleGoToApp = (destination = '/dashboard', authMode: 'login' | 'register' = 'register') => {
    if (user) {
      navigate(destination);
      return;
    }
    navigate(`/auth?mode=${authMode}`);
  };

  return (
    <div className="min-h-screen bg-[#070709] text-[#FAFAFA] relative overflow-x-hidden">
      {/* Ultra-luxury breathing ambient aurora */}
      <motion.div
        aria-hidden="true"
        animate={{ scale: [1, 1.06, 1], opacity: [0.22, 0.3, 0.22] }}
        transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute top-[-220px] left-1/2 -translate-x-1/2 w-[1040px] h-[580px] rounded-full blur-[145px]"
        style={{
          background:
            'radial-gradient(circle, rgba(124,58,237,0.48) 0%, rgba(240,80,255,0.12) 45%, transparent 72%)',
        }}
      />

      {/* Minimal Linear-inspired Floating Glass Navbar */}
      <motion.header
        initial={{ opacity: 0, y: -12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, ease: LUXURY_EASE }}
        className="sticky top-0 z-40 backdrop-blur-xl bg-[#070709]/75 border-b border-white/[0.06]"
      >
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
          <button
            onClick={() => navigate('/')}
            className="transition-transform duration-300 hover:scale-[1.02] active:scale-[0.98]"
          >
            <Logo />
          </button>

          <nav className="hidden md:flex items-center gap-8 text-[14px] text-[#A1A1AA]">
            {[
              { label: 'Intelligence', href: '#intelligence' },
              { label: 'Assistant', href: '#assistant-preview' },
            ].map((item) => (
              <a
                key={item.label}
                href={item.href}
                className="relative py-1 hover:text-[#FAFAFA] transition-colors duration-300 after:absolute after:left-0 after:bottom-0 after:h-[1px] after:w-0 after:bg-gradient-to-r after:from-violet-400 after:to-fuchsia-400 hover:after:w-full after:transition-all after:duration-300"
              >
                {item.label}
              </a>
            ))}
            <button
              onClick={() => handleGoToApp('/map', 'login')}
              className="relative py-1 hover:text-[#FAFAFA] transition-colors duration-300 after:absolute after:left-0 after:bottom-0 after:h-[1px] after:w-0 after:bg-gradient-to-r after:from-violet-400 after:to-fuchsia-400 hover:after:w-full after:transition-all after:duration-300"
            >
              Satellite Map
            </button>
          </nav>

          <div className="flex items-center gap-3">
            {user ? (
              <GlowButton
                trigger="hover"
                duration={4.2}
                colors={['#6366f1', '#f050ff']}
                className="text-[13.5px] !py-2.5 !px-5"
                onClick={() => navigate('/dashboard')}
              >
                <span>Open Workspace</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-1" />
              </GlowButton>
            ) : (
              <>
                <Button variant="ghost" size="sm" onClick={() => navigate('/auth?mode=login')}>
                  Log in
                </Button>
                <GlowButton
                  trigger="hover"
                  duration={4.2}
                  colors={['#3b2cff', '#f050ff']}
                  className="text-[13.5px] !py-2.5 !px-5"
                  onClick={() => navigate('/auth?mode=register')}
                >
                  <span>Sign up</span>
                </GlowButton>
              </>
            )}
          </div>
        </div>
      </motion.header>

      {/* HERO SECTION */}
      <section className="relative pt-16 sm:pt-24 pb-16 sm:pb-24 px-5 sm:px-8">
        <div className="max-w-6xl mx-auto">
          <div className="max-w-3xl">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, ease: LUXURY_EASE }}
              className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.09] text-[13px] text-[#E4E4E7] mb-7 hover:border-violet-400/40 hover:bg-white/[0.06] transition-all duration-300"
            >
              <span className="w-2 h-2 rounded-full bg-violet-400 shadow-[0_0_12px_rgba(167,139,250,0.9)] animate-pulse" />
              <span>Autonomous recovery intelligence</span>
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.08, ease: LUXURY_EASE }}
              className="font-display text-[46px] sm:text-[62px] lg:text-[74px] font-semibold leading-[1.02] tracking-[-0.038em] text-[#FAFAFA]"
            >
              Lost something?
              <br />
              <span className="bg-gradient-to-r from-white via-white/95 to-violet-200/80 bg-clip-text text-transparent">
                Let&apos;s bring it back.
              </span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.16, ease: LUXURY_EASE }}
              className="mt-6 text-[17px] sm:text-[19px] text-[#A1A1AA] max-w-xl leading-[1.65] font-normal"
            >
              AI-powered lost and found. Describe your item, pin the exact spot on satellite view, and let intelligence find its way home.
            </motion.p>

            {/* Luxury GlowButton CTAs */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.24, ease: LUXURY_EASE }}
              className="mt-10 flex flex-wrap items-center gap-4"
            >
              <GlowButton
                trigger="always"
                duration={5.4}
                colors={['#3b2cff', '#f050ff']}
                className="text-[15px] sm:text-[16px]"
                onClick={() => handleGoToApp('/report/lost', 'register')}
              >
                <span>Find My Item</span>
                <ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1" />
              </GlowButton>

              <GlowButton
                trigger="hover"
                duration={4.2}
                colors={['#0a6cff', '#2fe0c4']}
                className="text-[15px] sm:text-[16px]"
                onClick={() => handleGoToApp('/report/found', 'register')}
              >
                <span>Report Found Item</span>
                <ChevronRight className="w-4 h-4 text-[#A1A1AA] transition-all duration-300 group-hover:translate-x-1 group-hover:text-white" />
              </GlowButton>
            </motion.div>
          </div>

          {/* 3D Tilted Luxury Interactive Product & AI Match Showcase */}
          <motion.div
            initial={{ opacity: 0, y: 36 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.85, delay: 0.3, ease: LUXURY_EASE }}
            className="mt-16 sm:mt-20 hero-perspective-stage"
          >
            {/* Interactive scenario switcher */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div className="inline-flex items-center gap-1.5 p-1 rounded-full bg-[#101014] border border-white/[0.08]">
                {HERO_CASES.map((item, idx) => (
                  <button
                    key={item.id}
                    onClick={() => setActiveCaseIdx(idx)}
                    className={`relative px-4 py-1.5 rounded-full text-[13px] font-medium transition-all duration-300 ${
                      activeCaseIdx === idx
                        ? 'text-[#FAFAFA]'
                        : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                    }`}
                  >
                    {activeCaseIdx === idx && (
                      <motion.span
                        layoutId="hero-case-pill"
                        transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                        className="absolute inset-0 rounded-full bg-white/[0.1] border border-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
                      />
                    )}
                    <span className="relative z-10">{item.label}</span>
                  </button>
                ))}
              </div>
              <span className="font-mono text-[12px] text-[#71717A] hidden sm:inline">
                Hover stage to inspect live match signals
              </span>
            </div>

            <div className="hero-tilted-frame rounded-3xl bg-[#0F0F13] border border-white/[0.1] shadow-[0_48px_130px_-24px_rgba(0,0,0,0.95),0_0_0_1px_rgba(255,255,255,0.04)] hover:border-violet-400/25 overflow-hidden">
              {/* Window chrome */}
              <div className="h-11 px-4 border-b border-white/[0.06] bg-[#0B0B0E] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                  <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                  <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                  <span className="ml-3 font-mono text-[11.5px] text-[#71717A]">
                    reclaim.ai / match-discovery
                  </span>
                </div>
                <Badge tone="violet" dot>
                  AI Match Active
                </Badge>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12">
                {/* Mini app sidebar */}
                <div className="hidden lg:flex lg:col-span-3 flex-col justify-between p-4 border-r border-white/[0.06] bg-[#0A0A0D]">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 px-2.5 py-2 rounded-xl text-[13px] text-[#A1A1AA] hover:text-white hover:bg-white/[0.04] transition-colors">
                      <Search className="w-3.5 h-3.5" />
                      <span>Overview</span>
                    </div>
                    <div className="flex items-center justify-between px-2.5 py-2 rounded-xl text-[13px] bg-white/[0.07] text-[#FAFAFA] font-medium">
                      <span className="flex items-center gap-2">
                        <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                        Discover Matches
                      </span>
                      <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300">
                        3
                      </span>
                    </div>
                    <div className="flex items-center gap-2 px-2.5 py-2 rounded-xl text-[13px] text-[#A1A1AA] hover:text-white hover:bg-white/[0.04] transition-colors">
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>AI Assistant</span>
                    </div>
                    <div className="flex items-center gap-2 px-2.5 py-2 rounded-xl text-[13px] text-[#A1A1AA] hover:text-white hover:bg-white/[0.04] transition-colors">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Verification</span>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-[#131318] border border-white/[0.07]">
                    <p className="font-mono text-[11px] text-violet-300 uppercase tracking-wider">
                      Compatibility Breakdown
                    </p>
                    <div className="mt-3 space-y-2.5">
                      {activeCase.signals.map((sig) => (
                        <div key={sig.label}>
                          <div className="flex items-center justify-between text-[12px] mb-1">
                            <span className="text-[#A1A1AA]">{sig.label}</span>
                            <span className="font-mono text-[#FAFAFA]">{sig.value}%</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                            <motion.div
                              key={`${activeCase.id}-${sig.label}`}
                              initial={{ width: 0 }}
                              animate={{ width: `${sig.value}%` }}
                              transition={{ duration: 0.7, ease: LUXURY_EASE }}
                              className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-400"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Main Match Stage */}
                <div className="lg:col-span-9 p-6 sm:p-8 bg-subtle-grid relative">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={activeCase.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      transition={{ duration: 0.35, ease: LUXURY_EASE }}
                      className="grid grid-cols-1 md:grid-cols-11 gap-5 items-center"
                    >
                      {/* Lost Item Card */}
                      <div className="md:col-span-4 group/card rounded-2xl bg-[#141419] border border-white/[0.08] hover:border-amber-400/35 hover:-translate-y-1 transition-all duration-300 p-4 shadow-xl">
                        <div className="flex items-center justify-between mb-3">
                          <Badge tone="amber" dot>
                            Lost Report
                          </Badge>
                          <span className="font-mono text-[11px] text-[#71717A]">{activeCase.lost.time}</span>
                        </div>
                        <div className="aspect-square rounded-xl overflow-hidden bg-[#0B0B0F] border border-white/[0.05] mb-3.5">
                          <img
                            src={activeCase.lost.image}
                            alt={activeCase.lost.title}
                            className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover/card:scale-105"
                          />
                        </div>
                        <h3 className="font-display text-[15px] font-semibold text-[#FAFAFA] leading-snug">
                          {activeCase.lost.title}
                        </h3>
                        <p className="text-[12.5px] text-[#A1A1AA] mt-1">{activeCase.lost.meta}</p>
                        <div className="mt-3 flex items-center gap-1.5 text-[12px] text-[#71717A]">
                          <MapPin className="w-3.5 h-3.5 text-amber-400/80" />
                          <span>{activeCase.lost.location}</span>
                        </div>
                      </div>

                      {/* Animated AI Match Bridge */}
                      <div className="md:col-span-3 flex flex-col items-center justify-center py-2">
                        <div className="relative w-full flex items-center justify-center">
                          <div className="hidden md:block absolute inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-violet-400/90 to-transparent animate-beam" />
                          <motion.div
                            whileHover={{ scale: 1.05 }}
                            transition={{ type: 'spring', stiffness: 320, damping: 22 }}
                            className="relative z-10 rounded-2xl bg-[#12121A] border border-violet-500/45 px-4 py-3.5 text-center shadow-[0_0_50px_-10px_rgba(139,92,246,0.65)]"
                          >
                            <div className="inline-flex items-center gap-1.5 text-[10.5px] font-mono uppercase tracking-[0.14em] text-violet-300">
                              <Sparkles className="w-3 h-3" />
                              AI MATCH FOUND
                            </div>
                            <div className="font-display text-3xl font-bold text-[#FAFAFA] mt-1">
                              {activeCase.score}%
                            </div>
                            <div className="text-[11.5px] text-[#A1A1AA]">Compatibility</div>
                          </motion.div>
                        </div>
                        <GlowButton
                          trigger="hover"
                          duration={4.2}
                          colors={['#8b5cf6', '#f050ff']}
                          className="mt-4 text-[13px] !py-2.5 !px-5"
                          onClick={() => handleGoToApp('/matches', 'login')}
                        >
                          <span>Inspect Match</span>
                          <ArrowRight className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-1" />
                        </GlowButton>
                      </div>

                      {/* Found Item Card */}
                      <div className="md:col-span-4 group/card rounded-2xl bg-[#141419] border border-white/[0.08] hover:border-emerald-400/35 hover:-translate-y-1 transition-all duration-300 p-4 shadow-xl">
                        <div className="flex items-center justify-between mb-3">
                          <Badge tone="green" dot>
                            Found Report
                          </Badge>
                          <span className="font-mono text-[11px] text-[#71717A]">{activeCase.found.time}</span>
                        </div>
                        <div className="aspect-square rounded-xl overflow-hidden bg-[#0B0B0F] border border-white/[0.05] mb-3.5">
                          <img
                            src={activeCase.found.image}
                            alt={activeCase.found.title}
                            className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover/card:scale-105"
                          />
                        </div>
                        <h3 className="font-display text-[15px] font-semibold text-[#FAFAFA] leading-snug">
                          {activeCase.found.title}
                        </h3>
                        <p className="text-[12.5px] text-[#A1A1AA] mt-1">{activeCase.found.meta}</p>
                        <div className="mt-3 flex items-center gap-1.5 text-[12px] text-[#71717A]">
                          <MapPin className="w-3.5 h-3.5 text-emerald-400/80" />
                          <span>{activeCase.found.location}</span>
                        </div>
                      </div>
                    </motion.div>
                  </AnimatePresence>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* AI-POWERED RECOVERY CAPABILITIES (Luxury Cursor-Spotlight Bento) */}
      <section id="intelligence" className="py-20 sm:py-28 px-5 sm:px-8 border-t border-white/[0.06]">
        <div className="max-w-6xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.3 }}
            transition={{ duration: 0.65, ease: LUXURY_EASE }}
            className="max-w-2xl"
          >
            <p className="font-mono text-[12px] uppercase tracking-[0.18em] text-violet-400">
              AI-Powered Recovery
            </p>
            <h2 className="font-display text-3xl sm:text-[44px] font-semibold leading-[1.08] mt-3 text-[#FAFAFA]">
              Built to reconnect belongings with zero friction.
            </h2>
            <p className="text-[16px] text-[#A1A1AA] mt-4 leading-relaxed">
              Every report is evaluated across visual cues, natural phrasing, satellite proximity, and private verification signals.
            </p>
          </motion.div>

          <div className="mt-12 grid grid-cols-1 md:grid-cols-6 gap-4">
            {CAPABILITIES.map((cap, idx) => {
              const Icon = cap.icon;
              const spanClass = idx < 2 ? 'md:col-span-3' : 'md:col-span-2';
              return (
                <LuxurySpotlightCard key={cap.title} className={spanClass} delay={idx * 0.06}>
                  <div className="w-11 h-11 rounded-2xl bg-[#181820] border border-white/[0.09] flex items-center justify-center text-violet-400 transition-all duration-300 group-hover:scale-110 group-hover:border-violet-400/40 group-hover:shadow-[0_0_24px_rgba(139,92,246,0.4)]">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-[19.5px] font-semibold text-[#FAFAFA] mt-5 transition-colors duration-300 group-hover:text-white">
                    {cap.title}
                  </h3>
                  <p className="text-[14.5px] text-[#A1A1AA] mt-2.5 leading-relaxed">
                    {cap.description}
                  </p>
                </LuxurySpotlightCard>
              );
            })}
          </div>
        </div>
      </section>

      {/* AI ASSISTANT SPOTLIGHT */}
      <section id="assistant-preview" className="py-20 sm:py-24 px-5 sm:px-8 border-t border-white/[0.06]">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{ duration: 0.75, ease: LUXURY_EASE }}
          className="group max-w-5xl mx-auto rounded-[28px] bg-[#0F0F13] border border-white/[0.09] hover:border-violet-400/30 transition-all duration-500 p-8 sm:p-14 text-center relative overflow-hidden shadow-[0_32px_100px_-24px_rgba(0,0,0,0.9)]"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[540px] h-[280px] blur-[110px] opacity-30 group-hover:opacity-45 transition-opacity duration-700"
            style={{ background: 'radial-gradient(circle, rgba(139,92,246,0.65), rgba(240,80,255,0.2) 55%, transparent 72%)' }}
          />
          <div className="relative z-10 flex flex-col items-center">
            <motion.div
              whileHover={{ scale: 1.08, rotate: 4 }}
              transition={{ type: 'spring', stiffness: 260, damping: 18 }}
              className="mb-7"
            >
              <AgentAvatar size="lg" />
            </motion.div>
            <h2 className="font-display text-3xl sm:text-[42px] font-semibold leading-tight max-w-2xl">
              Meet your voice-enabled recovery assistant.
            </h2>
            <p className="text-[16px] text-[#A1A1AA] mt-4 max-w-xl leading-relaxed">
              Speak or type what went missing — or drop a quick photo. RECLAIM AI searches live campus reports, speaks back naturally, prepares private verification, and coordinates handover.
            </p>
            <div className="mt-8 w-full max-w-xl rounded-full bg-[#09090D] border border-white/[0.1] hover:border-violet-400/40 transition-all duration-300 pl-6 pr-2.5 py-2 flex items-center justify-between gap-4 text-left shadow-[0_12px_45px_-16px_rgba(139,92,246,0.45)]">
              <span className="text-[14.5px] text-[#D4D4D8] truncate">
                &ldquo;I left my black leather wallet near St. Mary&apos;s campus...&rdquo;
              </span>
              <GlowButton
                trigger="hover"
                duration={4.2}
                colors={['#7c3aed', '#38bdf8']}
                className="text-[13.5px] !py-2.5 !px-5 shrink-0"
                onClick={() => handleGoToApp('/assistant', 'register')}
              >
                <span>Ask AI</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-1" />
              </GlowButton>
            </div>
          </div>
        </motion.div>
      </section>

      {/* FINAL LUXURY CTA */}
      <section className="py-24 sm:py-32 px-5 sm:px-8 border-t border-white/[0.06] text-center relative">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 w-[720px] h-[280px] blur-[130px] opacity-20"
          style={{ background: 'radial-gradient(circle, rgba(139,92,246,0.6), rgba(240,80,255,0.2), transparent 72%)' }}
        />
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.7, ease: LUXURY_EASE }}
          className="relative z-10 max-w-2xl mx-auto"
        >
          <h2 className="font-display text-4xl sm:text-[56px] font-semibold leading-[1.04] tracking-[-0.035em]">
            Your belongings deserve a way back.
          </h2>
          <p className="text-[16.5px] text-[#A1A1AA] mt-5 leading-relaxed">
            Start recovering lost items in seconds with intelligent visual matching, satellite campus pinning, and private ownership verification.
          </p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <GlowButton
              trigger="always"
              duration={5.4}
              colors={['#3b2cff', '#f050ff']}
              className="text-[16px]"
              onClick={() => handleGoToApp('/dashboard', 'register')}
            >
              <span>Start Recovering</span>
              <ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1" />
            </GlowButton>

            <GlowButton
              trigger="hover"
              duration={4.5}
              colors={['#0a6cff', '#2fe0c4']}
              className="text-[15px]"
              onClick={() => handleGoToApp('/map', 'login')}
            >
              <span>Sign In to Workspace</span>
            </GlowButton>
          </div>
        </motion.div>
      </section>

      {/* Clean Minimal Footer */}
      <footer className="border-t border-white/[0.06] py-8 px-5 sm:px-8">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-[13px] text-[#71717A]">
          <Logo size="sm" />
          <p>&copy; {new Date().getFullYear()} RECLAIM AI. Intelligent Lost &amp; Found Ecosystem.</p>
        </div>
      </footer>
    </div>
  );
}
