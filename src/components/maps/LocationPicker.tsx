/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Crosshair, Loader2, MapPin, RefreshCw, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import {
  CAMPUS_LANDMARKS,
  createMarkerSvgUrl,
  DARK_MAP_STYLES,
  DEFAULT_MAP_CENTER,
  loadGoogleMaps,
  resetMapsLoader,
  resolvePlaceDetails,
  reverseGeocodeCoords,
  searchPlaceSuggestions,
  subscribeMapsAuthFailure,
  type LatLng,
  type PlaceSuggestion,
} from '@/lib/googleMaps';

export interface SelectedLocation {
  lat: number;
  lng: number;
  name: string;
  address: string;
}

interface LocationPickerProps {
  mode: 'lost' | 'found';
  value: SelectedLocation | null;
  onChange: (loc: SelectedLocation) => void;
}

export function LocationPicker({ mode, value, onChange }: LocationPickerProps) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);

  const [mapState, setMapState] = useState<'loading' | 'ready' | 'fallback'>('loading');
  const [mapType, setMapType] = useState<'hybrid' | 'satellite' | 'roadmap'>('hybrid');
  const [mapRetryKey, setMapRetryKey] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [locating, setLocating] = useState(false);

  const activeCoords: LatLng = value
    ? { lat: value.lat, lng: value.lng }
    : DEFAULT_MAP_CENTER;

  const placePin = (coords: LatLng, pan = true) => {
    const gmaps = window.google?.maps;
    if (!gmaps || !mapRef.current) return;

    if (!markerRef.current) {
      markerRef.current = new gmaps.Marker({
        position: coords,
        map: mapRef.current,
        draggable: true,
        animation: gmaps.Animation.DROP,
        icon: {
          url: createMarkerSvgUrl(mode),
          scaledSize: new gmaps.Size(34, 42),
          anchor: new gmaps.Point(17, 42),
        },
      });

      markerRef.current.addListener('dragend', async (ev: any) => {
        const lat = ev.latLng.lat();
        const lng = ev.latLng.lng();
        const geo = await reverseGeocodeCoords(lat, lng);
        onChange({ lat, lng, name: geo.name, address: geo.address });
      });
    } else {
      markerRef.current.setPosition(coords);
    }

    if (pan) {
      mapRef.current.panTo(coords);
      if (mapRef.current.getZoom() < 18) mapRef.current.setZoom(18);
    }
  };

  // Lazy-load Google Maps on mount & listen for post-init auth failures
  useEffect(() => {
    let cancelled = false;
    setMapState('loading');

    const unsubscribeAuth = subscribeMapsAuthFailure(() => {
      if (cancelled) return;
      mapRef.current = null;
      markerRef.current = null;
      setMapState('fallback');
    });

    loadGoogleMaps()
      .then((gmaps) => {
        if (cancelled || !mapContainerRef.current) return;
        const map = new gmaps.Map(mapContainerRef.current, {
          center: activeCoords,
          zoom: 18,
          maxZoom: 21,
          mapTypeId: 'hybrid',
          tilt: 0,
          disableDefaultUI: true,
          zoomControl: true,
          streetViewControl: true,
          fullscreenControl: false,
          mapTypeControl: false,
          clickableIcons: true,
          gestureHandling: 'greedy',
        });
        mapRef.current = map;
        setMapState('ready');

        if (value) {
          placePin({ lat: value.lat, lng: value.lng }, false);
        }

        map.addListener('click', async (ev: any) => {
          const lat = ev.latLng.lat();
          const lng = ev.latLng.lng();
          placePin({ lat, lng }, false);
          const geo = await reverseGeocodeCoords(lat, lng);
          onChange({ lat, lng, name: geo.name, address: geo.address });
        });
      })
      .catch(() => {
        if (!cancelled) setMapState('fallback');
      });

    return () => {
      cancelled = true;
      unsubscribeAuth();
    };
  }, [mapRetryKey]);

  // Sync pin when external selection changes
  useEffect(() => {
    if (mapState === 'ready' && value) {
      placePin({ lat: value.lat, lng: value.lng }, true);
    }
  }, [value?.lat, value?.lng, mapState]);

  // Sync map type (Satellite Hybrid / Pure Satellite / Dark Roadmap)
  useEffect(() => {
    if (mapState !== 'ready' || !mapRef.current) return;
    mapRef.current.setMapTypeId(mapType);
    mapRef.current.setOptions({
      styles: mapType === 'roadmap' ? DARK_MAP_STYLES : [],
    });
  }, [mapType, mapState]);

  // Debounced Places Autocomplete search
  useEffect(() => {
    if (searchQuery.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await searchPlaceSuggestions(searchQuery, activeCoords);
        setSuggestions(res);
        setDropdownOpen(true);
      } finally {
        setSearching(false);
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const handleSelectSuggestion = async (s: PlaceSuggestion) => {
    setDropdownOpen(false);
    setSearchQuery(s.name);
    const resolved = await resolvePlaceDetails(s);
    if (resolved) {
      onChange(resolved);
      placePin({ lat: resolved.lat, lng: resolved.lng }, true);
    }
  };

  const handleDetectLocation = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const geo = await reverseGeocodeCoords(lat, lng);
        onChange({ lat, lng, name: geo.name, address: geo.address });
        placePin({ lat, lng }, true);
        setLocating(false);
      },
      () => {
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  return (
    <div className="space-y-3">
      {/* Search + Current Location Controls */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onFocus={() => suggestions.length > 0 && setDropdownOpen(true)}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search St. Mary's University, Academic Block, Library, Hostel, Cafeteria..."
            className="w-full h-11 pl-10 pr-9 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-violet-500/60 transition-colors"
          />
          {searching ? (
            <Loader2 className="w-4 h-4 text-violet-400 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
          ) : searchQuery ? (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSuggestions([]);
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : null}

          {/* Autocomplete Dropdown */}
          {dropdownOpen && suggestions.length > 0 && (
            <div className="absolute z-30 left-0 right-0 mt-1.5 rounded-xl bg-[#111114] border border-[#27272A] shadow-[0_20px_60px_rgba(0,0,0,0.8)] overflow-hidden divide-y divide-white/[0.05]">
              {suggestions.map((s) => (
                <button
                  type="button"
                  key={s.id}
                  onClick={() => handleSelectSuggestion(s)}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-white/[0.05] transition-colors flex items-start gap-2.5"
                >
                  <MapPin className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-medium text-[#FAFAFA] truncate">{s.name}</p>
                    <p className="text-[12px] text-[#71717A] truncate">{s.address}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <Button
          type="button"
          variant="secondary"
          size="md"
          loading={locating}
          onClick={handleDetectLocation}
          className="h-11 shrink-0"
        >
          <Crosshair className="w-4 h-4 text-violet-400" />
          <span>Use my location</span>
        </Button>
      </div>

      {/* Interactive Satellite Map Container */}
      <div className="relative h-[340px] rounded-2xl overflow-hidden border border-[#27272A] bg-[#0B0B0F]">
        <div ref={mapContainerRef} className="w-full h-full" />

        {mapState === 'ready' && (
          <div className="absolute top-3 right-3 z-10 inline-flex p-0.5 rounded-xl bg-[#09090B]/85 backdrop-blur-md border border-white/[0.12]">
            {(
              [
                { id: 'hybrid', label: 'Satellite' },
                { id: 'roadmap', label: 'Road' },
              ] as const
            ).map((opt) => (
              <button
                type="button"
                key={opt.id}
                onClick={() => setMapType(opt.id)}
                className={`px-2.5 py-1 rounded-lg text-[11.5px] font-medium transition-all ${
                  mapType === opt.id
                    ? 'bg-[#FAFAFA] text-[#09090B]'
                    : 'text-[#D4D4D8] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {mapState === 'loading' && (
          <div className="absolute inset-0 bg-[#0D0D11] flex flex-col items-center justify-center gap-2 text-[13px] text-[#A1A1AA]">
            <Loader2 className="w-5 h-5 text-violet-400 animate-spin" />
            <span>Loading interactive map...</span>
          </div>
        )}

        {mapState === 'fallback' && (
          <div className="absolute inset-0 z-10 bg-[#0D0D11] bg-subtle-grid p-4 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="inline-flex items-center gap-1.5 text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Enable Maps JavaScript API in Google Cloud Console to show map tiles
              </span>
              <button
                type="button"
                onClick={() => {
                  resetMapsLoader();
                  setMapRetryKey((k) => k + 1);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#181820] border border-[#27272A] text-[#D4D4D8] hover:text-white shrink-0"
              >
                <RefreshCw className="w-3 h-3" />
                Retry
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 my-auto">
              {CAMPUS_LANDMARKS.slice(0, 6).map((lm) => {
                const selected = value?.name === lm.name;
                return (
                  <button
                    type="button"
                    key={lm.id}
                    onClick={() => onChange({ lat: lm.lat, lng: lm.lng, name: lm.name, address: lm.address })}
                    className={`p-2.5 rounded-xl border text-left transition-all ${
                      selected
                        ? 'bg-violet-500/15 border-violet-500/50 text-[#FAFAFA]'
                        : 'bg-[#151519] border-[#27272A] text-[#A1A1AA] hover:border-[#3F3F46] hover:text-white'
                    }`}
                  >
                    <p className="text-[12.5px] font-medium truncate">{lm.name}</p>
                    <p className="text-[11px] text-[#71717A] truncate">{lm.category}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {mapState === 'ready' && (
          <div className="pointer-events-none absolute bottom-3 left-3 px-3 py-1.5 rounded-lg bg-[#09090B]/85 backdrop-blur border border-white/[0.1] text-[11.5px] text-[#FAFAFA]">
            Zoom in &amp; click anywhere inside St. Mary&apos;s campus (or drag the pin) to mark exact spot
          </div>
        )}
      </div>

      {/* Selected Pin Summary Pill */}
      {value && (
        <div className="rounded-xl bg-[#151519] border border-white/[0.08] px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span
              className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${
                mode === 'lost' ? 'bg-red-400' : 'bg-emerald-400'
              }`}
            />
            <div className="min-w-0">
              <p className="text-[13.5px] font-medium text-[#FAFAFA] truncate">{value.name}</p>
              <p className="text-[12px] text-[#A1A1AA] truncate">{value.address}</p>
            </div>
          </div>
          <span className="font-mono text-[11.5px] text-[#71717A] shrink-0">
            {value.lat.toFixed(4)}, {value.lng.toFixed(4)}
          </span>
        </div>
      )}
    </div>
  );
}
