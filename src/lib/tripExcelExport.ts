import { format } from 'date-fns';
import type { Point, Trip, Visit } from '../types';
import { COST_PER_KM } from '../types';
import { detectRegion, isValidUzCoords } from './uzbekistanRegions';
import { supabase } from './supabase';

export interface HomeBase {
  name: string;
  region: string;
  address: string;
  lat: number;
  lng: number;
}

export interface SavedHotel {
  id: string;
  name: string;
  address?: string;
  lat: number;
  lng: number;
}

export interface SavedTripRoute {
  pointIds: string[];
  returnHome: boolean;
  startHotel?: SavedHotel | null;
  endHotel?: SavedHotel | null;
}

const LEGACY_HOME_STORAGE_KEY = 'uzmulk_home_base_v1';
const TRIP_ROUTES_STORAGE_KEY = 'uzmulk_trip_routes_v1';
const TOLMAS_USER_ID = '2037a0a6-c1c7-436a-8892-83165fa3215c';

export function loadSavedHotels(userId?: string): SavedHotel[] {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(`uzmulk_saved_hotels_v2_${userId}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveSavedHotels(hotels: SavedHotel[], userId?: string) {
  if (!userId) return;
  try {
    localStorage.setItem(`uzmulk_saved_hotels_v2_${userId}`, JSON.stringify(hotels));
  } catch {}
}

export const DEFAULT_HOME_BASE: HomeBase = {
  name: 'Uy',
  region: '',
  address: '',
  lat: 0,
  lng: 0,
};

export function loadHomeBase(userId?: string): HomeBase {
  if (!userId) return DEFAULT_HOME_BASE;
  try {
    let raw = localStorage.getItem(`uzmulk_home_base_v2_${userId}`);
    if (!raw && userId === TOLMAS_USER_ID) {
      raw = localStorage.getItem(LEGACY_HOME_STORAGE_KEY);
    }
    if (!raw) return DEFAULT_HOME_BASE;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.name === 'string') {
      return {
        name: parsed.name || DEFAULT_HOME_BASE.name,
        region: parsed.region || '',
        address: parsed.address || '',
        lat: Number.isFinite(Number(parsed.lat)) ? Number(parsed.lat) : 0,
        lng: Number.isFinite(Number(parsed.lng)) ? Number(parsed.lng) : 0,
      };
    }
  } catch {}
  return DEFAULT_HOME_BASE;
}

export function saveHomeBase(home: HomeBase, userId?: string) {
  if (!userId) return;
  try {
    localStorage.setItem(`uzmulk_home_base_v2_${userId}`, JSON.stringify(home));
  } catch {}
}

/**
 * Saves Home Base to both localStorage and Supabase profiles.home_base (strictly per userId).
 */
export async function saveHomeBaseToCloud(home: HomeBase, userId?: string): Promise<void> {
  if (!userId) return;
  saveHomeBase(home, userId);
  try {
    await supabase.from('profiles').update({ home_base: home }).eq('id', userId);
  } catch {}
}

/**
 * Syncs Home Base from Supabase profiles.home_base for the logged-in user.
 * If cloud is empty but localStorage already has a valid home, migrates it up to cloud automatically.
 */
export async function syncHomeBaseFromCloud(userId?: string): Promise<HomeBase> {
  const local = loadHomeBase(userId);
  if (!userId) return local;
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('home_base')
      .eq('id', userId)
      .single();
    if (error) return local;

    const cloud = data?.home_base as Partial<HomeBase> | null;
    if (cloud && typeof cloud.name === 'string' && isValidUzCoords(Number(cloud.lat), Number(cloud.lng))) {
      const normalized: HomeBase = {
        name: cloud.name || 'Uy',
        region: cloud.region || detectRegion(cloud.name || '', cloud.address || '', Number(cloud.lat), Number(cloud.lng)),
        address: cloud.address || '',
        lat: Number(cloud.lat),
        lng: Number(cloud.lng),
      };
      saveHomeBase(normalized, userId);
      return normalized;
    }

    // Cloud is empty, but local device has a valid home -> migrate up to cloud once
    if (isValidUzCoords(local.lat, local.lng)) {
      await supabase.from('profiles').update({ home_base: local }).eq('id', userId);
    }
  } catch {}
  return local;
}

/**
 * Saves Saved Hotels list to both localStorage and Supabase profiles.saved_hotels (strictly per userId).
 */
export async function saveSavedHotelsToCloud(hotels: SavedHotel[], userId?: string): Promise<void> {
  if (!userId) return;
  saveSavedHotels(hotels, userId);
  try {
    await supabase.from('profiles').update({ saved_hotels: hotels }).eq('id', userId);
  } catch {}
}

/**
 * Syncs Saved Hotels from Supabase profiles.saved_hotels for the logged-in user.
 */
export async function syncSavedHotelsFromCloud(userId?: string): Promise<SavedHotel[]> {
  const local = loadSavedHotels(userId);
  if (!userId) return local;
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('saved_hotels')
      .eq('id', userId)
      .single();
    if (error) return local;

    const cloud = Array.isArray(data?.saved_hotels) ? (data.saved_hotels as SavedHotel[]) : [];
    if (cloud.length > 0) {
      saveSavedHotels(cloud, userId);
      return cloud;
    }
    if (local.length > 0) {
      await supabase.from('profiles').update({ saved_hotels: local }).eq('id', userId);
    }
  } catch {}
  return local;
}

export function loadAllTripRoutes(): Record<string, SavedTripRoute> {
  try {
    const raw = localStorage.getItem(TRIP_ROUTES_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveTripRoute(tripId: string, route: SavedTripRoute) {
  try {
    const all = loadAllTripRoutes();
    all[tripId] = route;
    localStorage.setItem(TRIP_ROUTES_STORAGE_KEY, JSON.stringify(all));
  } catch {}
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Queries OpenStreetMap OSRM public driving router for real road distances & durations per leg.
 * Falls back cleanly to null on timeout/offline so Haversine proportional split takes over.
 */
async function fetchOsrmLegs(
  chain: { lat: number; lng: number }[]
): Promise<{ distanceKm: number; durationS: number }[] | null> {
  if (chain.length < 2) return null;
  try {
    const coords = chain.map((c) => `${c.lng.toFixed(6)},${c.lat.toFixed(6)}`).join(';');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${coords}?overview=false`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = await res.json();
    const legs = json?.routes?.[0]?.legs;
    if (!Array.isArray(legs) || legs.length !== chain.length - 1) return null;
    return legs.map((l: { distance?: number; duration?: number }) => ({
      distanceKm: Math.max(0.1, (l.distance || 0) / 1000),
      durationS: Math.max(300, Math.round(l.duration || 0)),
    }));
  } catch {
    return null;
  }
}

function formatHours(seconds: number): string {
  const hrs = Math.max(0.1, Math.round((seconds / 3600) * 10) / 10);
  return `${hrs} soat`;
}

interface StopNode {
  name: string;
  region: string;
  address: string;
  lat: number;
  lng: number;
  coords: string;
  hasCoords: boolean;
}

function pointToStop(p: Point): StopNode {
  const hasCoords = isValidUzCoords(p.latitude, p.longitude);
  return {
    name: p.name,
    region: detectRegion(p.name, p.address, p.latitude, p.longitude),
    address: p.address || '—',
    lat: hasCoords ? p.latitude : 0,
    lng: hasCoords ? p.longitude : 0,
    coords: hasCoords ? `${p.latitude.toFixed(6)}, ${p.longitude.toFixed(6)}` : '—',
    hasCoords,
  };
}

function homeToStop(home: HomeBase): StopNode {
  const hasCoords = isValidUzCoords(home.lat, home.lng);
  const region =
    (home.region && home.region.trim()) ||
    detectRegion(home.name, home.address, hasCoords ? home.lat : undefined, hasCoords ? home.lng : undefined);
  return {
    name: home.name || 'Uy',
    region,
    address: home.address || '—',
    lat: hasCoords ? home.lat : 0,
    lng: hasCoords ? home.lng : 0,
    coords: hasCoords ? `${home.lat.toFixed(6)}, ${home.lng.toFixed(6)}` : '—',
    hasCoords,
  };
}

export async function buildTripsExcelWorkbook(params: {
  trips: Trip[];
  visits: Visit[];
  points: Point[];
  periodLabel: string;
  workerName?: string;
  homeBaseOverride?: HomeBase;
  skipOsrm?: boolean;
}) {
  const { trips, visits, points, periodLabel, workerName, homeBaseOverride, skipOsrm } = params;
  const ExcelMod = await import('exceljs');
  const ExcelJS = ((ExcelMod as any).default || ExcelMod) as typeof import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'UzmulkTracker';
  wb.created = new Date();

  const ws = wb.addWorksheet('Safarlar hisoboti', {
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  const homeNode = homeToStop(homeBaseOverride || loadHomeBase(trips[0]?.worker_id));
  const savedRoutes = typeof localStorage !== 'undefined' ? loadAllTripRoutes() : {};
  const pointsById = new Map(points.map((p) => [p.id, p]));

  // Group visits by YYYY-MM-DD in chronological order
  const visitsByDay = new Map<string, Visit[]>();
  const sortedVisits = [...visits].sort(
    (a, b) => new Date(a.visited_at).getTime() - new Date(b.visited_at).getTime()
  );
  for (const v of sortedVisits) {
    const dayKey = format(new Date(v.visited_at), 'yyyy-MM-dd');
    const arr = visitsByDay.get(dayKey) || [];
    arr.push(v);
    visitsByDay.set(dayKey, arr);
  }

  // Sort trips chronologically
  const sortedTrips = [...trips].sort(
    (a, b) => new Date(a.started_at).getTime() - new Date(b.started_at).getTime()
  );

  // Build full list of legs across all trips
  interface ExcelLeg {
    startDt: Date;
    endDt: Date;
    from: StopNode;
    to: StopNode;
    durationS: number;
    km: number;
  }

  const allLegs: ExcelLeg[] = [];

  for (const trip of sortedTrips) {
    const startDateObj = new Date(trip.started_at);
    const startMs = startDateObj.getTime();
    const rawEndMs = trip.ended_at
      ? new Date(trip.ended_at).getTime()
      : startMs + Math.max(3600, trip.total_duration_s || 3600) * 1000;

    // Guard against legacy corrupted ended_at (e.g. date mismatch causing 108.5h or negative -7h):
    // Always keep a single-day trip's endMs on the same calendar day as started_at (within 0.5h..18h).
    let endMs = rawEndMs;
    const rawSpanHours = (rawEndMs - startMs) / 3600_000;
    if (rawSpanHours <= 0.1 || rawSpanHours > 18) {
      const dayPrefix = format(startDateObj, 'yyyy-MM-dd');
      const endClock = trip.ended_at ? format(new Date(trip.ended_at), 'HH:mm') : '18:00';
      const sameDayCandidate = new Date(`${dayPrefix}T${endClock}:00`).getTime();
      const candHours = (sameDayCandidate - startMs) / 3600_000;
      if (candHours > 0.2 && candHours <= 18) {
        endMs = sameDayCandidate;
      } else {
        const fallbackEnd = new Date(`${dayPrefix}T18:00:00`).getTime();
        endMs = fallbackEnd > startMs + 1800_000 ? fallbackEnd : startMs + 8 * 3600_000;
      }
    }
    const totalTripKm = Number(((trip.total_distance_m || 0) / 1000).toFixed(1));
    const dayKey = format(new Date(trip.started_at), 'yyyy-MM-dd');

    // 1. Determine ordered branch stops for this trip:
    //    Priority A: explicit route stops saved on this trip
    //    Priority B: all unique branches visited on this day (chronologically)
    let stopPoints: Point[] = [];
    let returnHome = true;

    const saved = trip.route_meta || savedRoutes[trip.id];
    const hotelToStop = (h: SavedHotel): StopNode => {
      const hasCoords = isValidUzCoords(Number(h.lat), Number(h.lng));
      return {
        name: /^mehmonxona|гостиниц|hotel/i.test(h.name) ? h.name : `Mehmonxona: ${h.name}`,
        region: detectRegion(h.name, h.address || '', hasCoords ? Number(h.lat) : undefined, hasCoords ? Number(h.lng) : undefined),
        address: h.address || 'Mehmonxona',
        lat: hasCoords ? Number(h.lat) : 0,
        lng: hasCoords ? Number(h.lng) : 0,
        coords: hasCoords ? `${Number(h.lat).toFixed(6)}, ${Number(h.lng).toFixed(6)}` : '—',
        hasCoords,
      };
    };

    if (saved) {
      if (saved.pointIds && saved.pointIds.length > 0) {
        stopPoints = saved.pointIds
          .map((id) => pointsById.get(id))
          .filter((p): p is Point => !!p);
      }
      returnHome = saved.endHotel ? false : saved.returnHome;
    }
    if (stopPoints.length === 0) {
      const dayVisits = visitsByDay.get(dayKey) || [];
      const seen = new Set<string>();
      for (const v of dayVisits) {
        const pt = v.point || (v.point_id ? pointsById.get(v.point_id) : undefined);
        if (pt && !seen.has(pt.id)) {
          seen.add(pt.id);
          stopPoints.push(pt);
        }
      }
    }

    // Build stop chain: Start (Home or Hotel) -> Stop 1 -> Stop 2 -> ... -> End (Hotel or Home)
    const startNode = saved?.startHotel ? hotelToStop(saved.startHotel) : homeNode;
    const chain: StopNode[] = [startNode];
    if (stopPoints.length > 0) {
      for (const pt of stopPoints) {
        chain.push(pointToStop(pt));
      }
      if (saved?.endHotel) {
        chain.push(hotelToStop(saved.endHotel));
      } else if (returnHome) {
        chain.push(homeNode);
      }
    } else if (saved?.endHotel) {
      chain.push(hotelToStop(saved.endHotel));
    } else {
      // No visits or stops recorded for this day: single placeholder leg
      chain.push({
        name: 'Kadastr filiali',
        region: homeNode.region,
        address: '—',
        lat: homeNode.lat,
        lng: homeNode.lng,
        coords: '—',
        hasCoords: false,
      });
    }

    // Split total distance & time across legs using real OSRM driving roads (with Haversine fallback)
    const legCount = chain.length - 1;
    const allHaveCoords = chain.every((n) => n.hasCoords);
    const osrmLegs =
      !skipOsrm && allHaveCoords && chain.length >= 2 && (stopPoints.length > 0 || saved?.endHotel)
        ? await fetchOsrmLegs(chain)
        : null;

    const rawWeights: number[] = [];
    for (let i = 0; i < legCount; i++) {
      if (osrmLegs && osrmLegs[i]) {
        rawWeights.push(osrmLegs[i].distanceKm);
      } else if (chain[i].hasCoords && chain[i + 1].hasCoords) {
        const d = haversineKm(chain[i].lat, chain[i].lng, chain[i + 1].lat, chain[i + 1].lng);
        rawWeights.push(d > 0.2 ? d : 1);
      } else {
        rawWeights.push(0); // placeholder, replaced by average of valid legs or 1
      }
    }
    const validWeights = rawWeights.filter((w) => w > 0);
    const fallbackWeight =
      validWeights.length > 0 ? validWeights.reduce((s, w) => s + w, 0) / validWeights.length : 1;
    const finalWeights = rawWeights.map((w) => (w > 0 ? w : fallbackWeight));
    const weightSum = finalWeights.reduce((s, w) => s + w, 0) || legCount;

    // Compute realistic driving duration for each leg (OSRM real drive time, or ~55 km/h estimate)
    const rawDriveSeconds: number[] = [];
    for (let i = 0; i < legCount; i++) {
      if (osrmLegs && osrmLegs[i]) {
        rawDriveSeconds.push(Math.max(300, osrmLegs[i].durationS));
      } else {
        const estKm = totalTripKm * (finalWeights[i] / weightSum);
        // Realistic Uzbekistan intercity/city average ~55 km/h, minimum 5 min
        rawDriveSeconds.push(Math.max(300, Math.round((estKm / 55) * 3600)));
      }
    }

    const totalSpanS = Math.max(600, Math.round((endMs - startMs) / 1000));
    const totalRawDriveS = rawDriveSeconds.reduce((s, d) => s + d, 0);

    // If total driving exceeds the trip's start..end window, scale driving durations proportionally so we never overshoot endMs.
    // Otherwise, distribute the remaining time evenly as realistic work pauses at the intermediate branch stops!
    const legDriveSeconds: number[] =
      totalRawDriveS > totalSpanS
        ? rawDriveSeconds.map((d) => Math.max(300, Math.round((d / totalRawDriveS) * totalSpanS)))
        : rawDriveSeconds;

    const actualDriveSumS = legDriveSeconds.reduce((s, d) => s + d, 0);
    const intermediateStops = Math.max(0, legCount - 1);
    const workBudgetS = Math.max(0, totalSpanS - actualDriveSumS);
    const workPausePerStopS = intermediateStops > 0 ? Math.floor(workBudgetS / intermediateStops) : 0;

    let remainingKm = totalTripKm;
    let cursorMs = startMs;

    for (let i = 0; i < legCount; i++) {
      const ratio = finalWeights[i] / weightSum;
      const legKm =
        i === legCount - 1
          ? Math.max(0, Number(remainingKm.toFixed(1)))
          : Math.min(Math.max(0, Number(remainingKm.toFixed(1))), Number((totalTripKm * ratio).toFixed(1)));
      remainingKm = Number((remainingKm - legKm).toFixed(1));

      const legDurationS = legDriveSeconds[i];
      let legStartMs = cursorMs;
      let legEndMs = legStartMs + legDurationS * 1000;

      // Anchor final leg to end cleanly at the user's specified return time (endMs)
      if (i === legCount - 1 && intermediateStops > 0 && endMs > legStartMs + 300_000) {
        legEndMs = endMs;
        legStartMs = Math.max(cursorMs, endMs - legDurationS * 1000);
      } else if (i === legCount - 1 && intermediateStops === 0 && endMs > startMs + 300_000) {
        legEndMs = endMs;
      }

      const finalLegDurationS = Math.max(300, Math.round((legEndMs - legStartMs) / 1000));
      cursorMs = legEndMs + (i < legCount - 1 ? workPausePerStopS * 1000 : 0);

      allLegs.push({
        startDt: new Date(legStartMs),
        endDt: new Date(legEndMs),
        from: chain[i],
        to: chain[i + 1],
        durationS: finalLegDurationS,
        km: legKm,
      });
    }
  }

  // Exact sum of leg km so Row 2 KPI and Footer =SUM(M5:M...) ALWAYS match to 0.0 km
  const totalKm = Number(allLegs.reduce((s, l) => s + l.km, 0).toFixed(1));
  const totalComp = Math.round(sortedTrips.reduce((s, t) => s + (Number(t.compensation_uzs) || 0), 0));

  // Column widths matching all 13 columns of Yangi_safarlar_muallif.xlsx
  ws.columns = [
    { key: 'num', width: 10 },
    { key: 'startDt', width: 20 },
    { key: 'fromName', width: 28 },
    { key: 'fromRegion', width: 15 },
    { key: 'fromAddr', width: 22 },
    { key: 'fromCoords', width: 22 },
    { key: 'endDt', width: 20 },
    { key: 'toName', width: 32 },
    { key: 'toRegion', width: 15 },
    { key: 'toAddr', width: 24 },
    { key: 'toCoords', width: 22 },
    { key: 'duration', width: 16 },
    { key: 'distance', width: 15 },
  ];

  // Row 1: Executive Title Banner
  ws.mergeCells('A1:M1');
  const titleCell = ws.getCell('A1');
  titleCell.value = `SAFARLAR VA MASOFA HISOBOTI — ${periodLabel.toUpperCase()}${workerName ? ` (${workerName})` : ''}`;
  titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getRow(1).height = 30;

  // Row 2: KPI Subtitle
  ws.mergeCells('A2:M2');
  const subCell = ws.getCell('A2');
  subCell.value = `Jami yo'nalishlar: ${allLegs.length} ta   |   Jami masofa: ${totalKm.toFixed(1)} km   |   Kompensatsiya (${COST_PER_KM.toLocaleString('ru-RU')} so'm/km): ${totalComp.toLocaleString('ru-RU')} so'm`;
  subCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E3A5F' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2F8' } };
  subCell.alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getRow(2).height = 22;

  ws.getRow(3).height = 8;

  // Row 4: Table Headers
  const headers = [
    'Tartib raqami',
    'Boshlanish sanasi va vaqti',
    'Qayerdan Nomi',
    'Qayerdan Viloyat',
    'Qayerdan Manzil',
    'Qayerdan Koordinatalari',
    'Tugash sanasi va vaqti',
    'Qayerga Nomi',
    'Qayerga Viloyat',
    'Qayerga Manzil',
    'Qayerga Koordinatalari',
    'Jami sarflangan vaqt',
    'Jami masofa',
  ];

  const headerRow = ws.getRow(4);
  headerRow.values = headers;
  headerRow.height = 32;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF1D4ED8' } },
      bottom: { style: 'medium', color: { argb: 'FF1E3A5F' } },
      left: { style: 'thin', color: { argb: 'FF60A5FA' } },
      right: { style: 'thin', color: { argb: 'FF60A5FA' } },
    };
  });

  ws.autoFilter = 'A4:M4';

  const thinBorder = {
    top: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
    bottom: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
    left: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
    right: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
  };

  allLegs.forEach((leg, idx) => {
    const row = ws.addRow([
      idx + 1,
      format(leg.startDt, 'dd.MM.yyyy HH:mm'),
      leg.from.name,
      leg.from.region,
      leg.from.address,
      leg.from.coords,
      format(leg.endDt, 'dd.MM.yyyy HH:mm'),
      leg.to.name,
      leg.to.region,
      leg.to.address,
      leg.to.coords,
      formatHours(leg.durationS),
      leg.km,
    ]);

    row.height = 24;
    const isZebra = idx % 2 === 1;

    row.eachCell((cell, colNum) => {
      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: colNum === 1 || colNum === 13,
        color: { argb: colNum === 13 ? 'FF1D4ED8' : 'FF1E293B' },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: isZebra ? 'FFF8FAFC' : 'FFFFFFFF' },
      };
      cell.border = thinBorder;
      cell.alignment = {
        vertical: 'middle',
        horizontal:
          colNum === 1 || colNum === 2 || colNum === 6 || colNum === 7 || colNum === 11 || colNum === 12
            ? 'center'
            : colNum === 13
            ? 'right'
            : 'left',
        wrapText: true,
      };
      if (colNum === 13) {
        cell.numFmt = '0.0';
      }
    });
  });

  // Total Summary Row
  const lastDataRow = 4 + allLegs.length;
  const totalRow = ws.addRow([
    '',
    'JAMI',
    '',
    '',
    '',
    '',
    '',
    `Jami yo'nalishlar: ${allLegs.length} ta`,
    '',
    '',
    '',
    `${totalComp.toLocaleString('ru-RU')} so'm`,
    { formula: allLegs.length > 0 ? `SUM(M5:M${lastDataRow})` : '0', result: Number(totalKm.toFixed(1)) },
  ]);
  totalRow.height = 28;
  totalRow.eachCell((cell, colNum) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF065F46' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
    cell.border = {
      top: { style: 'double', color: { argb: 'FF10B981' } },
      bottom: { style: 'medium', color: { argb: 'FF10B981' } },
      left: { style: 'thin', color: { argb: 'FFA7F3D0' } },
      right: { style: 'thin', color: { argb: 'FFA7F3D0' } },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: colNum === 13 ? 'right' : colNum === 2 || colNum === 12 ? 'center' : 'left',
    };
    if (colNum === 13) {
      cell.numFmt = '0.0 "km"';
    }
  });

  return wb;
}

export async function exportTripsToStyledExcel(params: {
  trips: Trip[];
  visits: Visit[];
  points: Point[];
  periodLabel: string;
  fileName: string;
  workerName?: string;
}) {
  const workerId = params.trips[0]?.worker_id;
  const cloudHome = workerId ? await syncHomeBaseFromCloud(workerId) : undefined;

  // Rotation-proof: ensure any cross-region or reassigned pointIds referenced in trips/visits
  // are loaded from Supabase even if they belong to another engineer's region!
  let mergedPoints = params.points;
  try {
    const knownIds = new Set(params.points.map((p) => p.id));
    const missingIds = new Set<string>();
    const savedRoutes = typeof localStorage !== 'undefined' ? loadAllTripRoutes() : {};
    for (const t of params.trips) {
      const meta = t.route_meta || savedRoutes[t.id];
      if (meta?.pointIds) {
        for (const id of meta.pointIds) {
          if (id && !knownIds.has(id)) missingIds.add(id);
        }
      }
    }
    for (const v of params.visits) {
      if (v.point_id && !v.point && !knownIds.has(v.point_id)) {
        missingIds.add(v.point_id);
      }
    }
    if (missingIds.size > 0) {
      const { data } = await supabase
        .from('points')
        .select('*')
        .in('id', Array.from(missingIds));
      if (Array.isArray(data) && data.length > 0) {
        mergedPoints = [...params.points, ...(data as Point[])];
      }
    }
  } catch {}

  const wb = await buildTripsExcelWorkbook({
    ...params,
    points: mergedPoints,
    homeBaseOverride: cloudHome,
  });
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = params.fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
