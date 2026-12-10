import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Lock,
  MapPin,
  ShieldCheck,
  Sparkles,
  Tag,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/Button';
import { Badge, statusTone } from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';
import { api } from '@/lib/api';
import { formatRelativeTime, formatStatusLabel } from '@/lib/utils';
import type { ItemReport } from '@/types';

interface RelatedMatch {
  id: string;
  overall_score: number;
  image_score: number;
  description_score: number;
  location_score: number;
  time_score: number;
  summary_reason: string;
  explanation: string[];
  status: string;
  lost_title: string;
  found_title: string;
  can_verify: boolean;
  verification: { id: string; status: string; confidence_score: number } | null;
  recovery: { id: string; status: string } | null;
}

export default function ItemDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [report, setReport] = useState<ItemReport | null>(null);
  const [matches, setMatches] = useState<RelatedMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeImage, setActiveImage] = useState(0);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    api
      .get<{ report: ItemReport; matches: RelatedMatch[] }>(`/api/reports/${id}`)
      .then((res) => {
        setReport(res.report);
        setMatches(res.matches);
      })
      .catch(() => toast({ title: 'Report not found', tone: 'error' }))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <AppShell title="Item Details">
        <div className="h-96 rounded-2xl bg-[#111114] border border-[#27272A] animate-pulse" />
      </AppShell>
    );
  }

  if (!report) {
    return (
      <AppShell title="Item Details">
        <div className="rounded-2xl bg-[#111114] border border-[#27272A] p-12 text-center">
          <p className="text-[#A1A1AA]">This report could not be found.</p>
          <Button className="mt-4" onClick={() => navigate('/dashboard')}>
            Back to Overview
          </Button>
        </div>
      </AppShell>
    );
  }

  const primaryMatch = matches[0];

  return (
    <AppShell title="Item Details">
      <div className="space-y-6">
        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 text-[13.5px] text-[#A1A1AA] hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Large Item Image Gallery */}
          <div className="lg:col-span-5 space-y-3">
            <div className="aspect-square rounded-2xl bg-[#111114] border border-[#27272A] overflow-hidden">
              {report.images[activeImage]?.url ? (
                <img
                  src={report.images[activeImage].url}
                  alt={report.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-[#52525B]">
                  <Sparkles className="w-9 h-9 mb-2" />
                  <span className="text-sm">No image uploaded</span>
                </div>
              )}
            </div>

            {report.images.length > 1 && (
              <div className="flex gap-2.5 overflow-x-auto">
                {report.images.map((img, i) => (
                  <button
                    key={img.id}
                    onClick={() => setActiveImage(i)}
                    className={`w-16 h-16 rounded-xl overflow-hidden border transition-all shrink-0 ${
                      activeImage === i ? 'border-violet-500' : 'border-[#27272A] opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img src={img.url} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right: Structured Details & Match Actions */}
          <div className="lg:col-span-7 space-y-5">
            <div className="rounded-2xl bg-[#111114] border border-[#27272A] p-6">
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <Badge tone={report.type === 'lost' ? 'amber' : 'green'}>
                  {report.type === 'lost' ? 'Lost Item' : 'Found Item'}
                </Badge>
                <Badge tone={statusTone(report.status)} dot>
                  {formatStatusLabel(report.status)}
                </Badge>
                <Badge tone="neutral">{report.category}</Badge>
              </div>

              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#FAFAFA]">
                {report.title}
              </h2>
              <p className="text-[15px] text-[#A1A1AA] mt-3 leading-relaxed">{report.description}</p>

              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-[13.5px]">
                <div className="p-3.5 rounded-xl bg-[#151519] border border-white/[0.05] flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-violet-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-[12px] text-[#71717A]">Location</p>
                    <p className="text-[#FAFAFA] font-medium">{report.location_area}</p>
                    <p className="text-[12px] text-[#A1A1AA]">
                      {report.location_detail || report.location_campus}
                    </p>
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-[#151519] border border-white/[0.05] flex items-start gap-2.5">
                  <Calendar className="w-4 h-4 text-violet-400 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-[12px] text-[#71717A]">Reported window</p>
                    <p className="text-[#FAFAFA] font-medium">
                      {new Date(report.event_date).toLocaleDateString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </p>
                    <p className="text-[12px] text-[#A1A1AA]">{formatRelativeTime(report.event_date)}</p>
                  </div>
                </div>
              </div>

              {(report.brand || report.color || report.distinguishing_features) && (
                <div className="mt-4 pt-4 border-t border-white/[0.06] grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px]">
                  {report.brand && (
                    <div>
                      <span className="text-[#71717A]">Brand</span>
                      <p className="text-[#FAFAFA] font-medium mt-0.5">{report.brand}</p>
                    </div>
                  )}
                  {report.color && (
                    <div>
                      <span className="text-[#71717A]">Color</span>
                      <p className="text-[#FAFAFA] font-medium mt-0.5">{report.color}</p>
                    </div>
                  )}
                  {report.distinguishing_features && (
                    <div className="sm:col-span-3">
                      <span className="text-[#71717A]">Distinguishing features</span>
                      <p className="text-[#D4D4D8] mt-0.5">{report.distinguishing_features}</p>
                    </div>
                  )}
                </div>
              )}

              {report.ai_tags.length > 0 && (
                <div className="mt-4 flex flex-wrap items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-[#71717A] mr-1" />
                  {report.ai_tags.slice(0, 7).map((tag) => (
                    <span
                      key={tag}
                      className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.07] text-[#A1A1AA]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              {/* Privacy shield indicator for Found items */}
              {report.type === 'found' && report.has_private_verification && !report.is_owner && (
                <div className="mt-5 p-4 rounded-xl bg-violet-500/8 border border-violet-500/20 flex items-start gap-3">
                  <Lock className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
                  <p className="text-[13px] text-[#D4D4D8] leading-relaxed">
                    Sensitive identifying details are sealed in the verification vault until ownership is confirmed.
                  </p>
                </div>
              )}
            </div>

            {/* AI Compatibility & Recovery Action Card */}
            {primaryMatch && (
              <div className="rounded-2xl bg-[#13121A] border border-violet-500/35 p-6 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-violet-300">
                      <Sparkles className="w-3.5 h-3.5" />
                      AI Match Connected
                    </div>
                    <h3 className="font-display text-xl font-semibold text-[#FAFAFA] mt-1">
                      {primaryMatch.overall_score}% Compatibility
                    </h3>
                  </div>
                  <Badge tone={statusTone(primaryMatch.status)} dot>
                    {formatStatusLabel(primaryMatch.status)}
                  </Badge>
                </div>

                <ul className="space-y-1.5">
                  {primaryMatch.explanation.map((line, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-[13.5px] text-[#D4D4D8]">
                      <CheckCircle2 className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>

                <div className="pt-2 flex flex-wrap items-center gap-3">
                  {primaryMatch.recovery?.id ? (
                    <Button size="md" onClick={() => navigate(`/recovery/${primaryMatch.recovery!.id}`)}>
                      Open Recovery Coordination
                      <ArrowRight className="w-4 h-4" />
                    </Button>
                  ) : primaryMatch.can_verify ? (
                    <Button variant="accent" size="md" onClick={() => navigate(`/verify/${primaryMatch.id}`)}>
                      <ShieldCheck className="w-4 h-4" />
                      Verify Ownership
                    </Button>
                  ) : (
                    <Button variant="secondary" size="md" onClick={() => navigate('/matches')}>
                      View Match Comparison
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
