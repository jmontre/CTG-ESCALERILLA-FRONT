import type { MasterFinals, MasterFinalsCategory } from '@/types';

/** Color de cada categoría del Master (mismos de la escalerilla). */
export const FINALS_CAT_COLORS: Record<string, string> = {
  A: '#FCD34D', B: '#D1D5DB', C: '#FBA76F', D: '#8BC234',
};

/** Quiénes ya ganaron su semi en una categoría (sirve cuando la final no existe aún). */
export function semifinalWinners(cat: MasterFinalsCategory) {
  return cat.semifinals
    .filter(s => s.winner_id)
    .map(s => (s.winner_id === s.player1.id ? s.player1 : s.player2));
}

/**
 * ¿Hay algo que anunciar? Desde que hay semifinales hasta que cierra la
 * temporada: primero los finalistas y, con las finales jugadas, los campeones.
 */
export function hasFinalsToAnnounce(data: MasterFinals): boolean {
  return data.categories.length > 0;
}

/** Ganador y perdedor de un partido ya jugado (null si no tiene resultado). */
export function matchSides(m: { winner_id: string | null; player1: { id: string; name: string }; player2: { id: string; name: string } }) {
  if (!m.winner_id) return null;
  return m.winner_id === m.player1.id
    ? { winner: m.player1, loser: m.player2 }
    : { winner: m.player2, loser: m.player1 };
}

/** ¿Están jugadas todas las finales? Entonces el anuncio es de campeones. */
export function allFinalsPlayed(data: MasterFinals): boolean {
  return data.categories.length > 0 && data.categories.every(c => !!c.final?.winner_id);
}

/**
 * Clave del anuncio ya visto. Incluye las finales definidas y sus ganadores:
 * cuando se define una final nueva (ej. la de C tras su semi) o se juega una,
 * el anuncio vuelve a aparecer una vez.
 */
export function finalsSeenKey(data: MasterFinals): string {
  const ids = data.categories
    .map(c => `${c.category}:${c.final?.id ?? 'tbd'}:${c.final?.winner_id ?? ''}`)
    .join('|');
  return `${data.season?.slug ?? ''}#${ids}`;
}

export const FINALS_SEEN_STORAGE = 'ctg_finals_seen';

/** Fecha de la final (guardada a medianoche UTC). */
export function formatFinalDate(iso: string | null): string | null {
  if (!iso) return null;
  const s = new Date(iso).toLocaleDateString('es-CL', {
    weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
  });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Recorte sin fondo de cada finalista (de sus fotos de semifinal), para el
 * cartel VS del inicio. La clave es el nombre como está en el sistema; se
 * compara sin tildes y por el comienzo, así "Marco Román" calza con
 * "Marco Román Pérez". Quien no tiene recorte sale con su foto de perfil
 * o sus iniciales.
 */
export interface FinalistCutout {
  src: string;
  /** Dónde está la cara en la imagen (0-1), para centrar el botón chico. */
  faceX: number;
  faceY: number;
}

const FINALIST_CUTOUTS: Record<string, FinalistCutout> = {
  'Carlos Becerra': { src: '/images/master/finalistas/carlos-becerra.webp', faceX: 0.45, faceY: 0.02 },
  'Robert Quezada': { src: '/images/master/finalistas/robert-quezada.webp', faceX: 0.30, faceY: 0.17 },
  'Marco Román': { src: '/images/master/finalistas/marco-roman.webp', faceX: 0.55, faceY: 0.02 },
  'Ismael Soto': { src: '/images/master/finalistas/ismael-soto.webp', faceX: 0.58, faceY: 0.02 },
  'Gerardo Perez': { src: '/images/master/finalistas/gerardo-perez.webp', faceX: 0.52, faceY: 0.02 },
  'Gonzalo Carbacho': { src: '/images/master/finalistas/gonzalo-carbacho.webp', faceX: 0.5, faceY: 0.02 },
  // Por si en el sistema quedó escrito con v.
  'Gonzalo Carvacho': { src: '/images/master/finalistas/gonzalo-carbacho.webp', faceX: 0.5, faceY: 0.02 },
};

function normalize(s: string) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export function finalistCutout(name: string): FinalistCutout | null {
  const n = normalize(name);
  const hit = Object.keys(FINALIST_CUTOUTS).find(k => n.startsWith(normalize(k)));
  return hit ? FINALIST_CUTOUTS[hit] : null;
}
