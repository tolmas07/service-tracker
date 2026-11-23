import { format } from 'date-fns';
import type { Point, Trip } from '../types';

const STATUS_LABELS: Record<string, string> = {
  working: 'Работает',
  not_working: 'Не работает',
  sent_to_repair: 'На ремонте',
  unknown: 'Неизвестно',
};

function triggerDownload(buffer: ArrayBuffer, filename: string) {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function styleHeaderRow(row: any, bgArgb = 'FF1E3A8A') {
  row.height = 26;
  row.eachCell((cell: any) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });
}

function styleDataRow(row: any, isAlt: boolean) {
  row.eachCell((cell: any) => {
    cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
    if (isAlt) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
    }
    cell.alignment = { vertical: 'middle', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    };
  });
}

export async function exportManagerPointsExcel(
  points: Point[],
  workersById: Record<string, string>,
  lastVisitsByPoint: Record<string, string>,
  periodLabel: string
) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Точки и мониторинг');

  ws.mergeCells('A1:J1');
  const title = ws.getCell('A1');
  title.value = `Мониторинг филиалов Кадастра — ${periodLabel} (всего: ${points.length})`;
  title.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF0F172A' } };
  title.alignment = { vertical: 'middle', horizontal: 'left' };
  ws.getRow(1).height = 28;

  ws.columns = [
    { key: 'num', width: 6 },
    { key: 'name', width: 38 },
    { key: 'address', width: 32 },
    { key: 'worker', width: 24 },
    { key: 'status', width: 15 },
    { key: 'printer', width: 28 },
    { key: 'ribbon', width: 12 },
    { key: 'film', width: 12 },
    { key: 'appVer', width: 13 },
    { key: 'lastVisit', width: 18 },
  ];

  const headerRow = ws.addRow([
    '№',
    'Филиал / Точка',
    'Адрес',
    'Специалист',
    'Статус',
    'Принтер',
    'Краска %',
    'Плёнка %',
    'PersoApp',
    'Посл. визит',
  ]);
  styleHeaderRow(headerRow);

  points.forEach((p, idx) => {
    const lastVisit = lastVisitsByPoint[p.id];
    const row = ws.addRow([
      idx + 1,
      p.name,
      p.address || '',
      workersById[p.worker_id] || 'Не назначен',
      STATUS_LABELS[p.status] || p.status,
      p.printer_model || '—',
      p.ribbon_level != null ? p.ribbon_level : '—',
      p.film_level != null ? p.film_level : '—',
      p.app_version ? `v${p.app_version}` : '—',
      lastVisit ? format(new Date(lastVisit), 'dd.MM.yyyy') : 'Нет визитов',
    ]);
    styleDataRow(row, idx % 2 === 1);
    row.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(7).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(8).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(9).alignment = { vertical: 'middle', horizontal: 'center' };
    row.getCell(10).alignment = { vertical: 'middle', horizontal: 'center' };

    if (p.status === 'not_working') {
      row.getCell(5).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
      row.getCell(5).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFB91C1C' } };
    } else if (p.status === 'working') {
      row.getCell(5).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
      row.getCell(5).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF15803D' } };
    }

    if (p.ribbon_level != null && p.ribbon_level <= 20) {
      row.getCell(7).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
      row.getCell(7).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFB45309' } };
    }
    if (p.film_level != null && p.film_level <= 20) {
      row.getCell(8).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
      row.getCell(8).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFB45309' } };
    }
  });

  const buffer = await wb.xlsx.writeBuffer();
  triggerDownload(buffer as ArrayBuffer, `Точки_мониторинг_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
}

export async function exportManagerTeamTripsExcel(
  trips: (Trip & { worker?: { full_name: string } })[],
  periodLabel: string
) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();

  // Sheet 1: Summary by worker
  const wsSum = wb.addWorksheet('Сводка по команде');
  wsSum.mergeCells('A1:E1');
  const title1 = wsSum.getCell('A1');
  title1.value = `Сводка поездок и компенсаций — ${periodLabel}`;
  title1.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF0F172A' } };
  wsSum.getRow(1).height = 28;

  wsSum.columns = [
    { key: 'num', width: 6 },
    { key: 'worker', width: 30 },
    { key: 'count', width: 16 },
    { key: 'km', width: 18 },
    { key: 'comp', width: 22 },
  ];
  styleHeaderRow(wsSum.addRow(['№', 'Специалист', 'Поездок', 'Пробег (км)', 'Компенсация (сум)']));

  const byWorker = new Map<string, { name: string; count: number; km: number; comp: number }>();
  for (const t of trips) {
    const key = t.worker_id;
    const name = t.worker?.full_name || 'Неизвестный';
    const cur = byWorker.get(key) || { name, count: 0, km: 0, comp: 0 };
    cur.count += 1;
    cur.km += (t.total_distance_m || 0) / 1000;
    cur.comp += t.compensation_uzs || 0;
    byWorker.set(key, cur);
  }

  let totalTrips = 0;
  let totalKm = 0;
  let totalComp = 0;
  Array.from(byWorker.values())
    .sort((a, b) => b.km - a.km)
    .forEach((w, idx) => {
      totalTrips += w.count;
      totalKm += w.km;
      totalComp += w.comp;
      const r = wsSum.addRow([idx + 1, w.name, w.count, Number(w.km.toFixed(1)), Math.round(w.comp)]);
      styleDataRow(r, idx % 2 === 1);
      r.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
      r.getCell(3).alignment = { horizontal: 'center', vertical: 'middle' };
      r.getCell(4).numFmt = '#,##0.0';
      r.getCell(5).numFmt = '#,##0';
    });

  const totRow = wsSum.addRow(['', 'ИТОГО', totalTrips, Number(totalKm.toFixed(1)), Math.round(totalComp)]);
  totRow.height = 24;
  totRow.eachCell((cell: any) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF1E3A8A' } },
      bottom: { style: 'medium', color: { argb: 'FF1E3A8A' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });
  totRow.getCell(3).alignment = { horizontal: 'center', vertical: 'middle' };
  totRow.getCell(4).numFmt = '#,##0.0';
  totRow.getCell(5).numFmt = '#,##0';

  // Sheet 2: Detailed trips
  const wsDet = wb.addWorksheet('Детализация поездок');
  wsDet.columns = [
    { key: 'num', width: 6 },
    { key: 'date', width: 18 },
    { key: 'worker', width: 28 },
    { key: 'km', width: 16 },
    { key: 'comp', width: 20 },
  ];
  styleHeaderRow(wsDet.addRow(['№', 'Дата и время', 'Специалист', 'Дистанция (км)', 'Компенсация (сум)']));

  trips.forEach((t, idx) => {
    const r = wsDet.addRow([
      idx + 1,
      format(new Date(t.started_at), 'dd.MM.yyyy HH:mm'),
      t.worker?.full_name || 'Неизвестный',
      Number(((t.total_distance_m || 0) / 1000).toFixed(1)),
      Math.round(t.compensation_uzs || 0),
    ]);
    styleDataRow(r, idx % 2 === 1);
    r.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
    r.getCell(4).numFmt = '#,##0.0';
    r.getCell(5).numFmt = '#,##0';
  });

  const buffer = await wb.xlsx.writeBuffer();
  triggerDownload(buffer as ArrayBuffer, `Поездки_команды_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
}

export async function exportManagerVisitsExcel(
  reports: Array<{
    visited_at: string;
    work_type: string;
    work_description?: string | null;
    notes?: string | null;
    worker?: { full_name: string } | null;
    point?: { name: string; address?: string } | null;
    photos?: unknown[];
  }>,
  periodLabel: string
) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Отчёты по визитам');

  ws.mergeCells('A1:G1');
  const title = ws.getCell('A1');
  title.value = `Отчёты о визитах специалистов — ${periodLabel} (всего: ${reports.length})`;
  title.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FF0F172A' } };
  ws.getRow(1).height = 28;

  ws.columns = [
    { key: 'num', width: 6 },
    { key: 'date', width: 18 },
    { key: 'worker', width: 24 },
    { key: 'point', width: 34 },
    { key: 'works', width: 26 },
    { key: 'desc', width: 36 },
    { key: 'photos', width: 12 },
  ];
  styleHeaderRow(ws.addRow(['№', 'Дата и время', 'Специалист', 'Филиал / Точка', 'Виды работ', 'Описание / Заметки', 'Фото (шт)']));

  reports.forEach((r, idx) => {
    const desc = [r.work_description, r.notes ? `Заметка: ${r.notes}` : ''].filter(Boolean).join('\n');
    const row = ws.addRow([
      idx + 1,
      format(new Date(r.visited_at), 'dd.MM.yyyy HH:mm'),
      r.worker?.full_name || 'Неизвестный',
      r.point?.name || 'Неизвестная точка',
      r.work_type || '',
      desc,
      r.photos?.length || 0,
    ]);
    styleDataRow(row, idx % 2 === 1);
    row.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(7).alignment = { horizontal: 'center', vertical: 'middle' };
  });

  const buffer = await wb.xlsx.writeBuffer();
  triggerDownload(buffer as ArrayBuffer, `Отчеты_визитов_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
}
