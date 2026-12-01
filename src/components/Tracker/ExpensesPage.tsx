import { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { format, parseISO } from 'date-fns';
import { ru } from 'date-fns/locale';
import imageCompression from 'browser-image-compression';
import {
  Receipt,
  Plus,
  Camera,
  FileSpreadsheet,
  FileText,
  Pencil,
  Trash2,
  X,
  Hotel,
  Coffee,
  Utensils,
  Moon,
  Wallet,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Image as ImageIcon,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuthStore } from '../../stores/authStore';
import {
  useExpenses,
  useSaveExpense,
  useDeleteExpense,
  EXPENSE_CATEGORY_LABELS,
  getReceiptPublicUrl,
} from '../../hooks/useExpenses';
import { useWorkers } from '../../hooks/useSchedulePlans';
import { scanReceiptImage } from '../../lib/receiptParser';
import {
  computeExpenseTotals,
  exportExpensesExcel,
  exportExpensesPdf,
} from '../../lib/expenseReportExport';
import type { Expense, ExpenseCategory } from '../../types';

type PeriodPreset = 'first15' | 'second15' | 'month' | 'custom';

const CATEGORY_OPTIONS: { id: ExpenseCategory; label: string; icon: typeof Hotel; color: string }[] = [
  { id: 'hotel', label: 'Гостиница', icon: Hotel, color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  { id: 'breakfast', label: 'Завтрак', icon: Coffee, color: 'bg-amber-50 text-amber-800 border-amber-200' },
  { id: 'lunch', label: 'Обед', icon: Utensils, color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  { id: 'dinner', label: 'Ужин', icon: Moon, color: 'bg-blue-50 text-blue-700 border-blue-200' },
  { id: 'other', label: 'Прочее', icon: Wallet, color: 'bg-gray-100 text-gray-700 border-gray-200' },
];

function formatUzs(n: number): string {
  return `${Math.round(n).toLocaleString('ru-RU')} сум`;
}

interface ExpenseModalProps {
  initial?: Expense | null;
  onClose: () => void;
}

function ExpenseModal({ initial, onClose }: ExpenseModalProps) {
  const user = useAuthStore((s) => s.user);
  const saveExpense = useSaveExpense();
  const fileRef = useRef<HTMLInputElement>(null);

  const [expenseDate, setExpenseDate] = useState(initial?.expense_date || format(new Date(), 'yyyy-MM-dd'));
  const [expenseTime, setExpenseTime] = useState(initial?.expense_time || format(new Date(), 'HH:mm'));
  const [category, setCategory] = useState<ExpenseCategory>(initial?.category || 'lunch');
  const [amountStr, setAmountStr] = useState(initial ? String(initial.amount_uzs) : '');
  const [placeName, setPlaceName] = useState(initial?.place_name || '');
  const [existingPhotoPath, setExistingPhotoPath] = useState<string | null>(initial?.photo_path || null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(
    initial?.photo_path ? getReceiptPublicUrl(initial.photo_path) : null
  );

  const [scanning, setScanning] = useState(false);
  const [scanPct, setScanPct] = useState(0);
  const [ocrRan, setOcrRan] = useState(false);
  const [ocrNote, setOcrNote] = useState('');
  const [verified, setVerified] = useState(!!initial);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr('');

    const localUrl = URL.createObjectURL(file);
    setPreviewUrl(localUrl);
    setSelectedFile(file);

    // Automatically run 100% local zero-subscription OCR
    setScanning(true);
    setScanPct(0);
    setOcrRan(false);
    setVerified(false);
    try {
      const parsed = await scanReceiptImage(file, (pct) => setScanPct(pct));
      if (parsed.amount_uzs != null) setAmountStr(String(parsed.amount_uzs));
      if (parsed.expense_date) setExpenseDate(parsed.expense_date);
      if (parsed.expense_time) setExpenseTime(parsed.expense_time);
      if (parsed.category) setCategory(parsed.category);
      if (parsed.place_name && !placeName) setPlaceName(parsed.place_name);

      setOcrRan(true);
      const sourceLabel =
        parsed.source === 'soliq_qr'
          ? '✓ По QR-коду Soliq (точно)'
          : parsed.source === 'ai_vision'
          ? '✓ AI-распознавание'
          : 'Распознано по фото';
      if (parsed.amount_uzs != null) {
        setOcrNote(
          `${sourceLabel}: ${formatUzs(parsed.amount_uzs)} · ${parsed.expense_date} ${parsed.expense_time} (${EXPENSE_CATEGORY_LABELS[parsed.category]}). Проверьте точность!`
        );
      } else {
        setOcrNote(
          'Сумма на чеке не распозналась чётко (размыто или нет QR-кода). Введите сумму вручную и проверьте дату.'
        );
      }
    } catch {
      setOcrRan(true);
      setOcrNote('Не удалось автоматически прочитать чек — введите сумму и дату вручную.');
    } finally {
      setScanning(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!user?.id) return;

    const amount = parseInt(amountStr.replace(/\D/g, ''), 10);
    if (!amount || amount <= 0) {
      setErr('Введите сумму расхода в сумах');
      return;
    }
    if (ocrRan && !verified) {
      setErr('Поставьте галочку, что вы проверили распознанные данные по чеку');
      return;
    }

    setSaving(true);
    try {
      let photoPath = existingPhotoPath;
      if (selectedFile) {
        const compressed = await imageCompression(selectedFile, {
          maxSizeMB: 0.5,
          maxWidthOrHeight: 1400,
          useWebWorker: true,
        });
        const ext = compressed.type.includes('png') ? 'png' : 'jpg';
        const path = `receipts/${user.id}/${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('photos')
          .upload(path, compressed, { contentType: compressed.type || 'image/jpeg', upsert: false });
        if (upErr) throw upErr;
        photoPath = path;
      }

      await saveExpense.mutateAsync({
        id: initial?.id,
        worker_id: initial?.worker_id || user.id,
        expense_date: expenseDate,
        expense_time: expenseTime,
        category,
        amount_uzs: amount,
        place_name: placeName.trim(),
        notes: '',
        photo_path: photoPath,
        ocr_verified: ocrRan ? verified : true,
      });
      onClose();
    } catch (ex: unknown) {
      setErr(ex instanceof Error ? ex.message : 'Ошибка сохранения чека');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 h-[100dvh] bg-black/50 backdrop-blur-sm z-[3000] flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[88dvh] flex flex-col shadow-2xl overflow-hidden">
        {/* Sticky Header */}
        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between shrink-0 bg-white">
          <h3 className="font-bold text-gray-900 text-sm">
            {initial ? 'Редактировать чек' : 'Новый чек'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Body (min-h-0 is critical for iOS Safari flex scroll!) */}
        <form id="expense-form" onSubmit={handleSubmit} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-3">
          {/* Receipt Photo + Auto-OCR */}
          <div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={scanning}
              onClick={() => fileRef.current?.click()}
              className="w-full py-2.5 px-3 border-2 border-dashed border-blue-300 bg-blue-50/50 hover:bg-blue-50 rounded-xl text-blue-700 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              {scanning ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  {scanPct === 0 ? 'Загрузка словаря (1-й раз)...' : `Сканирование... ${scanPct}%`}
                </>
              ) : (
                <>
                  <Camera size={15} />
                  {previewUrl ? 'Заменить фото чека' : 'Сфотографировать / загрузить чек'}
                </>
              )}
            </button>

            {previewUrl && (
              <div className="mt-2 relative rounded-xl overflow-hidden border border-gray-200 bg-gray-50">
                <img
                  src={previewUrl}
                  alt="Фото чека"
                  className="w-full max-h-32 object-contain"
                />
                <button
                  type="button"
                  onClick={() => {
                    setPreviewUrl(null);
                    setSelectedFile(null);
                    setExistingPhotoPath(null);
                  }}
                  className="absolute top-1.5 right-1.5 p-1 bg-black/60 text-white rounded-full hover:bg-black/80 cursor-pointer"
                >
                  <X size={13} />
                </button>
              </div>
            )}
          </div>

          {/* Mandatory OCR Verification Banner */}
          {ocrRan && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-2.5 space-y-2">
              <div className="flex items-start gap-2 text-xs text-amber-900">
                <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">Проверьте данные автосканера!</div>
                  <div className="text-[11px] text-amber-800 mt-0.5">{ocrNote}</div>
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-amber-950 bg-white/90 rounded-lg px-2.5 py-2 border border-amber-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={verified}
                  onChange={(e) => setVerified(e.target.checked)}
                  className="w-4 h-4 rounded border-amber-400 text-blue-600 shrink-0"
                />
                <span>Проверил(а) дату, сумму и тип — всё верно</span>
              </label>
            </div>
          )}

          {/* Category pills */}
          <div className="grid grid-cols-3 gap-1.5">
            {CATEGORY_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = category === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCategory(opt.id)}
                  className={`py-2 px-1.5 rounded-xl text-[11px] font-semibold border flex items-center justify-center gap-1 transition-all cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  <Icon size={12} />
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Amount */}
          <div>
            <label className="block text-[11px] font-bold text-gray-500 uppercase mb-1">
              Сумма (сум) *
            </label>
            <input
              type="number"
              inputMode="numeric"
              required
              min={1}
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              placeholder="Например: 85000"
              className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-base font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>

          {/* Date & Time */}
          <div className="grid grid-cols-2 gap-2">
            <div className="min-w-0">
              <label className="block text-[11px] font-bold text-gray-500 uppercase mb-1">Дата *</label>
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full min-w-0 px-2.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none focus:border-blue-500 [appearance:none]"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[11px] font-bold text-gray-500 uppercase mb-1">Время</label>
              <input
                type="time"
                value={expenseTime}
                onChange={(e) => setExpenseTime(e.target.value)}
                className="w-full min-w-0 px-2.5 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none focus:border-blue-500 [appearance:none]"
              />
            </div>
          </div>

          {/* Optional Place */}
          <div>
            <label className="block text-[11px] font-bold text-gray-500 uppercase mb-1">
              Место (необязательно)
            </label>
            <input
              type="text"
              value={placeName}
              onChange={(e) => setPlaceName(e.target.value)}
              placeholder="Гостиница / кафе"
              className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs outline-none focus:border-blue-500"
            />
          </div>

          {err && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-3 py-2 text-xs">
              {err}
            </div>
          )}
        </form>

        {/* Sticky Footer (always visible on iPhone!) */}
        <div className="px-4 py-3 border-t border-gray-100 bg-white flex gap-2 shrink-0 safe-bottom">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold cursor-pointer"
          >
            Отмена
          </button>
          <button
            type="submit"
            form="expense-form"
            disabled={saving || scanning || (ocrRan && !verified)}
            className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 size={14} />
            {saving ? 'Сохранение...' : ocrRan ? 'Подтвердить' : 'Сохранить'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function ExpensesPage() {
  const user = useAuthStore((s) => s.user);
  const isManager = user?.role === 'manager';
  const { data: workers = [] } = useWorkers();
  const [selectedWorkerId, setSelectedWorkerId] = useState<string>('');
  const activeWorkerId = isManager ? selectedWorkerId || undefined : user?.id;
  const { data: expenses = [], isLoading } = useExpenses(activeWorkerId);
  const deleteExpense = useDeleteExpense();

  const today = new Date();
  const [monthYm, setMonthYm] = useState(() => format(today, 'yyyy-MM'));
  const [preset, setPreset] = useState<PeriodPreset>(() => (today.getDate() <= 15 ? 'first15' : 'second15'));
  const [customFrom, setCustomFrom] = useState(() => `${format(today, 'yyyy-MM')}-01`);
  const [customTo, setCustomTo] = useState(() => format(today, 'yyyy-MM-dd'));

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [exportingXlsx, setExportingXlsx] = useState(false);

  const { fromDate, toDate, periodLabel } = useMemo(() => {
    const [y, m] = monthYm.split('-').map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    const monthName = format(new Date(y, (m || 1) - 1, 1), 'LLLL yyyy', { locale: ru });

    if (preset === 'first15') {
      return {
        fromDate: `${monthYm}-01`,
        toDate: `${monthYm}-15`,
        periodLabel: `01–15 ${monthName}`,
      };
    }
    if (preset === 'second15') {
      return {
        fromDate: `${monthYm}-16`,
        toDate: `${monthYm}-${String(lastDay).padStart(2, '0')}`,
        periodLabel: `16–${lastDay} ${monthName}`,
      };
    }
    if (preset === 'month') {
      return {
        fromDate: `${monthYm}-01`,
        toDate: `${monthYm}-${String(lastDay).padStart(2, '0')}`,
        periodLabel: monthName,
      };
    }
    return {
      fromDate: customFrom,
      toDate: customTo,
      periodLabel: `${customFrom} — ${customTo}`,
    };
  }, [monthYm, preset, customFrom, customTo]);

  const filtered = useMemo(() => {
    return expenses.filter((e) => {
      if (fromDate && e.expense_date < fromDate) return false;
      if (toDate && e.expense_date > toDate) return false;
      return true;
    });
  }, [expenses, fromDate, toDate]);

  const totals = useMemo(() => computeExpenseTotals(filtered), [filtered]);

  const reportWorkerName = useMemo(() => {
    if (!isManager) return user?.full_name || '';
    if (!selectedWorkerId) return 'Все инженеры';
    return workers.find((w) => w.id === selectedWorkerId)?.full_name || 'Инженер';
  }, [isManager, selectedWorkerId, workers, user?.full_name]);

  const handleExcel = async () => {
    if (filtered.length === 0) return;
    setExportingXlsx(true);
    try {
      await exportExpensesExcel(filtered, periodLabel, reportWorkerName);
    } finally {
      setExportingXlsx(false);
    }
  };

  const handlePdf = () => {
    if (filtered.length === 0) return;
    exportExpensesPdf(filtered, periodLabel, reportWorkerName);
  };

  const handleDelete = async (e: Expense) => {
    if (!confirm(`Удалить чек от ${e.expense_date} на ${formatUzs(e.amount_uzs)}?`)) return;
    await deleteExpense.mutateAsync(e);
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-gray-50 p-4 pb-24 md:pb-6">
      <div className="max-w-3xl mx-auto space-y-4">
        {/* Header + Add */}
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <Receipt className="text-blue-600" size={20} />
              Чеки и расходы
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Гостиницы и питание за 15 дней с фото чеков
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isManager && workers.length > 0 && (
              <select
                value={selectedWorkerId}
                onChange={(e) => setSelectedWorkerId(e.target.value)}
                className="px-2.5 py-2 bg-white border border-gray-200 rounded-xl text-xs font-medium text-gray-700 outline-none"
              >
                <option value="">Все инженеры</option>
                {workers
                  .filter((w) => w.role === 'worker')
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.full_name}
                    </option>
                  ))}
              </select>
            )}
            {!isManager && (
              <button
                type="button"
                onClick={() => {
                  setEditing(null);
                  setModalOpen(true);
                }}
                className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Plus size={15} />
                Добавить чек
              </button>
            )}
          </div>
        </div>

        {/* 15-day Period Switcher */}
        <div className="bg-white rounded-2xl border border-gray-200 p-3 space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {([
              { id: 'first15', label: '1–15 число' },
              { id: 'second15', label: '16–31 число' },
              { id: 'month', label: 'Весь месяц' },
              { id: 'custom', label: 'Даты' },
            ] as const).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPreset(p.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  preset === p.id
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {p.label}
              </button>
            ))}

            {preset !== 'custom' && (
              <input
                type="month"
                value={monthYm}
                onChange={(e) => setMonthYm(e.target.value)}
                className="ml-auto min-w-0 px-2.5 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-medium outline-none [appearance:none]"
              />
            )}
          </div>

          {preset === 'custom' && (
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="min-w-0 px-2.5 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs [appearance:none]"
              />
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="min-w-0 px-2.5 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs [appearance:none]"
              />
            </div>
          )}

          {/* Export buttons */}
          <div className="flex items-center gap-2 pt-1 border-t border-gray-100">
            <button
              type="button"
              disabled={filtered.length === 0 || exportingXlsx}
              onClick={handleExcel}
              className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <FileSpreadsheet size={14} />
              {exportingXlsx ? 'Сборка Excel...' : 'Скачать Excel (с фото)'}
            </button>
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={handlePdf}
              className="flex-1 py-2 px-3 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <FileText size={14} />
              Скачать PDF (с фото)
            </button>
          </div>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="bg-white rounded-2xl border border-gray-200 p-3">
            <div className="text-[11px] text-gray-500 flex items-center gap-1">
              <Hotel size={12} className="text-indigo-500" /> Гостиницы
            </div>
            <div className="text-sm sm:text-base font-bold text-gray-900 mt-1">
              {totals.hotel.toLocaleString('ru-RU')}
            </div>
            <div className="text-[10px] text-gray-400">сум</div>
          </div>

          <div className="bg-white rounded-2xl border border-gray-200 p-3">
            <div className="text-[11px] text-gray-500 flex items-center gap-1">
              <Utensils size={12} className="text-emerald-500" /> Питание
            </div>
            <div className="text-sm sm:text-base font-bold text-gray-900 mt-1">
              {totals.food.toLocaleString('ru-RU')}
            </div>
            <div className="text-[10px] text-gray-400">сум</div>
          </div>

          <div className="bg-blue-50 rounded-2xl border border-blue-200 p-3">
            <div className="text-[11px] text-blue-700 font-semibold">ИТОГО ({filtered.length})</div>
            <div className="text-sm sm:text-base font-bold text-blue-900 mt-1">
              {totals.total.toLocaleString('ru-RU')}
            </div>
            <div className="text-[10px] text-blue-600">сум</div>
          </div>
        </div>

        {/* Receipt List */}
        {isLoading ? (
          <div className="bg-white rounded-2xl border border-gray-200 p-8 text-center text-sm text-gray-400">
            Загрузка чеков...
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-200 p-8 text-center space-y-2">
            <Receipt size={32} className="mx-auto text-gray-300" />
            <p className="text-sm font-semibold text-gray-700">За выбранный период чеков пока нет</p>
            <p className="text-xs text-gray-400">
              Нажмите «Добавить чек» — сфотографируйте чек, и сумма, дата и время заполнятся автоматически.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map((item) => {
              const catInfo = CATEGORY_OPTIONS.find((c) => c.id === item.category) || CATEGORY_OPTIONS[4];
              const photoUrl = getReceiptPublicUrl(item.photo_path);
              return (
                <div
                  key={item.id}
                  className="bg-white rounded-xl border border-gray-200 p-3 flex items-center gap-3"
                >
                  {photoUrl ? (
                    <button
                      type="button"
                      onClick={() => setLightboxUrl(photoUrl)}
                      className="w-12 h-14 rounded-lg overflow-hidden border border-gray-200 bg-gray-50 shrink-0 cursor-pointer"
                    >
                      <img src={photoUrl} alt="Чек" className="w-full h-full object-cover" />
                    </button>
                  ) : (
                    <div className="w-12 h-14 rounded-lg border border-dashed border-gray-200 bg-gray-50 flex items-center justify-center text-gray-300 shrink-0">
                      <ImageIcon size={18} />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${catInfo.color}`}>
                        {catInfo.label}
                      </span>
                      <span className="text-xs font-semibold text-gray-700">
                        {format(parseISO(item.expense_date), 'dd.MM.yyyy')} · {item.expense_time}
                      </span>
                    </div>
                    <div className="text-sm font-bold text-gray-900 mt-1">
                      {formatUzs(item.amount_uzs)}
                    </div>
                    {(item.place_name || item.notes) && (
                      <div className="text-[11px] text-gray-500 truncate mt-0.5">
                        {[item.place_name, item.notes].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(item);
                        setModalOpen(true);
                      }}
                      className="p-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-600 cursor-pointer"
                      title="Редактировать"
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item)}
                      className="p-2 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 cursor-pointer"
                      title="Удалить"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {modalOpen && (
        <ExpenseModal
          initial={editing}
          onClose={() => {
            setModalOpen(false);
            setEditing(null);
          }}
        />
      )}

      {lightboxUrl && (
        <div
          className="fixed inset-0 bg-black/85 z-[3000] flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <img
            src={lightboxUrl}
            alt="Фото чека"
            className="max-w-full max-h-[90vh] object-contain rounded-xl shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
