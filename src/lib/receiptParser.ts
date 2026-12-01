import { format } from 'date-fns';
import type { ExpenseCategory } from '../types';

export interface ParsedReceiptResult {
  amount_uzs: number | null;
  expense_date: string | null; // YYYY-MM-DD
  expense_time: string | null; // HH:MM
  category: ExpenseCategory;
  place_name: string;
  rawText: string;
  confidence: 'high' | 'medium' | 'low';
}

function parseAmountString(str: string): number | null {
  // Remove spaces/non-breaking spaces; handle trailing .00 or ,00
  const cleaned = str
    .replace(/[\u00A0\s']/g, '')
    .replace(/[.,](\d{2})$/, '')
    .replace(/[^\d]/g, '');
  if (!cleaned) return null;
  const val = parseInt(cleaned, 10);
  if (Number.isNaN(val) || val < 1000 || val > 20_000_000) return null;
  return val;
}

function guessCategory(rawText: string, timeStr: string | null): ExpenseCategory {
  if (/hotel|отел|гостиниц|mehmonxona|мехмонхона|меҳмонхона|hostel|хостел|motel|проживан|номер|room|yotoq/i.test(rawText)) {
    return 'hotel';
  }
  if (/завтрак|nonushta|нонушта|breakfast/i.test(rawText)) return 'breakfast';
  if (/ужин|kechki|кечки|dinner/i.test(rawText)) return 'dinner';
  if (/обед|tushlik|тушлик|lunch/i.test(rawText)) return 'lunch';

  if (timeStr) {
    const hh = parseInt(timeStr.split(':')[0], 10);
    if (!Number.isNaN(hh)) {
      if (hh >= 5 && hh < 11) return 'breakfast';
      if (hh >= 11 && hh < 17) return 'lunch';
      return 'dinner';
    }
  }
  return 'lunch';
}

export function extractReceiptFields(rawText: string): ParsedReceiptResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // 1. Extract Date (DD.MM.YYYY, DD/MM/YYYY, DD-MM-YYYY, or YYYY-MM-DD)
  let expenseDate: string | null = null;
  const dmy = rawText.match(/\b(0?[1-9]|[12]\d|3[01])[./-](0?[1-9]|1[0-2])[./-](20\d{2})\b/);
  if (dmy) {
    expenseDate = `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  } else {
    const ymd = rawText.match(/\b(20\d{2})[./-](0?[1-9]|1[0-2])[./-](0?[1-9]|[12]\d|3[01])\b/);
    if (ymd) {
      expenseDate = `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
    }
  }

  // 2. Extract Time (HH:MM)
  let expenseTime: string | null = null;
  const tm = rawText.match(/\b([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?\b/);
  if (tm) {
    expenseTime = `${tm[1].padStart(2, '0')}:${tm[2]}`;
  }

  // 3. Extract Amount (prefer lines with Итого / Jami / К оплате / Summa / Total / Сумма / Всего)
  let amount: number | null = null;
  const totalRegex = /(итого|jami|жами|к\s*оплате|к\s*оплат|всего|total|summa|сумма|to'?lov|тулов|оплачено|итог)/i;
  const numRegex = /\b\d{1,3}(?:[\s.,']\d{3})+(?:[.,]\d{2})?\b|\b\d{4,8}(?:[.,]\d{2})?\b/g;

  for (const line of lines) {
    if (totalRegex.test(line)) {
      const matches = line.match(numRegex);
      if (matches) {
        const vals = matches.map(parseAmountString).filter((v): v is number => v != null);
        if (vals.length > 0) {
          amount = Math.max(...vals);
        }
      }
    }
  }

  // Fallback: largest plausible UZS amount on the receipt
  if (amount == null) {
    const allMatches = rawText.match(numRegex) || [];
    const candidates = allMatches
      .map(parseAmountString)
      .filter((v): v is number => v != null && v >= 5000 && v <= 10_000_000);
    if (candidates.length > 0) {
      amount = Math.max(...candidates);
    }
  }

  // 4. Guess Place Name (first clean header line without mostly digits)
  let placeName = '';
  for (const line of lines.slice(0, 5)) {
    const letters = (line.match(/[A-Za-zА-Яа-яЁёЎўҚқҒғҲҳ]/g) || []).length;
    if (letters >= 4 && !/чек|касс|фискал|инн|stir|receipt|дата|время/i.test(line)) {
      placeName = line.slice(0, 60);
      break;
    }
  }

  const category = guessCategory(rawText, expenseTime);
  const foundCount = (amount != null ? 1 : 0) + (expenseDate ? 1 : 0) + (expenseTime ? 1 : 0);
  const confidence: 'high' | 'medium' | 'low' =
    foundCount >= 3 ? 'high' : foundCount >= 1 ? 'medium' : 'low';

  return {
    amount_uzs: amount,
    expense_date: expenseDate || format(new Date(), 'yyyy-MM-dd'),
    expense_time: expenseTime || format(new Date(), 'HH:mm'),
    category,
    place_name: placeName,
    rawText,
    confidence,
  };
}

/**
 * Runs 100% local, zero-subscription OCR in the browser using tesseract.js (rus+eng).
 * Never requires paid API keys or external subscriptions.
 */
export async function scanReceiptImage(
  file: File,
  onProgress?: (pct: number) => void
): Promise<ParsedReceiptResult> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('rus+eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(Math.round(m.progress * 100));
      }
    },
  });

  try {
    const { data } = await worker.recognize(file);
    return extractReceiptFields(data.text || '');
  } finally {
    await worker.terminate();
  }
}
