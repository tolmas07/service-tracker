import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  format,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  addMonths,
  subMonths,
  isSameMonth,
  isToday,
} from 'date-fns';
import { ru } from 'date-fns/locale';
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, MapPin, Camera, Users, CheckCircle2 } from 'lucide-react';

export interface CalendarVisitItem {
  id: string;
  point_id: string;
  worker_id: string;
  visited_at: string;
  work_type: string;
  work_description?: string | null;
  status_after?: string | null;
  point?: { id: string; name: string; address?: string } | null;
  worker?: { full_name: string } | null;
  photos?: { url?: string; storage_path?: string }[];
}

interface WorkerItem {
  id: string;
  full_name: string;
}

const WORKER_PALETTE = [
  { dot: 'bg-blue-500', pill: 'bg-blue-50 text-blue-700 border-blue-200' },
  { dot: 'bg-emerald-500', pill: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { dot: 'bg-violet-500', pill: 'bg-violet-50 text-violet-700 border-violet-200' },
  { dot: 'bg-amber-500', pill: 'bg-amber-50 text-amber-800 border-amber-200' },
  { dot: 'bg-rose-500', pill: 'bg-rose-50 text-rose-700 border-rose-200' },
  { dot: 'bg-cyan-500', pill: 'bg-cyan-50 text-cyan-700 border-cyan-200' },
];

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export function ManagerCalendar({
  visits,
  workers,
  selectedWorker,
  onSelectWorker,
}: {
  visits: CalendarVisitItem[];
  workers: WorkerItem[];
  selectedWorker: string;
  onSelectWorker: (id: string) => void;
}) {
  const [currentMonth, setCurrentMonth] = useState(() => startOfMonth(new Date()));
  const [selectedDayKey, setSelectedDayKey] = useState(() => format(new Date(), 'yyyy-MM-dd'));

  const workerColorMap = useMemo(() => {
    const map = new Map<string, (typeof WORKER_PALETTE)[number]>();
    workers.forEach((w, idx) => {
      map.set(w.id, WORKER_PALETTE[idx % WORKER_PALETTE.length]);
    });
    return map;
  }, [workers]);

  // Group visits by YYYY-MM-DD (local time)
  const visitsByDay = useMemo(() => {
    const map = new Map<string, CalendarVisitItem[]>();
    for (const v of visits) {
      if (selectedWorker !== 'all' && v.worker_id !== selectedWorker) continue;
      const key = format(new Date(v.visited_at), 'yyyy-MM-dd');
      const arr = map.get(key) || [];
      arr.push(v);
      map.set(key, arr);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => new Date(a.visited_at).getTime() - new Date(b.visited_at).getTime());
    }
    return map;
  }, [visits, selectedWorker]);

  // Month stats
  const monthKeyPrefix = format(currentMonth, 'yyyy-MM');
  const monthStats = useMemo(() => {
    let totalVisits = 0;
    const uniquePoints = new Set<string>();
    const activeDays = new Set<string>();
    const activeWorkers = new Set<string>();

    for (const [dayKey, items] of visitsByDay.entries()) {
      if (!dayKey.startsWith(monthKeyPrefix)) continue;
      activeDays.add(dayKey);
      totalVisits += items.length;
      for (const v of items) {
        uniquePoints.add(v.point_id);
        activeWorkers.add(v.worker_id);
      }
    }
    return {
      totalVisits,
      uniquePoints: uniquePoints.size,
      activeDays: activeDays.size,
      activeWorkers: activeWorkers.size,
    };
  }, [visitsByDay, monthKeyPrefix]);

  const calendarDays = useMemo(() => {
    const mStart = startOfMonth(currentMonth);
    const mEnd = endOfMonth(currentMonth);
    const gridStart = startOfWeek(mStart, { weekStartsOn: 1 });
    const gridEnd = endOfWeek(mEnd, { weekStartsOn: 1 });
    return eachDayOfInterval({ start: gridStart, end: gridEnd });
  }, [currentMonth]);

  const selectedDayVisits = visitsByDay.get(selectedDayKey) || [];

  // Group selected day's visits by worker for clean reading
  const selectedDayByWorker = useMemo(() => {
    const map = new Map<string, { workerId: string; workerName: string; items: CalendarVisitItem[] }>();
    for (const v of selectedDayVisits) {
      const cur = map.get(v.worker_id) || {
        workerId: v.worker_id,
        workerName: v.worker?.full_name || 'Специалист',
        items: [],
      };
      cur.items.push(v);
      map.set(v.worker_id, cur);
    }
    return Array.from(map.values());
  }, [selectedDayVisits]);

  return (
    <div className="p-4 space-y-4 pb-8">
      {/* Month KPI summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-white rounded-xl p-3 border border-gray-100 shadow-sm">
          <div className="text-[11px] text-gray-500">Визитов за месяц</div>
          <div className="text-xl font-bold text-blue-700 mt-0.5">{monthStats.totalVisits}</div>
        </div>
        <div className="bg-white rounded-xl p-3 border border-gray-100 shadow-sm">
          <div className="text-[11px] text-gray-500">Охвачено точек</div>
          <div className="text-xl font-bold text-emerald-700 mt-0.5">{monthStats.uniquePoints}</div>
        </div>
        <div className="bg-white rounded-xl p-3 border border-gray-100 shadow-sm">
          <div className="text-[11px] text-gray-500">Дней с выездами</div>
          <div className="text-xl font-bold text-indigo-700 mt-0.5">{monthStats.activeDays}</div>
        </div>
        <div className="bg-white rounded-xl p-3 border border-gray-100 shadow-sm">
          <div className="text-[11px] text-gray-500">Активных спец-ов</div>
          <div className="text-xl font-bold text-amber-700 mt-0.5">{monthStats.activeWorkers}</div>
        </div>
      </div>

      {/* Calendar Card */}
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        {/* Month Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 bg-gray-50/70">
          <button
            type="button"
            onClick={() => setCurrentMonth((m) => subMonths(m, 1))}
            className="p-1.5 rounded-lg hover:bg-white text-gray-600 transition-colors cursor-pointer"
            aria-label="Предыдущий месяц"
          >
            <ChevronLeft size={18} />
          </button>
          <div className="flex items-center gap-2">
            <CalendarIcon size={16} className="text-blue-600" />
            <span className="text-sm font-bold text-gray-900 capitalize">
              {format(currentMonth, 'LLLL yyyy', { locale: ru })}
            </span>
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                setCurrentMonth(startOfMonth(now));
                setSelectedDayKey(format(now, 'yyyy-MM-dd'));
              }}
              className="text-[11px] px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 font-medium hover:bg-blue-100 cursor-pointer"
            >
              Сегодня
            </button>
          </div>
          <button
            type="button"
            onClick={() => setCurrentMonth((m) => addMonths(m, 1))}
            className="p-1.5 rounded-lg hover:bg-white text-gray-600 transition-colors cursor-pointer"
            aria-label="Следующий месяц"
          >
            <ChevronRight size={18} />
          </button>
        </div>

        {/* Weekday header */}
        <div className="grid grid-cols-7 border-b border-gray-100 bg-gray-50/40">
          {WEEKDAYS.map((d, idx) => (
            <div
              key={d}
              className={`py-2 text-center text-[11px] font-semibold ${
                idx >= 5 ? 'text-rose-500' : 'text-gray-500'
              }`}
            >
              {d}
            </div>
          ))}
        </div>

        {/* Days Grid */}
        <div className="grid grid-cols-7">
          {calendarDays.map((day) => {
            const key = format(day, 'yyyy-MM-dd');
            const inMonth = isSameMonth(day, currentMonth);
            const dayItems = visitsByDay.get(key) || [];
            const isSelected = key === selectedDayKey;
            const today = isToday(day);
            const uniqueWorkerIds = Array.from(new Set(dayItems.map((v) => v.worker_id)));

            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setSelectedDayKey(key);
                  if (!inMonth) setCurrentMonth(startOfMonth(day));
                }}
                className={`min-h-[56px] sm:min-h-[66px] p-1.5 border-b border-r border-gray-100 flex flex-col items-center justify-between transition-colors cursor-pointer relative ${
                  isSelected
                    ? 'bg-blue-600 text-white'
                    : dayItems.length > 0
                    ? 'bg-blue-50/40 hover:bg-blue-50 text-gray-900'
                    : 'bg-white hover:bg-gray-50 text-gray-700'
                } ${!inMonth && !isSelected ? 'opacity-35' : ''}`}
              >
                <span
                  className={`text-xs font-semibold w-6 h-6 rounded-full flex items-center justify-center ${
                    today && !isSelected ? 'ring-2 ring-blue-500 text-blue-700 font-bold' : ''
                  }`}
                >
                  {format(day, 'd')}
                </span>

                {dayItems.length > 0 ? (
                  <div className="flex flex-col items-center gap-0.5 w-full">
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full leading-tight ${
                        isSelected ? 'bg-white/25 text-white' : 'bg-blue-100 text-blue-700'
                      }`}
                    >
                      {dayItems.length}
                    </span>
                    <div className="flex items-center justify-center gap-0.5 flex-wrap max-w-full">
                      {uniqueWorkerIds.slice(0, 4).map((wid) => {
                        const col = workerColorMap.get(wid) || WORKER_PALETTE[0];
                        return (
                          <span
                            key={wid}
                            className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-white' : col.dot}`}
                          />
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <span className="h-3" />
                )}
              </button>
            );
          })}
        </div>

        {/* Worker color legend */}
        {workers.length > 0 && (
          <div className="px-3 py-2.5 bg-gray-50/70 border-t border-gray-100 flex items-center gap-1.5 flex-wrap">
            <Users size={13} className="text-gray-400 mr-0.5" />
            <button
              type="button"
              onClick={() => onSelectWorker('all')}
              className={`text-[11px] px-2 py-0.5 rounded-full border font-medium transition-colors cursor-pointer ${
                selectedWorker === 'all'
                  ? 'bg-gray-900 text-white border-gray-900'
                  : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-100'
              }`}
            >
              Все
            </button>
            {workers.map((w) => {
              const col = workerColorMap.get(w.id) || WORKER_PALETTE[0];
              const active = selectedWorker === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onSelectWorker(active ? 'all' : w.id)}
                  className={`text-[11px] px-2 py-0.5 rounded-full border font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                    active ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${active ? 'bg-white' : col.dot}`} />
                  <span className="truncate max-w-[140px]">{w.full_name}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Selected Day Details */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-gray-900">
            Обходы за {format(new Date(`${selectedDayKey}T12:00:00`), 'd MMMM yyyy', { locale: ru })}
          </h3>
          <span className="text-xs font-semibold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full">
            {selectedDayVisits.length} {selectedDayVisits.length === 1 ? 'визит' : selectedDayVisits.length >= 2 && selectedDayVisits.length <= 4 ? 'визита' : 'визитов'}
          </span>
        </div>

        {selectedDayByWorker.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-100 p-8 text-center text-gray-400 text-sm">
            В этот день выездов не зафиксировано. Выберите подсвеченный день в календаре.
          </div>
        ) : (
          selectedDayByWorker.map((group) => {
            const col = workerColorMap.get(group.workerId) || WORKER_PALETTE[0];
            return (
              <div key={group.workerId} className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                <div className="px-4 py-2.5 bg-gray-50/80 border-b border-gray-100 flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${col.dot}`} />
                    <span className="text-sm font-bold text-gray-900 truncate">{group.workerName}</span>
                  </div>
                  <span className="text-[11px] font-semibold text-gray-500 shrink-0">
                    {group.items.length} точ.
                  </span>
                </div>

                <div className="divide-y divide-gray-100">
                  {group.items.map((v) => (
                    <div key={v.id} className="p-3.5 hover:bg-gray-50/60 transition-colors">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          to={`/points/${v.point_id}`}
                          className="flex items-start gap-1.5 text-sm font-semibold text-gray-900 hover:text-blue-600 no-underline min-w-0"
                        >
                          <MapPin size={14} className="text-blue-600 shrink-0 mt-0.5" />
                          <span className="break-words">{v.point?.name || 'Неизвестная точка'}</span>
                        </Link>
                        <span className="text-[11px] font-semibold text-gray-500 bg-gray-100 px-2 py-0.5 rounded-md shrink-0">
                          {format(new Date(v.visited_at), 'HH:mm')}
                        </span>
                      </div>

                      {v.work_type && (
                        <div className="flex flex-wrap gap-1 mt-2 pl-5">
                          {v.work_type.split(',').map((t, idx) => (
                            <span
                              key={idx}
                              className="text-[10px] px-2 py-0.5 bg-blue-50 text-blue-700 rounded-md font-medium"
                            >
                              {t.trim()}
                            </span>
                          ))}
                          {v.status_after === 'working' && (
                            <span className="text-[10px] px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded-md font-medium flex items-center gap-0.5">
                              <CheckCircle2 size={10} /> Работает
                            </span>
                          )}
                          {v.photos && v.photos.length > 0 && (
                            <span className="text-[10px] px-2 py-0.5 bg-gray-100 text-gray-600 rounded-md font-medium flex items-center gap-0.5">
                              <Camera size={10} /> {v.photos.length} фото
                            </span>
                          )}
                        </div>
                      )}

                      {v.work_description && (
                        <p className="text-xs text-gray-600 mt-1.5 pl-5 leading-relaxed">{v.work_description}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
