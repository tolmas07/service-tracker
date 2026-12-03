import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { X, Check, Search, Loader2, Locate } from 'lucide-react';
import { detectRegion } from '../../lib/uzbekistanRegions';

const hotelPinIcon = L.divIcon({
  className: '',
  html: `<div style="width:32px;height:32px;background:#4f46e5;border:3px solid white;border-radius:50%;box-shadow:0 3px 10px rgba(79,70,229,0.5);display:flex;align-items:center;justify-content:center;color:white;font-size:15px;font-weight:bold;">H</div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});

interface NominatimItem {
  display_name: string;
  lat: string;
  lon: string;
}

function MapController({
  target,
  onPick,
}: {
  target: { lat: number; lng: number; zoom?: number } | null;
  onPick: (lat: number, lng: number) => void;
}) {
  const map = useMap();

  useEffect(() => {
    const t = setTimeout(() => map.invalidateSize(), 120);
    return () => clearTimeout(t);
  }, [map]);

  useEffect(() => {
    if (target) {
      map.setView([target.lat, target.lng], target.zoom ?? 15, { animate: true });
    }
  }, [map, target]);

  useMapEvents({
    click(e) {
      onPick(e.latlng.lat, e.latlng.lng);
    },
  });

  return null;
}

/**
 * Extracts lat/lng from pasted Google Maps, Yandex Maps, 2GIS links or plain "40.489, 68.784" text.
 */
export function parseCoordsOrMapLink(input: string): { lat: number; lng: number } | null {
  const s = input.trim();
  if (!s) return null;

  // 1. Yandex Maps uses ll=LNG,LAT or pt=LNG,LAT (longitude first!)
  const yandexMatch = s.match(/[?&](?:ll|pt)=(-?\d+\.\d+)(?:%2C|,)(-?\d+\.\d+)/i);
  if (yandexMatch) {
    const lng = parseFloat(yandexMatch[1]);
    const lat = parseFloat(yandexMatch[2]);
    if (lat >= 36 && lat <= 47 && lng >= 55 && lng <= 75) return { lat, lng };
  }

  // 2. Google Maps !3dLAT!4dLNG
  const g3d = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (g3d) {
    const lat = parseFloat(g3d[1]);
    const lng = parseFloat(g3d[2]);
    if (lat >= 36 && lat <= 47 && lng >= 55 && lng <= 75) return { lat, lng };
  }

  // 3. Google Maps @LAT,LNG or ?q=LAT,LNG or plain "LAT, LNG"
  const general = s.match(/(-?\d{2}\.\d{2,})[\s,;/]+(-?\d{2}\.\d{2,})/);
  if (general) {
    const a = parseFloat(general[1]);
    const b = parseFloat(general[2]);
    // Auto-detect order for Uzbekistan (lat is 36..46, lng is 55..74)
    if (a >= 36 && a <= 47 && b >= 55 && b <= 75) return { lat: a, lng: b };
    if (b >= 36 && b <= 47 && a >= 55 && a <= 75) return { lat: b, lng: a };
  }

  return null;
}

export function HotelLocationPicker({
  initialLat,
  initialLng,
  onSelect,
  onClose,
}: {
  initialLat?: number;
  initialLng?: number;
  onSelect: (coords: { lat: number; lng: number; suggestedAddress?: string }) => void;
  onClose: () => void;
}) {
  const hasInit =
    typeof initialLat === 'number' &&
    typeof initialLng === 'number' &&
    initialLat >= 36 &&
    initialLng >= 55;

  const [picked, setPicked] = useState<{ lat: number; lng: number } | null>(
    hasInit ? { lat: initialLat!, lng: initialLng! } : null
  );
  const [flyTarget, setFlyTarget] = useState<{ lat: number; lng: number; zoom?: number } | null>(
    hasInit ? { lat: initialLat!, lng: initialLng!, zoom: 15 } : null
  );
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<NominatimItem[]>([]);
  const [suggestedAddr, setSuggestedAddr] = useState<string | undefined>(undefined);
  const debounceRef = useRef<number | null>(null);

  const runSearch = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) {
      setResults([]);
      return;
    }
    // Check if user pasted a link or coordinates directly into the search bar!
    const parsed = parseCoordsOrMapLink(trimmed);
    if (parsed) {
      setPicked(parsed);
      setFlyTarget({ ...parsed, zoom: 16 });
      setResults([]);
      return;
    }
    if (trimmed.length < 3) return;
    setSearching(true);
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&countrycodes=uz&limit=6&accept-language=ru&q=${encodeURIComponent(trimmed)}`
      );
      if (resp.ok) {
        const data = (await resp.json()) as NominatimItem[];
        setResults(data || []);
      }
    } catch {
      // ignore network error
    } finally {
      setSearching(false);
    }
  };

  const handleQueryChange = (val: string) => {
    setQuery(val);
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      void runSearch(val);
    }, 450);
  };

  const locateMe = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setPicked(next);
        setFlyTarget({ ...next, zoom: 16 });
      },
      () => {},
      { enableHighAccuracy: true, timeout: 6000 }
    );
  };

  const detectedRegion = picked ? detectRegion('', suggestedAddr || '', picked.lat, picked.lng) : null;

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex flex-col bg-white h-[100dvh] w-screen overflow-hidden">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-3 py-2.5 flex items-center gap-2 shrink-0 safe-top">
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 hover:bg-gray-100 rounded-xl cursor-pointer"
        >
          <X size={20} className="text-gray-600" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold text-gray-900 truncate">Укажите гостиницу на карте</h2>
          <p className="text-[11px] text-gray-500 truncate">Нажмите на карту или найдите по названию / городу</p>
        </div>
        <button
          type="button"
          onClick={locateMe}
          className="p-2 bg-indigo-50 text-indigo-700 rounded-xl hover:bg-indigo-100 cursor-pointer"
          title="Моё местоположение"
        >
          <Locate size={16} />
        </button>
      </div>

      {/* Search bar (city / hotel / Google or Yandex Maps link / coords) */}
      <div className="px-3 py-2 bg-white border-b border-gray-100 shrink-0 relative">
        <div className="relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void runSearch(query);
              }
            }}
            placeholder="Поиск: город, гостиница или ссылка Google/Yandex Maps..."
            className="w-full pl-9 pr-8 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none"
          />
          {searching ? (
            <Loader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-indigo-500 animate-spin" />
          ) : query ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setResults([]);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 cursor-pointer"
            >
              <X size={13} />
            </button>
          ) : null}
        </div>

        {results.length > 0 && (
          <div className="absolute left-3 right-3 top-full mt-1 z-[1100] bg-white border border-gray-200 rounded-xl shadow-xl max-h-56 overflow-y-auto divide-y divide-gray-100">
            {results.map((item, i) => (
              <button
                key={i}
                type="button"
                onClick={() => {
                  const lat = parseFloat(item.lat);
                  const lng = parseFloat(item.lon);
                  setPicked({ lat, lng });
                  setFlyTarget({ lat, lng, zoom: 16 });
                  setSuggestedAddr(item.display_name.split(',').slice(0, 2).join(',').trim());
                  setResults([]);
                }}
                className="w-full px-3 py-2.5 text-left text-xs text-gray-800 hover:bg-indigo-50 cursor-pointer"
              >
                {item.display_name}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Interactive Map */}
      <div className="flex-1 min-h-0 relative">
        <MapContainer
          center={hasInit ? [initialLat!, initialLng!] : [40.4897, 68.7842]}
          zoom={hasInit ? 15 : 7}
          className="h-full w-full"
          style={{ height: '100%', width: '100%' }}
          zoomControl={false}
          attributionControl={false}
        >
          <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <MapController
            target={flyTarget}
            onPick={(lat, lng) => {
              setPicked({ lat, lng });
              setSuggestedAddr(undefined);
            }}
          />
          {picked && (
            <Marker
              position={[picked.lat, picked.lng]}
              icon={hotelPinIcon}
              draggable
              eventHandlers={{
                dragend: (e) => {
                  const pos = e.target.getLatLng();
                  setPicked({ lat: pos.lat, lng: pos.lng });
                },
              }}
            />
          )}
        </MapContainer>

        {/* Bottom Confirmation Bar */}
        <div className="absolute bottom-3 left-3 right-3 z-[1000] bg-white rounded-2xl shadow-2xl border border-gray-200 p-3 safe-bottom">
          {picked ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-mono font-semibold text-gray-800">
                  {picked.lat.toFixed(6)}, {picked.lng.toFixed(6)}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-bold text-[11px]">
                  {detectedRegion}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  onSelect({
                    lat: picked.lat,
                    lng: picked.lng,
                    suggestedAddress: suggestedAddr,
                  })
                }
                className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Check size={15} strokeWidth={2.5} /> Подтвердить эту локацию
              </button>
            </div>
          ) : (
            <div className="text-center text-xs text-gray-500 py-1">
              Нажмите на нужную точку на карте или найдите город/гостиницу в поиске выше
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
