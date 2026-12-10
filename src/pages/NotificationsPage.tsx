import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Bell, CheckCheck, Sparkles } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/components/ui/Toast';
import { api } from '@/lib/api';
import { formatRelativeTime } from '@/lib/utils';
import type { NotificationItem } from '@/types';

export default function NotificationsPage() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const { refreshNotifications } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get<{ notifications: NotificationItem[] }>('/api/notifications');
      setItems(res.notifications);
    } catch {
      toast({ title: 'Unable to load notifications', tone: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (n: NotificationItem) => {
    if (!n.read) {
      await api.patch(`/api/notifications/${n.id}/read`);
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      refreshNotifications();
    }
    if (n.action_url) navigate(n.action_url);
  };

  const markAllRead = async () => {
    await api.post('/api/notifications/mark-all-read');
    setItems((prev) => prev.map((x) => ({ ...x, read: true })));
    refreshNotifications();
    toast({ title: 'All caught up', tone: 'info' });
  };

  const visible = filter === 'unread' ? items.filter((i) => !i.read) : items;

  return (
    <AppShell title="Notifications">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#FAFAFA]">Notifications</h2>
            <p className="text-[14px] text-[#A1A1AA] mt-1">
              Real-time alerts for matches, verifications, and handover updates.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={markAllRead}>
            <CheckCheck className="w-4 h-4" />
            Mark all read
          </Button>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-[#111114] border border-[#27272A]">
          {(['all', 'unread'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setFilter(tab)}
              className={`px-4 py-1.5 rounded-lg text-[13px] font-medium capitalize transition-all ${
                filter === tab ? 'bg-[#1D1D24] text-[#FAFAFA]' : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="rounded-2xl bg-[#111114] border border-[#27272A] divide-y divide-white/[0.06] overflow-hidden">
          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-16 rounded-xl bg-white/[0.04] animate-pulse" />
              ))}
            </div>
          ) : visible.length === 0 ? (
            <div className="p-12 text-center">
              <Bell className="w-7 h-7 text-[#71717A] mx-auto mb-3" />
              <p className="font-display text-base font-semibold text-[#FAFAFA]">No notifications here</p>
              <p className="text-[13.5px] text-[#A1A1AA] mt-1">
                We&apos;ll notify you the moment a compatible item appears.
              </p>
            </div>
          ) : (
            visible.map((n) => (
              <div
                key={n.id}
                className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                  n.read ? 'bg-transparent' : 'bg-violet-500/[0.04]'
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 border ${
                      n.read
                        ? 'bg-[#18181D] border-white/[0.06] text-[#71717A]'
                        : 'bg-violet-500/15 border-violet-500/30 text-violet-300'
                    }`}
                  >
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="text-[14.5px] font-medium text-[#FAFAFA]">{n.title}</h3>
                      {!n.read && <span className="w-2 h-2 rounded-full bg-violet-400" />}
                    </div>
                    <p className="text-[13.5px] text-[#A1A1AA] mt-1 leading-relaxed">{n.body}</p>
                    <span className="inline-block font-mono text-[11px] text-[#71717A] mt-1.5">
                      {formatRelativeTime(n.created_at)}
                    </span>
                  </div>
                </div>

                {n.action_url && (
                  <Button variant="secondary" size="sm" onClick={() => markRead(n)} className="shrink-0">
                    {n.action_label || 'Open'}
                    <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </AppShell>
  );
}
