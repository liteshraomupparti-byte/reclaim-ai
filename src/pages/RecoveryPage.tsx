import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  MapPin,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/Button';
import { Badge, statusTone } from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { formatRelativeTime, formatStatusLabel } from '@/lib/utils';
import type { RecoveryCase } from '@/types';

export default function RecoveryPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [rc, setRc] = useState<RecoveryCase | null>(null);
  const [loading, setLoading] = useState(true);

  const [location, setLocation] = useState('');
  const [time, setTime] = useState('');
  const [notes, setNotes] = useState('');
  const [savingHandover, setSavingHandover] = useState(false);

  const [msgText, setMsgText] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const loadCase = async () => {
    if (!id) return;
    try {
      const res = await api.get<{ recoveryCase: RecoveryCase }>(`/api/recovery/${id}`);
      setRc(res.recoveryCase);
      setLocation(res.recoveryCase.handover_location || '');
      setTime(res.recoveryCase.handover_time || '');
      setNotes(res.recoveryCase.handover_notes || '');
    } catch {
      toast({ title: 'Recovery case not found', tone: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCase();
  }, [id]);

  const handleSaveHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rc) return;
    setSavingHandover(true);
    try {
      await api.patch(`/api/recovery/${rc.id}/handover`, {
        handover_location: location,
        handover_time: time,
        handover_notes: notes,
      });
      toast({ title: 'Handover scheduled', description: 'Both parties have been notified.', tone: 'success' });
      await loadCase();
    } catch (err) {
      toast({ title: 'Could not update handover', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setSavingHandover(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rc || !msgText.trim()) return;
    setSendingMsg(true);
    try {
      await api.post(`/api/recovery/${rc.id}/messages`, { text: msgText.trim() });
      setMsgText('');
      await loadCase();
    } catch {
      toast({ title: 'Unable to send message', tone: 'error' });
    } finally {
      setSendingMsg(false);
    }
  };

  const handleConfirm = async () => {
    if (!rc) return;
    setConfirming(true);
    try {
      const res = await api.post<{ fullyRecovered: boolean }>(`/api/recovery/${rc.id}/confirm`, {});
      toast({
        title: res.fullyRecovered ? 'Item marked recovered!' : 'Your confirmation is recorded',
        description: res.fullyRecovered
          ? 'Both owner and finder confirmed handover.'
          : 'Waiting on the other party to confirm handover.',
        tone: 'success',
      });
      await loadCase();
    } catch {
      toast({ title: 'Unable to confirm handover', tone: 'error' });
    } finally {
      setConfirming(false);
    }
  };

  if (loading) {
    return (
      <AppShell title="Recovery Coordination">
        <div className="h-96 rounded-2xl bg-[#111114] border border-[#27272A] animate-pulse" />
      </AppShell>
    );
  }

  if (!rc) {
    return (
      <AppShell title="Recovery Coordination">
        <div className="rounded-2xl bg-[#111114] border border-[#27272A] p-12 text-center">
          <p className="text-[#A1A1AA]">Recovery case unavailable.</p>
          <Button className="mt-4" onClick={() => navigate('/dashboard')}>
            Return to Overview
          </Button>
        </div>
      </AppShell>
    );
  }

  const alreadyConfirmedByMe =
    (rc.viewer_role === 'owner' && rc.owner_confirmed) ||
    (rc.viewer_role === 'finder' && rc.finder_confirmed);

  return (
    <AppShell title="Recovery Coordination">
      <div className="space-y-6">
        <button
          onClick={() => navigate('/matches')}
          className="inline-flex items-center gap-1.5 text-[13.5px] text-[#A1A1AA] hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Matches
        </button>

        {/* Top Summary Banner */}
        <div className="rounded-2xl bg-[#111114] border border-[#27272A] p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            {rc.image_url ? (
              <img
                src={rc.image_url}
                alt={rc.found_title}
                className="w-18 h-18 rounded-xl object-cover border border-white/10 shrink-0"
              />
            ) : (
              <div className="w-18 h-18 rounded-xl bg-[#18181F] flex items-center justify-center shrink-0">
                <Sparkles className="w-6 h-6 text-violet-400" />
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="green" dot>
                  Ownership Verified
                </Badge>
                <Badge tone={statusTone(rc.status)}>{formatStatusLabel(rc.status)}</Badge>
              </div>
              <h2 className="font-display text-2xl font-semibold text-[#FAFAFA] mt-1.5">{rc.lost_title}</h2>
              <p className="text-[13.5px] text-[#A1A1AA] mt-0.5">
                Owner: <span className="text-[#FAFAFA]">{rc.owner_name}</span> • Finder:{' '}
                <span className="text-[#FAFAFA]">{rc.finder_name}</span>
              </p>
            </div>
          </div>

          {rc.status === 'recovered' ? (
            <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-medium text-[14px]">
              <CheckCircle2 className="w-5 h-5" />
              Successfully Recovered
            </div>
          ) : (
            <Button
              variant={alreadyConfirmedByMe ? 'secondary' : 'primary'}
              size="lg"
              disabled={alreadyConfirmedByMe}
              loading={confirming}
              onClick={handleConfirm}
            >
              <CheckCircle2 className="w-4 h-4" />
              {alreadyConfirmedByMe ? 'Waiting for Other Party' : 'Confirm Item Handed Over'}
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Handover Arrangement & Dual Confirmation */}
          <div className="lg:col-span-7 space-y-6">
            <form
              onSubmit={handleSaveHandover}
              className="rounded-2xl bg-[#111114] border border-[#27272A] p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-semibold text-[#FAFAFA]">Handover Arrangement</h3>
                <ShieldCheck className="w-4.5 h-4.5 text-emerald-400" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">
                    Safe meeting spot
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      required
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="e.g., Central Library Main Desk"
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] focus:outline-none focus:border-violet-500/60"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">
                    Proposed date &amp; time
                  </label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      required
                      value={time}
                      onChange={(e) => setTime(e.target.value)}
                      placeholder="e.g., Today at 3:30 PM"
                      className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] focus:outline-none focus:border-violet-500/60"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Handover notes</label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Any helpful instructions for pickup"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] focus:outline-none focus:border-violet-500/60"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <div className="flex items-center gap-4 text-[12.5px]">
                  <span className={rc.owner_confirmed ? 'text-emerald-400' : 'text-[#71717A]'}>
                    {rc.owner_confirmed ? '✓ Owner confirmed' : '○ Owner pending'}
                  </span>
                  <span className={rc.finder_confirmed ? 'text-emerald-400' : 'text-[#71717A]'}>
                    {rc.finder_confirmed ? '✓ Finder confirmed' : '○ Finder pending'}
                  </span>
                </div>
                {rc.status !== 'recovered' && (
                  <Button type="submit" variant="secondary" size="sm" loading={savingHandover}>
                    Save Handover Plan
                  </Button>
                )}
              </div>
            </form>

            {/* Direct Coordination Chat */}
            <div className="rounded-2xl bg-[#111114] border border-[#27272A] overflow-hidden flex flex-col">
              <div className="px-6 py-4 border-b border-white/[0.06]">
                <h3 className="font-display text-base font-semibold text-[#FAFAFA]">Direct Handover Chat</h3>
                <p className="text-[12.5px] text-[#71717A]">
                  Private channel between verified owner and finder.
                </p>
              </div>

              <div className="p-5 space-y-3 max-h-72 overflow-y-auto">
                {rc.messages.length === 0 ? (
                  <p className="text-[13.5px] text-[#71717A] text-center py-6">
                    Send a quick message to confirm meetup details.
                  </p>
                ) : (
                  rc.messages.map((m) => {
                    const isMine = m.sender_id === user?.id;
                    return (
                      <div key={m.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-[13.5px] ${
                            isMine
                              ? 'bg-violet-500/20 border border-violet-500/35 text-[#FAFAFA]'
                              : 'bg-[#18181E] border border-[#27272A] text-[#D4D4D8]'
                          }`}
                        >
                          <p className="text-[11px] text-[#A1A1AA] mb-0.5">{m.sender_name}</p>
                          <p>{m.text}</p>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <form
                onSubmit={handleSendMessage}
                className="p-3.5 border-t border-white/[0.06] flex items-center gap-2 bg-[#0D0D10]"
              >
                <input
                  value={msgText}
                  onChange={(e) => setMsgText(e.target.value)}
                  placeholder="Write a message..."
                  className="flex-1 h-10 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-violet-500/50"
                />
                <Button type="submit" variant="accent" size="md" loading={sendingMsg}>
                  <Send className="w-4 h-4" />
                </Button>
              </form>
            </div>
          </div>

          {/* Right: Recovery Timeline */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl bg-[#111114] border border-[#27272A] p-6">
              <h3 className="font-display text-lg font-semibold text-[#FAFAFA] mb-5">Recovery Timeline</h3>
              <div className="space-y-5 relative before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-px before:bg-white/[0.08]">
                {rc.timeline.map((event, idx) => (
                  <div key={idx} className="relative pl-7">
                    <span
                      className={`w-4.5 h-4.5 rounded-full border absolute left-0 top-0.5 flex items-center justify-center ${
                        idx === rc.timeline.length - 1
                          ? 'bg-violet-500/25 border-violet-400'
                          : 'bg-[#151519] border-[#3F3F46]'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          idx === rc.timeline.length - 1 ? 'bg-violet-300' : 'bg-zinc-400'
                        }`}
                      />
                    </span>
                    <p className="text-[14px] font-medium text-[#FAFAFA] leading-snug">{event.label}</p>
                    <p className="text-[12px] text-[#71717A] mt-0.5">
                      {event.actor} • {formatRelativeTime(event.timestamp)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
