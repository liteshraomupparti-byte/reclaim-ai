import React, { useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  ImagePlus,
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

const CATEGORY_HINTS: Record<string, { brandPlaceholder: string; featurePlaceholder: string }> = {
  Wallet: {
    brandPlaceholder: 'e.g., Bellroy, Coach, Fossil',
    featurePlaceholder: 'e.g., Silver edge stitching, slim bifold fold, worn corner',
  },
  'ID & Cards': {
    brandPlaceholder: 'e.g., Campus Pass, Transit Card',
    featurePlaceholder: 'e.g., Matte sleeve, woven lanyard with violet clasp',
  },
  Electronics: {
    brandPlaceholder: 'e.g., Apple, Sony, Dell, Samsung',
    featurePlaceholder: 'e.g., Geometric lid sticker, matte protective case, tiny scratch on hinge',
  },
  'Bottle & Drinkware': {
    brandPlaceholder: 'e.g., Fellow, Hydro Flask, Yeti',
    featurePlaceholder: 'e.g., Brushed titanium cap, slight scuff near bottom',
  },
};

export default function ReportLostPage() {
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
  const [analyzing, setAnalyzing] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Wallet');
  const [description, setDescription] = useState('');
  const [brand, setBrand] = useState('');
  const [color, setColor] = useState('');
  const [features, setFeatures] = useState('');
  const [campus, setCampus] = useState(user?.campus || CAMPUSES[0]);
  const [area, setArea] = useState(CAMPUS_AREAS[0]);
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
  const [eventDate, setEventDate] = useState(() => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  });
  const [contactPref, setContactPref] = useState('in_app');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<{ reportId: string; matchesFound: number } | null>(null);

  const hints = CATEGORY_HINTS[category] || {
    brandPlaceholder: 'Brand or maker (optional)',
    featurePlaceholder: 'Any stickers, engravings, wear marks, or unique details',
  };

  const addFiles = async (incoming: FileList | null) => {
    if (!incoming || incoming.length === 0) return;
    const valid = Array.from(incoming)
      .filter((f) => f.type.startsWith('image/') && f.size <= 5 * 1024 * 1024)
      .slice(0, 5 - files.length);
    if (!valid.length) {
      toast({ title: 'Invalid image', description: 'Upload JPEG, PNG, or WebP files under 5MB.', tone: 'error' });
      return;
    }

    const nextFiles = [...files, ...valid];
    setFiles(nextFiles);
    setPreviews((prev) => [...prev, ...valid.map((f) => URL.createObjectURL(f))]);

    // Auto-analyze the first photo to assist filling details
    if (files.length === 0 && !title) {
      setAnalyzing(true);
      try {
        const fd = new FormData();
        fd.append('image', valid[0]);
        const res = await api.post<{
          analysis: {
            suggestedTitle: string;
            suggestedCategory: string;
            detectedColor: string;
            summary: string;
          };
        }>('/api/reports/analyze-image', fd);
        if (res.analysis) {
          if (!title) setTitle(res.analysis.suggestedTitle);
          if (CATEGORIES.includes(res.analysis.suggestedCategory)) setCategory(res.analysis.suggestedCategory);
          if (!color) setColor(res.analysis.detectedColor);
          if (!description) setDescription(res.analysis.summary);
          toast({
            title: 'Photo analyzed',
            description: 'Suggested item details filled automatically — feel free to refine.',
            tone: 'success',
          });
        }
      } catch {
        // Silent — user can type freely
      } finally {
        setAnalyzing(false);
      }
    }
  };

  const removeImage = (idx: number) => {
    URL.revokeObjectURL(previews[idx]);
    setFiles((prev) => prev.filter((_, i) => i !== idx));
    setPreviews((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      toast({ title: 'Missing details', description: 'Add a title and brief description of your item.', tone: 'error' });
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('type', 'lost');
      fd.append('title', title.trim());
      fd.append('category', category);
      fd.append('description', description.trim());
      fd.append('brand', brand.trim());
      fd.append('color', color.trim());
      fd.append('distinguishing_features', features.trim());
      fd.append('location_campus', campus);
      fd.append('location_area', pinnedLocation?.name || area);
      fd.append('location_detail', locationDetail.trim());
      if (pinnedLocation) {
        fd.append('location_address', pinnedLocation.address);
        fd.append('location_lat', String(pinnedLocation.lat));
        fd.append('location_lng', String(pinnedLocation.lng));
      }
      fd.append('event_date', new Date(eventDate).toISOString());
      fd.append('contact_preference', contactPref);
      files.forEach((f) => fd.append('images', f));

      const res = await api.post<{ report: { id: string }; matchesFound: number }>('/api/reports', fd);
      syncReportToFirestore({
        reportId: res.report.id,
        type: 'lost',
        title: title.trim(),
        category,
        description: description.trim(),
        brand: brand.trim(),
        color: color.trim(),
        distinguishingFeatures: features.trim(),
        locationCampus: campus,
        locationArea: pinnedLocation?.name || area,
        locationDetail: locationDetail.trim(),
        address: pinnedLocation?.address,
        latitude: pinnedLocation?.lat,
        longitude: pinnedLocation?.lng,
      });
      setSubmitted({ reportId: res.report.id, matchesFound: res.matchesFound });
      toast({ title: 'Your report is live', description: 'AI matching is actively scanning for matches.', tone: 'success' });
    } catch (err) {
      toast({ title: 'Could not publish report', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <AppShell title="Report Lost Item">
        <motion.div
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          className="max-w-xl mx-auto my-12 rounded-3xl bg-[#111114] border border-[#27272A] p-8 sm:p-10 text-center"
        >
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-400 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <h2 className="font-display text-3xl font-semibold text-[#FAFAFA] mt-6">Your report is live.</h2>
          <p className="text-[15.5px] text-[#A1A1AA] mt-3 leading-relaxed">
            RECLAIM AI is now searching for possible matches across visual, semantic, and location signals.
          </p>

          {submitted.matchesFound > 0 && (
            <div className="mt-6 p-4 rounded-2xl bg-violet-500/10 border border-violet-500/30 text-[14px] text-violet-200 flex items-center justify-center gap-2">
              <Sparkles className="w-4 h-4 text-violet-400" />
              <span>
                <strong>{submitted.matchesFound}</strong> potential match{submitted.matchesFound === 1 ? '' : 'es'} already spotted!
              </span>
            </div>
          )}

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button size="lg" onClick={() => navigate(`/items/${submitted.reportId}`)}>
              View My Report
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </Button>
            {submitted.matchesFound > 0 && (
              <Button variant="accent" size="lg" onClick={() => navigate('/matches')}>
                Inspect Matches
              </Button>
            )}
          </div>
        </motion.div>
      </AppShell>
    );
  }

  return (
    <AppShell title="Report Lost Item">
      <div className="max-w-3xl mx-auto">
        <div className="mb-7">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#FAFAFA]">
            Describe what went missing
          </h2>
          <p className="text-[14.5px] text-[#A1A1AA] mt-1.5 leading-relaxed">
            Upload a reference photo if you have one — RECLAIM AI extracts visual traits and begins matching immediately.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Interactive Upload Area */}
          <section className="rounded-2xl bg-[#111114] border border-[#27272A] p-6">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-display text-[16px] font-semibold text-[#FAFAFA]">Item photos</h3>
                <p className="text-[13px] text-[#A1A1AA]">Optional, up to 5 images. Helps visual recognition.</p>
              </div>
              {analyzing && (
                <span className="inline-flex items-center gap-1.5 text-[12.5px] text-violet-300">
                  <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                  Reading image...
                </span>
              )}
            </div>

            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                addFiles(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className="group rounded-2xl border border-dashed border-[#3F3F46] hover:border-violet-500/60 bg-[#0D0D10] hover:bg-[#13131A] transition-all p-7 text-center cursor-pointer"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => addFiles(e.target.files)}
                className="hidden"
              />
              <div className="w-11 h-11 rounded-xl bg-[#17171D] border border-white/[0.08] flex items-center justify-center text-violet-400 mx-auto group-hover:scale-105 transition-transform">
                <Upload className="w-5 h-5" />
              </div>
              <p className="text-[14px] font-medium text-[#FAFAFA] mt-3">
                Drop photos here or click to browse
              </p>
              <p className="text-[12.5px] text-[#71717A] mt-1">PNG, JPG, or WebP up to 5MB each</p>
            </div>

            {previews.length > 0 && (
              <div className="mt-4 grid grid-cols-3 sm:grid-cols-5 gap-3">
                {previews.map((src, idx) => (
                  <div key={src} className="relative aspect-square rounded-xl overflow-hidden border border-white/10 group">
                    <img src={src} alt={`Upload ${idx + 1}`} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeImage(idx);
                      }}
                      className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/75 text-white opacity-90 hover:bg-red-500 transition-colors"
                      aria-label="Remove photo"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
                {files.length < 5 && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="aspect-square rounded-xl border border-dashed border-[#27272A] hover:border-[#3F3F46] flex flex-col items-center justify-center text-[#71717A] hover:text-[#FAFAFA] transition-colors"
                  >
                    <ImagePlus className="w-4 h-4" />
                    <span className="text-[11px] mt-1">Add</span>
                  </button>
                )}
              </div>
            )}
          </section>

          {/* Item Details */}
          <section className="rounded-2xl bg-[#111114] border border-[#27272A] p-6 space-y-4">
            <h3 className="font-display text-[16px] font-semibold text-[#FAFAFA]">Item details</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Item name *</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Black Leather Wallet"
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
                  placeholder={hints.brandPlaceholder}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-violet-500/60"
                />
              </div>

              <div>
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Primary color</label>
                <input
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  placeholder="e.g., Black, Space Gray, Navy"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-violet-500/60"
                />
              </div>
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Description *</label>
              <textarea
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe appearance, size, material, and how it went missing..."
                className="w-full p-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-violet-500/60 resize-none"
              />
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Distinguishing features</label>
              <input
                value={features}
                onChange={(e) => setFeatures(e.target.value)}
                placeholder={hints.featurePlaceholder}
                className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-violet-500/60"
              />
            </div>
          </section>

          {/* Location & Time */}
          <section className="rounded-2xl bg-[#111114] border border-[#27272A] p-6 space-y-5">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-red-400" />
              <h3 className="font-display text-[16px] font-semibold text-[#FAFAFA]">Last seen location &amp; time</h3>
            </div>

            <LocationPicker
              mode="lost"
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
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Campus / Site</label>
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
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Building / Area</label>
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
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Specific spot</label>
                <input
                  value={locationDetail}
                  onChange={(e) => setLocationDetail(e.target.value)}
                  placeholder="e.g., 2nd floor window table"
                  className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-violet-500/60"
                />
              </div>

              <div>
                <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Approximate date & time</label>
                <input
                  type="datetime-local"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] focus:outline-none focus:border-violet-500/60"
                />
              </div>
            </div>
          </section>

          {/* Contact Preferences */}
          <section className="rounded-2xl bg-[#111114] border border-[#27272A] p-6">
            <h3 className="font-display text-[16px] font-semibold text-[#FAFAFA] mb-3">Notification & contact preference</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                { id: 'in_app', label: 'In-app messaging', desc: 'Private coordination' },
                { id: 'email', label: 'Email updates', desc: 'Instant match alerts' },
                { id: 'phone', label: 'Phone / SMS', desc: 'After verification' },
              ].map((opt) => (
                <button
                  type="button"
                  key={opt.id}
                  onClick={() => setContactPref(opt.id)}
                  className={`p-3.5 rounded-xl border text-left transition-all ${
                    contactPref === opt.id
                      ? 'bg-violet-500/12 border-violet-500/45 text-[#FAFAFA]'
                      : 'bg-[#151519] border-[#27272A] text-[#A1A1AA] hover:border-[#3F3F46]'
                  }`}
                >
                  <p className="text-[13.5px] font-medium">{opt.label}</p>
                  <p className="text-[12px] text-[#71717A] mt-0.5">{opt.desc}</p>
                </button>
              ))}
            </div>
          </section>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button type="button" variant="secondary" size="lg" onClick={() => navigate('/dashboard')}>
              Cancel
            </Button>
            <Button type="submit" size="lg" loading={submitting}>
              Publish Lost Report
              <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
            </Button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}
