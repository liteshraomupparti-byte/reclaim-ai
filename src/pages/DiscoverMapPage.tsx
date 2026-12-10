/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  Compass,
  Crosshair,
  ExternalLink,
  Loader2,
  Lock,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { api } from '@/lib/api';
import {
  clientHaversineMeters,
  createMarkerSvgUrl,
  DARK_MAP_STYLES,
  DEFAULT_MAP_CENTER,
  formatDistance,
  loadGoogleMaps,
  resetMapsLoader,
  resolvePlaceDetails,
  reverseGeocodeCoords,
  searchPlaceSuggestions,
  subscribeMapsAuthFailure,
  UNIVERSITY_CENTER,
  type LatLng,
  type PlaceSuggestion,
} from '@/lib/googleMaps';
import { CATEGORIES, formatRelativeTime } from '@/lib/utils';

interface MapItemMarker {
  id: string;
  type: 'lost' | 'found';
  markerKind: 'lost' | 'found' | 'match';
  title: string;
  category: string;
  description: string;
  color: string;
  brand: string;
  status: string;
  location_area: string;
  location_campus: string;
  location_address: string;
  lat: number;
  lng: number;
  geohash: string;
  is_approximate_location: boolean;
  event_date: string;
  image_url: string | null;
  distance_from_user: number | null;
  is_owner: boolean;
  match: {
    id: string;
    overall_score: number;
    distance_meters: number | null;
    summary_reason: string;
    can_verify: boolean;
  } | null;
}

interface MarkerCluster {
  id: string;
  lat: number;
  lng: number;
  items: MapItemMarker[];
}

function clusterMarkersByZoom(items: MapItemMarker[], zoom: number): MarkerCluster[] {
  // Higher zoom = smaller clustering radius; zoom >= 16 shows all individual pins
  if (zoom >= 16 || items.length <= 1) {
    return items.map((item) => ({ id: item.id, lat: item.lat, lng: item.lng, items: [item] }));
  }

  const thresholdMeters = zoom <= 11 ? 2600 : zoom <= 13 ? 900 : zoom === 14 ? 320 : 120;
  const used = new Set<string>();
  const clusters: MarkerCluster[] = [];

  for (const item of items) {
    if (used.has(item.id)) continue;
    used.add(item.id);
    const group: MapItemMarker[] = [item];

    for (const other of items) {
      if (used.has(other.id)) continue;
      const dist = clientHaversineMeters({ lat: item.lat, lng: item.lng }, { lat: other.lat, lng: other.lng });
      if (dist <= thresholdMeters) {
        used.add(other.id);
        group.push(other);
      }
    }

    const avgLat = group.reduce((sum, x) => sum + x.lat, 0) / group.length;
    const avgLng = group.reduce((sum, x) => sum + x.lng, 0) / group.length;
    clusters.push({
      id: group.length === 1 ? group[0].id : `cluster_${group.map((g) => g.id).join('_')}`,
      lat: avgLat,
      lng: avgLng,
      items: group,
    });
  }

  return clusters;
}

export default function DiscoverMapPage() {
  const navigate = useNavigate();
  const { toast } = useToast();

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const gMarkersRef = useRef<any[]>([]);
  const selectedPlaceMarkerRef = useRef<any>(null);
  const droppedPinMarkerRef = useRef<any>(null);
  const userMarkerRef = useRef<any>(null);
  const boundsTimerRef = useRef<number | null>(null);

  const [mapState, setMapState] = useState<'loading' | 'ready' | 'fallback'>('loading');
  const [mapType, setMapType] = useState<'hybrid' | 'satellite' | 'roadmap'>('hybrid');
  const [mapError, setMapError] = useState<string | null>(null);
  const [mapRetryKey, setMapRetryKey] = useState(0);
  const [zoom, setZoom] = useState(18);
  const [markers, setMarkers] = useState<MapItemMarker[]>([]);
  const [loadingItems, setLoadingItems] = useState(true);
  const [selectedItem, setSelectedItem] = useState<MapItemMarker | null>(null);
  const [selectedPlaceLabel, setSelectedPlaceLabel] = useState<string | null>(null);
  const [droppedPin, setDroppedPin] = useState<{
    lat: number;
    lng: number;
    name: string;
    address: string;
  } | null>(null);

  // Add internal campus building modal state
  const [addSpotOpen, setAddSpotOpen] = useState(false);
  const [spotName, setSpotName] = useState('');
  const [spotCategory, setSpotCategory] = useState('Academic Block');
  const [spotDesc, setSpotDesc] = useState('');
  const [savingSpot, setSavingSpot] = useState(false);

  // Filters
  const [showLost, setShowLost] = useState(true);
  const [showFound, setShowFound] = useState(true);
  const [showMatches, setShowMatches] = useState(true);
  const [category, setCategory] = useState('All');
  const [dateRange, setDateRange] = useState('all');

  // Location Search & User Geolocation
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchingPlace, setSearchingPlace] = useState(false);
  const [userLocation, setUserLocation] = useState<LatLng | null>(null);
  const [locating, setLocating] = useState(false);

  const fetchMapItems = useCallback(
    async (bounds?: { north: number; south: number; east: number; west: number }) => {
      setLoadingItems(true);
      try {
        const qs = new URLSearchParams();
        qs.set('lost', String(showLost));
        qs.set('found', String(showFound));
        qs.set('matches', String(showMatches));
        if (category !== 'All') qs.set('category', category);
        if (dateRange !== 'all') qs.set('dateRange', dateRange);
        if (userLocation) {
          qs.set('lat', String(userLocation.lat));
          qs.set('lng', String(userLocation.lng));
        }
        if (bounds) {
          qs.set('north', String(bounds.north));
          qs.set('south', String(bounds.south));
          qs.set('east', String(bounds.east));
          qs.set('west', String(bounds.west));
        }

        const res = await api.get<{ markers: MapItemMarker[] }>(`/api/reports/map?${qs.toString()}`);
        setMarkers(res.markers);
      } catch {
        toast({ title: 'Could not load nearby items', tone: 'error' });
      } finally {
        setLoadingItems(false);
      }
    },
    [showLost, showFound, showMatches, category, dateRange, userLocation]
  );

  // Lazy-load Google Maps & listen for post-init Google auth/activation failures
  useEffect(() => {
    let cancelled = false;
    setMapState('loading');
    setMapError(null);

    const unsubscribeAuth = subscribeMapsAuthFailure(() => {
      if (cancelled) return;
      mapRef.current = null;
      setMapError(
        'Google Maps could not authenticate this API key. Enable "Maps JavaScript API", "Places API (New)", and "Geocoding API" (with billing active) in Google Cloud Console.'
      );
      setMapState('fallback');
      fetchMapItems();
    });

    loadGoogleMaps()
      .then((gmaps) => {
        if (cancelled || !mapContainerRef.current) return;
        const map = new gmaps.Map(mapContainerRef.current, {
          center: DEFAULT_MAP_CENTER,
          zoom: 18,
          maxZoom: 21,
          mapTypeId: 'hybrid',
          tilt: 0,
          disableDefaultUI: true,
          zoomControl: true,
          streetViewControl: true,
          fullscreenControl: false,
          mapTypeControl: false,
          gestureHandling: 'greedy',
        });
        mapRef.current = map;
        setMapState('ready');

        map.addListener('zoom_changed', () => {
          setZoom(map.getZoom() || 18);
        });

        // Clicking anywhere on the satellite campus map drops an exact pin to mark a Lost or Found item
        map.addListener('click', async (ev: any) => {
          setSelectedItem(null);
          setDropdownOpen(false);
          const lat = Number(ev.latLng.lat().toFixed(6));
          const lng = Number(ev.latLng.lng().toFixed(6));

          if (!droppedPinMarkerRef.current) {
            droppedPinMarkerRef.current = new gmaps.Marker({
              position: { lat, lng },
              map,
              draggable: true,
              title: 'Selected exact spot',
              icon: {
                url: createMarkerSvgUrl('selected'),
                scaledSize: new gmaps.Size(36, 44),
                anchor: new gmaps.Point(18, 44),
              },
              zIndex: 55,
            });
            droppedPinMarkerRef.current.addListener('dragend', async (dragEv: any) => {
              const dLat = Number(dragEv.latLng.lat().toFixed(6));
              const dLng = Number(dragEv.latLng.lng().toFixed(6));
              const dGeo = await reverseGeocodeCoords(dLat, dLng);
              setDroppedPin({ lat: dLat, lng: dLng, name: dGeo.name, address: dGeo.address });
            });
          } else {
            droppedPinMarkerRef.current.setPosition({ lat, lng });
            droppedPinMarkerRef.current.setMap(map);
          }

          setDroppedPin({
            lat,
            lng,
            name: 'Locating spot...',
            address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
          });
          const geo = await reverseGeocodeCoords(lat, lng);
          setDroppedPin({ lat, lng, name: geo.name, address: geo.address });
        });

        map.addListener('idle', () => {
          if (boundsTimerRef.current) window.clearTimeout(boundsTimerRef.current);
          boundsTimerRef.current = window.setTimeout(() => {
            const b = map.getBounds();
            if (!b) return;
            const ne = b.getNorthEast();
            const sw = b.getSouthWest();
            // Pad viewport slightly for smooth panning
            const latPad = Math.max(0.008, (ne.lat() - sw.lat()) * 0.25);
            const lngPad = Math.max(0.008, (ne.lng() - sw.lng()) * 0.25);
            fetchMapItems({
              north: ne.lat() + latPad,
              south: sw.lat() - latPad,
              east: ne.lng() + lngPad,
              west: sw.lng() - lngPad,
            });
          }, 260);
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setMapError(
            err instanceof Error
              ? err.message
              : 'Google Maps could not be initialized. Check API activation and referrer settings.'
          );
          setMapState('fallback');
          fetchMapItems();
        }
      });

    return () => {
      cancelled = true;
      unsubscribeAuth();
      if (boundsTimerRef.current) window.clearTimeout(boundsTimerRef.current);
    };
  }, [mapRetryKey]);

  // Re-fetch when filters change + live real-time polling every 10s
  useEffect(() => {
    const refreshLive = () => {
      if (mapState === 'ready' && mapRef.current?.getBounds) {
        const b = mapRef.current.getBounds();
        if (b) {
          const ne = b.getNorthEast();
          const sw = b.getSouthWest();
          fetchMapItems({
            north: ne.lat() + 0.01,
            south: sw.lat() - 0.01,
            east: ne.lng() + 0.01,
            west: sw.lng() - 0.01,
          });
          return;
        }
      }
      fetchMapItems();
    };

    refreshLive();
    const interval = window.setInterval(refreshLive, 10000);
    const onFocus = () => refreshLive();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [fetchMapItems, mapState]);

  // Sync map type (Satellite Hybrid / Pure Satellite / Dark Roadmap)
  useEffect(() => {
    if (mapState !== 'ready' || !mapRef.current) return;
    mapRef.current.setMapTypeId(mapType);
    mapRef.current.setOptions({
      styles: mapType === 'roadmap' ? DARK_MAP_STYLES : [],
    });
  }, [mapType, mapState]);

  // Render Google Map Markers + Clusters whenever markers or zoom update
  useEffect(() => {
    if (mapState !== 'ready' || !mapRef.current || !window.google?.maps) return;
    const gmaps = window.google.maps;

    // Clear previous markers
    for (const m of gMarkersRef.current) m.setMap(null);
    gMarkersRef.current = [];

    const clusters = clusterMarkersByZoom(markers, zoom);

    for (const cl of clusters) {
      if (cl.items.length > 1) {
        const marker = new gmaps.Marker({
          position: { lat: cl.lat, lng: cl.lng },
          map: mapRef.current,
          title: `${cl.items.length} nearby items`,
          icon: {
            url: createMarkerSvgUrl('cluster', String(cl.items.length)),
            scaledSize: new gmaps.Size(44, 44),
            anchor: new gmaps.Point(22, 22),
          },
          zIndex: 40,
        });

        marker.addListener('click', () => {
          const bounds = new gmaps.LatLngBounds();
          cl.items.forEach((it) => bounds.extend({ lat: it.lat, lng: it.lng }));
          mapRef.current.fitBounds(bounds, 80);
          if (mapRef.current.getZoom() < 16) {
            mapRef.current.setZoom(16);
          }
        });

        gMarkersRef.current.push(marker);
      } else {
        const item = cl.items[0];
        const marker = new gmaps.Marker({
          position: { lat: item.lat, lng: item.lng },
          map: mapRef.current,
          title: item.title,
          icon: {
            url: createMarkerSvgUrl(item.markerKind),
            scaledSize: new gmaps.Size(34, 42),
            anchor: new gmaps.Point(17, 42),
          },
          zIndex: item.markerKind === 'match' ? 30 : 20,
        });

        marker.addListener('click', () => {
          setSelectedItem(item);
          mapRef.current.panTo({ lat: item.lat, lng: item.lng });
        });

        gMarkersRef.current.push(marker);
      }
    }
  }, [markers, zoom, mapState]);

  // Render Blue Current User Marker
  useEffect(() => {
    if (mapState !== 'ready' || !mapRef.current || !window.google?.maps || !userLocation) return;
    const gmaps = window.google.maps;

    if (!userMarkerRef.current) {
      userMarkerRef.current = new gmaps.Marker({
        position: userLocation,
        map: mapRef.current,
        title: 'Your current location',
        icon: {
          url: createMarkerSvgUrl('user'),
          scaledSize: new gmaps.Size(32, 32),
          anchor: new gmaps.Point(16, 16),
        },
        zIndex: 50,
      });
    } else {
      userMarkerRef.current.setPosition(userLocation);
    }
  }, [userLocation, mapState]);

  // Debounced Places Autocomplete
  useEffect(() => {
    if (searchQuery.trim().length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearchingPlace(true);
      try {
        const res = await searchPlaceSuggestions(searchQuery, userLocation || DEFAULT_MAP_CENTER);
        setSuggestions(res);
        setDropdownOpen(true);
      } finally {
        setSearchingPlace(false);
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [searchQuery, userLocation]);

  const handleSelectSuggestion = async (s: PlaceSuggestion) => {
    setDropdownOpen(false);
    setSearchQuery(s.name);
    const resolved = await resolvePlaceDetails(s);
    if (resolved && mapRef.current && window.google?.maps) {
      const gmaps = window.google.maps;
      const pos = { lat: resolved.lat, lng: resolved.lng };
      mapRef.current.panTo(pos);
      mapRef.current.setZoom(18);
      setSelectedPlaceLabel(resolved.name);

      if (!selectedPlaceMarkerRef.current) {
        selectedPlaceMarkerRef.current = new gmaps.Marker({
          position: pos,
          map: mapRef.current,
          title: resolved.name,
          icon: {
            url: createMarkerSvgUrl('selected'),
            scaledSize: new gmaps.Size(36, 44),
            anchor: new gmaps.Point(18, 44),
          },
          zIndex: 45,
        });
      } else {
        selectedPlaceMarkerRef.current.setPosition(pos);
        selectedPlaceMarkerRef.current.setTitle(resolved.name);
      }
    }
  };

  const handleSaveCampusSpot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!spotName.trim()) return;
    const center = mapRef.current?.getCenter?.();
    const lat = center ? Number(center.lat().toFixed(6)) : DEFAULT_MAP_CENTER.lat;
    const lng = center ? Number(center.lng().toFixed(6)) : DEFAULT_MAP_CENTER.lng;
    setSavingSpot(true);
    try {
      await api.post('/api/locations', {
        name: spotName.trim(),
        category: spotCategory,
        description: spotDesc.trim(),
        address: `${spotName.trim()}, ${UNIVERSITY_CENTER.name}, Deshmukhi, Telangana 508284`,
        lat,
        lng,
      });
      toast({
        title: 'Campus location saved',
        description: `${spotName.trim()} is now searchable across RECLAIM AI.`,
        tone: 'success',
      });
      setSpotName('');
      setSpotDesc('');
      setAddSpotOpen(false);
    } catch (err) {
      toast({ title: 'Could not save location', description: err instanceof Error ? err.message : '', tone: 'error' });
    } finally {
      setSavingSpot(false);
    }
  };

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      toast({ title: 'Location unavailable', description: 'Your browser does not support geolocation.', tone: 'error' });
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setUserLocation(coords);
        if (mapRef.current) {
          mapRef.current.panTo(coords);
          mapRef.current.setZoom(16);
        }
        toast({ title: 'Current location detected', description: 'Showing distances relative to you.', tone: 'success' });
        setLocating(false);
      },
      () => {
        toast({
          title: 'Location permission declined',
          description: 'You can still search any building or pan the map manually.',
          tone: 'info',
        });
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const focusItem = (item: MapItemMarker) => {
    setSelectedItem(item);
    if (mapRef.current) {
      mapRef.current.panTo({ lat: item.lat, lng: item.lng });
      if (mapRef.current.getZoom() < 16) mapRef.current.setZoom(16);
    }
  };

  const resetCampusView = () => {
    setSelectedPlaceLabel(null);
    setDroppedPin(null);
    if (selectedPlaceMarkerRef.current) {
      selectedPlaceMarkerRef.current.setMap(null);
      selectedPlaceMarkerRef.current = null;
    }
    if (droppedPinMarkerRef.current) {
      droppedPinMarkerRef.current.setMap(null);
      droppedPinMarkerRef.current = null;
    }
    if (mapRef.current) {
      mapRef.current.panTo(DEFAULT_MAP_CENTER);
      mapRef.current.setZoom(18);
    }
  };

  const clearDroppedPin = () => {
    setDroppedPin(null);
    if (droppedPinMarkerRef.current) {
      droppedPinMarkerRef.current.setMap(null);
    }
  };

  const openReportAtPin = (type: 'lost' | 'found') => {
    if (!droppedPin) return;
    const qs = new URLSearchParams({
      lat: String(droppedPin.lat),
      lng: String(droppedPin.lng),
      name: droppedPin.name,
      address: droppedPin.address,
    });
    navigate(`/report/${type}?${qs.toString()}`);
  };

  return (
    <AppShell title="Discover Map">
      <div className="space-y-4">
        {/* Top Controls Bar */}
        <section className="rounded-2xl bg-[#111114] border border-[#27272A] p-4 space-y-3.5">
          <div className="flex flex-col lg:flex-row gap-3">
            {/* Places Autocomplete Search */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={searchQuery}
                onFocus={() => suggestions.length > 0 && setDropdownOpen(true)}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search St. Mary's University, Academic Block, Library, Hostel, Cafeteria..."
                className="w-full h-10 pl-10 pr-9 rounded-xl bg-[#151519] border border-[#27272A] text-[13.5px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-violet-500/60"
              />
              {searchingPlace ? (
                <Loader2 className="w-4 h-4 text-violet-400 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
              ) : searchQuery ? (
                <button
                  onClick={() => {
                    setSearchQuery('');
                    setSuggestions([]);
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : null}

              {dropdownOpen && suggestions.length > 0 && (
                <div className="absolute z-40 left-0 right-0 mt-1.5 rounded-xl bg-[#111114] border border-[#27272A] shadow-[0_20px_60px_rgba(0,0,0,0.85)] overflow-hidden divide-y divide-white/[0.05]">
                  {suggestions.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => handleSelectSuggestion(s)}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-white/[0.05] flex items-start gap-2.5 transition-colors"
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

            {/* Category, Date & Location Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="h-10 px-3 rounded-xl bg-[#151519] border border-[#27272A] text-[13px] text-[#FAFAFA] focus:outline-none focus:border-violet-500/50"
              >
                <option value="All">All categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={dateRange}
                onChange={(e) => setDateRange(e.target.value)}
                className="h-10 px-3 rounded-xl bg-[#151519] border border-[#27272A] text-[13px] text-[#FAFAFA] focus:outline-none focus:border-violet-500/50"
              >
                <option value="all">Any date</option>
                <option value="24h">Last 24 hours</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
              </select>

              <Button variant="secondary" size="md" className="h-10" loading={locating} onClick={handleLocateMe}>
                <Crosshair className="w-4 h-4 text-blue-400" />
                <span>My Location</span>
              </Button>

              <Button variant="secondary" size="md" className="h-10" onClick={() => setAddSpotOpen(true)}>
                <Plus className="w-4 h-4 text-violet-400" />
                <span>Add Building</span>
              </Button>

              <Button variant="ghost" size="md" className="h-10" onClick={resetCampusView} title="Center on St. Mary's University">
                <Compass className="w-4 h-4" />
              </Button>
            </div>
          </div>

          {/* Color-Coded Marker Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setShowLost((v) => !v)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-[12.5px] font-medium border transition-all ${
                  showLost
                    ? 'bg-red-500/12 border-red-500/35 text-red-200'
                    : 'bg-[#151519] border-[#27272A] text-[#71717A]'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-[#EF4444]" />
                Lost Items
              </button>

              <button
                onClick={() => setShowFound((v) => !v)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-[12.5px] font-medium border transition-all ${
                  showFound
                    ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-200'
                    : 'bg-[#151519] border-[#27272A] text-[#71717A]'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-[#22C55E]" />
                Found Items
              </button>

              <button
                onClick={() => setShowMatches((v) => !v)}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-[12.5px] font-medium border transition-all ${
                  showMatches
                    ? 'bg-violet-500/15 border-violet-500/40 text-violet-200'
                    : 'bg-[#151519] border-[#27272A] text-[#71717A]'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-[#8B5CF6]" />
                Potential Matches
              </button>

              {userLocation && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] bg-blue-500/10 border border-blue-500/30 text-blue-200">
                  <span className="w-2 h-2 rounded-full bg-[#3B82F6]" />
                  You
                </span>
              )}
            </div>

            <span className="font-mono text-[12px] text-[#71717A]">
              {loadingItems ? 'Scanning area...' : `${markers.length} item${markers.length === 1 ? '' : 's'} in view`}
            </span>
          </div>
        </section>

        {/* Responsive Map + Sidebar Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Interactive Dark Google Map Stage */}
          <div className="lg:col-span-8 relative h-[560px] lg:h-[620px] rounded-2xl overflow-hidden border border-[#27272A] bg-[#0B0B0F]">
            <div ref={mapContainerRef} className="w-full h-full" />

            {mapState === 'ready' && (
              <>
                <div className="pointer-events-none absolute top-3.5 left-3.5 z-10 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#09090B]/85 backdrop-blur-md border border-white/[0.12] text-[12px] text-[#FAFAFA]">
                  <Building2 className="w-3.5 h-3.5 text-violet-400" />
                  <span className="font-medium">{selectedPlaceLabel || UNIVERSITY_CENTER.name}</span>
                  <span className="inline-flex items-center gap-1 ml-1 text-[11px] text-emerald-300">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Live
                  </span>
                </div>

                {/* Satellite / Pure Satellite / Road Switcher */}
                <div className="absolute top-3.5 right-3.5 z-10 inline-flex p-0.5 rounded-xl bg-[#09090B]/85 backdrop-blur-md border border-white/[0.12]">
                  {(
                    [
                      { id: 'hybrid', label: 'Satellite' },
                      { id: 'satellite', label: 'Clean' },
                      { id: 'roadmap', label: 'Road' },
                    ] as const
                  ).map((opt) => (
                    <button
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

                {!selectedItem && !droppedPin && (
                  <div className="pointer-events-none absolute bottom-3.5 left-3.5 z-10 px-3 py-1.5 rounded-xl bg-[#09090B]/85 backdrop-blur-md border border-white/[0.12] text-[12px] text-[#E4E4E7]">
                    Click any exact spot inside campus to pin a Lost or Found item
                  </div>
                )}
              </>
            )}

            {/* Floating "Mark Lost / Found Here" Card when user clicks a spot on the satellite map */}
            <AnimatePresence>
              {droppedPin && !selectedItem && (
                <motion.div
                  initial={{ opacity: 0, y: 16, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10, scale: 0.97 }}
                  transition={{ duration: 0.18 }}
                  className="absolute bottom-4 left-4 right-4 sm:right-auto sm:w-[410px] z-20 rounded-2xl bg-[#111114]/95 backdrop-blur-xl border border-violet-500/40 shadow-[0_24px_70px_rgba(0,0,0,0.85)] p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-[11px] uppercase tracking-wider text-violet-300">
                        Exact Pinned Location
                      </p>
                      <h4 className="font-display text-[15.5px] font-semibold text-[#FAFAFA] truncate mt-0.5">
                        {droppedPin.name}
                      </h4>
                      <p className="text-[12px] text-[#A1A1AA] truncate mt-0.5">{droppedPin.address}</p>
                      <p className="font-mono text-[11px] text-[#71717A] mt-1">
                        {droppedPin.lat.toFixed(6)}, {droppedPin.lng.toFixed(6)}
                      </p>
                    </div>
                    <button
                      onClick={clearDroppedPin}
                      className="p-1 rounded-lg text-[#71717A] hover:text-white hover:bg-white/[0.06]"
                      aria-label="Clear pin"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="mt-3.5 grid grid-cols-2 gap-2.5">
                    <Button size="sm" variant="danger" onClick={() => openReportAtPin('lost')}>
                      <MapPin className="w-3.5 h-3.5" />
                      Mark Lost Here
                    </Button>
                    <Button size="sm" variant="accent" onClick={() => openReportAtPin('found')}>
                      <MapPin className="w-3.5 h-3.5" />
                      Mark Found Here
                    </Button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {mapState === 'loading' && (
              <div className="absolute inset-0 bg-[#0D0D11] flex flex-col items-center justify-center gap-2.5 text-[13.5px] text-[#A1A1AA]">
                <Loader2 className="w-6 h-6 text-violet-400 animate-spin" />
                <span>Initializing dark map view...</span>
              </div>
            )}

            {/* Meaningful Error State + Interactive Fallback using Live Report Data */}
            {mapState === 'fallback' && (
              <div className="absolute inset-0 z-10 bg-[#0D0D11] bg-subtle-grid p-5 sm:p-6 overflow-y-auto space-y-4">
                <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-display text-[14.5px] font-semibold text-[#FAFAFA]">
                        Google Maps API activation required
                      </p>
                      <p className="text-[12.5px] text-amber-100/80 mt-0.5 leading-relaxed">
                        {mapError ||
                          'Enable Maps JavaScript API on your Google Cloud project to load interactive map tiles.'}
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="shrink-0"
                    onClick={() => {
                      resetMapsLoader();
                      setMapRetryKey((k) => k + 1);
                    }}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Retry Map
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {markers.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => setSelectedItem(item)}
                      className={`p-4 rounded-2xl border text-left transition-all ${
                        selectedItem?.id === item.id
                          ? 'bg-[#171722] border-violet-500/50'
                          : 'bg-[#111114] border-[#27272A] hover:border-[#3F3F46]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-2.5 h-2.5 rounded-full ${
                              item.markerKind === 'match'
                                ? 'bg-violet-500'
                                : item.markerKind === 'lost'
                                  ? 'bg-red-500'
                                  : 'bg-emerald-500'
                            }`}
                          />
                          <span className="font-mono text-[11px] text-[#A1A1AA] uppercase">{item.markerKind}</span>
                        </div>
                        <span className="font-mono text-[11px] text-[#71717A]">
                          {item.lat.toFixed(4)}, {item.lng.toFixed(4)}
                        </span>
                      </div>
                      <p className="font-display text-[15px] font-semibold text-[#FAFAFA]">{item.title}</p>
                      <p className="text-[12.5px] text-[#71717A] mt-0.5">{item.location_area}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Floating Item Preview Card on Marker Click */}
            <AnimatePresence>
              {selectedItem && (
                <motion.div
                  initial={{ opacity: 0, y: 18, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 12, scale: 0.97 }}
                  transition={{ duration: 0.2 }}
                  className="absolute bottom-4 left-4 right-4 sm:right-auto sm:w-[390px] z-20 rounded-2xl bg-[#111114]/95 backdrop-blur-xl border border-[#27272A] shadow-[0_28px_80px_rgba(0,0,0,0.85)] overflow-hidden"
                >
                  <div className="p-4">
                    <div className="flex items-start gap-3.5">
                      {selectedItem.image_url ? (
                        <img
                          src={selectedItem.image_url}
                          alt={selectedItem.title}
                          className="w-20 h-20 rounded-xl object-cover border border-white/10 shrink-0"
                        />
                      ) : (
                        <div className="w-20 h-20 rounded-xl bg-[#18181F] border border-white/[0.06] flex items-center justify-center shrink-0">
                          <Sparkles className="w-6 h-6 text-violet-400" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {selectedItem.markerKind === 'match' && selectedItem.match ? (
                              <Badge tone="violet" dot>
                                {selectedItem.match.overall_score}% AI Match
                              </Badge>
                            ) : (
                              <Badge tone={selectedItem.type === 'lost' ? 'red' : 'green'} dot>
                                {selectedItem.type === 'lost' ? 'Lost Item' : 'Found Item'}
                              </Badge>
                            )}
                          </div>
                          <button
                            onClick={() => setSelectedItem(null)}
                            className="p-1 rounded-lg text-[#71717A] hover:text-white hover:bg-white/[0.06]"
                            aria-label="Close preview"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <h3 className="font-display text-[16px] font-semibold text-[#FAFAFA] mt-1.5 leading-snug truncate">
                          {selectedItem.title}
                        </h3>
                        <p className="text-[12.5px] text-[#A1A1AA] mt-0.5 flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                          <span className="truncate">{selectedItem.location_area}</span>
                        </p>
                        <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-[#71717A]">
                          <span>{formatRelativeTime(selectedItem.event_date)}</span>
                          {selectedItem.distance_from_user !== null && (
                            <>
                              <span>•</span>
                              <span className="text-blue-300">
                                {formatDistance(selectedItem.distance_from_user)} away
                              </span>
                            </>
                          )}
                          {selectedItem.match?.distance_meters !== null &&
                            selectedItem.match?.distance_meters !== undefined && (
                              <>
                                <span>•</span>
                                <span className="text-violet-300">
                                  {formatDistance(selectedItem.match.distance_meters)} from pair
                                </span>
                              </>
                            )}
                        </div>
                      </div>
                    </div>

                    <p className="text-[13px] text-[#A1A1AA] mt-3 line-clamp-2 leading-relaxed">
                      {selectedItem.match?.summary_reason || selectedItem.description}
                    </p>

                    {selectedItem.is_approximate_location && (
                      <div className="mt-2.5 flex items-center gap-1.5 text-[11.5px] text-[#71717A]">
                        <Lock className="w-3 h-3 text-violet-400" />
                        <span>Approximate zone shown until ownership is verified</span>
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        className="flex-1"
                        onClick={() => navigate(`/items/${selectedItem.id}`)}
                      >
                        View Details
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Button>

                      {selectedItem.match?.can_verify && (
                        <Button
                          variant="accent"
                          size="sm"
                          className="flex-1"
                          onClick={() => navigate(`/verify/${selectedItem.match!.id}`)}
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Verify
                        </Button>
                      )}

                      <a
                        href={`https://www.google.com/maps/dir/?api=1&destination=${selectedItem.lat},${selectedItem.lng}&travelmode=walking`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center h-9 w-9 rounded-xl bg-[#151519] border border-[#27272A] text-[#A1A1AA] hover:text-white hover:border-[#3F3F46] transition-all"
                        title="Open walking route"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Nearby Items List Column */}
          <aside className="lg:col-span-4 rounded-2xl bg-[#111114] border border-[#27272A] flex flex-col max-h-[620px] overflow-hidden">
            <div className="px-4 py-3.5 border-b border-white/[0.06] flex items-center justify-between">
              <h3 className="font-display text-[15px] font-semibold text-[#FAFAFA]">Nearby Reports</h3>
              <span className="font-mono text-[11.5px] text-[#71717A]">{markers.length} pinned</span>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-white/[0.05]">
              {loadingItems && markers.length === 0 ? (
                <div className="p-4 space-y-3">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="h-20 rounded-xl bg-white/[0.04] animate-pulse" />
                  ))}
                </div>
              ) : markers.length === 0 ? (
                <div className="p-8 text-center">
                  <MapPin className="w-6 h-6 text-violet-400 mx-auto mb-2" />
                  <p className="text-[14px] text-[#FAFAFA] font-medium">No live reports pinned yet</p>
                  <p className="text-[12.5px] text-[#A1A1AA] mt-1 leading-relaxed">
                    Zoom into St. Mary&apos;s Rehabilitation University on the satellite map and click any exact spot to mark a lost or found item in real time.
                  </p>
                </div>
              ) : (
                markers.map((item) => {
                  const isSelected = selectedItem?.id === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => focusItem(item)}
                      className={`w-full text-left p-3.5 transition-colors flex items-start gap-3 ${
                        isSelected ? 'bg-violet-500/10' : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="relative shrink-0">
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={item.title}
                            className="w-12 h-12 rounded-xl object-cover border border-white/10"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-[#18181E] flex items-center justify-center">
                            <Sparkles className="w-4 h-4 text-violet-400" />
                          </div>
                        )}
                        <span
                          className={`w-2.5 h-2.5 rounded-full ring-2 ring-[#111114] absolute -top-0.5 -right-0.5 ${
                            item.markerKind === 'match'
                              ? 'bg-[#8B5CF6]'
                              : item.markerKind === 'lost'
                                ? 'bg-[#EF4444]'
                                : 'bg-[#22C55E]'
                          }`}
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-display text-[14px] font-semibold text-[#FAFAFA] truncate">
                            {item.title}
                          </p>
                          {item.match && (
                            <span className="font-mono text-[11px] text-violet-300 shrink-0">
                              {item.match.overall_score}%
                            </span>
                          )}
                        </div>
                        <p className="text-[12px] text-[#A1A1AA] truncate mt-0.5">{item.location_area}</p>
                        <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-[#71717A]">
                          <span>{item.category}</span>
                          <span>•</span>
                          <span>{formatRelativeTime(item.event_date)}</span>
                          {item.distance_from_user !== null && (
                            <>
                              <span>•</span>
                              <span className="text-blue-300">{formatDistance(item.distance_from_user)}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      </div>

      {/* Add Internal Campus Building Modal */}
      <Modal
        open={addSpotOpen}
        onClose={() => setAddSpotOpen(false)}
        title="Add Campus Location"
        subtitle="Saves a building at the current map center so anyone on campus can search and tag it."
      >
        <form onSubmit={handleSaveCampusSpot} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Building / Place Name *</label>
              <input
                required
                value={spotName}
                onChange={(e) => setSpotName(e.target.value)}
                placeholder="e.g., Central Library, Boys Hostel, Cafeteria"
                className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] focus:outline-none focus:border-violet-500/60"
              />
            </div>
            <div>
              <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Category</label>
              <select
                value={spotCategory}
                onChange={(e) => setSpotCategory(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] focus:outline-none focus:border-violet-500/60"
              >
                {['Academic Block', 'Library', 'Hostel', 'Cafeteria', 'Sports Ground', 'Parking Area', 'Landmark'].map(
                  (c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[13px] font-medium text-[#D4D4D8] mb-1.5">Short description</label>
            <input
              value={spotDesc}
              onChange={(e) => setSpotDesc(e.target.value)}
              placeholder="e.g., Ground floor entrance near main quad"
              className="w-full h-11 px-3.5 rounded-xl bg-[#151519] border border-[#27272A] text-[14px] text-[#FAFAFA] focus:outline-none focus:border-violet-500/60"
            />
          </div>

          <p className="text-[12px] text-[#71717A]">
            Pan the map to center the exact building before saving. Coordinates will be captured from the live map center.
          </p>

          <div className="flex justify-end gap-2.5 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAddSpotOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="accent" loading={savingSpot}>
              Save Campus Building
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
