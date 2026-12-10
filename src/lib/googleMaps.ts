/* eslint-disable @typescript-eslint/no-explicit-any */
import { api } from '@/lib/api';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface PlaceSuggestion {
  id: string;
  placeId?: string;
  name: string;
  address: string;
  category?: string;
  lat?: number;
  lng?: number;
  source: 'campus' | 'google';
}

export interface CampusLandmark {
  id: string;
  name: string;
  campus: string;
  address: string;
  category: string;
  lat: number;
  lng: number;
}

// Official Google Places verified coordinates for St. Mary's Rehabilitation University, Deshmukhi, Telangana 508284
export const UNIVERSITY_CENTER = {
  name: "St. Mary's Rehabilitation University",
  address: 'Deshmukhi (V), Pochampally (M), Yadadri Bhongir, Telangana 508284, India',
  lat: 17.3315937,
  lng: 78.7240692,
  placeId: 'ChIJR5ugWtx-cicRbliB0FL6Bz8',
};

export const DEFAULT_MAP_CENTER: LatLng = {
  lat: UNIVERSITY_CENTER.lat,
  lng: UNIVERSITY_CENTER.lng,
};

// Verified Google Places landmarks on & around St. Mary's University campus
export const CAMPUS_LANDMARKS: CampusLandmark[] = [
  {
    id: 'loc_smru_main',
    name: "St. Mary's Rehabilitation University",
    campus: "St. Mary's Rehabilitation University",
    address: 'Deshmukhi (V), Pochampally (M), Yadadri Bhongir, Telangana 508284, India',
    category: 'University',
    lat: 17.3315937,
    lng: 78.7240692,
  },
  {
    id: 'loc_sm_integrated',
    name: "St. Mary's Integrated Campus Hyderabad",
    campus: "St. Mary's Rehabilitation University",
    address: 'Near Ramoji Film City, Deshmukhi (V), Pochampally (M), Telangana 508284, India',
    category: 'Campus',
    lat: 17.3315269,
    lng: 78.7264945,
  },
  {
    id: 'loc_sm_rehab_clinic',
    name: "Dr. Bharathi Rao's Rehabilitation Center",
    campus: "St. Mary's Rehabilitation University",
    address: "St. Mary's Group of Institutions, Deshmukhi, Telangana 508284, India",
    category: 'Rehabilitation Center',
    lat: 17.3314404,
    lng: 78.7260807,
  },
  {
    id: 'loc_sm_smec',
    name: "St. Mary's SMEC Block",
    campus: "St. Mary's Rehabilitation University",
    address: "St. Mary's Group of Institutions, Deshmukhi, Telangana 508284, India",
    category: 'Academic Block',
    lat: 17.3311781,
    lng: 78.7286948,
  },
  {
    id: 'loc_sm_eng',
    name: "St. Mary's Engineering College",
    campus: "St. Mary's Rehabilitation University",
    address: 'Deshmukhi (V), Pochampally (M), Telangana 508284, India',
    category: 'College',
    lat: 17.3308575,
    lng: 78.7288404,
  },
];

// Premium Linear-inspired obsidian dark styling for Google Maps
export const DARK_MAP_STYLES = [
  { elementType: 'geometry', stylers: [{ color: '#0d0d11' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8a8a98' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#09090b' }, { weight: 2 }] },
  { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#27272a' }] },
  { featureType: 'administrative.land_parcel', elementType: 'labels.text.fill', stylers: [{ color: '#52525b' }] },
  { featureType: 'landscape.man_made', elementType: 'geometry.fill', stylers: [{ color: '#121217' }] },
  { featureType: 'landscape.man_made', elementType: 'geometry.stroke', stylers: [{ color: '#1e1e26' }] },
  { featureType: 'landscape.natural', elementType: 'geometry.fill', stylers: [{ color: '#0e0f13' }] },
  { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#14141a' }] },
  { featureType: 'poi', elementType: 'labels.text.fill', stylers: [{ color: '#71717a' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#111615' }] },
  { featureType: 'poi.park', elementType: 'labels.text.fill', stylers: [{ color: '#5b7268' }] },
  { featureType: 'poi.school', elementType: 'geometry', stylers: [{ color: '#171722' }] },
  { featureType: 'poi.school', elementType: 'labels.text.fill', stylers: [{ color: '#b4b4c4' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#1b1b23' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#121217' }] },
  { featureType: 'road.arterial', elementType: 'geometry', stylers: [{ color: '#22222c' }] },
  { featureType: 'road.arterial', elementType: 'labels.text.fill', stylers: [{ color: '#9ca3af' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#2a2a36' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#18181f' }] },
  { featureType: 'road.local', elementType: 'labels.text.fill', stylers: [{ color: '#6b6b78' }] },
  { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#171720' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#07080c' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#3f3f4e' }] },
];

let mapsPromise: Promise<any> | null = null;
let authFailed = false;
const authFailureListeners = new Set<() => void>();

declare global {
  interface Window {
    google?: any;
    gm_authFailure?: () => void;
    __reclaimMapsReady?: () => void;
  }
}

export function isMapsAuthFailed(): boolean {
  return authFailed;
}

export function subscribeMapsAuthFailure(listener: () => void): () => void {
  authFailureListeners.add(listener);
  if (authFailed) listener();
  return () => {
    authFailureListeners.delete(listener);
  };
}

function notifyAuthFailure(): void {
  authFailed = true;
  mapsPromise = null;
  for (const fn of authFailureListeners) {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  }
}

export function resetMapsLoader(): void {
  authFailed = false;
  mapsPromise = null;
  const existing = document.getElementById('reclaim-gmaps-script');
  if (existing) existing.remove();
}

/**
 * Lazy-loads the Google Maps JavaScript SDK using loading=async + callback
 * with Places and Geometry libraries.
 */
export function loadGoogleMaps(): Promise<any> {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  if (!apiKey) {
    return Promise.reject(new Error('Google Maps API key is missing in environment configuration.'));
  }
  if (authFailed) {
    return Promise.reject(new Error('Google Maps authentication failed for this API key.'));
  }
  if (window.google?.maps?.Map) {
    return Promise.resolve(window.google.maps);
  }
  if (mapsPromise) return mapsPromise;

  mapsPromise = new Promise((resolve, reject) => {
    let settled = false;

    window.gm_authFailure = () => {
      notifyAuthFailure();
      if (!settled) {
        settled = true;
        reject(new Error('Google Maps API authentication failed (check API activation, billing, or referrer rules).'));
      }
    };

    window.__reclaimMapsReady = async () => {
      window.clearTimeout(timeout);
      if (authFailed || settled) return;
      try {
        if (window.google?.maps?.importLibrary) {
          const mapsLib = await window.google.maps.importLibrary('maps');
          if (mapsLib?.Map && !window.google.maps.Map) {
            window.google.maps.Map = mapsLib.Map;
          }
          // Preload places & geometry non-blocking so the map renders immediately
          void window.google.maps.importLibrary('places').catch(() => {});
          void window.google.maps.importLibrary('geometry').catch(() => {});
        }
        if (window.google?.maps?.Map && !authFailed) {
          settled = true;
          resolve(window.google.maps);
        } else if (!settled) {
          settled = true;
          reject(new Error('Google Maps initialized without Map constructor.'));
        }
      } catch (err) {
        if (!settled) {
          settled = true;
          reject(err instanceof Error ? err : new Error('Failed to load Google Maps libraries.'));
        }
      }
    };

    const existing = document.getElementById('reclaim-gmaps-script');
    if (existing) existing.remove();

    const script = document.createElement('script');
    script.id = 'reclaim-gmaps-script';
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&libraries=places,geometry&v=weekly&loading=async&callback=__reclaimMapsReady`;

    const timeout = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('Google Maps script timed out while loading.'));
      }
    }, 10000);

    script.onerror = () => {
      window.clearTimeout(timeout);
      if (!settled) {
        settled = true;
        reject(new Error('Network error while loading Google Maps JavaScript API.'));
      }
    };

    document.head.appendChild(script);
  });

  mapsPromise.catch(() => {
    mapsPromise = null;
  });

  return mapsPromise;
}

export function createMarkerSvgUrl(
  kind: 'lost' | 'found' | 'match' | 'user' | 'cluster' | 'campus' | 'selected',
  label?: string
): string {
  if (kind === 'user') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
      <circle cx="16" cy="16" r="14" fill="#3B82F6" fill-opacity="0.24"/>
      <circle cx="16" cy="16" r="7.5" fill="#3B82F6" stroke="#FFFFFF" stroke-width="2.5"/>
    </svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  if (kind === 'campus') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="38" height="38" viewBox="0 0 38 38">
      <circle cx="19" cy="19" r="17" fill="#FAFAFA" fill-opacity="0.12"/>
      <circle cx="19" cy="19" r="11" fill="#151519" stroke="#FAFAFA" stroke-width="2"/>
      <circle cx="19" cy="19" r="4" fill="#8B5CF6"/>
    </svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  if (kind === 'selected') {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="44" viewBox="0 0 36 44">
      <path d="M18 1C9.2 1 2 8.2 2 17c0 11.2 14 24.8 14.7 25.4a1.8 1.8 0 0 0 2.6 0C20 41.8 34 28.2 34 17 34 8.2 26.8 1 18 1z" fill="#FAFAFA" stroke="#09090B" stroke-width="2"/>
      <circle cx="18" cy="16.5" r="5.5" fill="#8B5CF6"/>
    </svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  if (kind === 'cluster') {
    const count = label || '2';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44">
      <circle cx="22" cy="22" r="20" fill="#8B5CF6" fill-opacity="0.22"/>
      <circle cx="22" cy="22" r="15" fill="#151519" stroke="#8B5CF6" stroke-width="2"/>
      <text x="22" y="26.5" text-anchor="middle" fill="#FAFAFA" font-family="Inter, sans-serif" font-size="13" font-weight="600">${count}</text>
    </svg>`;
    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  const palette = {
    lost: { fill: '#EF4444', ring: '#FCA5A5' },
    found: { fill: '#22C55E', ring: '#86EFAC' },
    match: { fill: '#8B5CF6', ring: '#C4B5FD' },
  }[kind];

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="42" viewBox="0 0 34 42">
    <path d="M17 1C8.7 1 2 7.7 2 16c0 10.7 13.4 23.6 14 24.2a1.4 1.4 0 0 0 2 0C18.6 39.6 32 26.7 32 16 32 7.7 25.3 1 17 1z" fill="${palette.fill}" stroke="#09090B" stroke-width="2"/>
    <circle cx="17" cy="15.5" r="5.5" fill="#09090B" fill-opacity="0.85"/>
    <circle cx="17" cy="15.5" r="2.6" fill="${palette.ring}"/>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export function formatDistance(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || Number.isNaN(meters)) return '';
  if (meters < 1000) return `${Math.max(10, Math.round(meters))}m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export function clientHaversineMeters(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s)));
}

/**
 * Searches 1) Custom campus location dataset (/api/locations) and
 * 2) Google Places API (New) biased to St. Mary's Rehabilitation University.
 */
export async function searchPlaceSuggestions(
  query: string,
  bias: LatLng = DEFAULT_MAP_CENTER
): Promise<PlaceSuggestion[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  // 1. Search custom campus location dataset first
  const campusResults: PlaceSuggestion[] = [];
  try {
    const res = await api.get<{
      locations: Array<{ id: string; name: string; address: string; category: string; lat: number; lng: number }>;
    }>(`/api/locations?q=${encodeURIComponent(q)}`);
    for (const loc of (res.locations || []).slice(0, 4)) {
      campusResults.push({
        id: loc.id,
        name: loc.name,
        address: loc.address,
        category: loc.category,
        lat: loc.lat,
        lng: loc.lng,
        source: 'campus',
      });
    }
  } catch {
    const qLower = q.toLowerCase();
    for (const lm of CAMPUS_LANDMARKS) {
      if (
        lm.name.toLowerCase().includes(qLower) ||
        lm.category.toLowerCase().includes(qLower) ||
        lm.address.toLowerCase().includes(qLower)
      ) {
        campusResults.push({
          id: lm.id,
          name: lm.name,
          address: lm.address,
          category: lm.category,
          lat: lm.lat,
          lng: lm.lng,
          source: 'campus',
        });
      }
    }
  }

  // 2. Search Google Places API (New)
  const googleResults: PlaceSuggestion[] = [];
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  try {
    const gmaps = window.google?.maps;
    if (gmaps?.places?.AutocompleteSuggestion?.fetchAutocompleteSuggestions) {
      const { suggestions } = await gmaps.places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: q,
        locationBias: { center: bias, radius: 8000 },
      });
      if (Array.isArray(suggestions)) {
        for (const s of suggestions.slice(0, 5)) {
          const pred = s.placePrediction;
          if (!pred) continue;
          googleResults.push({
            id: pred.placeId || Math.random().toString(36).slice(2),
            placeId: pred.placeId,
            name: pred.mainText?.text || pred.text?.text || q,
            address: pred.secondaryText?.text || pred.text?.text || '',
            source: 'google',
          });
        }
      }
    } else if (apiKey) {
      // Direct Places API (New) REST autocomplete fallback
      const resp = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
        },
        body: JSON.stringify({
          input: q,
          locationBias: {
            circle: { center: { latitude: bias.lat, longitude: bias.lng }, radius: 8000 },
          },
        }),
      });
      if (resp.ok) {
        const json = await resp.json();
        for (const s of (json.suggestions || []).slice(0, 5)) {
          const pred = s.placePrediction;
          if (!pred) continue;
          googleResults.push({
            id: pred.placeId || Math.random().toString(36).slice(2),
            placeId: pred.placeId,
            name: pred.structuredFormat?.mainText?.text || pred.text?.text || q,
            address: pred.structuredFormat?.secondaryText?.text || pred.text?.text || '',
            source: 'google',
          });
        }
      }
    }
  } catch {
    // Gracefully return campus matches if Places fails
  }

  // Deduplicate by name
  const seen = new Set<string>();
  const merged: PlaceSuggestion[] = [];
  for (const item of [...campusResults, ...googleResults]) {
    const key = item.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged.slice(0, 7);
}

/**
 * Resolves a Google placeId to verified coordinates and formatted address via Places API (New).
 */
export async function resolvePlaceDetails(
  suggestion: PlaceSuggestion
): Promise<{ lat: number; lng: number; name: string; address: string } | null> {
  if (suggestion.lat !== undefined && suggestion.lng !== undefined) {
    return {
      lat: suggestion.lat,
      lng: suggestion.lng,
      name: suggestion.name,
      address: suggestion.address,
    };
  }

  if (!suggestion.placeId) return null;

  try {
    const gmaps = window.google?.maps;
    if (gmaps?.places?.Place) {
      const place = new gmaps.places.Place({ id: suggestion.placeId });
      await place.fetchFields({ fields: ['displayName', 'formattedAddress', 'location'] });
      if (place.location) {
        return {
          lat: typeof place.location.lat === 'function' ? place.location.lat() : place.location.lat,
          lng: typeof place.location.lng === 'function' ? place.location.lng() : place.location.lng,
          name: place.displayName || suggestion.name,
          address: place.formattedAddress || suggestion.address,
        };
      }
    }
  } catch {
    // Try direct Places API (New) REST lookup
  }

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  if (apiKey) {
    try {
      const resp = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(suggestion.placeId)}`, {
        headers: {
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'displayName,formattedAddress,location',
        },
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data.location) {
          return {
            lat: data.location.latitude,
            lng: data.location.longitude,
            name: data.displayName?.text || suggestion.name,
            address: data.formattedAddress || suggestion.address,
          };
        }
      }
    } catch {
      // ignore
    }
  }

  return null;
}

/**
 * Reverse-geocodes coordinates into a real place name & address using:
 * 1) Google Geocoder -> 2) Google Places Nearby Search -> 3) Nearest verified campus landmark.
 */
export async function reverseGeocodeCoords(
  lat: number,
  lng: number
): Promise<{ name: string; address: string }> {
  try {
    const gmaps = window.google?.maps;
    if (gmaps?.Geocoder) {
      const geocoder = new gmaps.Geocoder();
      const res = await geocoder.geocode({ location: { lat, lng } });
      const first = res?.results?.[0];
      if (first) {
        const name = first.formatted_address.split(',')[0];
        return {
          name: name || 'Pinned Location',
          address: first.formatted_address,
        };
      }
    }
  } catch {
    // Continue to Places API (New) nearby lookup
  }

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  if (apiKey) {
    try {
      const resp = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'places.displayName,places.formattedAddress',
        },
        body: JSON.stringify({
          locationRestriction: {
            circle: { center: { latitude: lat, longitude: lng }, radius: 180 },
          },
          maxResultCount: 1,
        }),
      });
      if (resp.ok) {
        const json = await resp.json();
        const top = json.places?.[0];
        if (top?.displayName?.text) {
          return {
            name: top.displayName.text,
            address: top.formattedAddress || UNIVERSITY_CENTER.address,
          };
        }
      }
    } catch {
      // Fall back to nearest campus landmark
    }
  }

  let closest = CAMPUS_LANDMARKS[0];
  let bestDist = Infinity;
  for (const lm of CAMPUS_LANDMARKS) {
    const d = clientHaversineMeters({ lat, lng }, { lat: lm.lat, lng: lm.lng });
    if (d < bestDist) {
      bestDist = d;
      closest = lm;
    }
  }

  if (bestDist <= 1500) {
    return {
      name: closest.name,
      address: closest.address,
    };
  }

  return {
    name: 'Pinned Location',
    address: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
  };
}
