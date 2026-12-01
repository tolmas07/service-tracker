import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import {
  Droplets,
  Search,
  Navigation,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Route,
  Wifi,
} from 'lucide-react';
import { usePoints } from '../../hooks/usePoints';
import { useAuthStore } from '../../stores/authStore';
import { useManagerStore } from '../../stores/managerStore';
import { useWorkers } from '../../hooks/useSchedulePlans';
import type { Point } from '../../types';

type SupplyFilter = 'all' | 'critical' | 'warning' | 'ok' | 'unknown';

function getMinLevel(p: Point): number | null {
  const vals: number[] = [];
  if (p.ribbon_level != null) vals.push(p.ribbon_level);
  if (p.film_level != null) vals.push(p.film_level);
  if (vals.length === 0) return null;
  return Math.min(...vals);
}

function getSupplyTier(minLevel: number | null): Exclude<SupplyFilter, 'all'> {
  if (minLevel == null) return 'unknown';
  if (minLevel <= 15) return 'critical';
  if (minLevel <= 30) return 'warning';
  return 'ok';
}

function isOnline(lastSeen?: string | null): boolean {
  if (!lastSeen) return false;
  return Date.now() - new Date(lastSeen).getTime() <= 150_000;
}

export function SuppliesPage() {
  const user = useAuthStore((s) => s.user);
  const isManager = user?.role === 'manager';
  const { selectedWorker, setSelectedWorker } = useManagerStore();
  const { data: workers = [] } = useWorkers();
  const { data: rawPoints = [], isLoading } = usePoints();
  const points = useMemo(
    () =>
      isManager && selectedWorker !== 'all'
        ? rawPoints.filter((p) => p.worker_id === selectedWorker)
        : rawPoints,
    [isManager, selectedWorker, rawPoints]
  );
  const [filter, setFilter] = useState<SupplyFilter>('all');
  const [search, setSearch] = useState('');

  const { sorted, counts, urgentPoints } = useMemo(() => {
    let critical = 0;
    let warning = 0;
    let ok = 0;
    let unknown = 0;

    const enriched = points.map((p) => {
      const minLevel = getMinLevel(p);
      const tier = getSupplyTier(minLevel);
      if (tier === 'critical') critical++;
      else if (tier === 'warning') warning++;
      else if (tier === 'ok') ok++;
      else unknown++;
      return { point: p, minLevel, tier };
    });

    // Lowest remaining supply first; points without readings at the bottom
    enriched.sort((a, b) => {
      const aVal = a.minLevel ?? 999;
      const bVal = b.minLevel ?? 999;
      if (aVal !== bVal) return aVal - bVal;
      return a.point.name.localeCompare(b.point.name);
    });

    const urgent = enriched
      .filter((e) => e.tier === 'critical' || e.tier === 'warning')
      .map((e) => e.point);

    return {
      sorted: enriched,
      counts: { critical, warning, ok, unknown, total: points.length },
      urgentPoints: urgent,
    };
  }, [points]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sorted.filter(({ point, tier }) => {
      if (filter !== 'all' && tier !== filter) return false;
      if (q) {
        const hay = `${point.name} ${point.address || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sorted, filter, search]);

  const openUrgentRoute = () => {
    if (urgentPoints.length === 0) return;
    const stops = urgentPoints.slice(0, 10).map((p) => `${p.latitude},${p.longitude}`);
    const rtext = `~${stops.join('~')}`;
    window.open(`https://yandex.uz/maps/?rtext=${encodeURIComponent(rtext)}&rtt=auto`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-gray-50 p-4 pb-24 md:pb-6">
      <div className="max-w-4xl mx-auto space-y-4">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <Droplets className="text-blue-600" size={20} />
              Остаток лент и плёнки
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Отсортировано по срочности — сверху точки с минимальным остатком
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {isManager && workers.length > 0 && (
              <select
                value={selectedWorker}
                onChange={(e) => setSelectedWorker(e.target.value)}
                className="px-2.5 py-2 bg-white border border-gray-200 rounded-xl text-xs font-medium text-gray-700 outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">Все инженеры ({workers.filter((w) => w.role === 'worker').length})</option>
                {workers
                  .filter((w) => w.role === 'worker')
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.full_name}
                    </option>
                  ))}
              </select>
            )}

            {urgentPoints.length > 0 && (
              <button
                type="button"
                onClick={openUrgentRoute}
                className="px-3 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
              >
                <Route size={14} />
                Маршрут по срочным ({Math.min(urgentPoints.length, 10)})
              </button>
            )}
          </div>
        </div>

        {/* Summary KPI Cards */}
        <div className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => setFilter(filter === 'critical' ? 'all' : 'critical')}
            className={`text-left rounded-2xl p-3 border transition-all cursor-pointer ${
              filter === 'critical'
                ? 'bg-red-600 text-white border-red-600 shadow-md'
                : 'bg-white border-red-100 shadow-sm hover:bg-red-50/40'
            }`}
          >
            <div className={`flex items-center gap-1 text-[11px] font-semibold ${filter === 'critical' ? 'text-red-100' : 'text-red-600'}`}>
              <AlertTriangle size={13} /> ≤ 15%
            </div>
            <div className="text-2xl font-bold mt-0.5">{counts.critical}</div>
            <div className={`text-[10px] ${filter === 'critical' ? 'text-red-100' : 'text-gray-400'}`}>Срочно везти</div>
          </button>

          <button
            type="button"
            onClick={() => setFilter(filter === 'warning' ? 'all' : 'warning')}
            className={`text-left rounded-2xl p-3 border transition-all cursor-pointer ${
              filter === 'warning'
                ? 'bg-amber-500 text-white border-amber-500 shadow-md'
                : 'bg-white border-amber-100 shadow-sm hover:bg-amber-50/40'
            }`}
          >
            <div className={`flex items-center gap-1 text-[11px] font-semibold ${filter === 'warning' ? 'text-amber-100' : 'text-amber-600'}`}>
              <Droplets size={13} /> 16–30%
            </div>
            <div className="text-2xl font-bold mt-0.5">{counts.warning}</div>
            <div className={`text-[10px] ${filter === 'warning' ? 'text-amber-100' : 'text-gray-400'}`}>Скоро замена</div>
          </button>

          <button
            type="button"
            onClick={() => setFilter(filter === 'ok' ? 'all' : 'ok')}
            className={`text-left rounded-2xl p-3 border transition-all cursor-pointer ${
              filter === 'ok'
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-md'
                : 'bg-white border-emerald-100 shadow-sm hover:bg-emerald-50/40'
            }`}
          >
            <div className={`flex items-center gap-1 text-[11px] font-semibold ${filter === 'ok' ? 'text-emerald-100' : 'text-emerald-600'}`}>
              <CheckCircle2 size={13} /> &gt; 30%
            </div>
            <div className="text-2xl font-bold mt-0.5">{counts.ok}</div>
            <div className={`text-[10px] ${filter === 'ok' ? 'text-emerald-100' : 'text-gray-400'}`}>В норме</div>
          </button>
        </div>

        {/* Search + Filter Chips */}
        <div className="space-y-2">
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Поиск филиала или адреса..."
              className="w-full pl-9 pr-3 py-2.5 bg-white border border-gray-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {(
              [
                { k: 'all', l: `Все (${counts.total})` },
                { k: 'critical', l: `Критично ≤15% (${counts.critical})` },
                { k: 'warning', l: `Скоро 16–30% (${counts.warning})` },
                { k: 'ok', l: `Норма (${counts.ok})` },
                { k: 'unknown', l: `Нет данных (${counts.unknown})` },
              ] as { k: SupplyFilter; l: string }[]
            ).map(({ k, l }) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  filter === k
                    ? 'bg-blue-600 text-white'
                    : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        {/* Points Supply List */}
        {isLoading ? (
          <div className="text-center py-12 text-gray-400 text-sm">Загрузка данных по лентам...</div>
        ) : visible.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-100 p-10 text-center text-gray-400 text-sm">
            Точки по выбранному фильтру не найдены
          </div>
        ) : (
          <div className="space-y-2.5">
            {visible.map(({ point, tier }) => {
              const online = isOnline(point.last_seen);
              const printerStatus =
                point.printer_model && point.printer_model.includes('[')
                  ? point.printer_model.substring(point.printer_model.indexOf('[') + 1, point.printer_model.indexOf(']'))
                  : null;

              const tierBadge =
                tier === 'critical'
                  ? { text: 'СРОЧНО', cls: 'bg-red-100 text-red-700 border-red-200' }
                  : tier === 'warning'
                  ? { text: 'Скоро', cls: 'bg-amber-100 text-amber-800 border-amber-200' }
                  : tier === 'ok'
                  ? { text: 'Норма', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
                  : { text: 'Нет замера', cls: 'bg-gray-100 text-gray-500 border-gray-200' };

              return (
                <div
                  key={point.id}
                  className={`bg-white rounded-2xl border shadow-sm p-3.5 space-y-2.5 ${
                    tier === 'critical'
                      ? 'border-red-200 ring-1 ring-red-100'
                      : tier === 'warning'
                      ? 'border-amber-200/80'
                      : 'border-gray-100'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      to={`/points/${point.id}`}
                      className="min-w-0 flex-1 no-underline group"
                    >
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${tierBadge.cls}`}>
                          {tierBadge.text}
                        </span>
                        <span className="text-sm font-bold text-gray-900 group-hover:text-blue-600 break-words">
                          {point.name}
                        </span>
                      </div>
                      {point.address && (
                        <div className="text-[11px] text-gray-400 mt-0.5 truncate">{point.address}</div>
                      )}
                    </Link>

                    <a
                      href={`https://yandex.uz/maps/?rtext=~${point.latitude},${point.longitude}&rtt=auto`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 px-2.5 py-1.5 bg-yellow-50 hover:bg-yellow-100 text-yellow-800 rounded-xl text-[11px] font-semibold flex items-center gap-1 no-underline"
                      title="Открыть маршрут в Яндекс Картах"
                    >
                      <Navigation size={12} /> Ехать
                    </a>
                  </div>

                  {/* Supply Bars */}
                  {tier === 'unknown' ? (
                    <div className="flex items-center gap-1.5 text-xs text-gray-400 bg-gray-50 rounded-xl px-3 py-2">
                      <HelpCircle size={14} />
                      Нет данных об остатке (обновите PersoApp до v1.6.4 на этой точке)
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {/* Ribbon */}
                      <div className="bg-gray-50/80 rounded-xl p-2.5 border border-gray-100">
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="text-gray-600 font-medium">🎨 Цветная лента (YMCK)</span>
                          <span
                            className={`font-bold ${
                              point.ribbon_level == null
                                ? 'text-gray-400'
                                : point.ribbon_level <= 15
                                ? 'text-red-600'
                                : point.ribbon_level <= 30
                                ? 'text-amber-600'
                                : 'text-emerald-700'
                            }`}
                          >
                            {point.ribbon_level != null ? `${point.ribbon_level}%` : '—'}
                          </span>
                        </div>
                        <div className="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
                          <div
                            className={`h-2 rounded-full transition-all ${
                              point.ribbon_level == null
                                ? 'bg-gray-300'
                                : point.ribbon_level <= 15
                                ? 'bg-red-500'
                                : point.ribbon_level <= 30
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                            }`}
                            style={{ width: `${point.ribbon_level != null ? Math.min(100, Math.max(0, point.ribbon_level)) : 0}%` }}
                          />
                        </div>
                      </div>

                      {/* Film */}
                      <div className="bg-gray-50/80 rounded-xl p-2.5 border border-gray-100">
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="text-gray-600 font-medium">🎞 Ретрансферная плёнка</span>
                          <span
                            className={`font-bold ${
                              point.film_level == null
                                ? 'text-gray-400'
                                : point.film_level <= 15
                                ? 'text-red-600'
                                : point.film_level <= 30
                                ? 'text-amber-600'
                                : 'text-blue-700'
                            }`}
                          >
                            {point.film_level != null ? `${point.film_level}%` : '—'}
                          </span>
                        </div>
                        <div className="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
                          <div
                            className={`h-2 rounded-full transition-all ${
                              point.film_level == null
                                ? 'bg-gray-300'
                                : point.film_level <= 15
                                ? 'bg-red-500'
                                : point.film_level <= 30
                                ? 'bg-amber-500'
                                : 'bg-blue-500'
                            }`}
                            style={{ width: `${point.film_level != null ? Math.min(100, Math.max(0, point.film_level)) : 0}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Footer meta */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-500 pt-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      {point.last_seen && (
                        <span className={`flex items-center gap-1 font-medium ${online ? 'text-emerald-600' : 'text-gray-400'}`}>
                          <Wifi size={11} />
                          {online ? 'В сети' : `Был ${format(new Date(point.last_seen), 'dd.MM HH:mm')}`}
                        </span>
                      )}
                      {printerStatus && (
                        <span className="text-gray-600">• {printerStatus}</span>
                      )}
                    </div>
                    {point.app_version && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">
                        v{point.app_version}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
