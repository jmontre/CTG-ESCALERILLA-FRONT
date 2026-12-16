'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { toDateStr } from '@/lib/utils';
import type { ReservationExportRow } from '@/types';

/**
 * Descarga un Excel con TODAS las reservas de un rango de fechas (normales,
 * escuelas, desafíos, Master y canceladas), con todo lo que se sabe de cada una.
 * Los datos salen ya calculados de GET /reservations/export; el formato del
 * archivo (colores del CTG, hoja por mes) está en lib/reservationsExcel.ts.
 */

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

/** Arma el libro (exceljs se carga recién acá) y lo descarga. */
async function saveWorkbook(rows: ReservationExportRow[], from: string, to: string, fileName: string) {
  const [{ buildReservationsWorkbook }, logo] = await Promise.all([
    import('@/lib/reservationsExcel'),
    fetch('/images/Logo_CTG.png').then(r => (r.ok ? r.arrayBuffer() : undefined)).catch(() => undefined),
  ]);
  const buffer = await buildReservationsWorkbook(rows, from, to, logo);
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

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
      await saveWorkbook(rows, realFrom, realTo, fileName);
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
