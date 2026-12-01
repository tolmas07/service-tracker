import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { ru } from 'date-fns/locale';
import {
  CalendarCheck,
  Navigation,
  Route,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Wifi,
  WifiOff,
  Phone,
  ChevronDown,
  ChevronUp,
  Briefcase,
  Home,
  Upload,
  X,
  Plus,
  Droplets,
  Moon,
} from 'lucide-react';
import { useAuthStore } from '../../stores/authStore';
import { usePoints, useAllPoints } from '../../hooks/usePoints';
import { useVisits } from '../../hooks/useVisits';
import { useSchedulePlans, useUpsertSchedulePlans, useWorkers } from '../../hooks/useSchedulePlans';
import { parseScheduleTsv } from '../../lib/scheduleParser';
import type { Point, Visit } from '../../types';

function isOnline(lastSeen?: string | null): boolean {
  if (!lastSeen) return false;
  return Date.now() - new Date(lastSeen).getTime() <= 150_000;
}

function extractPhone(notes?: string | null): string | null {
  if (!notes) return null;
  const m = notes.match(/(?:\+?998[\s-]?)?(\d{2}[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2})/);
  if (!m) return null;
  const digits = m[1].replace(/\D/g, '');
  return digits.length === 9 ? `+998${digits}` : null;
}

function shortName(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*/g, '').trim();
}

function formatPlanDate(iso: string): string {
  try {
    return format(parseISO(iso), 'd MMM, EEE', { locale: ru });
  } catch {
    return iso;
  }
}

function isBusinessTrip(tripType: string): boolean {
  return /командировк/i.test(tripType);
}

function openDayRoute(points: Point[]) {
  const valid = points.filter((p) => p.latitude && p.longitude);
  if (valid.length === 0) return;
  const stops = valid.slice(0, 10).map((p) => `${p.latitude},${p.longitude}`);
  const rtext = `~${stops.join('~')}`;
  window.open(
    `https://yandex.uz/maps/?rtext=${encodeURIComponent(rtext)}&rtt=auto`,
    '_blank',
    'noopener,noreferrer'
  );
}

function openSingleNav(p: Point) {
  window.open(
    `https://yandex.uz/maps/?rtext=~${p.latitude},${p.longitude}&rtt=auto`,
    '_blank',
    'noopener,noreferrer'
  );
}

interface PointCardProps {
  point: Point;
  visit?: Visit;
  planDate: string;
  isWorker: boolean;
}

function PlanPointCard({ point, visit, planDate, isWorker }: PointCardProps) {
  const online = isOnline(point.last_seen);
  const phone = extractPhone(point.notes);
  const lowRibbon = point.ribbon_level != null && point.ribbon_level <= 25;
  const lowFilm = point.film_level != null && point.film_level <= 25;
  const visitDateStr = visit ? visit.visited_at.slice(0, 10) : null;
  const doneSameDay = visitDateStr === planDate;

  return (
    <div
      className={`rounded-xl border p-3 transition-colors ${
        visit
          ? 'bg-emerald-50/60 border-emerald-200'
          : lowRibbon || lowFilm
          ? 'bg-amber-50/50 border-amber-200'
          : 'bg-white border-gray-200'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            {visit ? (
              <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            ) : (
              <Clock size={15} className="text-blue-500 shrink-0" />
            )}
            <Link
              to={`/points/${point.id}`}
              className="font-semibold text-sm text-gray-900 hover:text-blue-600 truncate"
            >
              {shortName(point.name)}
            </Link>
          </div>

          {/* Live status & supply pills */}
          <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
            {online ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                <Wifi size={10} /> Онлайн
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">
                <WifiOff size={10} /> Оффлайн
              </span>
            )}

            {point.ribbon_level != null && (
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                  point.ribbon_level <= 15
                    ? 'bg-red-100 text-red-700'
                    : point.ribbon_level <= 25
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-blue-50 text-blue-700'
                }`}
              >
                Краска {point.ribbon_level}%
              </span>
            )}

            {point.film_level != null && (
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                  point.film_level <= 15
                    ? 'bg-red-100 text-red-700'
                    : point.film_level <= 25
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-indigo-50 text-indigo-700'
                }`}
              >
                Плёнка {point.film_level}%
              </span>
            )}

            {visit && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                {doneSameDay
                  ? `Выполнено ${format(new Date(visit.visited_at), 'HH:mm')}`
                  : `Закрыто ${format(new Date(visit.visited_at), 'dd.MM')}`}
              </span>
            )}
          </div>
        </div>

        {/* Quick actions */}
        <div className="flex items-center gap-1 shrink-0">
          {phone && (
            <a
              href={`tel:${phone}`}
              title={`Позвонить ${phone}`}
              className="p-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 transition-colors"
            >
              <Phone size={14} />
            </a>
          )}
          <button
            type="button"
            onClick={() => openSingleNav(point)}
            title="Маршрут в Яндекс.Картах"
            className="p-2 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-600 transition-colors cursor-pointer"
          >
            <Navigation size={14} />
          </button>
          {isWorker && !visit && (
            <Link
              to={`/visits/new?point=${point.id}`}
              className="px-2.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1 transition-colors"
            >
              <Plus size={13} />
              Визит
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

interface ImportModalProps {
  workerId: string;
  workerName: string;
  workerPoints: Point[];
  monthYm: string;
  onClose: () => void;
}

function ImportScheduleModal({
  workerId,
  workerName,
  workerPoints,
  monthYm,
  onClose,
}: ImportModalProps) {
  const user = useAuthStore((s) => s.user);
  const upsert = useUpsertSchedulePlans();
  const [text, setText] = useState('');
  const [replaceMonth, setReplaceMonth] = useState(true);
  const [err, setErr] = useState('');

  const parsed = useMemo(
    () => parseScheduleTsv(text, workerId, workerPoints, user?.id),
    [text, workerId, workerPoints, user?.id]
  );

  const handleSave = async () => {
    setErr('');
    if (parsed.length === 0) {
      setErr('Не найдено ни одной строки с датой формата ДД.ММ.ГГГГ');
      return;
    }
    try {
      const targetMonth = parsed[0].row.plan_date.slice(0, 7);
      await upsert.mutateAsync({
        rows: parsed.map((p) => p.row),
        replaceMonthYm: replaceMonth ? targetMonth : undefined,
        workerId,
      });
      onClose();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Ошибка сохранения');
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[2000] flex items-center justify-center p-3">
      <div className="bg-white rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-gray-100 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-gray-900 text-base">Загрузить график</h3>
            <p className="text-xs text-gray-500">Сотрудник: {workerName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-3 flex-1">
          <div className="bg-blue-50 border border-blue-100 rounded-xl p-3 text-xs text-blue-800">
            Скопируйте строки графика из Google-таблицы или Excel (<b>Ctrl+C</b>) и вставьте ниже (<b>Ctrl+V</b>).
            Точки, даты, командировки и километры распознаются автоматически.
          </div>

          <textarea
            rows={6}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={`Толмасбек Муртазоев\t01.12.2026 Вт\t92 Ховос; 83 Боёвут\tночь: Боёвут\tКомандировка, день 1 из 4\t2\t254\t8,2`}
            className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs font-mono focus:ring-2 focus:ring-blue-500 outline-none"
          />

          <label className="flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
            <input
              type="checkbox"
              checked={replaceMonth}
              onChange={(e) => setReplaceMonth(e.target.checked)}
              className="rounded border-gray-300 text-blue-600"
            />
            Полностью заменить график за выбранный месяц ({parsed[0]?.row.plan_date.slice(0, 7) || monthYm})
          </label>

          {parsed.length > 0 && (
            <div className="border border-gray-200 rounded-xl overflow-hidden">
              <div className="bg-gray-50 px-3 py-2 text-xs font-semibold text-gray-700 border-b border-gray-200">
                Распознано дней: {parsed.length}
              </div>
              <div className="max-h-48 overflow-y-auto divide-y divide-gray-100">
                {parsed.map((item) => (
                  <div key={item.row.plan_date} className="px-3 py-2 text-xs flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-semibold text-gray-900">{item.row.plan_date}</span>
                      <span className="text-gray-400 mx-1.5">•</span>
                      <span className="text-gray-700">
                        {item.matchedPoints.map((p) => shortName(p.name)).join(', ') || item.row.raw_points}
                      </span>
                      {item.unmatchedTokens.length > 0 && (
                        <div className="text-amber-600 text-[11px] mt-0.5">
                          Не найдено в базе: {item.unmatchedTokens.join(', ')}
                        </div>
                      )}
                    </div>
                    <span className="text-gray-400 shrink-0">{item.row.planned_km} км</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {err && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-3 py-2 text-xs">
              {err}
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t border-gray-100 flex items-center justify-end gap-2 bg-gray-50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium text-gray-600 hover:bg-gray-200 transition-colors cursor-pointer"
          >
            Отмена
          </button>
          <button
            type="button"
            disabled={parsed.length === 0 || upsert.isPending}
            onClick={handleSave}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 transition-colors cursor-pointer"
          >
            {upsert.isPending ? 'Сохранение...' : `Сохранить (${parsed.length} дн.)`}
          </button>
        </div>
      </div>
    </div>
  );
}

export function PlanPage() {
  const user = useAuthStore((s) => s.user);
  const isManager = user?.role === 'manager';
  const todayIso = format(new Date(), 'yyyy-MM-dd');
  const [monthYm, setMonthYm] = useState(() => format(new Date(), 'yyyy-MM'));
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>('');
  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const [showImport, setShowImport] = useState(false);

  const { data: workers = [] } = useWorkers();
  const activeWorkerId = isManager
    ? selectedWorkerId || workers.find((w) => w.role === 'worker')?.id || ''
    : user?.id || '';

  const { data: ownPoints = [] } = usePoints();
  const { data: allPoints = [] } = useAllPoints();
  const points = useMemo(() => {
    const src = isManager ? allPoints : ownPoints;
    return src.filter((p) => !activeWorkerId || p.worker_id === activeWorkerId);
  }, [isManager, allPoints, ownPoints, activeWorkerId]);

  const pointsById = useMemo(() => {
    const map = new Map<string, Point>();
    for (const p of points) map.set(p.id, p);
    return map;
  }, [points]);

  const { data: plans = [], isLoading } = useSchedulePlans(monthYm, activeWorkerId);
  const { data: visits = [] } = useVisits();

  // Map point_id -> latest visit in selected month (for auto-completion!)
  const monthVisitByPoint = useMemo(() => {
    const map = new Map<string, Visit>();
    for (const v of visits) {
      if (activeWorkerId && v.worker_id !== activeWorkerId) continue;
      if (!v.visited_at.startsWith(monthYm)) continue;
      const prev = map.get(v.point_id);
      if (!prev || v.visited_at > prev.visited_at) {
        map.set(v.point_id, v);
      }
    }
    return map;
  }, [visits, monthYm, activeWorkerId]);

  // Enrich each plan day with resolved points & completion stats
  const enrichedPlans = useMemo(() => {
    return plans.map((plan) => {
      const resolvedPoints = (plan.point_ids || [])
        .map((id) => pointsById.get(id))
        .filter((p): p is Point => !!p);
      const doneCount = resolvedPoints.filter((p) => monthVisitByPoint.has(p.id)).length;
      const totalCount = resolvedPoints.length;
      const allDone = totalCount > 0 && doneCount === totalCount;
      const isPast = plan.plan_date < todayIso;
      const isToday = plan.plan_date === todayIso;
      return {
        plan,
        points: resolvedPoints,
        doneCount,
        totalCount,
        allDone,
        isPast,
        isToday,
      };
    });
  }, [plans, pointsById, monthVisitByPoint, todayIso]);

  // Hero day: today if planned, otherwise the nearest upcoming planned day in this month
  const focusDay = useMemo(() => {
    const exactToday = enrichedPlans.find((d) => d.isToday);
    if (exactToday) return exactToday;
    const upcoming = enrichedPlans.find((d) => d.plan.plan_date > todayIso);
    if (upcoming) return upcoming;
    return enrichedPlans[0] || null;
  }, [enrichedPlans, todayIso]);

  // Smart Packing List: if focusDay is part of a multi-day business trip ("Командировка"),
  // collect all consecutive business trip days around focusDay
  const activeTripPacking = useMemo(() => {
    if (!focusDay || !isBusinessTrip(focusDay.plan.trip_type)) return null;
    const idx = enrichedPlans.indexOf(focusDay);
    if (idx === -1) return null;

    let start = idx;
    while (start > 0 && isBusinessTrip(enrichedPlans[start - 1].plan.trip_type)) {
      const prevD = parseISO(enrichedPlans[start - 1].plan.plan_date).getTime();
      const curD = parseISO(enrichedPlans[start].plan.plan_date).getTime();
      if ((curD - prevD) / 86_400_000 > 2) break;
      start--;
    }
    let end = idx;
    while (end < enrichedPlans.length - 1 && isBusinessTrip(enrichedPlans[end + 1].plan.trip_type)) {
      const curD = parseISO(enrichedPlans[end].plan.plan_date).getTime();
      const nextD = parseISO(enrichedPlans[end + 1].plan.plan_date).getTime();
      if ((nextD - curD) / 86_400_000 > 2) break;
      end++;
    }

    const tripDays = enrichedPlans.slice(start, end + 1);
    const seen = new Set<string>();
    const lowRibbon: Point[] = [];
    const lowFilm: Point[] = [];
    const offline: Point[] = [];

    for (const d of tripDays) {
      for (const p of d.points) {
        if (seen.has(p.id)) continue;
        seen.add(p.id);
        if (p.ribbon_level != null && p.ribbon_level <= 25) lowRibbon.push(p);
        if (p.film_level != null && p.film_level <= 25) lowFilm.push(p);
        if (!isOnline(p.last_seen)) offline.push(p);
      }
    }

    return {
      fromDate: tripDays[0].plan.plan_date,
      toDate: tripDays[tripDays.length - 1].plan.plan_date,
      daysCount: tripDays.length,
      totalPoints: seen.size,
      lowRibbon,
      lowFilm,
      offline,
    };
  }, [focusDay, enrichedPlans]);

  // Month summary
  const monthStats = useMemo(() => {
    let totalPts = 0;
    let donePts = 0;
    let totalKm = 0;
    for (const d of enrichedPlans) {
      totalPts += d.totalCount;
      donePts += d.doneCount;
      totalKm += d.plan.planned_km || 0;
    }
    const pct = totalPts > 0 ? Math.round((donePts / totalPts) * 100) : 0;
    return { totalPts, donePts, totalKm, pct, days: enrichedPlans.length };
  }, [enrichedPlans]);

  const activeWorkerName =
    workers.find((w) => w.id === activeWorkerId)?.full_name || user?.full_name || '';

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-gray-50 p-4 pb-24 md:pb-6">
      <div className="max-w-3xl mx-auto space-y-4">
        {/* Header + controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <CalendarCheck className="text-blue-600" size={20} />
              График выездов
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Визиты отмечаются автоматически после отчёта по точке
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {isManager && workers.length > 0 && (
              <select
                value={activeWorkerId}
                onChange={(e) => setSelectedWorkerId(e.target.value)}
                className="px-2.5 py-2 bg-white border border-gray-200 rounded-xl text-xs font-medium text-gray-700 outline-none focus:ring-2 focus:ring-blue-500"
              >
                {workers
                  .filter((w) => w.role === 'worker')
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.full_name}
                    </option>
                  ))}
              </select>
            )}

            <input
              type="month"
              value={monthYm}
              onChange={(e) => setMonthYm(e.target.value)}
              className="min-w-0 px-2.5 py-2 bg-white border border-gray-200 rounded-xl text-xs font-medium text-gray-700 outline-none focus:ring-2 focus:ring-blue-500 [appearance:none]"
            />

            {isManager && activeWorkerId && (
              <button
                type="button"
                onClick={() => setShowImport(true)}
                className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
              >
                <Upload size={14} />
                Загрузить
              </button>
            )}
          </div>
        </div>

        {isLoading ? (
          <div className="bg-white rounded-2xl border border-gray-200 p-8 text-center text-sm text-gray-400">
            Загрузка графика...
          </div>
        ) : enrichedPlans.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-200 p-8 text-center space-y-2">
            <CalendarCheck size={32} className="mx-auto text-gray-300" />
            <p className="text-sm font-semibold text-gray-700">На этот месяц график ещё не загружен</p>
            <p className="text-xs text-gray-400">
              {isManager
                ? 'Нажмите «Загрузить» выше и вставьте строки из Google-таблицы.'
                : 'Как только руководитель загрузит график, он сразу появится здесь.'}
            </p>
          </div>
        ) : (
          <>
            {/* HERO CARD: TODAY OR NEAREST UPCOMING */}
            {focusDay && (
              <div className="bg-white rounded-2xl border border-blue-200 shadow-sm overflow-hidden">
                <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-3 text-white flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider bg-white/20 px-2 py-0.5 rounded-full">
                        {focusDay.isToday ? 'Сегодня' : 'Ближайший выезд'}
                      </span>
                      <span className="text-sm font-bold capitalize">
                        {formatPlanDate(focusDay.plan.plan_date)}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-blue-100 mt-1 flex-wrap">
                      <span className="inline-flex items-center gap-1">
                        {isBusinessTrip(focusDay.plan.trip_type) ? (
                          <Briefcase size={12} />
                        ) : (
                          <Home size={12} />
                        )}
                        {focusDay.plan.trip_type || 'По графику'}
                      </span>
                      {focusDay.plan.overnight && (
                        <span className="inline-flex items-center gap-1">
                          <Moon size={12} />
                          {focusDay.plan.overnight}
                        </span>
                      )}
                      {focusDay.plan.planned_km > 0 && (
                        <span>
                          ~{focusDay.plan.planned_km} км · {focusDay.plan.planned_hours} ч
                        </span>
                      )}
                    </div>
                  </div>

                  {focusDay.points.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const remaining = focusDay.points.filter((p) => !monthVisitByPoint.has(p.id));
                        openDayRoute(remaining.length > 0 ? remaining : focusDay.points);
                      }}
                      className="px-3 py-2 bg-white text-blue-700 hover:bg-blue-50 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                    >
                      <Route size={14} />
                      Маршрут дня
                    </button>
                  )}
                </div>

                <div className="p-3 space-y-2">
                  {focusDay.points.map((p) => (
                    <PlanPointCard
                      key={p.id}
                      point={p}
                      visit={monthVisitByPoint.get(p.id)}
                      planDate={focusDay.plan.plan_date}
                      isWorker={!isManager}
                    />
                  ))}
                  {focusDay.points.length === 0 && focusDay.plan.raw_points && (
                    <div className="text-sm text-gray-700 px-2 py-1">{focusDay.plan.raw_points}</div>
                  )}
                </div>
              </div>
            )}

            {/* SMART PACKING LIST FOR ACTIVE BUSINESS TRIP */}
            {activeTripPacking &&
              (activeTripPacking.lowRibbon.length > 0 ||
                activeTripPacking.lowFilm.length > 0 ||
                activeTripPacking.offline.length > 0) && (
                <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-bold text-amber-900 uppercase tracking-wide flex items-center gap-1.5">
                      <Droplets size={14} className="text-amber-600" />
                      Что взять в командировку ({format(parseISO(activeTripPacking.fromDate), 'dd.MM')}–
                      {format(parseISO(activeTripPacking.toDate), 'dd.MM')})
                    </h2>
                    <span className="text-[11px] text-amber-700 font-medium">
                      {activeTripPacking.daysCount} дн. · {activeTripPacking.totalPoints} точек
                    </span>
                  </div>

                  <div className="space-y-1 text-xs text-amber-950">
                    {activeTripPacking.lowRibbon.length > 0 && (
                      <div>
                        <span className="font-semibold">Краска (≤25%):</span> минимум{' '}
                        <b>{activeTripPacking.lowRibbon.length} шт.</b>{' '}
                        <span className="text-amber-800">
                          (
                          {activeTripPacking.lowRibbon
                            .map((p) => `${shortName(p.name)} ${p.ribbon_level}%`)
                            .join(', ')}
                          )
                        </span>
                      </div>
                    )}
                    {activeTripPacking.lowFilm.length > 0 && (
                      <div>
                        <span className="font-semibold">Плёнка (≤25%):</span> минимум{' '}
                        <b>{activeTripPacking.lowFilm.length} шт.</b>{' '}
                        <span className="text-amber-800">
                          (
                          {activeTripPacking.lowFilm
                            .map((p) => `${shortName(p.name)} ${p.film_level}%`)
                            .join(', ')}
                          )
                        </span>
                      </div>
                    )}
                    {activeTripPacking.offline.length > 0 && (
                      <div className="flex items-start gap-1 text-amber-900">
                        <AlertTriangle size={13} className="text-amber-600 shrink-0 mt-0.5" />
                        <span>
                          Сейчас оффлайн ({activeTripPacking.offline.length}):{' '}
                          {activeTripPacking.offline.map((p) => shortName(p.name)).join(', ')}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

            {/* MONTH PROGRESS */}
            <div className="bg-white rounded-2xl border border-gray-200 p-3.5">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-semibold text-gray-800">
                  Выполнено за месяц: {monthStats.donePts} из {monthStats.totalPts} точек ({monthStats.pct}%)
                </span>
                <span className="text-gray-500">
                  {monthStats.days} дн. · {monthStats.totalKm.toLocaleString('ru-RU')} км
                </span>
              </div>
              <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all"
                  style={{ width: `${monthStats.pct}%` }}
                />
              </div>
            </div>

            {/* FULL MONTH SCHEDULE LIST */}
            <div className="space-y-2">
              {enrichedPlans.map((d) => {
                const isOpen = expandedDate === d.plan.plan_date;
                const overdue = d.isPast && !d.allDone && d.totalCount > 0;
                const isTrip = isBusinessTrip(d.plan.trip_type);

                return (
                  <div
                    key={d.plan.id}
                    className={`bg-white rounded-xl border overflow-hidden transition-colors ${
                      d.isToday
                        ? 'border-blue-300 ring-1 ring-blue-100'
                        : d.allDone
                        ? 'border-emerald-200'
                        : overdue
                        ? 'border-amber-200'
                        : 'border-gray-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedDate(isOpen ? null : d.plan.plan_date)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-gray-50/70 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`text-xs font-bold capitalize ${
                              d.isToday ? 'text-blue-700' : 'text-gray-900'
                            }`}
                          >
                            {formatPlanDate(d.plan.plan_date)}
                          </span>

                          {isTrip ? (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">
                              {d.plan.trip_type}
                            </span>
                          ) : (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">
                              Из дома
                            </span>
                          )}

                          {d.allDone && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700">
                              ✓ Закрыто
                            </span>
                          )}
                          {overdue && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                              Не закрыто ({d.doneCount}/{d.totalCount})
                            </span>
                          )}
                        </div>

                        <div className="text-xs text-gray-600 mt-1 truncate">
                          {d.points.length > 0
                            ? d.points.map((p) => shortName(p.name)).join(' · ')
                            : d.plan.raw_points}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {d.plan.planned_km > 0 && (
                          <span className="text-[11px] font-medium text-gray-400">
                            {d.plan.planned_km} км
                          </span>
                        )}
                        {isOpen ? (
                          <ChevronUp size={16} className="text-gray-400" />
                        ) : (
                          <ChevronDown size={16} className="text-gray-400" />
                        )}
                      </div>
                    </button>

                    {isOpen && (
                      <div className="px-3.5 pb-3 pt-1 border-t border-gray-100 bg-gray-50/40 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-gray-500">
                          <span>
                            {d.plan.overnight || '—'}
                            {d.plan.planned_hours > 0 ? ` · ~${d.plan.planned_hours} ч` : ''}
                          </span>
                          {d.points.length > 0 && (
                            <button
                              type="button"
                              onClick={() => openDayRoute(d.points)}
                              className="text-blue-600 hover:text-blue-700 font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <Route size={12} />
                              Маршрут
                            </button>
                          )}
                        </div>

                        {d.points.map((p) => (
                          <PlanPointCard
                            key={p.id}
                            point={p}
                            visit={monthVisitByPoint.get(p.id)}
                            planDate={d.plan.plan_date}
                            isWorker={!isManager}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {showImport && activeWorkerId && (
        <ImportScheduleModal
          workerId={activeWorkerId}
          workerName={activeWorkerName}
          workerPoints={points}
          monthYm={monthYm}
          onClose={() => setShowImport(false)}
        />
      )}
    </div>
  );
}
