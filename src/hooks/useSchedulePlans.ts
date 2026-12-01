import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { useAuthStore } from '../stores/authStore';
import type { Profile, SchedulePlan } from '../types';

export function useWorkers() {
  const user = useAuthStore((s) => s.user);
  return useQuery({
    queryKey: ['workers_list'],
    enabled: user?.role === 'manager',
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .order('full_name', { ascending: true });
      if (error) throw error;
      return (data || []) as Profile[];
    },
  });
}

export function useSchedulePlans(monthYm: string, workerIdOverride?: string) {
  const user = useAuthStore((s) => s.user);
  const targetWorkerId = user?.role === 'manager' ? workerIdOverride : user?.id;

  return useQuery({
    queryKey: ['schedule_plans', monthYm, targetWorkerId],
    enabled: !!user && !!targetWorkerId && /^\d{4}-\d{2}$/.test(monthYm),
    queryFn: async () => {
      const [y, m] = monthYm.split('-').map(Number);
      const startDate = `${monthYm}-01`;
      const lastDay = new Date(y, m, 0).getDate();
      const endDate = `${monthYm}-${String(lastDay).padStart(2, '0')}`;

      const { data, error } = await supabase
        .from('schedule_plans')
        .select('*')
        .eq('worker_id', targetWorkerId!)
        .gte('plan_date', startDate)
        .lte('plan_date', endDate)
        .order('plan_date', { ascending: true });

      if (error) throw error;
      return (data || []) as SchedulePlan[];
    },
  });
}

export interface UpsertScheduleRow {
  worker_id: string;
  plan_date: string;
  point_ids: string[];
  raw_points: string;
  overnight: string;
  trip_type: string;
  planned_km: number;
  planned_hours: number;
  created_by?: string;
}

export function useUpsertSchedulePlans() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      rows,
      replaceMonthYm,
      workerId,
    }: {
      rows: UpsertScheduleRow[];
      replaceMonthYm?: string;
      workerId: string;
    }) => {
      if (replaceMonthYm && /^\d{4}-\d{2}$/.test(replaceMonthYm)) {
        const [y, m] = replaceMonthYm.split('-').map(Number);
        const startDate = `${replaceMonthYm}-01`;
        const endDate = `${replaceMonthYm}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
        const { error: delErr } = await supabase
          .from('schedule_plans')
          .delete()
          .eq('worker_id', workerId)
          .gte('plan_date', startDate)
          .lte('plan_date', endDate);
        if (delErr) throw delErr;
      }

      if (rows.length === 0) return [];

      const { data, error } = await supabase
        .from('schedule_plans')
        .upsert(rows, { onConflict: 'worker_id,plan_date' })
        .select();
      if (error) throw error;
      return data as SchedulePlan[];
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['schedule_plans'] });
    },
  });
}
