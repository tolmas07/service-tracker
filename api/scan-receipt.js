/**
 * Vercel Serverless Endpoint: /api/scan-receipt
 * Optional AI Vision receipt reader powered by Gemini 2.5 Flash (free tier: 1,500 receipts/day).
 * If GEMINI_API_KEY is not configured in Vercel Env Vars, returns { available: false }
 * so the client seamlessly falls back to Soliq QR + local preprocessed OCR.
 */

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(200).json({ available: false });
  }

  try {
    const { imageBase64, mimeType } = req.body || {};
    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return res.status(400).json({ error: 'Missing imageBase64' });
    }

    const prompt = `Ты — точный бухгалтерский парсер чеков из Узбекистана (на русском, узбекском латинице/кириллице, термочеки, Payme/Click/Uzum, Uzcard/Humo терминалы, счета гостиниц).
Извлеки данные с фото чека и верни СТРОГО валидный JSON без markdown и пояснений:
{
  "amount_uzs": число (итоговая сумма к оплате в сумах, целое число, без копеек/тийинов; НЕ номер чека, НЕ ИНН/STIR, НЕ сдача, НЕ НДС; null если не видно),
  "expense_date": "YYYY-MM-DD" (дата чека или null),
  "expense_time": "HH:MM" (время чека в 24ч формате или null),
  "category": "hotel" | "breakfast" | "lunch" | "dinner" | "other" (hotel = гостиница/отель/мехмонхона/проживание; breakfast = завтрак/утро 05-11; lunch = обед/день 11-17; dinner = ужин/вечер 17-05; other = прочее),
  "place_name": "название заведения/гостиницы" (коротко, до 50 символов, или "")
}`;

    const endpoints = [
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent`,
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent`,
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent`,
      `https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent`,
    ];
    let data = null;
    const errors = [];

    for (const url of endpoints) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);

      const resp = await fetch(url, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType: mimeType || 'image/jpeg',
                    data: imageBase64,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json',
          },
        }),
      });
      clearTimeout(timer);
      if (resp.ok) {
        data = await resp.json();
        break;
      }
      const errBody = await resp.text().catch(() => '');
      errors.push(`${resp.status}:${errBody.slice(0, 120)}`);
    }

    if (!data) {
      return res.status(200).json({ available: false, error: errors.join(' | ') });
    }
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const jsonStr = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(jsonStr);

    const amt =
      parsed.amount_uzs != null && Number.isFinite(Number(parsed.amount_uzs))
        ? Math.round(Number(parsed.amount_uzs))
        : null;

    return res.status(200).json({
      available: true,
      amount_uzs: amt && amt >= 500 && amt <= 50_000_000 ? amt : null,
      expense_date: /^\d{4}-\d{2}-\d{2}$/.test(parsed.expense_date || '') ? parsed.expense_date : null,
      expense_time: /^\d{2}:\d{2}$/.test(parsed.expense_time || '') ? parsed.expense_time : null,
      category: ['hotel', 'breakfast', 'lunch', 'dinner', 'other'].includes(parsed.category)
        ? parsed.category
        : 'lunch',
      place_name: typeof parsed.place_name === 'string' ? parsed.place_name.slice(0, 60) : '',
    });
  } catch (err) {
    return res.status(200).json({ available: false, error: String(err?.message || err) });
  }
}
