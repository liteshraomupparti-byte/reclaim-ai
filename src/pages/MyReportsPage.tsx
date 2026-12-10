import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Globe, MapPin, Plus, Search, Sparkles, Trash2, User } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/Button';
import { Badge, statusTone } from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';
import { api } from '@/lib/api';
import { formatRelativeTime, formatStatusLabel } from '@/lib/utils';
import type { ItemReport } from '@/types';

export default function MyReportsPage() {
  const [scope, setScope] = useState<'public' | 'mine'>('public');
  const [reports, setReports] = useState<ItemReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<'all' | 'lost' | 'found'>('all');
  const [search, setSearch] = useState('');
  const navigate = useNavigate();
  const { toast } = useToast();

  const loadReports = async (targetScope: 'public' | 'mine' = scope) => {
    setLoading(true);
    try {
      const res = await api.get<{ reports: ItemReport[] }>(`/api/reports?scope=${targetScope}`);
      setReports(res.reports);
    } catch {
      toast({ title: 'Unable to load reports', tone: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports(scope);
  }, [scope]);

  const handleDelete = async (id: string, title: string) => {
    if (!window.confirm(`Remove "${title}" permanently?`)) return;
    try {
      await api.delete(`/api/reports/${id}`);
      setReports((prev) => prev.filter((r) => r.id !== id));
      toast({ title: 'Report removed', tone: 'info' });
    } catch {
      toast({ title: 'Unable to delete report', tone: 'error' });
    }
  };

  const visible = reports.filter((r) => {
    if (filterType !== 'all' && r.type !== filterType) return false;
    if (search.trim()) {
      const hay = `${r.title} ${r.category} ${r.location_area} ${r.color}`.toLowerCase();
      return hay.includes(search.toLowerCase());
    }
    return true;
  });

  return (
    <AppShell title="Reports & Community">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#FAFAFA]">
              {scope === 'public' ? 'Live Campus Lost & Found Feed' : 'Your Lost & Found Reports'}
            </h2>
            <p className="text-[14px] text-[#A1A1AA] mt-1">
              {scope === 'public'
                ? 'Real-time items reported by everyone across campus — spot something you found or lost to reconnect it fast.'
                : "Track live matching progress and recovery status for everything you've reported."}
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <Button variant="secondary" size="sm" onClick={() => navigate('/report/found')}>
              Report Found
            </Button>
            <Button size="sm" onClick={() => navigate('/report/lost')}>
              <Plus className="w-3.5 h-3.5" />
              Report Lost
            </Button>
          </div>
        </div>

        {/* Scope & Filter Bar */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex p-1 rounded-xl bg-[#111114] border border-[#27272A]">
              <button
                onClick={() => setScope('public')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[13px] font-medium transition-all ${
                  scope === 'public' ? 'bg-violet-500/20 text-violet-200 border border-violet-500/30' : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                Community Live
              </button>
              <button
                onClick={() => setScope('mine')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[13px] font-medium transition-all ${
                  scope === 'mine' ? 'bg-[#1D1D24] text-[#FAFAFA]' : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                My Reports
              </button>
            </div>

            <div className="inline-flex p-1 rounded-xl bg-[#111114] border border-[#27272A]">
              {(['all', 'lost', 'found'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setFilterType(t)}
                  className={`px-3.5 py-1.5 rounded-lg text-[13px] font-medium capitalize transition-all ${
                    filterType === t ? 'bg-[#1D1D24] text-[#FAFAFA]' : 'text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="relative sm:w-72">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter reports..."
              className="w-full h-10 pl-10 pr-3.5 rounded-xl bg-[#111114] border border-[#27272A] text-[13.5px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-violet-500/50"
            />
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-64 rounded-2xl bg-[#111114] border border-[#27272A] animate-pulse" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="rounded-2xl bg-[#111114] border border-[#27272A] p-12 text-center">
            <Sparkles className="w-7 h-7 text-violet-400 mx-auto mb-3" />
            <h3 className="font-display text-lg font-semibold text-[#FAFAFA]">No reports found</h3>
            <p className="text-[14px] text-[#A1A1AA] mt-1 max-w-sm mx-auto">
              Start by reporting a lost item or logging something you found.
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <Button size="sm" onClick={() => navigate('/report/lost')}>
                Report Lost Item
              </Button>
              <Button variant="secondary" size="sm" onClick={() => navigate('/report/found')}>
                Report Found Item
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {visible.map((rep) => (
              <div
                key={rep.id}
                className="group rounded-2xl bg-[#111114] border border-[#27272A] hover:border-[#3F3F46] transition-all overflow-hidden flex flex-col"
              >
                <div className="h-44 bg-[#0D0D11] relative overflow-hidden">
                  {rep.images[0]?.url ? (
                    <img
                      src={rep.images[0].url}
                      alt={rep.title}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#52525B]">
                      <Sparkles className="w-7 h-7" />
                    </div>
                  )}
                  <div className="absolute top-3 left-3 flex items-center gap-1.5">
                    <Badge tone={rep.type === 'lost' ? 'amber' : 'green'}>
                      {rep.type === 'lost' ? 'Lost' : 'Found'}
                    </Badge>
                    <Badge tone={statusTone(rep.status)} dot>
                      {formatStatusLabel(rep.status)}
                    </Badge>
                  </div>
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <p className="font-mono text-[11px] text-[#71717A] uppercase tracking-wider">{rep.category}</p>
                    <h3 className="font-display text-[16.5px] font-semibold text-[#FAFAFA] mt-1">
                      {rep.title}
                    </h3>
                    <p className="text-[13px] text-[#A1A1AA] mt-1.5 line-clamp-2 leading-relaxed">
                      {rep.description}
                    </p>
                    <div className="mt-3 flex items-center gap-2 text-[12px] text-[#71717A]">
                      <MapPin className="w-3.5 h-3.5" />
                      <span className="truncate">{rep.location_area}</span>
                      <span>•</span>
                      <span>{formatRelativeTime(rep.event_date)}</span>
                    </div>
                  </div>

                  <div className="mt-4 pt-4 border-t border-white/[0.06] flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      className="flex-1"
                      onClick={() => navigate(`/items/${rep.id}`)}
                    >
                      View Details
                      <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                    </Button>
                    {!rep.is_owner && rep.type === 'lost' && (
                      <Button
                        variant="accent"
                        size="sm"
                        onClick={() => {
                          const qs = new URLSearchParams();
                          if (rep.location_lat && rep.location_lng) {
                            qs.set('lat', String(rep.location_lat));
                            qs.set('lng', String(rep.location_lng));
                            qs.set('name', rep.location_area);
                            qs.set('address', rep.location_address || rep.location_area);
                          }
                          navigate(`/report/found?${qs.toString()}`);
                        }}
                      >
                        I Found This
                      </Button>
                    )}
                    {rep.is_owner && (
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDelete(rep.id, rep.title)}
                        title="Delete report"
                      >
                        <Trash2 className="w-4 h-4 text-[#71717A] hover:text-red-400" />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
