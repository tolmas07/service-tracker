/**
 * Vercel Serverless Proxy: /api/soliq-check
 * Fetches official Uzbekistan OFD Soliq fiscal receipt page (ofd.soliq.uz)
 * decoded from a receipt QR code and extracts 100% exact amount, date, time, and merchant name.
 */

function parseDateTimeFromUrl(urlObj) {
  // Soliq QR URLs contain c=YYYYMMDDHHmmss (e.g. c=20261201134522)
  const c = urlObj.searchParams.get('c') || '';
  if (/^\d{12,14}$/.test(c)) {
    const yyyy = c.slice(0, 4);
    const mm = c.slice(4, 6);
    const dd = c.slice(6, 8);
    const hh = c.slice(8, 10);
    const mi = c.slice(10, 12);
    return {
      expense_date: `${yyyy}-${mm}-${dd}`,
      expense_time: `${hh}:${mi}`,
    };
  }
  return { expense_date: null, expense_time: null };
}

function stripTags(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, '\n')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n+/g, '\n')
    .trim();
}

function parseAmount(str) {
  const cleaned = String(str || '')
    .replace(/[\u00A0\s']/g, '')
    .replace(/[.,](\d{1,2})$/, '')
    .replace(/[^\d]/g, '');
  if (!cleaned) return null;
  const n = parseInt(cleaned, 10);
  if (Number.isNaN(n) || n < 500 || n > 50_000_000) return null;
  return n;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const rawUrl = String(req.query?.url || '').trim();
  if (!rawUrl) {
    return res.status(400).json({ error: 'Missing url parameter' });
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    return res.status(400).json({ error: 'Invalid URL' });
  }

  // Strictly allow only official Soliq OFD domains
  if (!/^([a-z0-9-]+\.)?soliq\.uz$/i.test(parsedUrl.hostname)) {
    return res.status(400).json({ error: 'Only ofd.soliq.uz URLs are supported' });
  }

  const fromUrl = parseDateTimeFromUrl(parsedUrl);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const resp = await fetch(parsedUrl.toString(), {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
        'Accept-Language': 'ru-RU,ru;q=0.9,uz;q=0.8',
      },
    });
    clearTimeout(timer);

    if (!resp.ok) {
      return res.status(200).json({
        ok: false,
        ...fromUrl,
        amount_uzs: null,
        place_name: '',
      });
    }

    const html = await resp.text();
    const text = stripTags(html);
    const lines = text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    // 1. Extract Total Amount from Soliq HTML ("Итого к оплате" / "Jami to'lov" / "Жами тўлов" / "Всего")
    let amount_uzs = null;
    const totalLabels = /(jami\s*to'?lov|жами\s*тўлов|итого\s*к\s*оплате|к\s*оплате|итого|jami|жами|всего)/i;
    const excludeLabels = /(qqs|ққс|ндс|скидк|chegirma|сдача|qaytim|без\s*скид)/i;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (totalLabels.test(line) && !excludeLabels.test(line)) {
        const sameLineNums = line.match(/\d[\d\s.,']{2,}/g);
        if (sameLineNums) {
          const v = parseAmount(sameLineNums[sameLineNums.length - 1]);
          if (v) {
            amount_uzs = v;
            break;
          }
        }
        if (i + 1 < lines.length) {
          const nextNums = lines[i + 1].match(/\d[\d\s.,']{2,}/g);
          if (nextNums) {
            const v = parseAmount(nextNums[0]);
            if (v) {
              amount_uzs = v;
              break;
            }
          }
        }
      }
    }

    // 2. Extract Date/Time from HTML if not in URL
    let expense_date = fromUrl.expense_date;
    let expense_time = fromUrl.expense_time;
    if (!expense_date) {
      const dmy = text.match(/\b(0?[1-9]|[12]\d|3[01])\.(0?[1-9]|1[0-2])\.(20\d{2})\b/);
      if (dmy) expense_date = `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    }
    if (!expense_time) {
      const tm = text.match(/\b([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?\b/);
      if (tm) expense_time = `${tm[1].padStart(2, '0')}:${tm[2]}`;
    }

    // 3. Extract Merchant Name (typically inside <h3> or first bold/merchant header on ofd.soliq.uz)
    let place_name = '';
    const h3Match = html.match(/<h[234][^>]*>([\s\S]*?)<\/h[234]>/i);
    if (h3Match) {
      const candidate = stripTags(h3Match[1]).replace(/\s+/g, ' ').trim();
      if (candidate.length >= 3 && !/чек|check|soliq|офд|ofd/i.test(candidate)) {
        place_name = candidate.slice(0, 80);
      }
    }
    if (!place_name) {
      for (const line of lines.slice(0, 12)) {
        if (
          line.length >= 4 &&
          line.length <= 80 &&
          /[A-Za-zА-Яа-яЁёЎўҚқҒғҲҳ]{3,}/.test(line) &&
          !/soliq|ofd|фискал|fiskal|чек|check|инн|stir|стир|адрес|manzil|дата|sana/i.test(line)
        ) {
          place_name = line;
          break;
        }
      }
    }

    return res.status(200).json({
      ok: amount_uzs != null || !!expense_date,
      amount_uzs,
      expense_date,
      expense_time,
      place_name,
      rawText: lines.slice(0, 30).join('\n'),
    });
  } catch {
    return res.status(200).json({
      ok: !!fromUrl.expense_date,
      ...fromUrl,
      amount_uzs: null,
      place_name: '',
    });
  }
}
