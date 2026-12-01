import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { MapContainer, TileLayer, Marker, Polyline } from 'react-leaflet';
import L from 'leaflet';
import type { Point, Trip, TripPoint } from '../../types';
import { format, startOfMonth, subDays, subMonths } from 'date-fns';
import { ru } from 'date-fns/locale';
import {
  ChevronDown,
  ChevronUp,
  Route,
  MapPin,
  Ruler,
  Users,
  BarChart3,
  Download,
  Calendar,
  AlertTriangle,
  Wifi,
  Search,
  ArrowRightLeft,
  X,
  CheckCircle2,
  Printer,
  Clock,
} from 'lucide-react';
import { useManagerStore } from '../../stores/managerStore';
import { getVisitAgeInfo, usePrintSummary30d } from '../../hooks/usePrintStats';
import { exportManagerPointsExcel, exportManagerTeamTripsExcel } from '../../lib/managerExcelExport';
import { ManagerCalendar, type CalendarVisitItem } from './ManagerCalendar';

const LATEST_PERSO_VERSION = '1.6.4';

const statusColors: Record<string, string> = {
  working: '#16a34a',
  not_working: '#dc2626',
  sent_to_repair: '#d97706',
  unknown: '#6b7280',
};

const statusLabels: Record<string, string> = {
  working: 'Работает',
  not_working: 'Не работает',
  sent_to_repair: 'На ремонте',
  unknown: 'Неизвестно',
};

const statusBadge: Record<string, string> = {
  working: 'bg-green-100 text-green-700',
  not_working: 'bg-red-100 text-red-700',
  sent_to_repair: 'bg-amber-100 text-amber-700',
  unknown: 'bg-gray-100 text-gray-600',
};

function isPointOnline(lastSeen?: string | null): boolean {
  if (!lastSeen) return false;
  return Date.now() - new Date(lastSeen).getTime() <= 150_000;
}

function hasPrinterError(model?: string | null): boolean {
  if (!model || !model.includes('[')) return false;
  const lower = model.toLowerCase();
  return !lower.includes('готов') && !lower.includes('карту') && !lower.includes('греется') && !lower.includes('печать');
}

function isLowSupplies(p: Point): boolean {
  return (p.ribbon_level != null && p.ribbon_level <= 20) || (p.film_level != null && p.film_level <= 20);
}

// Inline trip route map
function TripRouteMap({ tripId }: { tripId: string }) {
  const { data: points = [], isLoading } = useQuery({
    queryKey: ['trip-points', tripId],
    queryFn: async () => {
      const { data } = await supabase.from('trip_points').select('*').eq('trip_id', tripId).order('recorded_at');
      return (data || []) as TripPoint[];
    },
  });

  if (isLoading) return <div className="h-32 bg-gray-100 rounded-xl animate-pulse" />;
  if (points.length < 2) {
    return (
      <div className="h-20 bg-gray-50 rounded-xl flex items-center justify-center text-xs text-gray-400">
        Ручная запись поездки (без GPS-трека)
      </div>
    );
  }

  const positions: [number, number][] = points.map((p) => [p.latitude, p.longitude]);
  const bounds = L.latLngBounds(positions);
  const startIcon = L.divIcon({
    className: '',
    html: '<div style="width:12px;height:12px;background:#16a34a;border:2px solid white;border-radius:50%"></div>',
    iconSize: [12, 12],
    iconAnchor: [6, 6],
  });
  const endIcon = L.divIcon({
    className: '',
    html: '<div style="width:12px;height:12px;background:#dc2626;border:2px solid white;border-radius:50%"></div>',
    iconSize: [12, 12],
    iconAnchor: [6, 6],
  });

  return (
    <div className="h-36 rounded-xl overflow-hidden border border-gray-200">
      <MapContainer
        bounds={bounds}
        boundsOptions={{ padding: [20, 20] }}
        className="h-full w-full"
        zoomControl={false}
        attributionControl={false}
        dragging={false}
        scrollWheelZoom={false}
      >
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <Polyline positions={positions} color="#2563eb" weight={3} opacity={0.85} />
        <Marker position={positions[0]} icon={startIcon} />
        <Marker position={positions[positions.length - 1]} icon={endIcon} />
      </MapContainer>
    </div>
  );
}

type Tab = 'overview' | 'calendar' | 'points' | 'trips';
type AlertTab = 'broken' | 'supplies' | 'overdue' | 'outdated';
type PointFilter = 'all' | 'working' | 'not_working' | 'online' | 'low_supplies' | 'overdue' | 'outdated';
type PeriodPreset = 'today' | '7d' | 'month' | '15to15' | 'all' | 'custom';

export function ManagerDashboard() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<Tab>('overview');
  const [alertTab, setAlertTab] = useState<AlertTab>('broken');
  const [pointFilter, setPointFilter] = useState<PointFilter>('all');
  const [pointSearch, setPointSearch] = useState('');
  const [reassignPoint, setReassignPoint] = useState<Point | null>(null);
  const [reassignTargetWorker, setReassignTargetWorker] = useState('');
  const [exporting, setExporting] = useState(false);

  const { selectedWorker, setSelectedWorker } = useManagerStore();
  const [expandedTrip, setExpandedTrip] = useState<string | null>(null);

  const [preset, setPreset] = useState<PeriodPreset>('month');
  const [dateFrom, setDateFrom] = useState(() => format(startOfMonth(new Date()), 'yyyy-MM-dd'));
  const [dateTo, setDateTo] = useState(() => format(new Date(), 'yyyy-MM-dd'));

  const applyPreset = (next: PeriodPreset) => {
    setPreset(next);
    const now = new Date();
    if (next === 'today') {
      const s = format(now, 'yyyy-MM-dd');
      setDateFrom(s);
      setDateTo(s);
    } else if (next === '7d') {
      setDateFrom(format(subDays(now, 6), 'yyyy-MM-dd'));
      setDateTo(format(now, 'yyyy-MM-dd'));
    } else if (next === 'month') {
      setDateFrom(format(startOfMonth(now), 'yyyy-MM-dd'));
      setDateTo(format(now, 'yyyy-MM-dd'));
    } else if (next === '15to15') {
      // 15th of previous month to 15th of current month (or current 15th to next)
      const day = now.getDate();
      if (day >= 15) {
        setDateFrom(format(new Date(now.getFullYear(), now.getMonth(), 15), 'yyyy-MM-dd'));
        setDateTo(format(now, 'yyyy-MM-dd'));
      } else {
        const prev = subMonths(now, 1);
        setDateFrom(format(new Date(prev.getFullYear(), prev.getMonth(), 15), 'yyyy-MM-dd'));
        setDateTo(format(new Date(now.getFullYear(), now.getMonth(), 15), 'yyyy-MM-dd'));
      }
    } else if (next === 'all') {
      setDateFrom('');
      setDateTo('');
    }
  };

  // Fetch all workers
  const { data: workers = [] } = useQuery({
    queryKey: ['workers'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await supabase.from('profiles').select('id, full_name').eq('role', 'worker').order('full_name');
      return (data || []) as { id: string; full_name: string }[];
    },
  });

  // Fetch all points (live)
  const { data: allPoints = [] } = useQuery({
    queryKey: ['points', 'manager-all'],
    staleTime: 30_000,
    queryFn: async () => {
      const { data } = await supabase.from('points').select('*').order('name');
      return (data || []) as Point[];
    },
  });

  // Fetch recent visits (last 500 for calendar, last-visit calculations, and period KPIs)
  const { data: allVisits = [] } = useQuery({
    queryKey: ['visits', 'manager-calendar'],
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from('visits')
        .select('id, point_id, worker_id, visited_at, work_type, work_description, status_after, point:points(id, name, address), worker:profiles(full_name), photos(storage_path)')
        .order('visited_at', { ascending: false })
        .limit(600);
      return (data || []) as unknown as CalendarVisitItem[];
    },
  });

  // Fetch trips
  const { data: allTrips = [] } = useQuery({
    queryKey: ['trips', 'manager-all'],
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from('trips')
        .select('*, worker:profiles(full_name)')
        .order('started_at', { ascending: false })
        .limit(300);
      return (data || []) as (Trip & { worker?: { full_name: string } })[];
    },
  });

  // 30-day print stats per point
  const { data: printSummary = {} } = usePrintSummary30d();

  // Reassign point mutation (rotation support)
  const reassignMutation = useMutation({
    mutationFn: async ({ pointId, workerId }: { pointId: string; workerId: string }) => {
      const { error } = await supabase.from('points').update({ worker_id: workerId }).eq('id', pointId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['points'] });
      setReassignPoint(null);
    },
  });

  const workersById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const w of workers) map[w.id] = w.full_name;
    return map;
  }, [workers]);

  // Last visit timestamp per point
  const lastVisitsByPoint = useMemo(() => {
    const map: Record<string, string> = {};
    for (const v of allVisits) {
      if (!map[v.point_id] || v.visited_at > map[v.point_id]) {
        map[v.point_id] = v.visited_at;
      }
    }
    return map;
  }, [allVisits]);

  // Scope by selectedWorker
  const scopedPoints = useMemo(
    () => (selectedWorker === 'all' ? allPoints : allPoints.filter((p) => p.worker_id === selectedWorker)),
    [allPoints, selectedWorker]
  );

  const inDateRange = (iso: string) => {
    if (!dateFrom && !dateTo) return true;
    const d = new Date(iso);
    if (dateFrom && d < new Date(`${dateFrom}T00:00:00`)) return false;
    if (dateTo && d > new Date(`${dateTo}T23:59:59`)) return false;
    return true;
  };

  const filteredTrips = useMemo(
    () =>
      allTrips.filter(
        (t) => (selectedWorker === 'all' || t.worker_id === selectedWorker) && inDateRange(t.started_at)
      ),
    [allTrips, selectedWorker, dateFrom, dateTo]
  );

  const filteredVisits = useMemo(
    () =>
      allVisits.filter(
        (v) => (selectedWorker === 'all' || v.worker_id === selectedWorker) && inDateRange(v.visited_at)
      ),
    [allVisits, selectedWorker, dateFrom, dateTo]
  );

  // KPI metrics
  const kpis = useMemo(() => {
    const totalPoints = scopedPoints.length;
    const working = scopedPoints.filter((p) => p.status === 'working').length;
    const notWorking = scopedPoints.filter((p) => p.status === 'not_working').length;
    const readyPct = totalPoints > 0 ? Math.round((working / totalPoints) * 100) : 0;
    const online = scopedPoints.filter((p) => isPointOnline(p.last_seen)).length;
    const updatedApp = scopedPoints.filter((p) => p.app_version === LATEST_PERSO_VERSION).length;
    const totalKm = filteredTrips.reduce((s, t) => s + (t.total_distance_m || 0) / 1000, 0);
    const totalComp = filteredTrips.reduce((s, t) => s + (t.compensation_uzs || 0), 0);
    const cards30d = scopedPoints.reduce((s, p) => s + (printSummary[p.id]?.last30d || 0), 0);
    return { totalPoints, working, notWorking, readyPct, online, updatedApp, totalKm, totalComp, cards30d };
  }, [scopedPoints, filteredTrips, printSummary]);

  // Alert Center lists
  const alerts = useMemo(() => {
    const broken = scopedPoints.filter((p) => p.status === 'not_working' || hasPrinterError(p.printer_model));
    const supplies = scopedPoints
      .filter((p) => isLowSupplies(p))
      .sort((a, b) => Math.min(a.ribbon_level ?? 100, a.film_level ?? 100) - Math.min(b.ribbon_level ?? 100, b.film_level ?? 100));
    const overdue = scopedPoints.filter((p) => getVisitAgeInfo(lastVisitsByPoint[p.id]).isOverdue);
    const outdated = scopedPoints.filter((p) => p.last_seen && p.app_version !== LATEST_PERSO_VERSION);
    return { broken, supplies, overdue, outdated };
  }, [scopedPoints, lastVisitsByPoint]);

  // Team summary per worker
  const teamStats = useMemo(() => {
    return workers.map((w) => {
      const wPoints = allPoints.filter((p) => p.worker_id === w.id);
      const working = wPoints.filter((p) => p.status === 'working').length;
      const notWorking = wPoints.filter((p) => p.status === 'not_working').length;
      const online = wPoints.filter((p) => isPointOnline(p.last_seen)).length;
      const overdue = wPoints.filter((p) => getVisitAgeInfo(lastVisitsByPoint[p.id]).isOverdue).length;
      const wVisits = allVisits.filter((v) => v.worker_id === w.id && inDateRange(v.visited_at)).length;
      const wTrips = allTrips.filter((t) => t.worker_id === w.id && inDateRange(t.started_at));
      const km = wTrips.reduce((s, t) => s + (t.total_distance_m || 0) / 1000, 0);
      const comp = wTrips.reduce((s, t) => s + (t.compensation_uzs || 0), 0);
      const cards30d = wPoints.reduce((s, p) => s + (printSummary[p.id]?.last30d || 0), 0);
      return {
        ...w,
        totalPoints: wPoints.length,
        working,
        notWorking,
        online,
        overdue,
        visits: wVisits,
        km,
        comp,
        cards30d,
      };
    });
  }, [workers, allPoints, allVisits, allTrips, lastVisitsByPoint, printSummary, dateFrom, dateTo]);

  // Points tab filtered list
  const filteredPointsList = useMemo(() => {
    const q = pointSearch.trim().toLowerCase();
    return scopedPoints
      .filter((p) => {
        if (q) {
          const hay = `${p.name} ${p.address || ''} ${workersById[p.worker_id] || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (pointFilter === 'working') return p.status === 'working';
        if (pointFilter === 'not_working') return p.status === 'not_working';
        if (pointFilter === 'online') return isPointOnline(p.last_seen);
        if (pointFilter === 'low_supplies') return isLowSupplies(p);
        if (pointFilter === 'overdue') return getVisitAgeInfo(lastVisitsByPoint[p.id]).isOverdue;
        if (pointFilter === 'outdated') return Boolean(p.last_seen && p.app_version !== LATEST_PERSO_VERSION);
        return true;
      })
      .sort((a, b) => {
        // Broken first, then online, then alphabetical
        if (a.status === 'not_working' && b.status !== 'not_working') return -1;
        if (b.status === 'not_working' && a.status !== 'not_working') return 1;
        const aOn = isPointOnline(a.last_seen) ? 0 : 1;
        const bOn = isPointOnline(b.last_seen) ? 0 : 1;
        if (aOn !== bOn) return aOn - bOn;
        return a.name.localeCompare(b.name);
      });
  }, [scopedPoints, pointSearch, pointFilter, workersById, lastVisitsByPoint]);

  const periodLabel = dateFrom || dateTo ? `${dateFrom || '...'} — ${dateTo || '...'}` : 'За всё время';

  const handleExportPoints = async () => {
    setExporting(true);
    try {
      await exportManagerPointsExcel(filteredPointsList, workersById, lastVisitsByPoint, periodLabel);
    } finally {
      setExporting(false);
    }
  };

  const handleExportTrips = async () => {
    setExporting(true);
    try {
      await exportManagerTeamTripsExcel(filteredTrips, periodLabel);
    } finally {
      setExporting(false);
    }
  };

  const tabs: { key: Tab; label: string; icon: React.ElementType }[] = [
    { key: 'overview', label: 'Обзор', icon: BarChart3 },
    { key: 'calendar', label: 'Календарь', icon: Calendar },
    { key: 'points', label: 'Точки', icon: MapPin },
    { key: 'trips', label: 'Поездки', icon: Route },
  ];

  const activeAlertList =
    alertTab === 'broken'
      ? alerts.broken
      : alertTab === 'supplies'
      ? alerts.supplies
      : alertTab === 'overdue'
      ? alerts.overdue
      : alerts.outdated;

  return (
    <div className="flex-1 bg-gray-50 flex flex-col overflow-hidden">
      {/* Global Filter Header */}
      <div className="bg-white border-b border-gray-200 px-4 py-3 shrink-0 space-y-2.5">
        <div className="flex items-center gap-2">
          <Users size={16} className="text-blue-600 shrink-0" />
          <select
            value={selectedWorker}
            onChange={(e) => setSelectedWorker(e.target.value)}
            className="flex-1 min-w-0 px-3 py-2 border border-gray-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none bg-white"
          >
            <option value="all">Все специалисты ({workers.length})</option>
            {workers.map((w) => (
              <option key={w.id} value={w.id}>
                {w.full_name}
              </option>
            ))}
          </select>
          <Link
            to="/expenses"
            className="shrink-0 px-3 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-xs font-bold no-underline transition-colors"
          >
            Чеки
          </Link>
        </div>

        {/* Quick Period Presets (hidden on Calendar tab which has its own month switcher) */}
        {activeTab !== 'calendar' && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {(
                [
                  { k: 'today', l: 'Сегодня' },
                  { k: '7d', l: '7 дн.' },
                  { k: 'month', l: 'Месяц' },
                  { k: '15to15', l: '15→15' },
                  { k: 'all', l: 'Всё' },
                ] as { k: PeriodPreset; l: string }[]
              ).map(({ k, l }) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => applyPreset(k)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    preset === k
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="min-w-0">
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => {
                    setPreset('custom');
                    setDateFrom(e.target.value);
                  }}
                  className="w-full min-w-0 px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs outline-none focus:border-blue-500 bg-white"
                />
              </div>
              <div className="min-w-0">
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => {
                    setPreset('custom');
                    setDateTo(e.target.value);
                  }}
                  className="w-full min-w-0 px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs outline-none focus:border-blue-500 bg-white"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Sub-Tabs */}
      <div className="bg-white border-b border-gray-200 flex shrink-0 overflow-x-auto">
        {tabs.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            className={`flex items-center justify-center flex-1 gap-1.5 px-3 py-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === key ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto">
        {/* ==================== TAB 1: OVERVIEW ==================== */}
        {activeTab === 'overview' && (
          <div className="p-4 space-y-4 pb-8 max-w-5xl mx-auto">
            {/* 4 Live KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white rounded-2xl p-3.5 border border-gray-100 shadow-sm">
                <div className="flex items-center justify-between mb-1.5">
                  <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <CheckCircle2 size={16} />
                  </div>
                  <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                    {kpis.readyPct}%
                  </span>
                </div>
                <div className="text-xl font-bold text-gray-900">
                  {kpis.working} <span className="text-xs font-normal text-gray-400">/ {kpis.totalPoints}</span>
                </div>
                <div className="text-[11px] text-gray-500 mt-0.5">
                  Работают {kpis.notWorking > 0 && <span className="text-red-600 font-semibold">• {kpis.notWorking} слом.</span>}
                </div>
              </div>

              <div className="bg-white rounded-2xl p-3.5 border border-gray-100 shadow-sm">
                <div className="flex items-center justify-between mb-1.5">
                  <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                    <Wifi size={16} />
                  </div>
                  <span className="text-[10px] font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full">
                    v{LATEST_PERSO_VERSION}: {kpis.updatedApp}
                  </span>
                </div>
                <div className="text-xl font-bold text-gray-900">{kpis.online}</div>
                <div className="text-[11px] text-gray-500 mt-0.5">Принтеров в сети сейчас</div>
              </div>

              <div className="bg-white rounded-2xl p-3.5 border border-gray-100 shadow-sm">
                <div className="flex items-center justify-between mb-1.5">
                  <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    <Ruler size={16} />
                  </div>
                  <span className="text-[10px] font-medium text-gray-400">{filteredTrips.length} поезда</span>
                </div>
                <div className="text-xl font-bold text-gray-900">{kpis.totalKm.toFixed(0)} км</div>
                <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                  {Math.round(kpis.totalComp).toLocaleString()} сум
                </div>
              </div>

              <div className="bg-white rounded-2xl p-3.5 border border-gray-100 shadow-sm">
                <div className="flex items-center justify-between mb-1.5">
                  <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                    <Printer size={16} />
                  </div>
                  <span className="text-[10px] font-medium text-gray-400">30 дн.</span>
                </div>
                <div className="text-xl font-bold text-gray-900">{filteredVisits.length}</div>
                <div className="text-[11px] text-gray-500 mt-0.5">
                  Визитов • <strong className="text-blue-700">{kpis.cards30d}</strong> карт
                </div>
              </div>
            </div>

            {/* Alert Center ("Требует внимания") */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-gray-50/70">
                <div className="flex items-center gap-2">
                  <AlertTriangle size={16} className="text-amber-500" />
                  <h3 className="text-sm font-bold text-gray-900">Требует внимания</h3>
                </div>
                <span className="text-[11px] text-gray-500">Нажмите на точку для перехода</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-2.5 bg-gray-50/40 border-b border-gray-100">
                <button
                  type="button"
                  onClick={() => setAlertTab('broken')}
                  className={`px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                    alertTab === 'broken' ? 'bg-red-600 text-white shadow-sm' : 'bg-white text-gray-700 border border-gray-200'
                  }`}
                >
                  <span>🔴 Поломки</span>
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${alertTab === 'broken' ? 'bg-white/25 text-white' : 'bg-red-50 text-red-700'}`}>
                    {alerts.broken.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setAlertTab('supplies')}
                  className={`px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                    alertTab === 'supplies' ? 'bg-amber-500 text-white shadow-sm' : 'bg-white text-gray-700 border border-gray-200'
                  }`}
                >
                  <span>🟠 Лента ≤20%</span>
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${alertTab === 'supplies' ? 'bg-white/25 text-white' : 'bg-amber-50 text-amber-700'}`}>
                    {alerts.supplies.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setAlertTab('overdue')}
                  className={`px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                    alertTab === 'overdue' ? 'bg-orange-600 text-white shadow-sm' : 'bg-white text-gray-700 border border-gray-200'
                  }`}
                >
                  <span>🟡 &gt;60 дн.</span>
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${alertTab === 'overdue' ? 'bg-white/25 text-white' : 'bg-orange-50 text-orange-700'}`}>
                    {alerts.overdue.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setAlertTab('outdated')}
                  className={`px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                    alertTab === 'outdated' ? 'bg-indigo-600 text-white shadow-sm' : 'bg-white text-gray-700 border border-gray-200'
                  }`}
                >
                  <span>🔵 Старый ПО</span>
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${alertTab === 'outdated' ? 'bg-white/25 text-white' : 'bg-indigo-50 text-indigo-700'}`}>
                    {alerts.outdated.length}
                  </span>
                </button>
              </div>

              <div className="divide-y divide-gray-100 max-h-64 overflow-y-auto">
                {activeAlertList.length === 0 ? (
                  <div className="p-6 text-center text-xs text-emerald-700 font-medium">
                    ✅ Проблем в этой категории нет!
                  </div>
                ) : (
                  activeAlertList.slice(0, 15).map((p) => {
                    const visitAge = getVisitAgeInfo(lastVisitsByPoint[p.id]);
                    return (
                      <Link
                        key={p.id}
                        to={`/points/${p.id}`}
                        className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-gray-50 transition-colors no-underline"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-gray-900 truncate">{p.name}</div>
                          <div className="text-[11px] text-gray-500 truncate">
                            {workersById[p.worker_id] || 'Не назначен'}
                            {p.printer_model && p.printer_model.includes('[') && (
                              <span className="ml-1.5 text-red-600 font-medium">
                                • {p.printer_model.substring(p.printer_model.indexOf('[') + 1, p.printer_model.indexOf(']'))}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          {alertTab === 'supplies' && (
                            <div className="text-[11px] font-bold text-amber-700">
                              🎨 {p.ribbon_level ?? '—'}% / 🎞 {p.film_level ?? '—'}%
                            </div>
                          )}
                          {alertTab === 'overdue' && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                              {visitAge.label}
                            </span>
                          )}
                          {alertTab === 'outdated' && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                              {p.app_version ? `v${p.app_version}` : 'Старая'}
                            </span>
                          )}
                          {alertTab === 'broken' && (
                            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${statusBadge[p.status] || 'bg-red-100 text-red-700'}`}>
                              {statusLabels[p.status] || p.status}
                            </span>
                          )}
                        </div>
                      </Link>
                    );
                  })
                )}
              </div>
            </div>

            {/* Team Summary Table */}
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-gray-50/70">
                <div className="flex items-center gap-2">
                  <Users size={16} className="text-blue-600" />
                  <h3 className="text-sm font-bold text-gray-900">Сводка по специалистам</h3>
                </div>
                <span className="text-[11px] text-gray-500">{periodLabel}</span>
              </div>

              <div className="divide-y divide-gray-100">
                {teamStats.map((w) => {
                  const isSelected = selectedWorker === w.id;
                  return (
                    <div
                      key={w.id}
                      className={`p-3.5 transition-colors ${isSelected ? 'bg-blue-50/50' : 'hover:bg-gray-50/60'}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center shrink-0">
                            {w.full_name.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-gray-900 truncate">{w.full_name}</div>
                            <div className="text-[11px] text-gray-500 flex flex-wrap items-center gap-x-2">
                              <span>
                                Точек: <strong className="text-gray-800">{w.totalPoints}</strong>
                              </span>
                              <span className="text-emerald-700">✓ {w.working}</span>
                              {w.notWorking > 0 && <span className="text-red-600 font-semibold">✕ {w.notWorking}</span>}
                              {w.overdue > 0 && <span className="text-amber-700">⏱ {w.overdue} (&gt;60д)</span>}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setSelectedWorker(isSelected ? 'all' : w.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-blue-600 text-white'
                              : 'bg-gray-100 text-gray-700 hover:bg-blue-50 hover:text-blue-700'
                          }`}
                        >
                          {isSelected ? 'Сбросить' : 'Открыть'}
                        </button>
                      </div>

                      <div className="grid grid-cols-4 gap-2 mt-2.5 pt-2 border-t border-gray-100 text-center">
                        <div>
                          <div className="text-xs font-bold text-gray-900">{w.visits}</div>
                          <div className="text-[10px] text-gray-400">Визиты</div>
                        </div>
                        <div>
                          <div className="text-xs font-bold text-blue-700">{w.km.toFixed(0)} км</div>
                          <div className="text-[10px] text-gray-400">Пробег</div>
                        </div>
                        <div>
                          <div className="text-xs font-bold text-emerald-700">{w.online}</div>
                          <div className="text-[10px] text-gray-400">В сети</div>
                        </div>
                        <div>
                          <div className="text-xs font-bold text-indigo-700">{w.cards30d}</div>
                          <div className="text-[10px] text-gray-400">Карт (30д)</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 2: CALENDAR ==================== */}
        {activeTab === 'calendar' && (
          <div className="max-w-5xl mx-auto">
            <ManagerCalendar
              visits={allVisits}
              workers={workers}
              selectedWorker={selectedWorker}
              onSelectWorker={setSelectedWorker}
            />
          </div>
        )}

        {/* ==================== TAB 3: POINTS MONITORING ==================== */}
        {activeTab === 'points' && (
          <div className="p-4 space-y-3 pb-8 max-w-5xl mx-auto">
            <div className="flex gap-2">
              <div className="relative flex-1 min-w-0">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={pointSearch}
                  onChange={(e) => setPointSearch(e.target.value)}
                  placeholder="Поиск филиала, адреса, специалиста..."
                  className="w-full pl-9 pr-3 py-2 bg-white border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <button
                type="button"
                onClick={handleExportPoints}
                disabled={exporting}
                className="px-3.5 py-2 bg-emerald-600 text-white rounded-xl text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Download size={14} /> Excel
              </button>
            </div>

            {/* Filter Chips */}
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {(
                [
                  { k: 'all', l: `Все (${scopedPoints.length})` },
                  { k: 'working', l: `Работают (${kpis.working})` },
                  { k: 'not_working', l: `Сломаны (${kpis.notWorking})` },
                  { k: 'online', l: `В сети (${kpis.online})` },
                  { k: 'low_supplies', l: `Ленты ≤20% (${alerts.supplies.length})` },
                  { k: 'overdue', l: `>60 дн. (${alerts.overdue.length})` },
                  { k: 'outdated', l: `Старый ПО (${alerts.outdated.length})` },
                ] as { k: PointFilter; l: string }[]
              ).map(({ k, l }) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setPointFilter(k)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    pointFilter === k
                      ? 'bg-blue-600 text-white'
                      : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>

            <div className="space-y-2.5">
              {filteredPointsList.map((point) => {
                const online = isPointOnline(point.last_seen);
                const visitAge = getVisitAgeInfo(lastVisitsByPoint[point.id]);
                return (
                  <div
                    key={point.id}
                    className="bg-white rounded-2xl border border-gray-100 shadow-sm p-3.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        to={`/points/${point.id}`}
                        className="flex items-start gap-2.5 min-w-0 flex-1 no-underline group"
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0 mt-1"
                          style={{ background: statusColors[point.status] || '#6b7280' }}
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-gray-900 group-hover:text-blue-600 truncate">
                            {point.name}
                          </div>
                          {point.address && (
                            <div className="text-[11px] text-gray-400 truncate">{point.address}</div>
                          )}
                        </div>
                      </Link>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                            statusBadge[point.status] || 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {statusLabels[point.status] || point.status}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setReassignPoint(point);
                            setReassignTargetWorker(point.worker_id);
                          }}
                          title="Передать другому специалисту"
                          className="p-1.5 rounded-lg bg-gray-50 hover:bg-blue-50 text-gray-500 hover:text-blue-600 transition-colors cursor-pointer"
                        >
                          <ArrowRightLeft size={13} />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-500 pl-6">
                      <span className="font-medium text-gray-700">
                        👤 {workersById[point.worker_id] || 'Не назначен'}
                      </span>
                      <span
                        className={`flex items-center gap-1 px-1.5 py-0.5 rounded ${
                          visitAge.isOverdue ? 'bg-amber-50 text-amber-800 font-semibold' : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        <Clock size={10} /> {visitAge.label}
                      </span>
                      {point.last_seen && (
                        <span
                          className={`flex items-center gap-1 px-1.5 py-0.5 rounded font-medium ${
                            online ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-500'
                          }`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${online ? 'bg-emerald-500 animate-pulse' : 'bg-gray-400'}`} />
                          {online ? 'В сети' : format(new Date(point.last_seen), 'dd.MM HH:mm')}
                        </span>
                      )}
                      {point.app_version && (
                        <span
                          className={`px-1.5 py-0.5 rounded font-semibold ${
                            point.app_version === LATEST_PERSO_VERSION
                              ? 'bg-indigo-50 text-indigo-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          v{point.app_version}
                        </span>
                      )}
                    </div>

                    {(point.ribbon_level != null || point.film_level != null || (point.printer_model && point.printer_model.includes('['))) && (
                      <div className="flex flex-wrap items-center gap-3 pl-6 pt-1 border-t border-gray-100 text-[11px] text-gray-600">
                        {point.printer_model && point.printer_model.includes('[') && (
                          <span className="font-medium text-gray-800">
                            🖨 {point.printer_model.substring(point.printer_model.indexOf('[') + 1, point.printer_model.indexOf(']'))}
                          </span>
                        )}
                        {point.ribbon_level != null && (
                          <span>
                            🎨 Краска:{' '}
                            <strong className={point.ribbon_level <= 20 ? 'text-red-600' : 'text-emerald-700'}>
                              {point.ribbon_level}%
                            </strong>
                          </span>
                        )}
                        {point.film_level != null && (
                          <span>
                            🎞 Плёнка:{' '}
                            <strong className={point.film_level <= 20 ? 'text-red-600' : 'text-blue-700'}>
                              {point.film_level}%
                            </strong>
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {filteredPointsList.length === 0 && (
                <div className="text-center py-12 text-gray-400 text-sm bg-white rounded-2xl border border-gray-100">
                  Точки по выбранным фильтрам не найдены
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB 4: TRIPS & FINANCE ==================== */}
        {activeTab === 'trips' && (
          <div className="p-4 space-y-3 pb-8 max-w-5xl mx-auto">
            <div className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-2xl p-4 flex items-center justify-between shadow-sm">
              <div>
                <div className="text-xs opacity-80">Поездок за период ({periodLabel})</div>
                <div className="text-2xl font-bold mt-0.5">{filteredTrips.length}</div>
              </div>
              <div className="text-right">
                <div className="text-lg font-bold">{kpis.totalKm.toFixed(1)} км</div>
                <div className="text-xs font-semibold opacity-95 mt-0.5">
                  {Math.round(kpis.totalComp).toLocaleString()} сум
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleExportTrips}
              disabled={exporting || filteredTrips.length === 0}
              className="w-full py-2.5 bg-white border border-emerald-200 text-emerald-700 rounded-xl text-sm font-semibold hover:bg-emerald-50 disabled:opacity-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download size={16} /> Выгрузить сводку и поездки в Excel
            </button>

            <TripList
              trips={filteredTrips}
              expandedTrip={expandedTrip}
              setExpandedTrip={setExpandedTrip}
            />
          </div>
        )}
      </div>

      {/* Reassign Point Modal (Rotation) */}
      {reassignPoint && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center z-[2000] p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-gray-900">Передать точку</h3>
                <p className="text-xs text-gray-500 mt-0.5">{reassignPoint.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setReassignPoint(null)}
                className="p-1 hover:bg-gray-100 rounded-lg text-gray-400 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1.5">Новый ответственный специалист</label>
              <select
                value={reassignTargetWorker}
                onChange={(e) => setReassignTargetWorker(e.target.value)}
                className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm bg-white outline-none focus:ring-2 focus:ring-blue-500"
              >
                {workers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.full_name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setReassignPoint(null)}
                className="flex-1 py-2.5 rounded-xl bg-gray-100 text-gray-700 text-sm font-medium hover:bg-gray-200 cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={!reassignTargetWorker || reassignMutation.isPending}
                onClick={() =>
                  reassignMutation.mutate({
                    pointId: reassignPoint.id,
                    workerId: reassignTargetWorker,
                  })
                }
                className="flex-1 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
              >
                {reassignMutation.isPending ? 'Сохранение...' : 'Передать'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TripList({
  trips,
  expandedTrip,
  setExpandedTrip,
}: {
  trips: (Trip & { worker?: { full_name: string } })[];
  expandedTrip: string | null;
  setExpandedTrip: (id: string | null) => void;
}) {
  if (trips.length === 0) {
    return (
      <div className="text-center py-12 text-gray-400 bg-white rounded-2xl border border-gray-100">
        <Route size={32} className="mx-auto mb-2 opacity-40" />
        <p className="text-sm">Нет поездок за выбранный период</p>
      </div>
    );
  }

  return (
    <div className="space-y-2 pb-4">
      {trips.map((trip) => (
        <div key={trip.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
          <button
            type="button"
            onClick={() => setExpandedTrip(expandedTrip === trip.id ? null : trip.id)}
            className="w-full p-3.5 text-left hover:bg-gray-50 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <div className="w-6 h-6 bg-blue-100 rounded-full flex items-center justify-center text-[10px] font-bold text-blue-700 shrink-0">
                    {trip.worker?.full_name?.charAt(0) || '?'}
                  </div>
                  <span className="text-sm font-semibold text-gray-900 truncate">
                    {trip.worker?.full_name || 'Неизвестный'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-gray-500 ml-8">
                  <span>{format(new Date(trip.started_at), 'dd MMM yyyy, HH:mm', { locale: ru })}</span>
                  <span className="text-blue-600 font-semibold">{((trip.total_distance_m || 0) / 1000).toFixed(1)} км</span>
                  <span className="text-emerald-600 font-semibold">{(trip.compensation_uzs || 0).toLocaleString()} сум</span>
                </div>
              </div>
              {expandedTrip === trip.id ? (
                <ChevronUp size={16} className="text-gray-400 shrink-0" />
              ) : (
                <ChevronDown size={16} className="text-gray-400 shrink-0" />
              )}
            </div>
          </button>

          {expandedTrip === trip.id && (
            <div className="px-3.5 pb-3.5">
              <TripRouteMap tripId={trip.id} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
