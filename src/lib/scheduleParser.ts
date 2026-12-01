import type { Point } from '../types';
import type { UpsertScheduleRow } from '../hooks/useSchedulePlans';

// Common Uzbek (Cyrillic/Latin) -> Russian root aliases for accurate district matching
const ALIASES: [RegExp, string][] = [
  [/ховос|xovos/i, 'хавас'],
  [/боёвут|boyovut|баяут/i, 'баяут'],
  [/оқолтин|oqoltin|акалтын/i, 'акалтын'],
  [/сирдарё|sirdaryo/i, 'сырдарь'],
  [/мирзачўл|mirzacho/i, 'мирзачул'],
  [/дўстлик|dostlik|дустлик/i, 'дустлик'],
  [/арнасой|arnasoy/i, 'арнасай'],
  [/зафаробод|zafarobod/i, 'зафарабад'],
  [/нуробод|nurobod/i, 'нуробод'],
  [/янгиобод|yangiobod/i, 'янгиабад'],
  [/ширин|shirin/i, 'ширин'],
  [/янгиер|yangiyer/i, 'янгиер'],
  [/сайхунобод|sayxunobod/i, 'сайхунабад'],
  [/мирзаобод|mirzaobod/i, 'мирзаабад'],
  [/тайлоқ|tayloq/i, 'тайлак'],
  [/ургут|urgut/i, 'ургут'],
  [/пастдарғом|pastdarg/i, 'пастдаргом'],
  [/жомбой|jombo/i, 'джамбай'],
  [/бахмал|baxmal/i, 'бахмал'],
  [/булунғур|bulung/i, 'булунгур'],
  [/нарпай|narpay/i, 'нарпай'],
  [/пахтачи|paxtachi/i, 'пахтачин'],
  [/оқдарё|oqdaryo/i, 'акдарь'],
  [/қўшработ|qoshrabot/i, 'кушрабад'],
  [/иштихон|ishtixon/i, 'иштихан'],
  [/пайариқ|payariq/i, 'пайарык'],
  [/ғаллаорол|gallaorol/i, 'галляарал'],
  [/фориш|forish/i, 'фариш'],
  [/жиззах|jizzax/i, 'джиззах'],
  [/рашидов|rashidov/i, 'шараф-рашид'],
  [/пахтакор|paxtakor/i, 'пахтакор'],
  [/сардоба|sardoba/i, 'сардобин'],
  [/зарбдор|zarbdor/i, 'зарбдар'],
  [/зомин|zomin/i, 'замин'],
];

function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/ў/g, 'у')
    .replace(/қ/g, 'к')
    .replace(/ғ/g, 'г')
    .replace(/ҳ/g, 'х')
    .replace(/[^\p{L}\p{N}\s.-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchPointByToken(rawToken: string, points: Point[]): Point | null {
  const cleaned = rawToken.replace(/^\s*\d+\s*/, '').trim();
  if (!cleaned) return null;

  const isCity = /(?:^|\s)(?:ш\.?|г\.?|шахар|шаҳар|город)(?:\s|$)/i.test(cleaned);
  const isDistrict = /(?:^|\s)(?:т\.?|туман|район)(?:\s|$)/i.test(cleaned);

  const base = cleaned
    .replace(/(?:^|\s)(?:ш\.?|т\.?|г\.?|шахар|шаҳар|туман|район|город)(?:\s|$)/gi, ' ')
    .trim();

  // Apply explicit alias first
  let searchRoot = '';
  for (const [re, root] of ALIASES) {
    if (re.test(cleaned)) {
      searchRoot = root;
      break;
    }
  }
  if (!searchRoot) {
    // Handle Гулистон / Самарқанд / Каттақўрғон city vs district
    const nBase = norm(base);
    if (nBase.includes('гулистон') || nBase.includes('гулистан')) searchRoot = 'гулистан';
    else if (nBase.includes('самарканд')) searchRoot = 'самарканд';
    else if (nBase.includes('каттакургон') || nBase.includes('каттакурган')) searchRoot = 'каттакурган';
    else searchRoot = nBase.slice(0, Math.max(4, Math.min(nBase.length, 7)));
  }

  const candidates = points.filter((p) => {
    const pn = norm(p.name);
    if (pn.includes('управление') || pn.includes('центральный')) return false;
    return pn.includes(norm(searchRoot));
  });

  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  if (isCity) {
    const cityMatch = candidates.find((p) => /^г\./i.test(p.name) || /город/i.test(p.name));
    if (cityMatch) return cityMatch;
  }
  if (isDistrict) {
    const distMatch = candidates.find((p) => /район/i.test(p.name));
    if (distMatch) return distMatch;
  }
  return candidates[0];
}

export interface ParsedSchedulePreview {
  row: UpsertScheduleRow;
  matchedPoints: Point[];
  unmatchedTokens: string[];
}

export function parseScheduleTsv(
  tsvText: string,
  workerId: string,
  workerPoints: Point[],
  createdBy?: string
): ParsedSchedulePreview[] {
  const lines = tsvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const results: ParsedSchedulePreview[] = [];

  for (const line of lines) {
    const cols = line.split('\t').map((c) => c.trim());
    // Find the column containing DD.MM.YYYY
    const dateColIdx = cols.findIndex((c) => /\b\d{2}\.\d{2}\.\d{4}\b/.test(c));
    if (dateColIdx === -1) continue;

    const dm = cols[dateColIdx].match(/(\d{2})\.(\d{2})\.(\d{4})/);
    if (!dm) continue;
    const planDate = `${dm[3]}-${dm[2]}-${dm[1]}`;

    // If weekday is in a separate column right after date, skip it
    let nextIdx = dateColIdx + 1;
    if (cols[nextIdx] && /^(пн|вт|ср|чт|пт|сб|вс)$/i.test(cols[nextIdx])) {
      nextIdx++;
    }

    const rawPoints = cols[nextIdx] || '';
    const overnight = cols[nextIdx + 1] || '';
    const tripType = cols[nextIdx + 2] || '';

    // Find km & hours in remaining columns
    const tail = cols.slice(nextIdx + 3);
    // Typical tail: [count, km, hours, "из таблицы"]
    let plannedKm = 0;
    let plannedHours = 0;
    const nums = tail
      .map((t) => parseFloat(t.replace(',', '.')))
      .filter((n) => !Number.isNaN(n));
    if (nums.length >= 3) {
      plannedKm = Math.round(nums[1]);
      plannedHours = nums[2];
    } else if (nums.length === 2) {
      plannedKm = Math.round(nums[0]);
      plannedHours = nums[1];
    } else if (nums.length === 1) {
      plannedKm = Math.round(nums[0]);
    }

    const tokens = rawPoints
      .split(/[;,]/)
      .map((t) => t.trim())
      .filter(Boolean);

    const matchedPoints: Point[] = [];
    const unmatchedTokens: string[] = [];
    for (const tok of tokens) {
      const m = matchPointByToken(tok, workerPoints);
      if (m) {
        if (!matchedPoints.some((p) => p.id === m.id)) matchedPoints.push(m);
      } else {
        unmatchedTokens.push(tok);
      }
    }

    results.push({
      row: {
        worker_id: workerId,
        plan_date: planDate,
        point_ids: matchedPoints.map((p) => p.id),
        raw_points: rawPoints,
        overnight,
        trip_type: tripType,
        planned_km: plannedKm,
        planned_hours: plannedHours,
        created_by: createdBy,
      },
      matchedPoints,
      unmatchedTokens,
    });
  }

  return results;
}
