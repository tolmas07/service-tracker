import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { useAuthStore } from '../stores/authStore';
import type { Expense, ExpenseCategory } from '../types';

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  hotel: 'Гостиница',
  breakfast: 'Завтрак',
  lunch: 'Обед',
  dinner: 'Ужин',
  other: 'Прочее',
};

export function getReceiptPublicUrl(photoPath?: string | null): string | null {
  if (!photoPath) return null;
  const { data } = supabase.storage.from('photos').getPublicUrl(photoPath);
  return data?.publicUrl || null;
}

export function useExpenses(workerIdOverride?: string) {
  const user = useAuthStore((s) => s.user);
  const targetWorkerId = user?.role === 'manager' ? workerIdOverride : user?.id;

  return useQuery({
    queryKey: ['expenses', targetWorkerId],
    enabled: !!user,
    queryFn: async () => {
      let q = supabase
        .from('expenses')
        .select('*')
        .order('expense_date', { ascending: false })
        .order('expense_time', { ascending: false });

      if (targetWorkerId) {
        q = q.eq('worker_id', targetWorkerId);
      }

      const { data, error } = await q;
      if (error) throw error;
      return (data || []) as Expense[];
    },
  });
}

export interface SaveExpenseInput {
  id?: string;
  worker_id: string;
  expense_date: string;
  expense_time: string;
  category: ExpenseCategory;
  amount_uzs: number;
  place_name: string;
  notes: string;
  photo_path?: string | null;
  ocr_verified: boolean;
}

export function useSaveExpense() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: SaveExpenseInput) => {
      if (input.id) {
        const { id, ...rest } = input;
        const { data, error } = await supabase
          .from('expenses')
          .update({ ...rest, updated_at: new Date().toISOString() })
          .eq('id', id)
          .select()
          .single();
        if (error) throw error;
        return data as Expense;
      } else {
        const { data, error } = await supabase
          .from('expenses')
          .insert(input)
          .select()
          .single();
        if (error) throw error;
        return data as Expense;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
    },
  });
}

export function useDeleteExpense() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (expense: Expense) => {
      if (expense.photo_path) {
        await supabase.storage.from('photos').remove([expense.photo_path]).catch(() => {});
      }
      const { error } = await supabase.from('expenses').delete().eq('id', expense.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['expenses'] });
    },
  });
}
