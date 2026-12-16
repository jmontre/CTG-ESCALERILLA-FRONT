'use client';

import { useState } from 'react';
import * as XLSX from 'xlsx';
import { api } from '@/lib/api';
import { toDateStr } from '@/lib/utils';
import type { ReservationExportRow } from '@/types';

/**
 * Descarga un Excel con TODAS las reservas de un rango de fechas (normales,
 * escuelas, desafíos, Master y canceladas), con todo lo que se sabe de cada una.
 * Los datos salen ya calculados de GET /reservations/export.
 */

const yesNo = (v: boolean) => (v ? 'Sí' : 'No');

/** Columnas del Excel: encabezado, ancho y cómo se saca el valor de la fila. */
const COLUMNS: { header: string; width: number; get: (r: ReservationExportRow) => string | number }[] = [
  { header: 'Fecha',                 width: 11, get: r => r.date },
  { header: 'Día',                   width: 10, get: r => r.weekday },
  { header: 'Hora inicio',           width: 10, get: r => r.time_slot },
  { header: 'Hora término',          width: 11, get: r => r.time_end },
  { header: 'Cancha',                width: 10, get: r => r.court },
  { header: 'Tipo de reserva',       width: 17, get: r => r.kind },
  { header: 'Estado',                width: 10, get: r => r.status },
  { header: 'Alta demanda',          width: 12, get: r => yesNo(r.is_high_demand) },
  { header: 'Reservó',               width: 26, get: r => r.player_name },
  { header: 'Tipo de socio',         width: 15, get: r => r.member_type },
  { header: 'Socio titular',         width: 24, get: r => r.parent_name },
  { header: 'Teléfono',              width: 14, get: r => r.player_phone },
  { header: 'Email',                 width: 28, get: r => r.player_email },
  { header: 'Juega con',             width: 26, get: r => r.partner_name },
  { header: 'Escuela',               width: 18, get: r => r.school_name },
  { header: 'Con visita',            width: 10, get: r => yesNo(r.has_guest) },
  { header: 'Nombre visita',         width: 22, get: r => r.guest_name },
  { header: 'Valor visita',          width: 12, get: r => r.guest_fee },
  { header: 'Horario con luz',       width: 14, get: r => yesNo(r.light_charge) },
  { header: 'Cobro luz',             width: 10, get: r => r.light_amount },
  { header: 'Total a cobrar',        width: 13, get: r => r.total_charge },
  { header: 'Reservada el',          width: 17, get: r => r.booked_at },
  { header: 'Horas de anticipación', width: 19, get: r => r.hours_in_advance ?? '' },
  { header: 'Cancelada el',          width: 17, get: r => r.cancelled_at },
  { header: 'Motivo cancelación',    width: 34, get: r => r.cancel_reason },
  { header: 'Cancelación tardía',    width: 17, get: r => (r.status === 'Cancelada' ? yesNo(r.late_cancellation) : '') },
  { header: 'Estado del partido',    width: 20, get: r => r.challenge_status },
  { header: 'Desafiante / Jugador 1', width: 24, get: r => r.challenger_name },
  { header: 'Desafiado / Jugador 2', width: 24, get: r => r.challenged_name },
  { header: 'Ganador',               width: 24, get: r => r.match_winner },
  { header: 'Marcador',              width: 14, get: r => r.match_score },
  { header: 'Categoría Master',      width: 15, get: r => r.master_category },
  { header: 'Ronda Master',          width: 20, get: r => r.master_round },
  { header: 'ID reserva',            width: 38, get: r => r.id },
];

export function buildWorkbook(rows: ReservationExportRow[], from: string, to: string) {
  const wb = XLSX.utils.book_new();

  // ── Hoja 1: detalle, una fila por reserva ──
  const detail = XLSX.utils.aoa_to_sheet([
    COLUMNS.map(c => c.header),
    ...rows.map(r => COLUMNS.map(c => c.get(r))),
  ]);
  detail['!cols'] = COLUMNS.map(c => ({ wch: c.width }));
  detail['!autofilter'] = {
    ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length, c: COLUMNS.length - 1 } }),
  };
  XLSX.utils.book_append_sheet(wb, detail, 'Reservas');

  // ── Hoja 2: resumen del rango ──
  const count = (f: (r: ReservationExportRow) => boolean) => rows.filter(f).length;
  const sum = (f: (r: ReservationExportRow) => number) => rows.reduce((s, r) => s + f(r), 0);
  const notCancelled = (r: ReservationExportRow) => r.status !== 'Cancelada';
  const groupBy = (key: (r: ReservationExportRow) => string) => {
    const m = new Map<string, number>();
    rows.forEach(r => m.set(key(r) || '—', (m.get(key(r) || '—') ?? 0) + 1));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };

  const summary: (string | number)[][] = [
    ['Reservas CTG', `${from} al ${to}`],
    [],
    ['Total de reservas', rows.length],
    ['Activas (por jugar)', count(r => r.status === 'Activa')],
    ['Jugadas', count(r => r.status === 'Jugada')],
    ['Canceladas', count(r => r.status === 'Cancelada')],
    ['  de ellas, cancelaciones tardías', count(r => r.late_cancellation)],
    ['Alta demanda (sin canceladas)', count(r => notCancelled(r) && r.is_high_demand)],
    [],
    ['Visitas (sin canceladas)', count(r => notCancelled(r) && r.has_guest && r.guest_fee > 0)],
    ['Total visitas $', sum(r => (notCancelled(r) ? r.guest_fee : 0))],
    ['Total luz $', sum(r => r.light_amount)],
    ['Total a cobrar $', sum(r => r.total_charge)],
    [],
    ['Por tipo de reserva', 'Cantidad'],
    ...groupBy(r => r.kind),
    [],
    ['Por cancha', 'Cantidad'],
    ...groupBy(r => r.court),
    [],
    ['Por horario', 'Cantidad'],
    ...groupBy(r => r.time_slot),
  ];
  const summarySheet = XLSX.utils.aoa_to_sheet(summary);
  summarySheet['!cols'] = [{ wch: 34 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(wb, summarySheet, 'Resumen');

  return wb;
}

/** Atajos de rango. `null` en from/to = sin límite por ese lado. */
type Preset = { key: string; label: string; range: () => { from: string | null; to: string | null } };

const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return toDateStr(d);
};

const PRESETS: Preset[] = [
  { key: 'week',   label: 'Última semana',     range: () => ({ from: daysAgo(7),   to: toDateStr(new Date()) }) },
  { key: '2weeks', label: 'Últimas 2 semanas', range: () => ({ from: daysAgo(14),  to: toDateStr(new Date()) }) },
  { key: 'month',  label: 'Último mes',        range: () => ({ from: daysAgo(30),  to: toDateStr(new Date()) }) },
  { key: '3months', label: 'Últimos 3 meses',  range: () => ({ from: daysAgo(91),  to: toDateStr(new Date()) }) },
  { key: '6months', label: 'Últimos 6 meses',  range: () => ({ from: daysAgo(182), to: toDateStr(new Date()) }) },
  { key: 'year',   label: 'Último año',        range: () => ({ from: daysAgo(365), to: toDateStr(new Date()) }) },
  { key: 'all',    label: 'Todo el historial', range: () => ({ from: null, to: null }) },
];

export default function ReservationsExport() {
  const today = new Date();
  const [from, setFrom] = useState(() => toDateStr(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(() => toDateStr(new Date(today.getFullYear(), today.getMonth() + 1, 0)));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const [loadingKey, setLoadingKey] = useState<string | null>(null);

  /** Descarga el rango dado; null = sin límite por ese lado. */
  const download = async (rangeFrom: string | null, rangeTo: string | null, key: string) => {
    setError('');
    setInfo('');
    if (rangeFrom && rangeTo && rangeTo < rangeFrom) {
      setError('Revisa las fechas: "Hasta" no puede ser anterior a "Desde".');
      return;
    }
    setLoading(true);
    setLoadingKey(key);
    try {
      const { rows } = await api.getReservationsExport(rangeFrom, rangeTo);
      if (rows.length === 0) {
        setInfo('No hay reservas en ese rango.');
        return;
      }
      // Sin límite: el archivo dice el rango real que trae (primera y última reserva).
      const realFrom = rangeFrom ?? rows[0].date;
      const realTo = rangeTo ?? rows[rows.length - 1].date;
      const fileName = !rangeFrom && !rangeTo
        ? `CTG_Reservas_historial_completo_${toDateStr(new Date())}.xlsx`
        : `CTG_Reservas_${realFrom}_al_${realTo}.xlsx`;
      XLSX.writeFile(buildWorkbook(rows, realFrom, realTo), fileName);
      setInfo(`Descargadas ${rows.length} reservas (${realFrom} al ${realTo}).`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo descargar el Excel.');
    } finally {
      setLoading(false);
      setLoadingKey(null);
    }
  };

  return (
    <div className="bg-[#0f2211] border border-[#1e4020] rounded-2xl p-5 mb-6">
      <div className="mb-4">
        <p className="font-display font-bold text-[#F0F7E8] text-lg">Excel completo de reservas</p>
        <p className="text-sm text-[#F0F7E8]/50 mt-1">
          Todas las reservas del rango, incluidas desafíos, Master y canceladas: quién reservó, con quién juega,
          visita y su valor, luz, cuándo se reservó y por qué se canceló.
        </p>
      </div>
      <p className="label mb-2">Descarga rápida</p>
      <div className="flex flex-wrap gap-2 mb-5">
        {PRESETS.map(p => (
          <button
            key={p.key}
            onClick={() => { const r = p.range(); download(r.from, r.to, p.key); }}
            disabled={loading}
            className="btn-ghost text-sm disabled:opacity-50"
          >
            {loadingKey === p.key ? 'Generando…' : p.label}
          </button>
        ))}
      </div>
      <p className="label mb-2">O elige las fechas</p>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="label block mb-1.5">Desde</label>
          <input type="date" value={from} onChange={e => setFrom(e.target.value)} className="field" />
        </div>
        <div>
          <label className="label block mb-1.5">Hasta</label>
          <input type="date" value={to} onChange={e => setTo(e.target.value)} className="field" />
        </div>
        <button onClick={() => download(from, to, 'custom')} disabled={loading || !from || !to} className="btn-primary text-sm disabled:opacity-50">
          <span>📊</span> {loadingKey === 'custom' ? 'Generando…' : 'Descargar Excel'}
        </button>
      </div>
      {error && <p className="text-sm text-red-400 mt-3">{error}</p>}
      {info && <p className="text-sm text-[#F0F7E8]/60 mt-3">{info}</p>}
    </div>
  );
}
