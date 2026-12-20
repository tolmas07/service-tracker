import { useQuery } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';

export interface PointPrintSummary {
  last30d: number;
  today: number;
}

export interface PrintPointStatRow {
  point_id: string;
  print_count: number;
  last_printed_at: string;
  active_days: number;
}

/**
 * Fetches printed card counts per point for the last 30 days and today (Asia/Tashkent)
 * using server-side PostgreSQL RPC aggregation (never hits the 1,000-row PostgREST cap).
 */
export function usePrintSummary30d() {
  return useQuery({
    queryKey: ['print-summary-30d'],
    staleTime: 2 * 60_000,
    queryFn: async (): Promise<Record<string, PointPrintSummary>> => {
      const { data, error } = await supabase.rpc('get_print_summary_30d');
      if (error || !Array.isArray(data)) {
        return {};
      }

      const summary: Record<string, PointPrintSummary> = {};
      for (const row of data as Array<{ point_id: string; last30d: number | string; today: number | string }>) {
        summary[row.point_id] = {
          last30d: Number(row.last30d) || 0,
          today: Number(row.today) || 0,
        };
      }
      return summary;
    },
  });
}

/**
 * Fetches aggregated print stats per point within [fromIso, toIso] via server-side SQL RPC
 * (exact counts regardless of total volume, never truncated at 1,000 rows).
 */
export function usePrintReport(fromIso?: string, toIso?: string) {
  return useQuery({
    queryKey: ['print-report', fromIso ?? 'all', toIso ?? 'all'],
    staleTime: 30_000,
    queryFn: async (): Promise<{ rows: PrintPointStatRow[]; tableMissing: boolean }> => {
      const { data, error } = await supabase.rpc('get_print_stats_by_point', {
        p_from: fromIso ?? null,
        p_to: toIso ?? null,
      });

      if (error) {
        if (error.code === '42P01' || error.message?.includes('print_events')) {
          return { rows: [], tableMissing: true };
        }
        throw error;
      }

      const rows: PrintPointStatRow[] = (Array.isArray(data) ? data : []).map(
        (r: { point_id: string; print_count: number | string; last_printed_at: string; active_days: number | string }) => ({
          point_id: r.point_id,
          print_count: Number(r.print_count) || 0,
          last_printed_at: r.last_printed_at,
          active_days: Number(r.active_days) || 0,
        })
      );
      return { rows, tableMissing: false };
    },
  });
}

/**
 * Fetches the latest visit timestamp per point across all visits (for 2-month / 60-day reminder).
 */
export function useLastVisitsByPoint() {
  return useQuery({
    queryKey: ['last-visits-by-point'],
    staleTime: 3 * 60_000,
    queryFn: async (): Promise<Record<string, string>> => {
      const { data, error } = await supabase
        .from('visits')
        .select('point_id, visited_at')
        .order('visited_at', { ascending: false })
        .limit(2000);

      if (error) return {};

      const map: Record<string, string> = {};
      for (const row of data || []) {
        const pid = row.point_id as string;
        if (!map[pid]) {
          map[pid] = row.visited_at as string;
        }
      }
      return map;
    },
  });
}

export const VISIT_OVERDUE_DAYS = 40;

export function getVisitAgeInfo(lastVisitedAt?: string | null, thresholdDays: number = VISIT_OVERDUE_DAYS) {
  if (!lastVisitedAt) {
    return { daysAgo: null as number | null, isOverdue: true, label: 'Не посещалась' };
  }
  const diffMs = Date.now() - new Date(lastVisitedAt).getTime();
  const daysAgo = Math.max(0, Math.floor(diffMs / (24 * 60 * 60 * 1000)));
  const isOverdue = daysAgo >= thresholdDays;
  const label = daysAgo === 0 ? 'Сегодня' : daysAgo === 1 ? 'Вчера' : `${daysAgo} дн. назад`;
  return { daysAgo, isOverdue, label };
}
