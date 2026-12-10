import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  ShieldCheck,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/Button';
import { Badge, statusTone } from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';
import { api } from '@/lib/api';
import { formatStatusLabel } from '@/lib/utils';

interface VerificationData {
  session: {
    id: string;
    match_id: string;
    status: string;
    confidence_score: number;
    evaluator_notes: string;
    questions: Array<{ id: string; question: string; hint: string }>;
    answers: Array<{ questionId: string; answer: string }>;
  } | null;
  match: {
    id: string;
    overall_score: number;
    lost_title: string;
    found_title: string;
    category: string;
    location: string;
    date: string;
    image_url: string | null;
    can_submit: boolean;
  };
  recoveryCaseId: string | null;
}

export default function VerificationPage() {
  const { matchId } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [data, setData] = useState<VerificationData | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loadSession = async () => {
    if (!matchId) return;
    setLoading(true);
    try {
      const res = await api.get<VerificationData>(`/api/verification/match/${matchId}`);
      setData(res);
      if (res.session?.answers?.length) {
        const mapped: Record<string, string> = {};
        for (const a of res.session.answers) mapped[a.questionId] = a.answer;
        setAnswers(mapped);
      }
    } catch (err) {
      toast({ title: 'Unable to open verification', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSession();
  }, [matchId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.session) return;
    const payload = data.session.questions.map((q) => ({
      questionId: q.id,
      answer: (answers[q.id] || '').trim(),
    }));
    if (payload.some((p) => !p.answer)) {
      toast({ title: 'Please answer every question', tone: 'error' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post<{
        status: string;
        confidence: number;
        notes: string;
        recoveryCaseId: string | null;
      }>(`/api/verification/${data.session.id}/submit`, { answers: payload });

      if (res.status === 'verified') {
        toast({ title: 'Ownership verified!', description: 'You can now arrange handover.', tone: 'success' });
      } else if (res.status === 'escalated') {
        toast({ title: 'Sent for coordinator review', description: 'Partial match detected.', tone: 'info' });
      } else {
        toast({ title: 'Details did not match', description: 'Please double-check your answers.', tone: 'error' });
      }
      await loadSession();
    } catch (err) {
      toast({ title: 'Verification error', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <AppShell title="Ownership Verification">
        <div className="max-w-2xl mx-auto h-96 rounded-2xl bg-[#111114] border border-[#27272A] animate-pulse" />
      </AppShell>
    );
  }

  if (!data) {
    return (
      <AppShell title="Ownership Verification">
        <div className="max-w-xl mx-auto rounded-2xl bg-[#111114] border border-[#27272A] p-10 text-center">
          <p className="text-[#A1A1AA]">Verification session is unavailable.</p>
          <Button className="mt-4" onClick={() => navigate('/matches')}>
            Back to Matches
          </Button>
        </div>
      </AppShell>
    );
  }

  const session = data.session;

  return (
    <AppShell title="Ownership Verification">
      <div className="max-w-2xl mx-auto space-y-6">
        <button
          onClick={() => navigate('/matches')}
          className="inline-flex items-center gap-1.5 text-[13.5px] text-[#A1A1AA] hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Matches
        </button>

        {/* Limited Found Item Summary Card */}
        <div className="rounded-2xl bg-[#111114] border border-[#27272A] p-5 flex items-center gap-4">
          {data.match.image_url ? (
            <img
              src={data.match.image_url}
              alt={data.match.found_title}
              className="w-20 h-20 rounded-xl object-cover border border-white/10 shrink-0"
            />
          ) : (
            <div className="w-20 h-20 rounded-xl bg-[#18181F] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-7 h-7 text-violet-400" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="violet">{data.match.overall_score}% AI Match</Badge>
              {session && (
                <Badge tone={statusTone(session.status)} dot>
                  {formatStatusLabel(session.status)}
                </Badge>
              )}
            </div>
            <h2 className="font-display text-xl font-semibold text-[#FAFAFA] mt-1.5 truncate">
              {data.match.found_title}
            </h2>
            <p className="text-[13px] text-[#A1A1AA] flex items-center gap-1.5 mt-0.5">
              <MapPin className="w-3.5 h-3.5 text-emerald-400" />
              {data.match.location}
            </p>
          </div>
        </div>

        {/* Status Outcomes */}
        {session?.status === 'verified' && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-7 text-center"
          >
            <CheckCircle2 className="w-11 h-11 text-emerald-400 mx-auto" />
            <h3 className="font-display text-2xl font-semibold text-[#FAFAFA] mt-4">Ownership Verified</h3>
            <p className="text-[14.5px] text-emerald-100/80 mt-2 max-w-md mx-auto leading-relaxed">
              {session.evaluator_notes}
            </p>
            {data.recoveryCaseId && (
              <Button
                size="lg"
                className="mt-6"
                onClick={() => navigate(`/recovery/${data.recoveryCaseId}`)}
              >
                Coordinate Handover
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
              </Button>
            )}
          </motion.div>
        )}

        {session?.status === 'escalated' && (
          <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-6 flex items-start gap-3.5">
            <Clock className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="font-display text-lg font-semibold text-[#FAFAFA]">Escalated for Human Review</h3>
              <p className="text-[14px] text-[#D4D4D8] mt-1 leading-relaxed">{session.evaluator_notes}</p>
              <p className="text-[12.5px] text-[#A1A1AA] mt-2">
                A campus recovery coordinator will review your submission and follow up shortly.
              </p>
            </div>
          </div>
        )}

        {session?.status === 'rejected' && (
          <div className="rounded-2xl bg-red-500/10 border border-red-500/30 p-5 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <div>
              <h4 className="font-display text-base font-semibold text-[#FAFAFA]">Verification didn&apos;t match</h4>
              <p className="text-[13.5px] text-red-200/80 mt-1">{session.evaluator_notes}</p>
            </div>
          </div>
        )}

        {/* Verification Q&A Form */}
        {session && session.status !== 'verified' && data.match.can_submit && (
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl bg-[#111114] border border-[#27272A] p-6 sm:p-7 space-y-5"
          >
            <div className="flex items-start gap-3 pb-4 border-b border-white/[0.06]">
              <div className="w-9 h-9 rounded-xl bg-violet-500/15 border border-violet-500/30 flex items-center justify-center text-violet-300 shrink-0">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-display text-lg font-semibold text-[#FAFAFA]">
                  Confirm private item details
                </h3>
                <p className="text-[13.5px] text-[#A1A1AA] mt-0.5 leading-relaxed">
                  These questions were generated directly from the finder&apos;s sealed notes. Only the genuine owner will know the answers.
                </p>
              </div>
            </div>

            {session.questions.map((q, idx) => (
              <div key={q.id} className="space-y-2">
                <label className="block text-[14.5px] font-medium text-[#FAFAFA]">
                  {idx + 1}. {q.question}
                </label>
                <p className="text-[12.5px] text-[#71717A]">{q.hint}</p>
                <textarea
                  required
                  rows={2}
                  value={answers[q.id] || ''}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  placeholder="Share specific details..."
                  className="w-full p-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-violet-500/60 resize-none"
                />
              </div>
            ))}

            <div className="pt-2 flex justify-end">
              <Button type="submit" variant="accent" size="lg" loading={submitting}>
                <ShieldCheck className="w-4 h-4" />
                Submit Verification Answers
              </Button>
            </div>
          </form>
        )}
      </div>
    </AppShell>
  );
}
