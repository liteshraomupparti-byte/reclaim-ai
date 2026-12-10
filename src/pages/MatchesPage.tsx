import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  MapPin,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/Button';
import { Badge, statusTone } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { api } from '@/lib/api';
import { CAMPUS_AREAS, CATEGORIES, formatRelativeTime, formatStatusLabel } from '@/lib/utils';
import { formatDistance } from '@/lib/googleMaps';
import type { MatchSummary } from '@/types';

export default function MatchesPage() {
  const [params] = useSearchParams();
  const highlightId = params.get('highlight');
  const navigate = useNavigate();
  const { toast } = useToast();

  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('All');
  const [location, setLocation] = useState('');
  const [dateRange, setDateRange] = useState('all');
  const [minScore, setMinScore] = useState(50);
  const [selected, setSelected] = useState<MatchSummary | null>(null);

  const loadMatches = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (category !== 'All') qs.set('category', category);
      if (location) qs.set('location', location);
      if (dateRange !== 'all') qs.set('dateRange', dateRange);
      if (minScore > 0) qs.set('minScore', String(minScore));

      const res = await api.get<{ matches: MatchSummary[] }>(`/api/matches?${qs.toString()}`);
      setMatches(res.matches);
      if (highlightId) {
        const hit = res.matches.find((m) => m.id === highlightId);
        if (hit) setSelected(hit);
      }
    } catch {
      toast({ title: 'Could not load matches', tone: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMatches();
  }, [category, location, dateRange, minScore]);

  const handleDismiss = async (matchId: string) => {
    try {
      await api.patch(`/api/matches/${matchId}/status`, { status: 'dismissed' });
      setMatches((prev) => prev.filter((m) => m.id !== matchId));
      setSelected(null);
      toast({ title: 'Match dismissed', tone: 'info' });
    } catch {
      toast({ title: 'Unable to update match', tone: 'error' });
    }
  };

  return (
    <AppShell title="Discover Matches">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#FAFAFA]">
              AI Match Discovery
            </h2>
            <p className="text-[14px] text-[#A1A1AA] mt-1">
              Every match is scored across visual similarity, semantic description, location proximity, and timing.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={() => navigate('/assistant')}>
            <Sparkles className="w-3.5 h-3.5 text-violet-400" />
            Ask AI Assistant
          </Button>
        </div>

        {/* Filter Controls */}
        <section className="rounded-2xl bg-[#111114] border border-[#27272A] p-4 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-[13px] text-[#A1A1AA] mr-1">
            <SlidersHorizontal className="w-4 h-4 text-violet-400" />
            <span>Filters</span>
          </div>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="h-9 px-3 rounded-xl bg-[#151519] border border-[#27272A] text-[13px] text-[#FAFAFA] focus:outline-none focus:border-violet-500/50"
          >
            <option value="All">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="h-9 px-3 rounded-xl bg-[#151519] border border-[#27272A] text-[13px] text-[#FAFAFA] focus:outline-none focus:border-violet-500/50"
          >
            <option value="">All locations</option>
            {CAMPUS_AREAS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>

          <select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value)}
            className="h-9 px-3 rounded-xl bg-[#151519] border border-[#27272A] text-[13px] text-[#FAFAFA] focus:outline-none focus:border-violet-500/50"
          >
            <option value="all">Any time</option>
            <option value="24h">Last 24 hours</option>
            <option value="7d">Last 7 days</option>
          </select>

          <div className="flex items-center gap-2.5 ml-auto text-[13px] text-[#A1A1AA]">
            <span>Min score:</span>
            <span className="font-mono text-[#FAFAFA] w-9">{minScore}%</span>
            <input
              type="range"
              min={50}
              max={95}
              step={5}
              value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value))}
              className="accent-violet-500 w-24"
            />
          </div>
        </section>

        {/* Match Cards */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {[1, 2].map((n) => (
              <div key={n} className="h-80 rounded-2xl bg-[#111114] border border-[#27272A] animate-pulse" />
            ))}
          </div>
        ) : matches.length === 0 ? (
          <div className="rounded-2xl bg-[#111114] border border-[#27272A] p-12 text-center">
            <Sparkles className="w-7 h-7 text-violet-400 mx-auto mb-3" />
            <h3 className="font-display text-lg font-semibold text-[#FAFAFA]">No matches meet these filters</h3>
            <p className="text-[14px] text-[#A1A1AA] mt-1">
              Try lowering the minimum score or clearing filters.
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-5"
              onClick={() => {
                setCategory('All');
                setLocation('');
                setDateRange('all');
                setMinScore(50);
              }}
            >
              Reset Filters
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {matches.map((m) => (
              <div
                key={m.id}
                className="group rounded-2xl bg-[#111114] border border-[#27272A] hover:border-[#3F3F46] transition-all overflow-hidden flex flex-col"
              >
                {/* Dual Thumbnail Header */}
                <div className="grid grid-cols-2 gap-px bg-[#27272A] h-48 relative">
                  <div className="relative bg-[#0D0D11] overflow-hidden">
                    {m.lost_report?.image_url ? (
                      <img
                        src={m.lost_report.image_url}
                        alt={m.lost_report.title}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#52525B] text-xs">
                        Lost Report
                      </div>
                    )}
                    <span className="absolute bottom-2.5 left-2.5 text-[11px] font-medium px-2 py-0.5 rounded-full bg-black/75 text-amber-300 border border-amber-500/30">
                      Lost
                    </span>
                  </div>
                  <div className="relative bg-[#0D0D11] overflow-hidden">
                    {m.found_report?.image_url ? (
                      <img
                        src={m.found_report.image_url}
                        alt={m.found_report.title}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#52525B] text-xs">
                        Found Report
                      </div>
                    )}
                    <span className="absolute bottom-2.5 right-2.5 text-[11px] font-medium px-2 py-0.5 rounded-full bg-black/75 text-emerald-300 border border-emerald-500/30">
                      Found
                    </span>
                  </div>

                  {/* Center Compatibility Pill */}
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-xl bg-[#0B0B0F]/95 backdrop-blur-md border border-violet-500/45 px-3.5 py-2 text-center shadow-[0_0_30px_rgba(139,92,246,0.45)]">
                    <div className="font-display text-xl font-bold text-[#FAFAFA] leading-none">
                      {m.overall_score}%
                    </div>
                    <div className="font-mono text-[9.5px] uppercase tracking-wider text-violet-300 mt-0.5">
                      Match
                    </div>
                  </div>
                </div>

                {/* Details Body */}
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <Badge tone={statusTone(m.status)} dot>
                        {formatStatusLabel(m.status)}
                      </Badge>
                      <span className="font-mono text-[11.5px] text-[#71717A]">
                        {formatRelativeTime(m.found_report?.event_date || '')}
                      </span>
                    </div>

                    <h3 className="font-display text-[17.5px] font-semibold text-[#FAFAFA]">
                      {m.found_report?.title}
                    </h3>
                    <div className="mt-1 flex items-center gap-1.5 text-[12.5px] text-[#A1A1AA]">
                      <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                      <span>{m.found_report?.location_area}</span>
                      {m.distance_meters !== null && m.distance_meters !== undefined && (
                        <>
                          <span>•</span>
                          <span className="font-mono text-[11.5px] text-violet-300">
                            {formatDistance(m.distance_meters)} apart
                          </span>
                        </>
                      )}
                    </div>

                    <p className="text-[13.5px] text-[#A1A1AA] mt-3 leading-relaxed">
                      {m.summary_reason}
                    </p>

                    {/* Mini Explainability Bars */}
                    <div className="mt-4 grid grid-cols-4 gap-2">
                      {[
                        { label: 'Visual', val: m.image_score },
                        { label: 'Semantic', val: m.description_score },
                        { label: 'Location', val: m.location_score },
                        { label: 'Timing', val: m.time_score },
                      ].map((bar) => (
                        <div key={bar.label} className="rounded-lg bg-[#151519] border border-white/[0.05] p-2">
                          <div className="text-[10.5px] text-[#71717A]">{bar.label}</div>
                          <div className="font-mono text-[13px] font-medium text-[#FAFAFA] mt-0.5">
                            {bar.val}%
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="mt-5 pt-4 border-t border-white/[0.06] flex flex-wrap items-center gap-2">
                    <Button variant="secondary" size="sm" className="flex-1" onClick={() => setSelected(m)}>
                      Compare Details
                    </Button>
                    {m.recovery?.id ? (
                      <Button
                        variant="primary"
                        size="sm"
                        className="flex-1"
                        onClick={() => navigate(`/recovery/${m.recovery!.id}`)}
                      >
                        Open Recovery
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Button>
                    ) : m.can_verify ? (
                      <Button
                        variant="accent"
                        size="sm"
                        className="flex-1"
                        onClick={() => navigate(`/verify/${m.id}`)}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Verify Ownership
                      </Button>
                    ) : (
                      <Button
                        variant="primary"
                        size="sm"
                        className="flex-1"
                        onClick={() => navigate(`/items/${m.found_report?.id}`)}
                      >
                        View Report
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Detailed Side-by-Side Comparison Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="AI Compatibility Comparison"
        subtitle={selected ? `${selected.overall_score}% overall compatibility across 4 signals` : ''}
        className="max-w-3xl"
      >
        {selected && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Lost side */}
              <div className="rounded-2xl bg-[#151519] border border-[#27272A] p-4">
                <Badge tone="amber" dot className="mb-3">
                  Lost Report
                </Badge>
                {selected.lost_report?.image_url && (
                  <img
                    src={selected.lost_report.image_url}
                    alt={selected.lost_report.title}
                    className="w-full h-44 object-cover rounded-xl mb-3"
                  />
                )}
                <h4 className="font-display text-base font-semibold text-[#FAFAFA]">
                  {selected.lost_report?.title}
                </h4>
                <p className="text-[13px] text-[#A1A1AA] mt-1.5 leading-relaxed">
                  {selected.lost_report?.description}
                </p>
                <div className="mt-3 text-[12px] text-[#71717A] space-y-1">
                  <p>Location: {selected.lost_report?.location_area}</p>
                  {selected.lost_report?.brand && <p>Brand: {selected.lost_report.brand}</p>}
                  {selected.lost_report?.color && <p>Color: {selected.lost_report.color}</p>}
                </div>
              </div>

              {/* Found side */}
              <div className="rounded-2xl bg-[#151519] border border-[#27272A] p-4">
                <Badge tone="green" dot className="mb-3">
                  Found Report
                </Badge>
                {selected.found_report?.image_url && (
                  <img
                    src={selected.found_report.image_url}
                    alt={selected.found_report.title}
                    className="w-full h-44 object-cover rounded-xl mb-3"
                  />
                )}
                <h4 className="font-display text-base font-semibold text-[#FAFAFA]">
                  {selected.found_report?.title}
                </h4>
                <p className="text-[13px] text-[#A1A1AA] mt-1.5 leading-relaxed">
                  {selected.found_report?.description}
                </p>
                <div className="mt-3 text-[12px] text-[#71717A] space-y-1">
                  <p>Location: {selected.found_report?.location_area}</p>
                  {selected.found_report?.brand && <p>Brand: {selected.found_report.brand}</p>}
                  {selected.found_report?.color && <p>Color: {selected.found_report.color}</p>}
                </div>
              </div>
            </div>

            {/* Why AI matched these */}
            <div className="rounded-2xl bg-[#151519] border border-violet-500/25 p-5">
              <h4 className="font-display text-[15px] font-semibold text-[#FAFAFA] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-violet-400" />
                Why RECLAIM AI connected these reports
              </h4>
              <ul className="mt-3 space-y-2">
                {(selected.explanation || []).map((reason, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-[13.5px] text-[#D4D4D8]">
                    <CheckCircle2 className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
                    <span>{reason}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <Button variant="ghost" size="sm" onClick={() => handleDismiss(selected.id)}>
                <X className="w-3.5 h-3.5" />
                Not my item
              </Button>
              <div className="flex items-center gap-2.5">
                <Button variant="secondary" onClick={() => navigate(`/items/${selected.found_report?.id}`)}>
                  Item Page
                </Button>
                {selected.recovery?.id ? (
                  <Button onClick={() => navigate(`/recovery/${selected.recovery!.id}`)}>
                    Coordinate Handover
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                ) : selected.can_verify ? (
                  <Button variant="accent" onClick={() => navigate(`/verify/${selected.id}`)}>
                    Start Ownership Verification
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
