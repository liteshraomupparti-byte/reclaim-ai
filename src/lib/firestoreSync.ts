import { doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { firebaseAuth, firestoreDb } from './firebase';

const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';

function encodeGeohash(latitude: number, longitude: number, precision = 7): string {
  let idx = 0;
  let bit = 0;
  let evenBit = true;
  let geohash = '';
  let latMin = -90;
  let latMax = 90;
  let lonMin = -180;
  let lonMax = 180;

  while (geohash.length < precision) {
    if (evenBit) {
      const lonMid = (lonMin + lonMax) / 2;
      if (longitude >= lonMid) {
        idx = idx * 2 + 1;
        lonMin = lonMid;
      } else {
        idx = idx * 2;
        lonMax = lonMid;
      }
    } else {
      const latMid = (latMin + latMax) / 2;
      if (latitude >= latMid) {
        idx = idx * 2 + 1;
        latMin = latMid;
      } else {
        idx = idx * 2;
        latMax = latMid;
      }
    }
    evenBit = !evenBit;
    if (++bit === 5) {
      geohash += BASE32.charAt(idx);
      bit = 0;
      idx = 0;
    }
  }
  return geohash;
}

/**
 * Syncs the authenticated Firebase user's profile to Cloud Firestore (`users/{uid}`)
 * adhering strictly to the schema & immutability rules in `firestore.rules`.
 */
export async function syncUserProfileToFirestore(params: {
  uid: string;
  name: string;
  email: string;
  campus?: string;
  photoURL?: string | null;
}) {
  if (!firestoreDb || !firebaseAuth?.currentUser) return;
  if (firebaseAuth.currentUser.uid !== params.uid) return;

  try {
    const userRef = doc(firestoreDb, 'users', params.uid);
    const snap = await getDoc(userRef);
    const cleanName = (params.name || params.email.split('@')[0] || 'User').slice(0, 100);
    const validPhoto =
      params.photoURL && /^https?:\/\//.test(params.photoURL) ? params.photoURL.slice(0, 2048) : null;

    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: params.uid,
        name: cleanName,
        displayName: cleanName,
        email: params.email.toLowerCase(),
        role: 'user',
        photoURL: validPhoto,
        campus: (params.campus || "St. Mary's Rehabilitation University").slice(0, 120),
        preferredContact: 'in_app',
        emailNotifications: true,
        pushNotifications: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        name: cleanName,
        displayName: cleanName,
        photoURL: validPhoto,
        ...(params.campus ? { campus: params.campus.slice(0, 120) } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-blocking cloud sync; never disrupt user login
  }
}

/**
 * Mirrors a newly created Lost/Found report to Cloud Firestore (`reports/{reportId}`
 * plus sealed `reports/{reportId}/privateVault/vault` if private details exist).
 */
export async function syncReportToFirestore(params: {
  reportId: string;
  type: 'lost' | 'found';
  title: string;
  category: string;
  description: string;
  brand?: string;
  color?: string;
  distinguishingFeatures?: string;
  privateDetails?: string;
  locationCampus?: string;
  locationArea: string;
  locationDetail?: string;
  address?: string;
  latitude?: number | null;
  longitude?: number | null;
  eventDate?: string;
  handoverAvailability?: string;
}) {
  if (!firestoreDb || !firebaseAuth?.currentUser) return;

  try {
    const uid = firebaseAuth.currentUser.uid;
    const lat = Number.isFinite(Number(params.latitude)) ? Number(params.latitude) : 17.3315937;
    const lng = Number.isFinite(Number(params.longitude)) ? Number(params.longitude) : 78.7240692;
    const geohash = encodeGeohash(lat, lng, 7);

    const batch = writeBatch(firestoreDb);
    const reportRef = doc(firestoreDb, 'reports', params.reportId);

    batch.set(reportRef, {
      userId: uid,
      type: params.type,
      title: params.title.trim().slice(0, 140),
      category: params.category.trim().slice(0, 60),
      description: params.description.trim().slice(0, 2000),
      locationName: (params.locationArea || "St. Mary's Rehabilitation University").slice(0, 160),
      address: (
        params.address ||
        `${params.locationArea || "St. Mary's Rehabilitation University"}, Deshmukhi, Telangana 508284`
      ).slice(0, 300),
      latitude: lat,
      longitude: lng,
      geohash,
      timestamp: serverTimestamp(),
      updatedAt: serverTimestamp(),
      status: 'reported',
      isPublic: true,
      brand: (params.brand || '').slice(0, 80),
      color: (params.color || '').slice(0, 50),
      distinguishingFeatures: (params.distinguishingFeatures || '').slice(0, 500),
      locationCampus: (params.locationCampus || "St. Mary's Rehabilitation University").slice(0, 120),
      locationArea: (params.locationArea || "St. Mary's Rehabilitation University").slice(0, 120),
      locationDetail: (params.locationDetail || '').slice(0, 240),
      handoverAvailability: (params.handoverAvailability || '').slice(0, 240),
      hasPrivateVerification: Boolean(params.privateDetails && params.privateDetails.trim().length > 0),
    });

    if (params.privateDetails && params.privateDetails.trim().length > 0) {
      const vaultRef = doc(firestoreDb, 'reports', params.reportId, 'privateVault', 'vault');
      batch.set(vaultRef, {
        privateDetails: params.privateDetails.trim().slice(0, 2000),
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch {
    // Non-blocking cloud sync
  }
}
