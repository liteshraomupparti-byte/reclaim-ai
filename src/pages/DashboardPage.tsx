import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  FileSearch,
  ImagePlus,
  MapPin,
  MessageSquare,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/Button';
import { Badge, statusTone } from '@/components/ui/Badge';
import { BorderBeam } from '@/components/ui/border-beam-search';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/components/ui/Toast';
import { api } from '@/lib/api';
import { CAMPUS_AREAS, formatRelativeTime, formatStatusLabel, getGreeting } from '@/lib/utils';
import type { MatchSummary, NotificationItem } from '@/types';

interface DashboardData {
  stats: {
    activeReports: number;
    potentialMatches: number;
    pendingVerifications: number;
    recovered: number;
  };
  potentialMatches: MatchSummary[];
  recentActivity: NotificationItem[];
}

interface SearchHit {
  reportId: string;
  title: string;
  category: string;
  description: string;
  location_area: string;
  overall_score: number;
  summary_reason: string;
  image_url: string | null;
}

export default function DashboardPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  // Prominent "What have you lost?" AI Search state
  const [query, setQuery] = useState('');
  const [location, setLocation] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchHit[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    api
      .get<DashboardData>('/api/reports/dashboard/summary')
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhoto(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const clearPhoto = () => {
    setPhoto(null);
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhotoPreview(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleAiSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() && !photo) {
      toast({ title: 'Tell us what went missing', description: 'Type a short description or upload a photo.', tone: 'info' });
      return;
    }
    setSearching(true);
    try {
      const fd = new FormData();
      fd.append('query', query.trim());
      if (location) fd.append('location', location);
      if (photo) fd.append('image', photo);
      const res = await api.post<{ results: SearchHit[]; detectedCategory: string }>('/api/matches/ai-search', fd);
      setSearchResults(res.results);
      if (res.results.length === 0) {
        toast({
          title: 'No instant match yet',
          description: 'File a lost report so RECLAIM AI watches incoming finds for you.',
          tone: 'info',
        });
      }
    } catch (err) {
      toast({ title: 'Search unavailable', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setSearching(false);
    }
  };

  const firstName = user?.name?.split(' ')[0] || 'there';

  const statCards = [
    {
      label: 'Active Reports',
      value: data?.stats.activeReports ?? 0,
      icon: FileSearch,
      onClick: () => navigate('/reports'),
    },
    {
      label: 'Potential Matches',
      value: data?.stats.potentialMatches ?? 0,
      icon: Sparkles,
      accent: true,
      onClick: () => navigate('/matches'),
    },
    {
      label: 'Pending Verifications',
      value: data?.stats.pendingVerifications ?? 0,
      icon: ShieldCheck,
      onClick: () => navigate('/matches'),
    },
    {
      label: 'Successfully Recovered',
      value: data?.stats.recovered ?? 0,
      icon: CheckCircle2,
      onClick: () => navigate('/reports'),
    },
  ];

  return (
    <AppShell title="Overview">
      <div className="space-y-7">
        {/* Synapsia/Linear-inspired Greeting & Prominent AI Search Bar */}
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="rounded-2xl bg-[#111114] border border-[#27272A] p-6 sm:p-8 relative overflow-hidden"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 right-8 w-80 h-56 rounded-full blur-[110px] opacity-20"
            style={{ background: 'radial-gradient(circle, rgba(139,92,246,0.7), transparent 70%)' }}
          />

          <div className="relative z-10">
            <h2 className="font-display text-2xl sm:text-[32px] font-semibold text-[#FAFAFA] leading-tight">
              {getGreeting()}, {firstName}.{' '}
              <span className="text-[#A1A1AA] font-normal">Let&apos;s find what matters.</span>
            </h2>

            <form onSubmit={handleAiSearch} className="mt-6">
              <BorderBeam
                size="line"
                colorVariant="colorful"
                theme="dark"
                duration={3.1}
                borderRadius={20}
                className="w-full"
              >
                <div className="w-full rounded-[20px] bg-[#16161A] shadow-[inset_0_0_0_1px_rgba(44,47,54,0.65),inset_0_0_50px_0_rgba(255,255,255,0.025)] transition-all p-2.5">
                  <div className="flex flex-col md:flex-row md:items-center gap-2.5">
                    <div className="flex-1 flex items-center gap-3 px-2.5">
                      <Search className="w-4.5 h-4.5 text-[#A1A1AA] shrink-0" />
                      <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="What have you lost? (e.g., Black leather wallet near St. Mary's campus)"
                        className="w-full h-10 bg-transparent text-[15px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 px-1">
                      <div className="relative flex items-center">
                        <MapPin className="w-3.5 h-3.5 text-[#71717A] absolute left-3 pointer-events-none" />
                        <select
                          value={location}
                          onChange={(e) => setLocation(e.target.value)}
                          aria-label="Filter by location"
                          className="h-10 pl-8 pr-3 rounded-xl bg-[#1D1D22] border border-[#27272A] text-[13px] text-[#D4D4D8] focus:outline-none focus:border-violet-500/50"
                        >
                          <option value="">Any location</option>
                          {CAMPUS_AREAS.map((area) => (
                            <option key={area} value={area}>
                              {area}
                            </option>
                          ))}
                        </select>
                      </div>

                      <input
                        ref={fileRef}
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoChange}
                        className="hidden"
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        size="md"
                        onClick={() => fileRef.current?.click()}
                      >
                        <ImagePlus className="w-4 h-4 text-violet-400" />
                        <span>{photo ? 'Change Photo' : 'Add Photo'}</span>
                      </Button>

                      <Button type="submit" variant="accent" size="md" loading={searching}>
                        <Sparkles className="w-4 h-4" />
                        <span>AI Search</span>
                      </Button>
                    </div>
                  </div>

                  {photoPreview && (
                    <div className="mt-2.5 pt-2.5 border-t border-white/[0.06] px-2 flex items-center gap-3">
                      <img
                        src={photoPreview}
                        alt="Selected preview"
                        className="w-11 h-11 rounded-lg object-cover border border-white/10"
                      />
                      <div className="text-[12.5px] text-[#A1A1AA] flex-1 truncate">
                        Visual match enabled for <span className="text-[#FAFAFA]">{photo?.name}</span>
                      </div>
                      <button
                        type="button"
                        onClick={clearPhoto}
                        className="p-1.5 rounded-lg text-[#71717A] hover:text-white hover:bg-white/[0.06]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </BorderBeam>
            </form>

            {/* Quick Action Pills (Synapsia inspiration) */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                onClick={() => navigate('/report/lost')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#18181D] border border-white/[0.08] text-[12.5px] text-[#D4D4D8] hover:text-white hover:border-white/20 hover:-translate-y-[1px] transition-all"
              >
                <Plus className="w-3.5 h-3.5 text-violet-400" />
                Report Lost Item
              </button>
              <button
                onClick={() => navigate('/report/found')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#18181D] border border-white/[0.08] text-[12.5px] text-[#D4D4D8] hover:text-white hover:border-white/20 hover:-translate-y-[1px] transition-all"
              >
                <Plus className="w-3.5 h-3.5 text-emerald-400" />
                Report Found Item
              </button>
              <button
                onClick={() => navigate('/map')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#18181D] border border-white/[0.08] text-[12.5px] text-[#D4D4D8] hover:text-white hover:border-white/20 hover:-translate-y-[1px] transition-all"
              >
                <MapPin className="w-3.5 h-3.5 text-blue-400" />
                Explore Nearby Map
              </button>
              <button
                onClick={() => navigate('/assistant')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-violet-500/12 border border-violet-500/25 text-[12.5px] text-violet-200 hover:bg-violet-500/20 hover:-translate-y-[1px] transition-all"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Ask Recovery Assistant
              </button>
            </div>
          </div>
        </motion.section>

        {/* Live AI Search Results Drawer */}
        {searchResults && (
          <section className="rounded-2xl bg-[#111114] border border-violet-500/30 p-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#FAFAFA]">
                  Instant AI Search Results ({searchResults.length})
                </h3>
                <p className="text-[13px] text-[#A1A1AA]">
                  Ranked from live found inventory by visual, semantic, and location signals.
                </p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setSearchResults(null)}>
                Clear
              </Button>
            </div>

            {searchResults.length === 0 ? (
              <div className="p-6 rounded-xl bg-[#151519] border border-[#27272A] flex flex-col sm:flex-row items-center justify-between gap-4">
                <p className="text-[14px] text-[#A1A1AA]">
                  No matching found item yet. File a lost report so RECLAIM AI monitors incoming items automatically.
                </p>
                <Button size="sm" onClick={() => navigate('/report/lost')}>
                  Create Lost Report
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {searchResults.map((hit) => (
                  <div
                    key={hit.reportId}
                    className="rounded-xl bg-[#151519] border border-[#27272A] hover:border-violet-500/40 transition-all overflow-hidden flex flex-col"
                  >
                    <div className="h-36 bg-[#0E0E12] relative">
                      {hit.image_url ? (
                        <img src={hit.image_url} alt={hit.title} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#52525B]">
                          <Sparkles className="w-6 h-6" />
                        </div>
                      )}
                      <span className="absolute top-3 right-3 font-mono text-[12px] font-medium px-2.5 py-1 rounded-full bg-[#09090B]/85 border border-violet-500/40 text-violet-200 backdrop-blur">
                        {hit.overall_score}% match
                      </span>
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between">
                      <div>
                        <h4 className="font-display text-[15px] font-semibold text-[#FAFAFA]">{hit.title}</h4>
                        <p className="text-[12.5px] text-[#A1A1AA] mt-1 line-clamp-2">{hit.summary_reason}</p>
                        <div className="mt-2.5 flex items-center gap-1.5 text-[12px] text-[#71717A]">
                          <MapPin className="w-3.5 h-3.5" />
                          <span>{hit.location_area}</span>
                        </div>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        className="w-full mt-4"
                        onClick={() => navigate(`/items/${hit.reportId}`)}
                      >
                        View Details
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 4 Clean Summary Metric Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {statCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.label}
                onClick={card.onClick}
                className="group text-left rounded-2xl bg-[#111114] border border-[#27272A] hover:border-[#3F3F46] hover:bg-[#151519] hover:-translate-y-[1.5px] transition-all duration-200 p-5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[13px] text-[#A1A1AA]">{card.label}</span>
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center border ${
                      card.accent
                        ? 'bg-violet-500/12 border-violet-500/25 text-violet-400'
                        : 'bg-[#18181D] border-white/[0.06] text-[#A1A1AA] group-hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                </div>
                <div className="font-display text-3xl font-semibold text-[#FAFAFA] mt-3">
                  {loading ? (
                    <div className="h-8 w-12 rounded-lg bg-white/[0.06] animate-pulse" />
                  ) : (
                    card.value
                  )}
                </div>
              </button>
            );
          })}
        </section>

        {/* Potential Matches + Recent Activity Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Potential Matches */}
          <section className="lg:col-span-8 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-[19px] font-semibold text-[#FAFAFA]">
                  Potential Matches
                </h3>
                <p className="text-[13px] text-[#A1A1AA]">
                  High-compatibility items surfaced for your reports.
                </p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => navigate('/matches')}>
                View all
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
              </Button>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[1, 2].map((n) => (
                  <div key={n} className="h-64 rounded-2xl bg-[#111114] border border-[#27272A] animate-pulse" />
                ))}
              </div>
            ) : !data?.potentialMatches.length ? (
              <div className="rounded-2xl bg-[#111114] border border-[#27272A] p-10 text-center">
                <Sparkles className="w-7 h-7 text-violet-400 mx-auto mb-3" />
                <h4 className="font-display text-base font-semibold text-[#FAFAFA]">No matches yet</h4>
                <p className="text-[13.5px] text-[#A1A1AA] mt-1 max-w-sm mx-auto">
                  Report a missing or found item and RECLAIM AI will automatically evaluate compatibility across campus.
                </p>
                <div className="mt-5 flex justify-center gap-2.5">
                  <Button size="sm" onClick={() => navigate('/report/lost')}>
                    Report Lost Item
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => navigate('/assistant')}>
                    Ask AI Assistant
                  </Button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {data.potentialMatches.slice(0, 4).map((m) => (
                  <div
                    key={m.id}
                    className="group rounded-2xl bg-[#111114] border border-[#27272A] hover:border-[#3F3F46] transition-all overflow-hidden flex flex-col"
                  >
                    <div className="h-44 bg-[#0D0D11] relative overflow-hidden">
                      {m.image_url ? (
                        <img
                          src={m.image_url}
                          alt={m.found_title}
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#52525B]">
                          <Sparkles className="w-7 h-7" />
                        </div>
                      )}
                      <div className="absolute top-3 left-3">
                        <Badge tone={statusTone(m.status)} dot>
                          {formatStatusLabel(m.status)}
                        </Badge>
                      </div>
                      <div className="absolute top-3 right-3 font-mono text-[12px] font-medium px-2.5 py-1 rounded-full bg-[#09090B]/85 backdrop-blur border border-violet-500/40 text-violet-200">
                        {m.overall_score}% match
                      </div>
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between">
                      <div>
                        <h4 className="font-display text-[16px] font-semibold text-[#FAFAFA] leading-snug">
                          {m.found_title}
                        </h4>
                        <p className="text-[13px] text-[#A1A1AA] mt-1.5 line-clamp-2 leading-relaxed">
                          {m.summary_reason}
                        </p>
                        <div className="mt-3 flex items-center gap-3 text-[12px] text-[#71717A]">
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5" />
                            {m.location}
                          </span>
                          <span>•</span>
                          <span>{formatRelativeTime(m.date || '')}</span>
                        </div>
                      </div>

                      <div className="mt-4 pt-4 border-t border-white/[0.06] flex items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          className="flex-1"
                          onClick={() => navigate(`/items/${m.found_report_id}`)}
                        >
                          View Details
                        </Button>
                        {m.is_owner_of_lost && m.status !== 'recovered' && (
                          <Button
                            variant="accent"
                            size="sm"
                            className="flex-1"
                            onClick={() => navigate(`/verify/${m.id}`)}
                          >
                            Verify
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Right Column: Recent Activity (Synapsia-inspired Activity Feed) */}
          <section className="lg:col-span-4 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-[19px] font-semibold text-[#FAFAFA]">Recent Activity</h3>
              <button
                onClick={() => navigate('/notifications')}
                className="text-[12.5px] text-[#A1A1AA] hover:text-white transition-colors"
              >
                All alerts
              </button>
            </div>

            <div className="rounded-2xl bg-[#111114] border border-[#27272A] divide-y divide-white/[0.06]">
              {loading ? (
                <div className="p-5 space-y-3">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="h-14 rounded-xl bg-white/[0.04] animate-pulse" />
                  ))}
                </div>
              ) : !data?.recentActivity.length ? (
                <div className="p-8 text-center">
                  <Bell className="w-5 h-5 text-[#71717A] mx-auto mb-2" />
                  <p className="text-[13.5px] text-[#A1A1AA]">Activity updates will appear here.</p>
                </div>
              ) : (
                data.recentActivity.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => item.action_url && navigate(item.action_url)}
                    className="w-full text-left p-4 hover:bg-white/[0.03] transition-colors flex items-start gap-3"
                  >
                    <div className="w-8 h-8 rounded-lg bg-violet-500/12 border border-violet-500/20 flex items-center justify-center text-violet-400 shrink-0 mt-0.5">
                      <Sparkles className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-medium text-[#FAFAFA] leading-snug">{item.title}</p>
                      <p className="text-[12.5px] text-[#A1A1AA] mt-0.5 line-clamp-2 leading-relaxed">
                        {item.body}
                      </p>
                      <span className="inline-block font-mono text-[11px] text-[#71717A] mt-1.5">
                        {formatRelativeTime(item.created_at)}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
