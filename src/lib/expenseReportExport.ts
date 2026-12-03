import { saveAs } from 'file-saver';
import { format, parseISO } from 'date-fns';
import { EXPENSE_CATEGORY_LABELS, getReceiptPublicUrl } from '../hooks/useExpenses';
import type { Expense } from '../types';

function formatUzs(n: number): string {
  return `${Math.round(n).toLocaleString('ru-RU')} сум`;
}

function formatDateRu(iso: string): string {
  try {
    return format(parseISO(iso), 'dd.MM.yyyy');
  } catch {
    return iso;
  }
}

async function fetchImageAsBase64(url: string): Promise<{ base64: string; ext: 'jpeg' | 'png' } | null> {
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    const ext: 'jpeg' | 'png' = blob.type.includes('png') ? 'png' : 'jpeg';
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = String(reader.result || '');
        const idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    return { base64, ext };
  } catch {
    return null;
  }
}

export function computeExpenseTotals(expenses: Expense[]) {
  let hotel = 0;
  let food = 0;
  let other = 0;
  for (const e of expenses) {
    const amt = Math.round(Number(e.amount_uzs) || 0);
    if (e.category === 'hotel') hotel += amt;
    else if (e.category === 'breakfast' || e.category === 'lunch' || e.category === 'dinner') food += amt;
    else other += amt;
  }
  return { hotel, food, other, total: hotel + food + other };
}

export async function buildExpensesExcelWorkbook(
  expenses: Expense[],
  periodLabel: string,
  workerName: string,
  options?: { skipPhotos?: boolean }
) {
  const ExcelMod = await import('exceljs');
  const ExcelJS = ((ExcelMod as any).default || ExcelMod) as typeof import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Uzmulk Tracker';
  wb.created = new Date();

  const sorted = [...expenses].sort((a, b) =>
    `${a.expense_date} ${a.expense_time}`.localeCompare(`${b.expense_date} ${b.expense_time}`)
  );
  const totals = computeExpenseTotals(sorted);

  // Sheet 1: Summary & Table (clean 5 columns without Place)
  const ws = wb.addWorksheet('Отчёт по чекам');
  ws.columns = [
    { key: 'num', width: 7 },
    { key: 'date', width: 15 },
    { key: 'time', width: 11 },
    { key: 'cat', width: 20 },
    { key: 'amount', width: 20 },
  ];

  ws.mergeCells('A1:E1');
  ws.getCell('A1').value = `ОТЧЁТ ПО КОМАНДИРОВОЧНЫМ РАСХОДАМ (ЧЕКИ)`;
  ws.getCell('A1').font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF1E3A8A' } };
  ws.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 26;

  ws.mergeCells('A2:E2');
  ws.getCell('A2').value = `Сотрудник: ${workerName || '—'}   |   Период: ${periodLabel}   |   Чеков: ${sorted.length}`;
  ws.getCell('A2').font = { name: 'Arial', size: 10, italic: true, color: { argb: 'FF475569' } };
  ws.getCell('A2').alignment = { horizontal: 'center' };

  // Totals strip (always reconciles: Гостиницы + Питание + Прочее = ИТОГО)
  ws.addRow([]);
  const sumRow1 = ws.addRow(['Гостиницы:', totals.hotel, 'Питание:', totals.food, '']);
  sumRow1.height = 22;
  sumRow1.font = { name: 'Arial', size: 10, bold: true };
  [2, 4].forEach((col) => {
    sumRow1.getCell(col).numFmt = '#,##0" сум"';
    sumRow1.getCell(col).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
    sumRow1.getCell(col).alignment = { horizontal: 'right', vertical: 'middle' };
  });
  const sumRow2 = ws.addRow([
    totals.other > 0 ? 'Прочее:' : '',
    totals.other > 0 ? totals.other : '',
    '',
    'ИТОГО:',
    totals.total,
  ]);
  sumRow2.height = 22;
  sumRow2.font = { name: 'Arial', size: 10, bold: true };
  if (totals.other > 0) {
    sumRow2.getCell(2).numFmt = '#,##0" сум"';
    sumRow2.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
    sumRow2.getCell(2).alignment = { horizontal: 'right', vertical: 'middle' };
  }
  sumRow2.getCell(4).alignment = { horizontal: 'right', vertical: 'middle' };
  sumRow2.getCell(5).numFmt = '#,##0" сум"';
  sumRow2.getCell(5).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
  sumRow2.getCell(5).font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF1E40AF' } };
  sumRow2.getCell(5).alignment = { horizontal: 'right', vertical: 'middle' };
  ws.addRow([]);

  // Table header
  const headerRow = ws.addRow(['№', 'Дата', 'Время', 'Категория', 'Сумма (сум)']);
  const firstDataRow = headerRow.number + 1;
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  sorted.forEach((e, idx) => {
    const r = ws.addRow([
      idx + 1,
      formatDateRu(e.expense_date),
      e.expense_time || '',
      EXPENSE_CATEGORY_LABELS[e.category] || e.category,
      Math.round(Number(e.amount_uzs) || 0),
    ]);
    r.height = 20;
    r.eachCell((cell, colNum) => {
      cell.font = { name: 'Arial', size: 10 };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
      if (colNum === 1 || colNum === 2 || colNum === 3) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else if (colNum === 5) {
        cell.numFmt = '#,##0';
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
        cell.font = { name: 'Arial', size: 10, bold: true };
      } else {
        cell.alignment = { vertical: 'middle', wrapText: true };
      }
    });
  });

  // Total footer row with live Excel SUM formula
  const lastDataRow = firstDataRow + sorted.length - 1;
  const footRow = ws.addRow([
    '',
    '',
    '',
    'ИТОГО ПО ОТЧЁТУ:',
    sorted.length > 0
      ? { formula: `SUM(E${firstDataRow}:E${lastDataRow})`, result: totals.total }
      : 0,
  ]);
  footRow.height = 24;
  footRow.getCell(4).font = { name: 'Arial', size: 11, bold: true };
  footRow.getCell(4).alignment = { horizontal: 'right', vertical: 'middle' };
  footRow.getCell(5).numFmt = '#,##0" сум"';
  footRow.getCell(5).font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FF1E40AF' } };
  footRow.getCell(5).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
  footRow.getCell(5).alignment = { horizontal: 'right', vertical: 'middle' };

  // Sheet 2: Embedded Receipt Photos
  if (!options?.skipPhotos) {
    const withPhotos = sorted
      .map((e, i) => ({ e, num: i + 1, url: getReceiptPublicUrl(e.photo_path) }))
      .filter((x) => !!x.url);

    if (withPhotos.length > 0) {
      const wsPhotos = wb.addWorksheet('Фото чеков');
      wsPhotos.columns = [
        { width: 42 },
        { width: 4 },
        { width: 42 },
      ];

      let curRow = 1;
      for (let i = 0; i < withPhotos.length; i += 2) {
        const pair = withPhotos.slice(i, i + 2);
        for (let j = 0; j < pair.length; j++) {
          const item = pair[j];
          const colIdx = j === 0 ? 1 : 3;
          const capCell = wsPhotos.getCell(curRow, colIdx);
          capCell.value = `Чек №${item.num} | ${formatDateRu(item.e.expense_date)} ${item.e.expense_time} | ${EXPENSE_CATEGORY_LABELS[item.e.category]} | ${formatUzs(Number(item.e.amount_uzs) || 0)}`;
          capCell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF1E293B' } };
          capCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
          capCell.alignment = { wrapText: true };

          const imgData = await fetchImageAsBase64(item.url!);
          if (imgData) {
            const imgId = wb.addImage({ base64: imgData.base64, extension: imgData.ext });
            wsPhotos.addImage(imgId, {
              tl: { col: colIdx - 1, row: curRow },
              ext: { width: 260, height: 340 },
            });
          }
        }
        wsPhotos.getRow(curRow).height = 24;
        curRow += 20;
      }
    }
  }

  return wb;
}

export async function exportExpensesExcel(
  expenses: Expense[],
  periodLabel: string,
  workerName: string
): Promise<void> {
  const wb = await buildExpensesExcelWorkbook(expenses, periodLabel, workerName);
  const buf = await wb.xlsx.writeBuffer();
  const safePeriod = periodLabel.replace(/[^\p{L}\p{N}_-]+/gu, '_');
  saveAs(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Отчёт_чеки_${safePeriod}.xlsx`);
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function exportExpensesPdf(
  expenses: Expense[],
  periodLabel: string,
  workerName: string
): void {
  const sorted = [...expenses].sort((a, b) =>
    `${a.expense_date} ${a.expense_time}`.localeCompare(`${b.expense_date} ${b.expense_time}`)
  );
  const totals = computeExpenseTotals(sorted);

  const tableRows = sorted
    .map(
      (e, idx) => `
      <tr>
        <td class="c">${idx + 1}</td>
        <td class="c">${escapeHtml(formatDateRu(e.expense_date))}</td>
        <td class="c">${escapeHtml(e.expense_time || '—')}</td>
        <td>${escapeHtml(EXPENSE_CATEGORY_LABELS[e.category] || e.category)}</td>
        <td class="r b">${Math.round(Number(e.amount_uzs) || 0).toLocaleString('ru-RU')}</td>
      </tr>`
    )
    .join('');

  const photoItems = sorted
    .map((e, idx) => {
      const url = getReceiptPublicUrl(e.photo_path);
      if (!url) return null;
      return `
        <div class="card">
          <div class="card-head">
            <span><b>Чек №${idx + 1}</b> · ${escapeHtml(formatDateRu(e.expense_date))} ${escapeHtml(e.expense_time || '')}</span>
            <span>${escapeHtml(EXPENSE_CATEGORY_LABELS[e.category])} — <b>${formatUzs(Number(e.amount_uzs) || 0)}</b></span>
          </div>
          <div class="card-img-wrap">
            <img src="${url}" alt="Чек №${idx + 1}" />
          </div>
        </div>`;
    })
    .filter((x): x is string => !!x);

  // Pack strictly 6 compact receipts per A4 page (2 cols x 3 rows) so sort order NEVER breaks across pages
  const photoPagesHtml: string[] = [];
  for (let i = 0; i < photoItems.length; i += 6) {
    const chunk = photoItems.slice(i, i + 6).join('');
    const pageNum = Math.floor(i / 6) + 1;
    const totalPages = Math.ceil(photoItems.length / 6);
    photoPagesHtml.push(`
      <div class="photo-page">
        <div class="photos-title">Приложенные фото чеков ${totalPages > 1 ? `(${pageNum}/${totalPages})` : ''}</div>
        <div class="grid">${chunk}</div>
      </div>`);
  }
  const photosSection = photoPagesHtml.join('');

  const html = `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<title>Отчёт по чекам — ${escapeHtml(periodLabel)}</title>
<style>
  @page { size: A4; margin: 10mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif; color: #0f172a; font-size: 12px; margin: 0; padding: 14px; }
  h1 { font-size: 16px; margin: 0 0 4px; color: #1e3a8a; }
  .meta { color: #475569; margin-bottom: 12px; font-size: 11px; }
  .kpi { display: flex; gap: 10px; margin-bottom: 14px; }
  .kpi div { flex: 1; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 10px; background: #f8fafc; }
  .kpi small { display: block; color: #64748b; font-size: 10px; }
  .kpi strong { font-size: 13px; color: #0f172a; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; vertical-align: top; }
  th { background: #2563eb; color: #fff; font-size: 11px; }
  .c { text-align: center; } .r { text-align: right; } .b { font-weight: 700; }
  .total-row td { background: #dbeafe; font-weight: 700; font-size: 12px; }
  .photo-page { page-break-before: always; break-before: page; }
  .photos-title { font-size: 13px; font-weight: 700; margin: 0 0 8px; color: #1e3a8a; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px; height: 82mm; display: flex; flex-direction: column; overflow: hidden; break-inside: avoid; page-break-inside: avoid; }
  .card-head { font-size: 9.5px; line-height: 1.3; margin-bottom: 4px; color: #334155; display: flex; justify-content: space-between; gap: 4px; flex-wrap: wrap; border-bottom: 1px solid #e2e8f0; padding-bottom: 3px; flex-shrink: 0; }
  .card-img-wrap { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; background: #f8fafc; border-radius: 4px; overflow: hidden; }
  .card img { max-width: 100%; max-height: 100%; width: auto; height: auto; object-fit: contain; display: block; }
  .no-print { margin-bottom: 12px; }
  @media print { .no-print { display: none; } body { padding: 0; } }
</style>
</head>
<body>
  <div class="no-print">
    <button onclick="window.print()" style="padding:8px 16px;background:#2563eb;color:#fff;border:none;border-radius:8px;font-weight:700;cursor:pointer;">Сохранить PDF / Печать</button>
  </div>
  <h1>Отчёт по командировочным расходам (чеки)</h1>
  <div class="meta">Сотрудник: <b>${escapeHtml(workerName || '—')}</b> &nbsp;|&nbsp; Период: <b>${escapeHtml(periodLabel)}</b> &nbsp;|&nbsp; Чеков: <b>${sorted.length}</b></div>
  <div class="kpi">
    <div><small>Гостиницы</small><strong>${formatUzs(totals.hotel)}</strong></div>
    <div><small>Питание (завтрак/обед/ужин)</small><strong>${formatUzs(totals.food)}</strong></div>
    <div><small>Прочее</small><strong>${formatUzs(totals.other)}</strong></div>
    <div><small>ИТОГО</small><strong style="color:#1d4ed8">${formatUzs(totals.total)}</strong></div>
  </div>
  <table>
    <thead>
      <tr><th>№</th><th>Дата</th><th>Время</th><th>Категория</th><th>Сумма (сум)</th></tr>
    </thead>
    <tbody>
      ${tableRows}
      <tr class="total-row">
        <td colspan="4" class="r">ИТОГО:</td>
        <td class="r">${totals.total.toLocaleString('ru-RU')}</td>
      </tr>
    </tbody>
  </table>
  ${photosSection}
  <script>
    window.addEventListener('load', () => { setTimeout(() => window.print(), 450); });
  </script>
</body>
</html>`;

  const w = window.open('', '_blank');
  if (!w) {
    alert('Браузер заблокировал всплывающее окно. Разрешите всплывающие окна для сохранения PDF.');
    return;
  }
  w.document.open();
  w.document.write(html);
  w.document.close();
}
