import ExcelJS from 'exceljs';
import type { ReservationExportRow } from '@/types';

/**
 * Arma el Excel completo de reservas con el formato del CTG:
 *   1. "Resumen": totales del período y una tabla por mes.
 *   2. Una hoja por mes, con las columnas principales.
 *   3. "Todas": todas las reservas con todas las columnas, para filtrar.
 *
 * Se carga con import() desde ReservationsExport para que exceljs no pese en
 * el resto del panel.
 */

// ── Colores del club (los mismos del sistema de diseño) ──
const C = {
  bg: 'FF0A1608',
  surface: 'FF0F2211',
  border: 'FF1E4020',
  green: 'FF8BC234',
  lime: 'FF9ED944',
  text: 'FFF0F7E8',
  zebra: 'FFF4F7EE',
  grid: 'FFD9E3CC',
  muted: 'FF8A9580',
  red: 'FFC0392B',
  blue: 'FF2B6CB0',
  darkGreen: 'FF3F7A12',
};

const MONEY = '"$"#,##0';
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MONTHS_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

type Cell = string | number | Date | null;
type Col = { header: string; width: number; get: (r: ReservationExportRow) => Cell; money?: boolean; date?: boolean };

const yesNo = (v: boolean) => (v ? 'Sí' : 'No');
/** "2026-12-10 20:00 · Cancha 1" → "10-12-2026 20:00 · Cancha 1" */
const slotLabel = (s: string) => s.replace(/^(\d{4})-(\d{2})-(\d{2})/, '$3-$2-$1');
const changeLabel = (r: ReservationExportRow) =>
  r.modified_from ? `Viene de ${slotLabel(r.modified_from)}`
  : r.modified_to ? `Cambiada a ${slotLabel(r.modified_to)}`
  : '';
const orDash = (v: string) => v || '';

/** 'YYYY-MM-DD' → Date a mediodía UTC (Excel muestra el mismo día en cualquier zona). */
const toDate = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
};

const fill = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const thin = (argb: string): Partial<ExcelJS.Borders> => ({
  top: { style: 'thin', color: { argb } },
  bottom: { style: 'thin', color: { argb } },
  left: { style: 'thin', color: { argb } },
  right: { style: 'thin', color: { argb } },
});

// Columnas de las hojas por mes: lo que se mira a diario.
const MONTH_COLUMNS: Col[] = [
  { header: 'Fecha',              width: 11, get: r => toDate(r.date), date: true },
  { header: 'Día',                width: 10, get: r => r.weekday },
  { header: 'Hora',               width: 8,  get: r => r.time_slot },
  { header: 'Cancha',             width: 10, get: r => r.court },
  { header: 'Tipo',               width: 17, get: r => r.kind },
  { header: 'Estado',             width: 11, get: r => r.status },
  { header: 'Alta demanda',       width: 12, get: r => (r.is_high_demand ? 'Sí' : '') },
  { header: 'Reservó',            width: 26, get: r => r.player_name },
  { header: 'Tipo de socio',      width: 15, get: r => r.member_type },
  { header: 'Teléfono',           width: 13, get: r => r.player_phone },
  { header: 'Juega con',          width: 26, get: r => r.partner_name || r.school_name },
  { header: 'Visita',             width: 20, get: r => (r.has_guest ? r.guest_name || 'Sí' : '') },
  { header: 'Valor visita',       width: 11, get: r => r.guest_fee || null, money: true },
  { header: 'Luz',                width: 9,  get: r => r.light_amount || null, money: true },
  { header: 'Total a cobrar',     width: 12, get: r => r.total_charge || null, money: true },
  { header: 'Reservada el',       width: 16, get: r => r.booked_at },
  { header: 'Cancelada el',       width: 16, get: r => r.cancelled_at },
  { header: 'Canceló',            width: 24, get: r => r.cancelled_by },
  { header: 'Motivo cancelación', width: 32, get: r => r.cancel_reason },
  { header: 'Modificación',       width: 34, get: changeLabel },
  { header: 'Partido',            width: 16, get: r => r.challenge_status },
  { header: 'Ganador',            width: 24, get: r => r.match_winner },
  { header: 'Marcador',           width: 13, get: r => r.match_score },
];

// Hoja "Todas": todo lo que trae el backend.
const ALL_COLUMNS: Col[] = [
  { header: 'Fecha',                  width: 11, get: r => toDate(r.date), date: true },
  { header: 'Día',                    width: 10, get: r => r.weekday },
  { header: 'Hora inicio',            width: 10, get: r => r.time_slot },
  { header: 'Hora término',           width: 11, get: r => r.time_end },
  { header: 'Cancha',                 width: 10, get: r => r.court },
  { header: 'Tipo de reserva',        width: 17, get: r => r.kind },
  { header: 'Estado',                 width: 11, get: r => r.status },
  { header: 'Alta demanda',           width: 12, get: r => yesNo(r.is_high_demand) },
  { header: 'Reservó',                width: 26, get: r => r.player_name },
  { header: 'Tipo de socio',          width: 15, get: r => r.member_type },
  { header: 'Socio titular',          width: 24, get: r => orDash(r.parent_name) },
  { header: 'Teléfono',               width: 13, get: r => r.player_phone },
  { header: 'Email',                  width: 28, get: r => r.player_email },
  { header: 'Juega con',              width: 26, get: r => r.partner_name },
  { header: 'Escuela',                width: 18, get: r => r.school_name },
  { header: 'Con visita',             width: 10, get: r => yesNo(r.has_guest) },
  { header: 'Nombre visita',          width: 22, get: r => r.guest_name },
  { header: 'Valor visita',           width: 12, get: r => r.guest_fee, money: true },
  { header: 'Horario con luz',        width: 14, get: r => yesNo(r.light_charge) },
  { header: 'Cobro luz',              width: 10, get: r => r.light_amount, money: true },
  { header: 'Total a cobrar',         width: 13, get: r => r.total_charge, money: true },
  { header: 'Reservada el',           width: 16, get: r => r.booked_at },
  { header: 'Horas de anticipación',  width: 19, get: r => r.hours_in_advance },
  { header: 'Cancelada el',           width: 16, get: r => r.cancelled_at },
  { header: 'Canceló',                width: 24, get: r => r.cancelled_by },
  { header: 'Horas antes de cancelar', width: 20, get: r => r.cancel_hours_before },
  { header: 'Motivo cancelación',     width: 32, get: r => r.cancel_reason },
  { header: 'Cancelación tardía',     width: 17, get: r => (r.status === 'Cancelada' ? yesNo(r.late_cancellation) : '') },
  { header: 'Modificada',             width: 11, get: r => yesNo(!!r.modified_from) },
  { header: 'Modificada desde',       width: 26, get: r => (r.modified_from ? slotLabel(r.modified_from) : '') },
  { header: 'Cambiada a',             width: 26, get: r => (r.modified_to ? slotLabel(r.modified_to) : '') },
  { header: 'Estado del partido',     width: 20, get: r => r.challenge_status },
  { header: 'Desafiante / Jugador 1', width: 24, get: r => r.challenger_name },
  { header: 'Desafiado / Jugador 2',  width: 24, get: r => r.challenged_name },
  { header: 'Ganador',                width: 24, get: r => r.match_winner },
  { header: 'Marcador',               width: 13, get: r => r.match_score },
  { header: 'Categoría Master',       width: 15, get: r => r.master_category },
  { header: 'Ronda Master',           width: 20, get: r => r.master_round },
  { header: 'ID reserva',             width: 38, get: r => r.id },
];

/** Banda verde del CTG arriba de cada hoja: título + subtítulo. */
function banner(ws: ExcelJS.Worksheet, lastCol: number, title: string, subtitle: string, logoId?: number) {
  const startCol = logoId !== undefined ? 2 : 1;
  for (let r = 1; r <= 2; r++) {
    for (let c = 1; c <= lastCol; c++) ws.getCell(r, c).fill = fill(C.surface);
  }
  ws.getRow(1).height = 30;
  ws.getRow(2).height = 20;
  ws.mergeCells(1, startCol, 1, lastCol);
  ws.mergeCells(2, startCol, 2, lastCol);
  const t = ws.getCell(1, startCol);
  t.value = title;
  t.font = { name: 'Calibri', size: 16, bold: true, color: { argb: C.green } };
  t.alignment = { vertical: 'middle' };
  const s = ws.getCell(2, startCol);
  s.value = subtitle;
  s.font = { name: 'Calibri', size: 10, color: { argb: C.text } };
  s.alignment = { vertical: 'top' };
  if (logoId !== undefined) {
    ws.addImage(logoId, { tl: { col: 0.15, row: 0.1 }, ext: { width: 44, height: 44 } });
  }
}

function styleHeaderRow(row: ExcelJS.Row, count: number) {
  row.height = 22;
  for (let c = 1; c <= count; c++) {
    const cell = row.getCell(c);
    cell.fill = fill(C.green);
    cell.font = { name: 'Calibri', bold: true, color: { argb: C.bg } };
    cell.alignment = { vertical: 'middle', wrapText: true };
    cell.border = thin(C.border);
  }
}

const STATUS_COLOR: Record<string, string> = {
  Jugada: C.darkGreen,
  Activa: C.blue,
  Cancelada: C.red,
};

/** Tabla de reservas con encabezado verde, cebra, colores por estado y filtros. */
function reservationsTable(ws: ExcelJS.Worksheet, rows: ReservationExportRow[], cols: Col[], headerRow: number) {
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: `${headerRow}:${headerRow}` };
  cols.forEach((c, i) => { ws.getColumn(i + 1).width = c.width; });
  const header = ws.getRow(headerRow);
  cols.forEach((c, i) => { header.getCell(i + 1).value = c.header; });
  styleHeaderRow(header, cols.length);

  const statusCol = cols.findIndex(c => c.header === 'Estado') + 1;
  rows.forEach((r, idx) => {
    const row = ws.getRow(headerRow + 1 + idx);
    const cancelled = r.status === 'Cancelada';
    cols.forEach((c, i) => {
      const cell = row.getCell(i + 1);
      cell.value = c.get(r) as ExcelJS.CellValue;
      cell.font = { name: 'Calibri', size: 10 };
      if (c.money) cell.numFmt = MONEY;
      if (c.date) cell.numFmt = 'dd-mm-yyyy';
      cell.border = thin(C.grid);
      if (idx % 2 === 1) cell.fill = fill(C.zebra);
      if (cancelled) cell.font = { name: 'Calibri', italic: true, color: { argb: C.muted } };
    });
    if (statusCol > 0) {
      row.getCell(statusCol).font = { name: 'Calibri', bold: true, italic: cancelled, color: { argb: STATUS_COLOR[r.status] ?? C.bg } };
    }
  });

  ws.views = [{ state: 'frozen', ySplit: headerRow, xSplit: 0, showGridLines: false }];
  ws.autoFilter = {
    from: { row: headerRow, column: 1 },
    to: { row: headerRow + Math.max(rows.length, 1), column: cols.length },
  };
}

type Totals = {
  total: number; played: number; active: number; cancelled: number; late: number; modified: number;
  challenges: number; master: number; guests: number; guestMoney: number; lightMoney: number; totalMoney: number;
};

function totalsOf(rows: ReservationExportRow[]): Totals {
  const live = rows.filter(r => r.status !== 'Cancelada');
  return {
    total: rows.length,
    played: rows.filter(r => r.status === 'Jugada').length,
    active: rows.filter(r => r.status === 'Activa').length,
    cancelled: rows.filter(r => r.status === 'Cancelada').length,
    late: rows.filter(r => r.late_cancellation).length,
    modified: rows.filter(r => !!r.modified_to).length,
    challenges: live.filter(r => r.kind === 'Desafío' || r.kind === 'Partido de ingreso').length,
    master: live.filter(r => r.kind === 'Master').length,
    guests: live.filter(r => r.has_guest && r.guest_fee > 0).length,
    guestMoney: live.reduce((s, r) => s + r.guest_fee, 0),
    lightMoney: rows.reduce((s, r) => s + r.light_amount, 0),
    totalMoney: rows.reduce((s, r) => s + r.total_charge, 0),
  };
}

const monthKey = (date: string) => date.slice(0, 7); // YYYY-MM
const monthLabel = (key: string) => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
const monthSheetName = (key: string) => `${MONTHS_SHORT[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
const fmtDate = (s: string) => s.split('-').reverse().join('-');

/** Escribe una tabla chica (encabezado verde + filas) y devuelve la fila siguiente libre. */
function smallTable(
  ws: ExcelJS.Worksheet, startRow: number, title: string, headers: string[],
  data: Cell[][], moneyCols: number[] = [], totalRow?: Cell[],
) {
  const t = ws.getCell(startRow, 1);
  t.value = title;
  t.font = { name: 'Calibri', bold: true, size: 12, color: { argb: C.surface } };
  const h = ws.getRow(startRow + 1);
  headers.forEach((x, i) => { h.getCell(i + 1).value = x; });
  styleHeaderRow(h, headers.length);
  const all = totalRow ? [...data, totalRow] : data;
  all.forEach((d, idx) => {
    const row = ws.getRow(startRow + 2 + idx);
    const isTotal = !!totalRow && idx === all.length - 1;
    d.forEach((v, i) => {
      const cell = row.getCell(i + 1);
      cell.value = v as ExcelJS.CellValue;
      if (moneyCols.includes(i)) cell.numFmt = MONEY;
      cell.font = { name: 'Calibri', size: 10 };
      cell.border = thin(C.grid);
      if (isTotal) {
        cell.font = { name: 'Calibri', bold: true, color: { argb: C.text } };
        cell.fill = fill(C.surface);
      } else if (idx % 2 === 1) {
        cell.fill = fill(C.zebra);
      }
    });
  });
  return startRow + 2 + all.length + 1;
}

export async function buildReservationsWorkbook(
  rows: ReservationExportRow[],
  from: string,
  to: string,
  logoPng?: ArrayBuffer,
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Club de Tenis Graneros';
  wb.created = new Date();
  const logoId = logoPng ? wb.addImage({ buffer: logoPng, extension: 'png' }) : undefined;

  const range = `${fmtDate(from)} al ${fmtDate(to)}`;
  const byMonth = new Map<string, ReservationExportRow[]>();
  rows.forEach(r => {
    const k = monthKey(r.date);
    if (!byMonth.has(k)) byMonth.set(k, []);
    byMonth.get(k)!.push(r);
  });
  const months = [...byMonth.keys()].sort();

  // ── 1. Resumen ──
  const summary = wb.addWorksheet('Resumen', { properties: { tabColor: { argb: C.green } } });
  summary.views = [{ showGridLines: false }];
  summary.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  [30, 13, 13, 13, 13, 13, 13, 13, 13, 14, 14, 15].forEach((w, i) => { summary.getColumn(i + 1).width = w; });
  banner(summary, 12, 'Club de Tenis Graneros · Reservas', `Período ${range} · generado el ${fmtDate(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' }))}`, logoId);

  const tot = totalsOf(rows);
  const kpis: [string, number, boolean][] = [
    ['Reservas', tot.total, false],
    ['Jugadas', tot.played, false],
    ['Por jugar', tot.active, false],
    ['Canceladas', tot.cancelled, false],
    ['Visitas $', tot.guestMoney, true],
    ['Luz $', tot.lightMoney, true],
    ['Total a cobrar', tot.totalMoney, true],
  ];
  // Tarjetas de KPI: etiqueta arriba, número grande abajo.
  summary.getRow(4).height = 18;
  summary.getRow(5).height = 28;
  kpis.forEach(([label, value, money], i) => {
    const col = i + 1 + (i >= 4 ? 1 : 0); // deja una columna de aire antes de la plata
    const l = summary.getCell(4, col);
    l.value = label;
    l.font = { name: 'Calibri', size: 9, bold: true, color: { argb: C.muted } };
    l.fill = fill(C.zebra);
    l.alignment = { horizontal: 'center' };
    const v = summary.getCell(5, col);
    v.value = value;
    v.font = { name: 'Calibri', size: 16, bold: true, color: { argb: money ? C.darkGreen : C.surface } };
    v.fill = fill(C.zebra);
    v.alignment = { horizontal: 'center', vertical: 'middle' };
    if (money) v.numFmt = MONEY;
    v.border = { bottom: { style: 'medium', color: { argb: C.green } } };
  });

  let next = 7;
  const monthHeaders = ['Mes', 'Reservas', 'Jugadas', 'Por jugar', 'Canceladas', 'Tardías', 'Modificadas', 'Desafíos', 'Master', 'Visitas $', 'Luz $', 'Total $'];
  const monthRow = (label: string, t: Totals): Cell[] => [label, t.total, t.played, t.active, t.cancelled, t.late, t.modified, t.challenges, t.master, t.guestMoney, t.lightMoney, t.totalMoney];
  next = smallTable(
    summary, next, 'Por mes', monthHeaders,
    months.map(k => {
      const label = monthLabel(k);
      return monthRow(label.charAt(0).toUpperCase() + label.slice(1), totalsOf(byMonth.get(k)!));
    }),
    [9, 10, 11],
    monthRow('Total', tot),
  );

  const countBy = (key: (r: ReservationExportRow) => string, onlyLive = true) => {
    const m = new Map<string, number>();
    rows.filter(r => !onlyLive || r.status !== 'Cancelada').forEach(r => {
      const k = key(r) || '—';
      m.set(k, (m.get(k) ?? 0) + 1);
    });
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  // Quién canceló: los socios se agrupan (el nombre está en cada hoja).
  next = smallTable(
    summary, next, 'Canceladas por quién', ['Canceló', 'Reservas'],
    countBy(r => (r.cancelled_by.endsWith('(socio)') ? 'Socio' : r.cancelled_by), false)
      .filter(([k]) => k !== '—'),
  );
  const cancelReasons = countBy(r => (r.status === 'Cancelada' ? r.cancel_reason : ''), false).filter(([k]) => k !== '—');
  next = smallTable(summary, next, 'Motivos de cancelación', ['Motivo', 'Reservas'], cancelReasons);
  next = smallTable(summary, next, 'Por tipo (sin canceladas)', ['Tipo', 'Reservas'], countBy(r => r.kind));
  next = smallTable(summary, next, 'Por cancha (sin canceladas)', ['Cancha', 'Reservas'], countBy(r => r.court));
  next = smallTable(
    summary, next, 'Por horario (sin canceladas)', ['Horario', 'Reservas'],
    countBy(r => r.time_slot).sort((a, b) => a[0].localeCompare(b[0])),
  );
  const note = summary.getCell(next, 1);
  note.value = 'Cada mes tiene su hoja con el detalle. La hoja "Todas" trae todas las reservas con todas las columnas, para filtrar.';
  note.font = { name: 'Calibri', italic: true, size: 9, color: { argb: C.muted } };

  // ── 2. Una hoja por mes ──
  months.forEach(k => {
    const monthRows = byMonth.get(k)!;
    const t = totalsOf(monthRows);
    const ws = wb.addWorksheet(monthSheetName(k), { properties: { tabColor: { argb: C.surface } } });
    const label = monthLabel(k);
    banner(
      ws, MONTH_COLUMNS.length,
      `Reservas · ${label}`,
      `${t.total} reservas · ${t.played} jugadas · ${t.active} por jugar · ${t.cancelled} canceladas · total a cobrar $${t.totalMoney.toLocaleString('es-CL')}`,
    );
    reservationsTable(ws, monthRows, MONTH_COLUMNS, 4);
  });

  // ── 3. Todas ──
  const all = wb.addWorksheet('Todas', { properties: { tabColor: { argb: C.border } } });
  banner(all, 12, `Todas las reservas · ${range}`, 'Todas las columnas. Usa los filtros del encabezado para buscar.');
  reservationsTable(all, rows, ALL_COLUMNS, 4);

  return wb.xlsx.writeBuffer() as Promise<ArrayBuffer>;
}
