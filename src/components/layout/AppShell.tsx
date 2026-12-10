import React, { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  FileText,
  LayoutGrid,
  LogOut,
  Map,
  Menu,
  MessageSquare,
  Plus,
  Search,
  Settings,
  Sparkles,
  X,
  ArrowRight,
} from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { Button } from '@/components/ui/Button';
import { BorderBeam } from '@/components/ui/border-beam-search';
import { useAuth } from '@/context/AuthContext';
import { cn, getInitials } from '@/lib/utils';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Overview', icon: LayoutGrid },
  { to: '/reports', label: 'My Reports', icon: FileText },
  { to: '/matches', label: 'Discover Matches', icon: Sparkles },
  { to: '/map', label: 'Discover Map', icon: Map },
  { to: '/assistant', label: 'AI Assistant', icon: MessageSquare },
  { to: '/notifications', label: 'Notifications', icon: Bell, showBadge: true },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const COMMAND_ACTIONS = [
  { label: 'Report a Lost Item', shortcut: 'L', href: '/report/lost', icon: Plus },
  { label: 'Report a Found Item', shortcut: 'F', href: '/report/found', icon: Plus },
  { label: 'Open Discover Map', shortcut: 'G', href: '/map', icon: Map },
  { label: 'Open RECLAIM AI Assistant', shortcut: 'A', href: '/assistant', icon: MessageSquare },
  { label: 'Discover AI Matches', shortcut: 'M', href: '/matches', icon: Sparkles },
  { label: 'View My Reports', shortcut: 'R', href: '/reports', icon: FileText },
  { label: 'Notifications', shortcut: 'N', href: '/notifications', icon: Bell },
  { label: 'Account & Preferences', shortcut: 'S', href: '/settings', icon: Settings },
];

export function AppShell({ children, title }: { children: React.ReactNode; title?: string }) {
  const { user, unreadNotifications, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
      if (e.key === 'Escape') setCmdOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const filteredCommands = COMMAND_ACTIONS.filter((a) =>
    a.label.toLowerCase().includes(cmdQuery.toLowerCase())
  );

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#0C0C0F] border-r border-white/[0.07]">
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/[0.06]">
        <button onClick={() => navigate('/dashboard')} className="hover:opacity-90 transition-opacity">
          <Logo size="sm" />
        </button>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-[#A1A1AA] hover:text-white hover:bg-white/[0.06]"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Quick Command Search (BorderBeam) */}
      <div className="px-3.5 pt-4 pb-2">
        <BorderBeam
          size="line"
          colorVariant="colorful"
          theme="dark"
          duration={3.1}
          borderRadius={20}
          className="w-full"
        >
          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            className="group w-full h-[42px] px-3.5 rounded-[20px] bg-[#1D1D20] shadow-[inset_0_0_0_1px_rgba(44,47,54,0.65),inset_0_0_50px_0_rgba(255,255,255,0.025)] hover:bg-[#222227] transition-all flex items-center justify-between text-[13.5px] text-[#A1A1AA] hover:text-[#FAFAFA]"
          >
            <span className="flex items-center gap-2.5">
              <Search className="w-4 h-4 opacity-60 group-hover:opacity-100 transition-opacity shrink-0" />
              <span>Search</span>
            </span>
            <kbd className="font-mono text-[10.5px] px-1.5 py-0.5 rounded-md bg-white/[0.06] text-[#A1A1AA] border border-white/[0.08]">
              ⌘K
            </kbd>
          </button>
        </BorderBeam>
      </div>

      {/* Primary Sidebar Navigation */}
      <nav aria-label="Primary navigation" className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                cn(
                  'group flex items-center justify-between px-3 py-2.5 rounded-xl text-[13.5px] font-medium transition-all duration-150',
                  isActive
                    ? 'bg-white/[0.07] text-[#FAFAFA] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                    : 'text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.04]'
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={cn(
                        'w-4 h-4 transition-colors',
                        isActive ? 'text-violet-400' : 'text-[#71717A] group-hover:text-[#D4D4D8]'
                      )}
                    />
                    {item.label}
                  </span>
                  {item.showBadge && unreadNotifications > 0 && (
                    <span className="font-mono text-[11px] px-1.5 py-0.5 rounded-full bg-violet-500/20 text-violet-300 border border-violet-500/30">
                      {unreadNotifications}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Bottom Profile Card */}
      <div className="p-3.5 border-t border-white/[0.06]">
        <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-[#111114] border border-white/[0.06]">
          <button
            onClick={() => navigate('/settings')}
            className="flex items-center gap-2.5 min-w-0 text-left group"
          >
            <div className="w-8 h-8 rounded-full bg-violet-500/20 border border-violet-500/30 flex items-center justify-center text-[12px] font-semibold text-violet-200 shrink-0">
              {user ? getInitials(user.name) : 'U'}
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-[#FAFAFA] truncate group-hover:text-violet-300 transition-colors">
                {user?.name}
              </p>
              <p className="text-[11px] text-[#71717A] truncate">
                {user?.campus || 'Member'}
              </p>
            </div>
          </button>
          <button
            onClick={handleLogout}
            className="p-1.5 rounded-lg text-[#71717A] hover:text-red-400 hover:bg-red-500/10 transition-colors"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#09090B] text-[#FAFAFA] flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[120] focus:px-4 focus:py-2 focus:rounded-xl focus:bg-violet-600 focus:text-white focus:text-sm focus:font-medium focus:shadow-lg"
      >
        Skip to main content
      </a>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 sticky top-0 h-screen">{SidebarContent}</aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            />
            <motion.div
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className="relative z-10 w-[264px] h-full"
            >
              {SidebarContent}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-7 bg-[#09090B]/80 backdrop-blur-xl border-b border-white/[0.06] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-[#151519] border border-[#27272A] text-[#D4D4D8] hover:text-white"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="font-display text-[17px] font-semibold text-[#FAFAFA] truncate">
              {title || 'Overview'}
            </h1>
          </div>

          <div className="flex items-center gap-2.5">
            <Button
              variant="secondary"
              size="sm"
              className="hidden sm:inline-flex"
              onClick={() => navigate('/report/found')}
            >
              Report Found
            </Button>
            <Button size="sm" onClick={() => navigate('/report/lost')}>
              <Plus className="w-3.5 h-3.5" />
              <span>Report Lost</span>
            </Button>
            <button
              onClick={() => navigate('/notifications')}
              className="relative p-2 rounded-xl bg-[#151519] border border-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-[#3F3F46] transition-all"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-violet-500 ring-2 ring-[#151519]" />
              )}
            </button>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 p-4 sm:p-7 lg:p-8 max-w-[1260px] w-full mx-auto focus:outline-none">
          {children}
        </main>
      </div>

      {/* Command Palette (⌘K) */}
      <AnimatePresence>
        {cmdOpen && (
          <div className="fixed inset-0 z-50 flex items-start justify-center pt-[16vh] px-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setCmdOpen(false)}
              className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Quick command palette"
              initial={{ opacity: 0, scale: 0.96, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: -8 }}
              transition={{ duration: 0.16 }}
              className="relative z-10 w-full max-w-lg rounded-2xl bg-[#111114] border border-[#27272A] shadow-[0_32px_90px_rgba(0,0,0,0.85)] overflow-hidden"
            >
              <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#27272A]">
                <Search className="w-4 h-4 text-[#71717A]" />
                <input
                  autoFocus
                  value={cmdQuery}
                  onChange={(e) => setCmdQuery(e.target.value)}
                  placeholder="Jump to a screen or action..."
                  className="flex-1 bg-transparent text-[14.5px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none"
                />
                <kbd className="font-mono text-[11px] text-[#71717A] px-1.5 py-0.5 rounded bg-white/[0.05]">
                  ESC
                </kbd>
              </div>
              <div className="p-2 max-h-72 overflow-y-auto">
                {filteredCommands.map((action) => {
                  const Icon = action.icon;
                  return (
                    <button
                      key={action.href}
                      onClick={() => {
                        setCmdOpen(false);
                        setCmdQuery('');
                        navigate(action.href);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-[13.5px] text-[#D4D4D8] hover:text-white hover:bg-white/[0.06] transition-colors"
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4 text-violet-400" />
                        {action.label}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#71717A]" />
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
