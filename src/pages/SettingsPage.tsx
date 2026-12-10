import React, { useState } from 'react';
import { Bell, CheckCircle2, Shield, User as UserIcon } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/components/ui/Toast';
import { api } from '@/lib/api';
import { CAMPUSES } from '@/lib/utils';

export default function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const { toast } = useToast();

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [campus, setCampus] = useState(user?.campus || CAMPUSES[0]);
  const [preferredContact, setPreferredContact] = useState<'in_app' | 'email' | 'phone'>(
    user?.preferred_contact || 'in_app'
  );
  const [emailAlerts, setEmailAlerts] = useState(Boolean(user?.email_notifications ?? 1));
  const [pushAlerts, setPushAlerts] = useState(Boolean(user?.push_notifications ?? 1));
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.patch('/api/auth/profile', {
        name: name.trim(),
        phone: phone.trim(),
        campus,
        preferred_contact: preferredContact,
        email_notifications: emailAlerts,
        push_notifications: pushAlerts,
      });
      await refreshUser();
      toast({ title: 'Preferences saved', tone: 'success' });
    } catch (err) {
      toast({ title: 'Unable to save profile', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell title="Settings">
      <div className="max-w-2xl mx-auto space-y-6">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#FAFAFA]">Profile &amp; Preferences</h2>
          <p className="text-[14px] text-[#A1A1AA] mt-1">
            Control your campus defaults, contact channel, and match alert preferences.
          </p>
        </div>

        <form onSubmit={handleSave} className="space-y-6">
          <section className="rounded-2xl bg-[#111114] border border-[#27272A] p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#FAFAFA]">
              <UserIcon className="w-4 h-4 text-violet-400" />
              <h3 className="font-display text-base font-semibold">Personal details</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Full name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] focus:outline-none focus:border-violet-500/60"
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Email</label>
                <input
                  disabled
                  value={user?.email || ''}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#0D0D10] border border-[#27272A] text-[14px] text-[#71717A] cursor-not-allowed"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Phone (optional)</label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1 (555) 000-0000"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] focus:outline-none focus:border-violet-500/60"
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Default campus</label>
                <select
                  value={campus}
                  onChange={(e) => setCampus(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] focus:outline-none focus:border-violet-500/60"
                >
                  {CAMPUSES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">
                Preferred handover contact method
              </label>
              <select
                value={preferredContact}
                onChange={(e) => setPreferredContact(e.target.value as 'in_app' | 'email' | 'phone')}
                className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] focus:outline-none focus:border-violet-500/60"
              >
                <option value="in_app">Private in-app coordination chat</option>
                <option value="email">Verified email exchange</option>
                <option value="phone">Phone / SMS after verification</option>
              </select>
            </div>
          </section>

          <section className="rounded-2xl bg-[#111114] border border-[#27272A] p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#FAFAFA]">
              <Bell className="w-4 h-4 text-violet-400" />
              <h3 className="font-display text-base font-semibold">Notifications</h3>
            </div>

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-[14px] font-medium text-[#FAFAFA]">In-app real-time alerts</p>
                <p className="text-[12.5px] text-[#71717A]">Instant banners when a compatible match appears</p>
              </div>
              <input
                type="checkbox"
                checked={pushAlerts}
                onChange={(e) => setPushAlerts(e.target.checked)}
                className="w-4 h-4 accent-violet-500"
              />
            </label>

            <label className="flex items-center justify-between gap-4 cursor-pointer pt-3 border-t border-white/[0.06]">
              <div>
                <p className="text-[14px] font-medium text-[#FAFAFA]">Email match summaries</p>
                <p className="text-[12.5px] text-[#71717A]">Receive updates on verification and handover milestones</p>
              </div>
              <input
                type="checkbox"
                checked={emailAlerts}
                onChange={(e) => setEmailAlerts(e.target.checked)}
                className="w-4 h-4 accent-violet-500"
              />
            </label>
          </section>

          <section className="rounded-2xl bg-[#111114] border border-[#27272A] p-5 flex items-start gap-3">
            <Shield className="w-4.5 h-4.5 text-emerald-400 shrink-0 mt-0.5" />
            <p className="text-[13px] text-[#A1A1AA] leading-relaxed">
              Your contact information is never shared publicly. Only verified recovery partners can coordinate handover with you.
            </p>
          </section>

          <div className="flex justify-end">
            <Button type="submit" size="lg" loading={saving}>
              <CheckCircle2 className="w-4 h-4" />
              Save Changes
            </Button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}
