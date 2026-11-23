import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { format, isToday, isYesterday } from 'date-fns';
import { ru } from 'date-fns/locale';
import { MapPin, ClipboardList, Users, Download, Search, X, Camera } from 'lucide-react';
import { useManagerStore } from '../../stores/managerStore';
import { exportManagerVisitsExcel } from '../../lib/managerExcelExport';

function formatDayGroupHeader(dayKey: string): string {
  const d = new Date(`${dayKey}T12:00:00`);
  if (isToday(d)) return 'Сегодня';
  if (isYesterday(d)) return 'Вчера';
  return format(d, 'd MMMM yyyy, EEEE', { locale: ru });
}

export function ManagerVisitsPage() {
  const { selectedWorker, setSelectedWorker } = useManagerStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialPointName = searchParams.get('pointName') || '';
  const [filter, setFilter] = useState(initialPointName);
  const [workTypeFilter, setWorkTypeFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const { data: workers = [] } = useQuery({
    queryKey: ['workers'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await supabase.from('profiles').select('id, full_name').eq('role', 'worker').order('full_name');
      return (data || []) as { id: string; full_name: string }[];
    },
  });

  const { data: reports = [], isLoading } = useQuery({
    queryKey: ['reports', selectedWorker],
    staleTime: 30_000,
    queryFn: async () => {
      let q = supabase
        .from('visits')
        .select('*, point:points(id, name, address), worker:profiles(full_name), photos(url:storage_path, photo_type)')
        .order('visited_at', { ascending: false })
        .limit(300);
      if (selectedWorker !== 'all') q = q.eq('worker_id', selectedWorker);
      const { data } = await q;
      return (data || []) as any[];
    },
  });

  const availableWorkTypes = useMemo(() => {
    const set = new Set<string>();
    for (const r of reports) {
      if (!r.work_type) continue;
      for (const t of String(r.work_type).split(',')) {
        const clean = t.trim();
        if (clean) set.add(clean);
      }
    }
    return Array.from(set).sort();
  }, [reports]);

  const filteredReports = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return reports.filter((r) => {
      if (q) {
        const match =
          r.point?.name?.toLowerCase().includes(q) ||
          r.work_type?.toLowerCase().includes(q) ||
          r.work_description?.toLowerCase().includes(q) ||
          r.worker?.full_name?.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (workTypeFilter !== 'all') {
        const types = String(r.work_type || '')
          .split(',')
          .map((t: string) => t.trim());
        if (!types.includes(workTypeFilter)) return false;
      }
      const d = new Date(r.visited_at);
      if (dateFrom && d < new Date(`${dateFrom}T00:00:00`)) return false;
      if (dateTo && d > new Date(`${dateTo}T23:59:59`)) return false;
      return true;
    });
  }, [reports, filter, workTypeFilter, dateFrom, dateTo]);

  // Group filtered reports by local day
  const groupedByDay = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const r of filteredReports) {
      const key = format(new Date(r.visited_at), 'yyyy-MM-dd');
      const arr = map.get(key) || [];
      arr.push(r);
      map.set(key, arr);
    }
    return Array.from(map.entries());
  }, [filteredReports]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const label = dateFrom || dateTo ? `${dateFrom || '...'} — ${dateTo || '...'}` : 'Все даты';
      await exportManagerVisitsExcel(filteredReports, label);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex-1 bg-gray-50 flex flex-col overflow-hidden">
      {/* Filters Header */}
      <div className="bg-white border-b border-gray-200 px-4 py-3 shrink-0 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-gray-900">Отчёты специалистов</h2>
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting || filteredReports.length === 0}
            className="px-3 py-1.5 bg-emerald-600 text-white rounded-xl text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
          >
            <Download size={14} /> Excel
          </button>
        </div>

        {/* Worker Selector */}
        <div className="flex items-center gap-2">
          <Users size={16} className="text-blue-600 shrink-0" />
          <select
            value={selectedWorker}
            onChange={(e) => setSelectedWorker(e.target.value)}
            className="flex-1 min-w-0 px-3 py-2 border border-gray-200 rounded-xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none bg-white"
          >
            <option value="all">Все специалисты</option>
            {workers.map((w) => (
              <option key={w.id} value={w.id}>
                {w.full_name}
              </option>
            ))}
          </select>
        </div>

        {/* Search */}
        <div className="relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Поиск по точке, специалисту, описанию..."
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              if (e.target.value) setSearchParams({ pointName: e.target.value });
              else setSearchParams({});
            }}
            className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none"
          />
        </div>

        {/* Date Filter (iOS-safe grid) */}
        <div className="grid grid-cols-2 gap-2">
          <div className="min-w-0">
            <label className="block text-[10px] font-medium text-gray-500 mb-0.5">С даты</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full min-w-0 px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs outline-none focus:border-blue-500 bg-white"
            />
          </div>
          <div className="min-w-0">
            <label className="block text-[10px] font-medium text-gray-500 mb-0.5">По дату</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full min-w-0 px-2.5 py-1.5 border border-gray-200 rounded-lg text-xs outline-none focus:border-blue-500 bg-white"
            />
          </div>
        </div>

        {/* Work-type filter chips */}
        {availableWorkTypes.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setWorkTypeFilter('all')}
              className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                workTypeFilter === 'all' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              Все работы ({filteredReports.length})
            </button>
            {availableWorkTypes.map((wt) => (
              <button
                key={wt}
                type="button"
                onClick={() => setWorkTypeFilter(workTypeFilter === wt ? 'all' : wt)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  workTypeFilter === wt ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {wt}
              </button>
            ))}
            {(dateFrom || dateTo || filter || workTypeFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setDateFrom('');
                  setDateTo('');
                  setFilter('');
                  setWorkTypeFilter('all');
                  setSearchParams({});
                }}
                className="px-2.5 py-1 rounded-full text-[11px] font-medium text-red-600 bg-red-50 hover:bg-red-100 whitespace-nowrap cursor-pointer"
              >
                Сбросить
              </button>
            )}
          </div>
        )}
      </div>

      {/* Reports Timeline */}
      <div className="flex-1 overflow-y-auto p-4 max-w-4xl w-full mx-auto">
        {isLoading ? (
          <div className="text-center text-gray-400 py-12 text-sm">Загрузка отчётов...</div>
        ) : groupedByDay.length === 0 ? (
          <div className="text-center py-12 text-gray-400 bg-white rounded-2xl border border-gray-100">
            <ClipboardList size={32} className="mx-auto mb-2 opacity-40" />
            <p className="text-sm">Нет отчётов по выбранным фильтрам</p>
          </div>
        ) : (
          <div className="space-y-5 pb-6">
            {groupedByDay.map(([dayKey, items]) => (
              <div key={dayKey} className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-bold text-gray-500 uppercase tracking-wider capitalize">
                    {formatDayGroupHeader(dayKey)}
                  </span>
                  <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full">
                    {items.length}
                  </span>
                </div>

                {items.map((report) => (
                  <div
                    key={report.id}
                    className="bg-white rounded-2xl p-4 border border-gray-100 shadow-sm space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <div className="w-5 h-5 bg-blue-100 rounded-full flex items-center justify-center text-[9px] font-bold text-blue-700 shrink-0">
                            {report.worker?.full_name?.charAt(0) || '?'}
                          </div>
                          <span className="font-semibold text-xs text-gray-700 truncate">
                            {report.worker?.full_name || 'Неизвестный'}
                          </span>
                        </div>
                        <Link
                          to={`/points/${report.point_id}`}
                          className="flex items-start gap-1.5 font-bold text-sm text-gray-900 hover:text-blue-600 no-underline"
                        >
                          <MapPin size={14} className="text-blue-600 shrink-0 mt-0.5" />
                          <span className="break-words">{report.point?.name || 'Неизвестная точка'}</span>
                        </Link>
                      </div>
                      <div className="text-[11px] font-semibold text-gray-500 bg-gray-100 px-2 py-1 rounded-lg shrink-0">
                        {format(new Date(report.visited_at), 'HH:mm')}
                      </div>
                    </div>

                    {report.work_type && (
                      <div className="flex flex-wrap gap-1">
                        {String(report.work_type)
                          .split(',')
                          .map((type: string, i: number) => (
                            <span
                              key={i}
                              className="text-[10px] px-2 py-0.5 bg-blue-50 text-blue-700 rounded-md font-semibold"
                            >
                              {type.trim()}
                            </span>
                          ))}
                      </div>
                    )}

                    {report.work_description && (
                      <p className="text-xs text-gray-700 bg-gray-50 p-2.5 rounded-xl leading-relaxed">
                        {report.work_description}
                      </p>
                    )}

                    {report.notes && (
                      <p className="text-[11px] text-amber-800 italic bg-amber-50/70 p-2 rounded-xl border border-amber-100">
                        {report.notes}
                      </p>
                    )}

                    {report.photos && report.photos.length > 0 && (
                      <div>
                        <div className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                          <Camera size={11} /> Фотоотчёт ({report.photos.length})
                        </div>
                        <div className="flex overflow-x-auto gap-2 pb-1 snap-x">
                          {report.photos.map((photo: any, i: number) => {
                            const publicUrl = supabase.storage.from('photos').getPublicUrl(photo.url).data.publicUrl;
                            return (
                              <button
                                key={i}
                                type="button"
                                onClick={() => setLightboxUrl(publicUrl)}
                                className="shrink-0 w-24 h-24 rounded-xl overflow-hidden border border-gray-200 snap-start bg-gray-50 cursor-pointer hover:opacity-90 transition-opacity p-0"
                              >
                                <img src={publicUrl} alt="Фото" className="w-full h-full object-cover" loading="lazy" />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Fullscreen Photo Lightbox */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[3000] flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <X size={22} />
          </button>
          <img
            src={lightboxUrl}
            alt="Фотоотчёт"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[85vh] rounded-xl shadow-2xl object-contain"
          />
        </div>
      )}
    </div>
  );
}
