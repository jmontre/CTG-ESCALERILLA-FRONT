'use client';
import { useState } from 'react';
import { MasterSeason } from '@/types';
import { api } from '@/lib/api';

/** Las fechas del cuadro se guardan a medianoche UTC: el día es el prefijo ISO. */
const day = (iso: string | null) => (iso ? iso.slice(0, 10) : '');

/** Cambiar las fechas de un cuadro Master ya generado (admin). */
export default function MasterDatesEditor({
  season,
  onChanged,
  notify,
}: {
  season: MasterSeason;
  onChanged: () => Promise<void> | void;
  notify: { success: (m: string) => void; error: (m: string) => void };
}) {
  const [dates, setDates] = useState({
    round_robin_start: day(season.round_robin_start),
    round_robin_end: day(season.round_robin_end),
    final_date: day(season.final_date),
  });
  const [saving, setSaving] = useState(false);

  const changed =
    dates.round_robin_start !== day(season.round_robin_start) ||
    dates.round_robin_end !== day(season.round_robin_end) ||
    dates.final_date !== day(season.final_date);

  const save = async () => {
    if (saving || !changed) return;
    setSaving(true);
    try {
      // Solo las que tienen valor: una fecha vacía no borra la guardada.
      const body = Object.fromEntries(Object.entries(dates).filter(([, v]) => v));
      await api.updateMasterDates(season.id, body);
      notify.success('✅ Fechas del Master actualizadas.');
      await onChanged();
    } catch (e) {
      notify.error(e instanceof Error ? e.message : 'No se pudieron cambiar las fechas.');
    } finally {
      setSaving(false);
    }
  };

  const field = (key: keyof typeof dates, label: string) => (
    <div>
      <label className="label block mb-1 text-xs">{label}</label>
      <input
        type="date"
        value={dates[key]}
        onChange={(e) => setDates((d) => ({ ...d, [key]: e.target.value }))}
        className="field w-full"
      />
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {field('round_robin_start', 'Inicio RR')}
        {field('round_robin_end', 'Fin RR')}
        {field('final_date', 'Final')}
      </div>
      <button
        type="button"
        onClick={save}
        disabled={saving || !changed}
        className="btn-primary w-full text-sm py-2 disabled:opacity-50"
      >
        {saving ? 'Guardando...' : 'Guardar fechas'}
      </button>
    </div>
  );
}
