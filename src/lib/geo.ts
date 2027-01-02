const EARTH_RADIUS_METERS = 6_371_000;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Pure Haversine distance calculator between two WGS84 coordinates.
 * Returns rounded distance in meters.
 */
export function getDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_METERS * c);
}

export const SEMARANG_CENTER = {
  lat: -6.985,
  lng: 110.415,
} as const;

export const DEMO_BUYER_LOCATION = {
  lat: -6.9852,
  lng: 110.4135,
  label: "Jl. Pandanaran, Semarang",
} as const;

export interface DemoWaypoint {
  step: number;
  label: string;
  description: string;
  lat: number;
  lng: number;
}

/**
 * 5 preset waypoints for "Bakso Pak Budi" moving across Semarang
 * relative to DEMO_BUYER_LOCATION (-6.9852, 110.4135).
 */
export const DEMO_VENDOR_WAYPOINTS: readonly DemoWaypoint[] = [
  {
    step: 0,
    label: "UDINUS / Jl. Imam Bonjol",
    description: "Start di luar radius radar (~555 m)",
    lat: -6.9826,
    lng: 110.4092,
  },
  {
    step: 1,
    label: "Bundaran Tugu Muda",
    description: "Masuk radius Geofence 400 m (~357 m)",
    lat: -6.984,
    lng: 110.4105,
  },
  {
    step: 2,
    label: "Jl. Pandanaran",
    description: "Mendekati titik pembeli (~150 m)",
    lat: -6.9848,
    lng: 110.4122,
  },
  {
    step: 3,
    label: "Lokasi Pembeli",
    description: "Sudah tiba di depan pembeli (~25 m)",
    lat: -6.9851,
    lng: 110.4133,
  },
  {
    step: 4,
    label: "Simpang Lima",
    description: "Melanjutkan rute ke Simpang Lima (~540 m)",
    lat: -6.9875,
    lng: 110.4178,
  },
] as const;

const SEMARANG_LANDMARKS = [
  { label: "UDINUS / Imam Bonjol", lat: -6.9826, lng: 110.4092 },
  { label: "Tugu Muda", lat: -6.984, lng: 110.4105 },
  { label: "Jl. Pandanaran", lat: -6.9852, lng: 110.4135 },
  { label: "Simpang Lima", lat: -6.9896, lng: 110.4227 },
  { label: "Pleburan", lat: -6.9942, lng: 110.4205 },
  { label: "Jl. Pemuda", lat: -6.9794, lng: 110.4153 },
  { label: "Sekaran / Tembalang", lat: -7.0505, lng: 110.439 },
] as const;

export function getAreaLabel(lat: number, lng: number): string {
  let closest: (typeof SEMARANG_LANDMARKS)[number] = SEMARANG_LANDMARKS[0];
  let bestDistance = getDistanceMeters(lat, lng, closest.lat, closest.lng);

  for (let i = 1; i < SEMARANG_LANDMARKS.length; i += 1) {
    const landmark = SEMARANG_LANDMARKS[i];
    const dist = getDistanceMeters(lat, lng, landmark.lat, landmark.lng);
    if (dist < bestDistance) {
      bestDistance = dist;
      closest = landmark;
    }
  }

  return bestDistance <= 2500 ? closest.label : "Area Semarang";
}

export function formatDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)} km`;
  }
  return `${meters} m`;
}

/** Estimasi gerobak jalan kaki ~4 km/jam menuju titik pembeli. */
export function estimateEtaMinutes(meters: number): number {
  return Math.max(1, Math.ceil(meters / (4000 / 60)));
}
export function formatEta(meters: number): string {
  return `±${estimateEtaMinutes(meters)} menit`;
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}
