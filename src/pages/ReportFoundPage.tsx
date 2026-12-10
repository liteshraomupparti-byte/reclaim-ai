import React, { useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  Lock,
  MapPin,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/Button';
import { LocationPicker, type SelectedLocation } from '@/components/maps/LocationPicker';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { syncReportToFirestore } from '@/lib/firestoreSync';
import { CAMPUS_LANDMARKS } from '@/lib/googleMaps';
import { CAMPUS_AREAS, CAMPUSES, CATEGORIES } from '@/lib/utils';

export default function ReportFoundPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const paramLat = Number(searchParams.get('lat'));
  const paramLng = Number(searchParams.get('lng'));
  const hasParamCoords = Number.isFinite(paramLat) && Number.isFinite(paramLng) && paramLat !== 0 && paramLng !== 0;

  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Wallet');
  const [description, setDescription] = useState('');
  const [brand, setBrand] = useState('');
  const [color, setColor] = useState('');
  const [features, setFeatures] = useState('');

  // Sealed private details used ONLY for AI ownership verification
  const [privateContents, setPrivateContents] = useState('');
  const [privateMark, setPrivateMark] = useState('');
  const [privateSecret, setPrivateSecret] = useState('');

  const [campus, setCampus] = useState(user?.campus || CAMPUSES[0]);
  const [area, setArea] = useState(CAMPUS_AREAS[1]);
  const [locationDetail, setLocationDetail] = useState('');
  const [pinnedLocation, setPinnedLocation] = useState<SelectedLocation | null>(
    hasParamCoords
      ? {
          lat: paramLat,
          lng: paramLng,
          name: searchParams.get('name') || CAMPUS_LANDMARKS[0].name,
          address: searchParams.get('address') || CAMPUS_LANDMARKS[0].address,
        }
      : {
          lat: CAMPUS_LANDMARKS[0].lat,
          lng: CAMPUS_LANDMARKS[0].lng,
          name: CAMPUS_LANDMARKS[0].name,
          address: CAMPUS_LANDMARKS[0].address,
        }
  );
  const [itemStatus, setItemStatus] = useState('with_finder');
  const [handoverAvailability, setHandoverAvailability] = useState('');
  const [eventDate, setEventDate] = useState(() => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  });

  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<{ reportId: string; matchesFound: number } | null>(null);

  const addFiles = (incoming: FileList | null) => {
    if (!incoming) return;
    const valid = Array.from(incoming)
      .filter((f) => f.type.startsWith('image/') && f.size <= 5 * 1024 * 1024)
      .slice(0, 5 - files.length);
    if (!valid.length) return;
    setFiles((prev) => [...prev, ...valid]);
    setPreviews((prev) => [...prev, ...valid.map((f) => URL.createObjectURL(f))]);
  };

  const removeImage = (idx: number) => {
    URL.revokeObjectURL(previews[idx]);
    setFiles((prev) => prev.filter((_, i) => i !== idx));
    setPreviews((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      toast({ title: 'Missing fields', description: 'Please add an item title and description.', tone: 'error' });
      return;
    }

    setSubmitting(true);
    try {
      const privateVault = JSON.stringify({
        contents: privateContents.trim(),
        identifyingMark: privateMark.trim(),
        secretDetail: privateSecret.trim(),
      });

      const fd = new FormData();
      fd.append('type', 'found');
      fd.append('title', title.trim());
      fd.append('category', category);
      fd.append('description', description.trim());
      fd.append('brand', brand.trim());
      fd.append('color', color.trim());
      fd.append('distinguishing_features', features.trim());
      fd.append('private_details', privateVault);
      fd.append('location_campus', campus);
      fd.append('location_area', pinnedLocation?.name || area);
      fd.append('location_detail', locationDetail.trim());
      if (pinnedLocation) {
        fd.append('location_address', pinnedLocation.address);
        fd.append('location_lat', String(pinnedLocation.lat));
        fd.append('location_lng', String(pinnedLocation.lng));
      }
      fd.append('current_item_status', itemStatus);
      fd.append('handover_availability', handoverAvailability.trim() || 'Available at campus reception desk');
      fd.append('event_date', new Date(eventDate).toISOString());
      files.forEach((f) => fd.append('images', f));

      const res = await api.post<{ report: { id: string }; matchesFound: number }>('/api/reports', fd);
      syncReportToFirestore({
        reportId: res.report.id,
        type: 'found',
        title: title.trim(),
        category,
        description: description.trim(),
        brand: brand.trim(),
        color: color.trim(),
        distinguishingFeatures: features.trim(),
        privateDetails: privateVault,
        locationCampus: campus,
        locationArea: pinnedLocation?.name || area,
        locationDetail: locationDetail.trim(),
        address: pinnedLocation?.address,
        latitude: pinnedLocation?.lat,
        longitude: pinnedLocation?.lng,
        handoverAvailability: handoverAvailability.trim() || 'Available at campus reception desk',
      });
      setSubmitted({ reportId: res.report.id, matchesFound: res.matchesFound });
      toast({ title: 'Found item registered', description: 'AI matching has been triggered.', tone: 'success' });
    } catch (err) {
      toast({ title: 'Could not submit report', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <AppShell title="Report Found Item">
        <motion.div
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          className="max-w-xl mx-auto my-12 rounded-3xl bg-[#111114] border border-[#27272A] p-8 sm:p-10 text-center"
        >
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-400 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <h2 className="font-display text-3xl font-semibold text-[#FAFAFA] mt-6">
            Thank you for reporting this item.
          </h2>
          <p className="text-[15.5px] text-[#A1A1AA] mt-3 leading-relaxed">
            Private details remain sealed. RECLAIM AI is scanning lost reports to reunite this item with its rightful owner.
          </p>

          {submitted.matchesFound > 0 && (
            <div className="mt-6 p-4 rounded-2xl bg-violet-500/10 border border-violet-500/30 text-[14px] text-violet-200 flex items-center justify-center gap-2">
              <Sparkles className="w-4 h-4 text-violet-400" />
              <span>
                <strong>{submitted.matchesFound}</strong> possible owner report{submitted.matchesFound === 1 ? '' : 's'} matched automatically!
              </span>
            </div>
          )}

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button size="lg" onClick={() => navigate(`/items/${submitted.reportId}`)}>
              View Report
              <ArrowRight className="w-4 h-4" />
            </Button>
            <Button variant="secondary" size="lg" onClick={() => navigate('/matches')}>
              Explore Matches
            </Button>
          </div>
        </motion.div>
      </AppShell>
    );
  }

  return (
    <AppShell title="Report Found Item">
      <div className="max-w-3xl mx-auto">
        <div className="mb-7">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#FAFAFA]">
            Log a found belonging
          </h2>
          <p className="text-[14.5px] text-[#A1A1AA] mt-1.5 leading-relaxed">
            Keep public descriptions general — place identifying details inside the sealed verification vault below so only the real owner can claim it.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Photos */}
          <section className="rounded-2xl bg-[#111114] border border-[#27272A] p-6">
            <h3 className="font-display text-[16px] font-semibold text-[#FAFAFA] mb-1">Item photos</h3>
            <p className="text-[13px] text-[#A1A1AA] mb-3.5">
              Avoid photographing personal ID numbers, card digits, or home addresses.
            </p>
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                addFiles(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className="group rounded-2xl border border-dashed border-[#3F3F46] hover:border-emerald-500/50 bg-[#0D0D10] hover:bg-[#111614] transition-all p-7 text-center cursor-pointer"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => addFiles(e.target.files)}
                className="hidden"
              />
              <div className="w-11 h-11 rounded-xl bg-[#17171D] border border-white/[0.08] flex items-center justify-center text-emerald-400 mx-auto group-hover:scale-105 transition-transform">
                <Upload className="w-5 h-5" />
              </div>
              <p className="text-[14px] font-medium text-[#FAFAFA] mt-3">Upload photos of the found item</p>
              <p className="text-[12.5px] text-[#71717A] mt-1">JPEG, PNG, or WebP up to 5MB</p>
            </div>

            {previews.length > 0 && (
              <div className="mt-4 grid grid-cols-3 sm:grid-cols-5 gap-3">
                {previews.map((src, idx) => (
                  <div key={src} className="relative aspect-square rounded-xl overflow-hidden border border-white/10">
                    <img src={src} alt={`Found ${idx + 1}`} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => removeImage(idx)}
                      className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/75 text-white hover:bg-red-500"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Public Item Details */}
          <section className="rounded-2xl bg-[#111114] border border-[#27272A] p-6 space-y-4">
            <h3 className="font-display text-[16px] font-semibold text-[#FAFAFA]">Public item overview</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Item title *</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Black Leather Bifold Wallet"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-violet-500/60"
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Category *</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] focus:outline-none focus:border-violet-500/60"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Brand</label>
                <input
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="Optional visible brand"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-violet-500/60"
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Color</label>
                <input
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  placeholder="e.g., Black, Silver, Navy"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-violet-500/60"
                />
              </div>
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Safe public description *</label>
              <textarea
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe general appearance without exposing sensitive ID numbers or contents..."
                className="w-full p-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-violet-500/60 resize-none"
              />
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Visible traits</label>
              <input
                value={features}
                onChange={(e) => setFeatures(e.target.value)}
                placeholder="e.g., Pebbled matte texture, brushed clasp"
                className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-violet-500/60"
              />
            </div>
          </section>

          {/* Private Ownership Verification Vault */}
          <section className="rounded-2xl bg-[#13121A] border border-violet-500/30 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-violet-500/15 border border-violet-500/30 flex items-center justify-center text-violet-300 shrink-0">
                <Lock className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-display text-[16px] font-semibold text-[#FAFAFA]">
                  Private verification details (never shown publicly)
                </h3>
                <p className="text-[13px] text-[#A1A1AA] mt-0.5 leading-relaxed">
                  RECLAIM AI uses these hidden notes to quiz claimants and verify genuine ownership before handover.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">
                Hidden contents, cards, or approximate cash
              </label>
              <input
                value={privateContents}
                onChange={(e) => setPrivateContents(e.target.value)}
                placeholder="e.g., ~$45 cash, Metro transit card, coffee punch card"
                className="w-full h-11 px-3.5 rounded-xl bg-[#0C0C10] border border-[#27272A] text-[14px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-violet-500/60"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">
                  Unique mark, wallpaper, or initials
                </label>
                <input
                  value={privateMark}
                  onChange={(e) => setPrivateMark(e.target.value)}
                  placeholder="e.g., Initials M.L. inside flap"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#0C0C10] border border-[#27272A] text-[14px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-violet-500/60"
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">
                  Additional secret detail
                </label>
                <input
                  value={privateSecret}
                  onChange={(e) => setPrivateSecret(e.target.value)}
                  placeholder="e.g., Folded bookstore receipt tucked inside"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#0C0C10] border border-[#27272A] text-[14px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-violet-500/60"
                />
              </div>
            </div>
          </section>

          {/* Found Location & Handover */}
          <section className="rounded-2xl bg-[#111114] border border-[#27272A] p-6 space-y-5">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-emerald-400" />
              <h3 className="font-display text-[16px] font-semibold text-[#FAFAFA]">Found location &amp; custody</h3>
            </div>

            <LocationPicker
              mode="found"
              value={pinnedLocation}
              onChange={(loc) => {
                setPinnedLocation(loc);
                const matchedArea = CAMPUS_AREAS.find((a) =>
                  loc.name.toLowerCase().includes(a.toLowerCase()) ||
                  a.toLowerCase().includes(loc.name.toLowerCase())
                );
                if (matchedArea) setArea(matchedArea);
              }}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Campus</label>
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
              <div>
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Found area</label>
                <select
                  value={area}
                  onChange={(e) => {
                    const nextArea = e.target.value;
                    setArea(nextArea);
                    const lm = CAMPUS_LANDMARKS.find((x) => x.name === nextArea);
                    if (lm) {
                      setPinnedLocation({ lat: lm.lat, lng: lm.lng, name: lm.name, address: lm.address });
                    }
                  }}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] focus:outline-none focus:border-violet-500/60"
                >
                  {CAMPUS_AREAS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Exact spot</label>
                <input
                  value={locationDetail}
                  onChange={(e) => setLocationDetail(e.target.value)}
                  placeholder="e.g., Window seat near espresso bar"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-violet-500/60"
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Date & time found</label>
                <input
                  type="datetime-local"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] focus:outline-none focus:border-violet-500/60"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Current custody status</label>
                <select
                  value={itemStatus}
                  onChange={(e) => setItemStatus(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] focus:outline-none focus:border-violet-500/60"
                >
                  <option value="with_finder">Safely held by me</option>
                  <option value="at_security_desk">Turned in to reception / security desk</option>
                  <option value="at_building_office">Left with building staff</option>
                </select>
              </div>
              <div>
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Handover availability</label>
                <input
                  value={handoverAvailability}
                  onChange={(e) => setHandoverAvailability(e.target.value)}
                  placeholder="e.g., Weekdays 11 AM – 5 PM at Central Library"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-violet-500/60"
                />
              </div>
            </div>
          </section>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" size="lg" onClick={() => navigate('/dashboard')}>
              Cancel
            </Button>
            <Button type="submit" variant="accent" size="lg" loading={submitting}>
              Submit Found Report
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </Button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}
