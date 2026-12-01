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
  source: 'soliq_qr' | 'ai_vision' | 'local_ocr';
}

/**
 * Repairs common OCR digit confusions inside a numeric token (e.g. "125 OOO.00" -> "125 000.00")
 */
function fixOcrDigits(s: string): string {
  return s
    .replace(/[OoОо°]/g, '0')
    .replace(/[lI|]/g, '1')
    .replace(/[Ss]/g, '5')
    .replace(/[Bb]/g, '8');
}

function parseAmountToken(str: string): number | null {
  const fixed = fixOcrDigits(str).trim();
  // Strip currency suffix if attached
  const cleaned = fixed
    .replace(/(сум|so'?m|uzs|сўм)/gi, '')
    .replace(/[\u00A0\s']/g, '')
    // Strip trailing decimal tiyin (.00, ,00, .0, ,0)
    .replace(/[.,](\d{1,2})$/, '')
    .replace(/[.,]/g, '')
    .replace(/[^\d]/g, '');

  if (!cleaned) return null;
  // Reject 9+ digit numbers (TIN/STIR, phone numbers, card numbers, fiscal IDs)
  if (cleaned.length >= 9) return null;

  const val = parseInt(cleaned, 10);
  if (Number.isNaN(val) || val < 1000 || val > 20_000_000) return null;
  return val;
}

function guessCategory(rawText: string, timeStr: string | null): ExpenseCategory {
  if (/hotel|отел|гостиниц|mehmonxona|мехмонхона|меҳмонхона|hostel|хостел|motel|проживан|номер|room|yotoq|ночев|ночёв/i.test(rawText)) {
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

// Lines that contain IDs/metadata/taxes/change rather than payable totals
const NON_TOTAL_LINE_RE =
  /(инн|stir|стир|фм\b|фп\b|фд\b|ккм|ккт|чек\s*[№#n]|receipt\s*#|rrn|auth|терминал|terminal|карт[аы]\s*\d|card\s*\d|8600|9860|5614|4000|\+?998[\s(-]*\d{2}|тел[:.\s]|tel[:.\s]|мфо|р\/с|ндс|ққс|qqs|скидк|chegirma|сдача|qaytim|қайтим|без\s*скид|кол-во.*цена|миқдор.*нарх|miqdor.*narx)/i;

// Priority 1: Explicit payable total labels
const PRIMARY_TOTAL_RE =
  /(итого\s*к\s*оплате|к\s*оплате|к\s*оплат|jami\s*to'?lov|жами\s*тўлов|итого|jami|жами|hammasi|ҳаммаси|всего\s*к\s*оплате|всего|total|оплачено|to'?landi|тўланди|итог\b)/i;

// Priority 2: Payment method / generic amount lines (only if no Priority 1 found)
const SECONDARY_TOTAL_RE =
  /(наличн|наqd|naqd|нақд|безнал|карта|uzcard|humo|payme|click|uzum|сумма|summa|to'?lov|тўлов)/i;

// Matches formatted numbers like "125 000.00", "45,000", "250 000", "85000.00", or OCR "25O OOO"
const AMOUNT_TOKEN_RE =
  /\b\d[\dOoОо]{0,2}(?:[\s.,'][\dOoОо]{3})+(?:[.,]\d{1,2})?\b|\b\d[\dOoОо]{3,6}(?:[.,]\d{1,2})?\b/g;

function extractNumbersFromLine(line: string): number[] {
  // Remove dates & times before scanning for amounts so "2026" or "12.2026" never gets parsed as an amount
  const stripped = line
    .replace(/\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/g, ' ')
    .replace(/\b20\d{2}[./-]\d{1,2}[./-]\d{1,2}\b/g, ' ')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ')
    .replace(/\+?998[\s()-]*\d[\d\s()-]{7,}/g, ' ')
    .replace(/\b\d{9,}\b/g, ' ');

  const matches = stripped.match(AMOUNT_TOKEN_RE) || [];
  return matches
    .map(parseAmountToken)
    .filter((v): v is number => v != null);
}

export function extractReceiptFields(
  rawText: string,
  source: 'soliq_qr' | 'ai_vision' | 'local_ocr' = 'local_ocr'
): ParsedReceiptResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // 1. Extract Date (supports DD.MM.YYYY, DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD, DD.MM.YY + OCR O->0)
  let expenseDate: string | null = null;
  const fixedForDates = rawText.replace(/(?<=\d)[OoОо](?=\d)|(?<=[./-])[OoОо](?=\d)|(?<=\d)[OoОо](?=[./-])/g, '0');
  const dmy4 = fixedForDates.match(/\b(0?[1-9]|[12]\d|3[01])[./-](0?[1-9]|1[0-2])[./-](202[4-9]|203\d)\b/);
  if (dmy4) {
    expenseDate = `${dmy4[3]}-${dmy4[2].padStart(2, '0')}-${dmy4[1].padStart(2, '0')}`;
  } else {
    const ymd4 = fixedForDates.match(/\b(202[4-9]|203\d)[./-](0?[1-9]|1[0-2])[./-](0?[1-9]|[12]\d|3[01])\b/);
    if (ymd4) {
      expenseDate = `${ymd4[1]}-${ymd4[2].padStart(2, '0')}-${ymd4[3].padStart(2, '0')}`;
    } else {
      const dmy2 = fixedForDates.match(/\b(0?[1-9]|[12]\d|3[01])[./-](0?[1-9]|1[0-2])[./-](2[4-9]|3\d)\b/);
      if (dmy2) {
        expenseDate = `20${dmy2[3]}-${dmy2[2].padStart(2, '0')}-${dmy2[1].padStart(2, '0')}`;
      }
    }
  }

  // 2. Extract Time (HH:MM or HH:MM:SS)
  let expenseTime: string | null = null;
  const tm = fixedForDates.match(/\b([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?\b/);
  if (tm) {
    expenseTime = `${tm[1].padStart(2, '0')}:${tm[2]}`;
  }

  // 3. Extract Total Amount with strict priority + multi-line support
  let amount: number | null = null;

  // Pass A: Primary total labels (same line OR immediately following line!)
  const primaryCandidates: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (PRIMARY_TOTAL_RE.test(line) && !NON_TOTAL_LINE_RE.test(line)) {
      const numsHere = extractNumbersFromLine(line);
      if (numsHere.length > 0) {
        primaryCandidates.push(numsHere[numsHere.length - 1]);
      } else if (i + 1 < lines.length && !NON_TOTAL_LINE_RE.test(lines[i + 1])) {
        const numsNext = extractNumbersFromLine(lines[i + 1]);
        if (numsNext.length > 0) {
          primaryCandidates.push(numsNext[0]);
        }
      }
    }
  }
  if (primaryCandidates.length > 0) {
    amount = Math.max(...primaryCandidates);
  }

  // Pass B: Secondary payment lines (Наличные / Карта / Uzcard / Humo / Сумма)
  if (amount == null) {
    const secondaryCandidates: number[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (SECONDARY_TOTAL_RE.test(line) && !NON_TOTAL_LINE_RE.test(line)) {
        const numsHere = extractNumbersFromLine(line);
        if (numsHere.length > 0) {
          secondaryCandidates.push(numsHere[numsHere.length - 1]);
        } else if (i + 1 < lines.length && !NON_TOTAL_LINE_RE.test(lines[i + 1])) {
          const numsNext = extractNumbersFromLine(lines[i + 1]);
          if (numsNext.length > 0) {
            secondaryCandidates.push(numsNext[0]);
          }
        }
      }
    }
    if (secondaryCandidates.length > 0) {
      amount = Math.max(...secondaryCandidates);
    }
  }

  // Pass C: Safe fallback on non-ID lines — strongly prefer round UZS prices (divisible by 100 or 500)
  if (amount == null) {
    const roundPrices: number[] = [];
    const otherPrices: number[] = [];
    for (const line of lines) {
      if (NON_TOTAL_LINE_RE.test(line)) continue;
      const nums = extractNumbersFromLine(line);
      for (const v of nums) {
        if (v < 3000 || v > 5_000_000) continue;
        if (v % 500 === 0 || v % 100 === 0) roundPrices.push(v);
        else otherPrices.push(v);
      }
    }
    if (roundPrices.length > 0) {
      amount = Math.max(...roundPrices);
    } else if (otherPrices.length > 0) {
      amount = Math.max(...otherPrices);
    }
  }

  // 4. Guess Place Name (first clean header line, skipping fiscal boilerplate)
  let placeName = '';
  const boilerplateRe =
    /(чек|касс|фискал|fiskal|инн|stir|стир|receipt|дата|sana|время|vaqt|soliq|ofd|офд|терминал|terminal|humo|uzcard|payme|click|uzum|оплата|оплачено|адрес|manzil|тел[:.\s]|tel[:.\s]|добро\s*пожал|xush\s*kelibsiz|спасибо|rahmat)/i;
  for (const line of lines.slice(0, 7)) {
    const letters = (line.match(/[A-Za-zА-Яа-яЁёЎўҚқҒғҲҳ]/g) || []).length;
    const digits = (line.match(/\d/g) || []).length;
    if (letters >= 4 && letters > digits && !boilerplateRe.test(line)) {
      placeName = line.replace(/^["'«»\s]+|["'«»\s]+$/g, '').slice(0, 60);
      break;
    }
  }

  const category = guessCategory(rawText, expenseTime);
  const foundCount = (amount != null ? 1 : 0) + (expenseDate ? 1 : 0) + (expenseTime ? 1 : 0);
  const confidence: 'high' | 'medium' | 'low' =
    source === 'soliq_qr' || source === 'ai_vision'
      ? foundCount >= 2
        ? 'high'
        : 'medium'
      : foundCount >= 3
      ? 'high'
      : foundCount >= 1
      ? 'medium'
      : 'low';

  return {
    amount_uzs: amount,
    expense_date: expenseDate || format(new Date(), 'yyyy-MM-dd'),
    expense_time: expenseTime || format(new Date(), 'HH:mm'),
    category,
    place_name: placeName,
    rawText,
    confidence,
    source,
  };
}

/**
 * Loads an image File into an HTMLImageElement.
 */
function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
    img.src = url;
  });
}

/**
 * Layer 1: Scans receipt photo for official Uzbekistan Soliq QR code (ofd.soliq.uz).
 * Checks full image AND bottom half (where Soliq QR is printed) for high detection rate.
 */
async function tryReadSoliqQr(img: HTMLImageElement): Promise<ParsedReceiptResult | null> {
  try {
    const { default: jsQR } = await import('jsqr');
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    const tryRegion = (sx: number, sy: number, sw: number, sh: number, maxDim: number): string | null => {
      const scale = Math.min(1, maxDim / Math.max(sw, sh));
      const w = Math.max(1, Math.round(sw * scale));
      const h = Math.max(1, Math.round(sh * scale));
      canvas.width = w;
      canvas.height = h;
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
      const imageData = ctx.getImageData(0, 0, w, h);
      const code = jsQR(imageData.data, w, h, { inversionAttempts: 'attemptBoth' });
      return code?.data || null;
    };

    // 1. Full image at 1000px
    // 2. Bottom 55% of receipt at 1200px (most Uzbek fiscal receipts put QR at the bottom)
    const qrUrl =
      tryRegion(0, 0, img.width, img.height, 1000) ||
      tryRegion(0, Math.floor(img.height * 0.45), img.width, Math.ceil(img.height * 0.55), 1200);

    if (!qrUrl || !/soliq\.uz/i.test(qrUrl)) return null;

    const resp = await fetch(`/api/soliq-check?url=${encodeURIComponent(qrUrl)}`);
    if (!resp.ok) return null;
    const data = await resp.json();
    if (!data?.ok) return null;

    const combinedText = `${data.place_name || ''}\n${data.rawText || ''}`;
    const expenseTime = data.expense_time || format(new Date(), 'HH:mm');
    const category = guessCategory(combinedText, expenseTime);

    return {
      amount_uzs: data.amount_uzs ?? null,
      expense_date: data.expense_date || format(new Date(), 'yyyy-MM-dd'),
      expense_time: expenseTime,
      category,
      place_name: data.place_name || '',
      rawText: data.rawText || qrUrl,
      confidence: data.amount_uzs != null ? 'high' : 'medium',
      source: 'soliq_qr',
    };
  } catch {
    return null;
  }
}

/**
 * Layer 2: Optional Gemini 2.5 Flash Vision endpoint (/api/scan-receipt).
 * Returns null immediately if GEMINI_API_KEY is not configured on Vercel or offline.
 */
async function tryAiVisionScan(img: HTMLImageElement): Promise<ParsedReceiptResult | null> {
  try {
    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const base64 = dataUrl.split(',')[1];
    if (!base64) return null;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 13000);
    const resp = await fetch('/api/scan-receipt', {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64: base64, mimeType: 'image/jpeg' }),
    });
    clearTimeout(timer);

    if (!resp.ok) return null;
    const data = await resp.json();
    if (!data?.available) return null;

    return {
      amount_uzs: data.amount_uzs ?? null,
      expense_date: data.expense_date || format(new Date(), 'yyyy-MM-dd'),
      expense_time: data.expense_time || format(new Date(), 'HH:mm'),
      category: data.category || guessCategory(data.place_name || '', data.expense_time),
      place_name: data.place_name || '',
      rawText: JSON.stringify(data),
      confidence: data.amount_uzs != null ? 'high' : 'medium',
      source: 'ai_vision',
    };
  } catch {
    return null;
  }
}

/**
 * Preprocesses a receipt photo on Canvas for dramatically cleaner Tesseract OCR:
 * - Resizes to optimal width (~1500px)
 * - Converts to grayscale
 * - Applies percentile contrast stretching + adaptive darkening of text on thermal paper
 */
function preprocessForOcr(img: HTMLImageElement): HTMLCanvasElement {
  const targetMax = 1500;
  const scale = Math.min(1.5, targetMax / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const totalPixels = w * h;
  const gray = new Uint8Array(totalPixels);
  const hist = new Uint32Array(256);

  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    gray[p] = g;
    hist[g]++;
  }

  // Find 3rd and 90th percentile for contrast stretching (removes warm/gray paper tint)
  let pLow = 0;
  let pHigh = 255;
  let acc = 0;
  const lowTarget = totalPixels * 0.03;
  const highTarget = totalPixels * 0.9;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= lowTarget && pLow === 0) pLow = v;
    if (acc >= highTarget) {
      pHigh = v;
      break;
    }
  }
  const range = Math.max(30, pHigh - pLow);

  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    let norm = ((gray[p] - pLow) * 255) / range;
    // Soft S-curve boost: push paper background to pure white (>200 -> 255), darken ink (<130)
    if (norm > 205) norm = 255;
    else if (norm < 120) norm = norm * 0.72;
    const val = Math.max(0, Math.min(255, Math.round(norm)));
    d[i] = val;
    d[i + 1] = val;
    d[i + 2] = val;
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

/**
 * 3-Layer Receipt Recognition Pipeline:
 *  1. Official Soliq QR code (ofd.soliq.uz) -> 100% exact official fiscal data
 *  2. Gemini Flash Vision API (/api/scan-receipt, if GEMINI_API_KEY is set on Vercel) -> 99% AI accuracy
 *  3. Preprocessed local Tesseract OCR + upgraded Uzbek/Russian receipt parser -> offline fallback
 */
export async function scanReceiptImage(
  file: File,
  onProgress?: (pct: number) => void
): Promise<ParsedReceiptResult> {
  onProgress?.(5);
  const img = await loadImageFromFile(file);

  // Layer 1: Soliq QR Code (instant, 100% accurate on fiscal receipts)
  onProgress?.(15);
  const qrResult = await tryReadSoliqQr(img);
  if (qrResult && qrResult.amount_uzs != null) {
    onProgress?.(100);
    return qrResult;
  }

  // Layer 2: AI Vision (if configured on Vercel)
  onProgress?.(25);
  const aiResult = await tryAiVisionScan(img);
  if (aiResult && aiResult.amount_uzs != null) {
    onProgress?.(100);
    return aiResult;
  }

  // Layer 3: Preprocessed local Tesseract OCR
  onProgress?.(35);
  const processedCanvas = preprocessForOcr(img);

  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('rus+eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(35 + Math.round(m.progress * 65));
      }
    },
  });

  try {
    const { data } = await worker.recognize(processedCanvas);
    const parsed = extractReceiptFields(data.text || '', 'local_ocr');

    // If QR gave us exact date/time/place earlier (even if amount fetch failed), merge them!
    if (qrResult) {
      return {
        ...parsed,
        expense_date: qrResult.expense_date || parsed.expense_date,
        expense_time: qrResult.expense_time || parsed.expense_time,
        place_name: qrResult.place_name || parsed.place_name,
      };
    }
    return parsed;
  } finally {
    await worker.terminate();
  }
}
