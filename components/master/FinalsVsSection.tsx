'use client';

import { useCallback, useEffect, useState } from 'react';
import type { MasterFinals, MasterFinalsCategory, MasterFinalVotes, MasterFinalsMatch } from '@/types';
import { api } from '@/lib/api';
import { formatPlayerName } from '@/lib/formatName';
import { FINALS_CAT_COLORS, finalistCutout, formatFinalDate, semifinalWinners } from '@/lib/masterFinals';

/**
 * Finales del Master en el inicio: una fila de botones chicos (Final A, B, C)
 * y, al tocar uno, una ventana con el cartel VS de esa final: los dos
 * finalistas recortados (con contorno) y enfrentados, con un VS grande al medio.
 * El cartel lo ve todo el mundo (los finalistas ya son públicos). La votación
 * y los porcentajes son solo de socios: sin sesión no se piden votos al
 * backend (que también exige sesión) y se ofrece iniciar sesión.
 */
interface Props {
  data: MasterFinals;
  isLoggedIn: boolean;
  onLogin: () => void;
  onError: (msg: string) => void;
}

type FinalPlayer = MasterFinalsMatch['player1'];

const GREEN = '#8BC234';

function pct(n: number, total: number) {
  return total ? Math.round((n / total) * 100) : 0;
}

function initials(name: string) {
  return formatPlayerName(name).split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
}

/** Nombre partido en dos líneas, estilo cartel: nombre arriba chico, apellido grande. */
function splitName(name: string) {
  const [first, ...rest] = formatPlayerName(name).split(' ');
  return { first, last: rest.join(' ') || first };
}

/** Un lado del cartel: el recorte, o la foto de perfil / iniciales si no hay recorte. */
function Fighter({ p, side, glow, dim }: { p: FinalPlayer | null; side: 'left' | 'right'; glow: string; dim: boolean }) {
  const cut = p ? finalistCutout(p.name) : null;
  const pos = side === 'left' ? 'left-0 sm:left-[4%] justify-start' : 'right-0 sm:right-[4%] justify-end';
  const fade = 'linear-gradient(to top, transparent 0%, #000 22%)';

  return (
    <div className={`absolute bottom-0 h-full w-1/2 flex items-end ${pos} transition ${dim ? 'opacity-45 grayscale' : ''}`}>
      {/* Halo de luz detrás del jugador */}
      <div className="absolute inset-x-[10%] bottom-[12%] top-[18%] rounded-full blur-3xl pointer-events-none"
           style={{ background: `radial-gradient(closest-side, ${glow}55, transparent)` }} />
      {cut ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={cut.src}
          alt={formatPlayerName(p!.name)}
          className="relative h-[94%] w-auto max-w-full object-contain object-bottom select-none"
          style={{ WebkitMaskImage: fade, maskImage: fade }}
          draggable={false}
        />
      ) : (
        <div className="relative w-full flex justify-center pb-[22%]">
          {p?.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.avatar_url} alt={formatPlayerName(p.name)}
                 className="w-28 h-28 sm:w-40 sm:h-40 rounded-full object-cover border-4"
                 style={{ borderColor: glow, boxShadow: `0 0 40px ${glow}66` }} />
          ) : (
            <div className="w-28 h-28 sm:w-40 sm:h-40 rounded-full border-4 flex items-center justify-center font-display font-black text-4xl sm:text-6xl"
                 style={{ borderColor: `${glow}88`, color: glow, background: 'rgba(0,0,0,.45)', boxShadow: `0 0 40px ${glow}44` }}>
              {p ? initials(p.name) : '?'}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Poster({ cat, seasonName, final, votes, isLoggedIn, sending, onVote, onLogin, onClose }: {
  cat: MasterFinalsCategory;
  seasonName: string | null;
  final: MasterFinalsMatch | null;
  votes?: MasterFinalVotes;
  isLoggedIn: boolean;
  sending: boolean;
  onVote: (playerId: string) => void;
  onLogin: () => void;
  onClose: () => void;
}) {
  const color = FINALS_CAT_COLORS[cat.category] ?? GREEN;
  const date = formatFinalDate(cat.final_date);
  const known = semifinalWinners(cat);
  const left: FinalPlayer | null = final ? final.player1 : known[0] ?? null;
  const right: FinalPlayer | null = final ? final.player2 : known[1] ?? null;
  const played = !!final?.winner_id;
  const closed = !final || played || final.status !== 'pending';
  const total = votes?.total ?? 0;
  const showPct = isLoggedIn && !!final && total > 0;
  const share = (id: string) => pct(votes?.counts[id] ?? 0, total);
  const leftShare = left && total ? share(left.id) : 50;

  return (
    <article className="relative overflow-hidden rounded-3xl border border-white/15 no-grain shadow-2xl shadow-black/70"
             style={{ background: 'linear-gradient(180deg,#081407 0%,#030803 100%)' }}>
      {/* Fondo: luz de cada esquina, rayas y la letra de la categoría */}
      <div className="absolute inset-0 pointer-events-none" style={{
        background: `radial-gradient(55% 70% at 15% 75%, ${color}40, transparent 70%), radial-gradient(55% 70% at 85% 75%, ${GREEN}40, transparent 70%)`,
      }} />
      <div className="absolute inset-0 pointer-events-none opacity-40" style={{
        background: 'repeating-linear-gradient(115deg, transparent 0 26px, rgba(255,255,255,.035) 26px 28px)',
      }} />
      <div className="absolute inset-x-0 top-6 flex justify-center pointer-events-none select-none font-display font-black leading-[0.8]"
           style={{ fontSize: 'clamp(14rem,34vw,24rem)', color: 'transparent', WebkitTextStroke: `2px ${color}26` }}>
        {cat.category}
      </div>

      <button onClick={onClose} aria-label="Cerrar"
              className="absolute top-3 right-3 z-30 w-8 h-8 rounded-full bg-black/50 text-white/70 hover:text-white border border-white/15 transition">
        ✕
      </button>

      {/* Título */}
      <header className="relative z-20 text-center pt-5 px-10">
        <div className="text-[10px] sm:text-xs tracking-[0.2em] sm:tracking-[0.4em] uppercase text-white/55 font-bold">
          Master CTG{seasonName ? ` · ${seasonName}` : ''}
        </div>
        <h3 className="font-display font-black italic uppercase leading-none mt-1.5 text-4xl sm:text-5xl"
            style={{ color, textShadow: `0 0 28px ${color}77` }}>
          {played ? `Campeón ${cat.category}` : `Final ${cat.category}`}
        </h3>
        {date && <div className="text-xs text-white/60 mt-1.5">{date}</div>}
      </header>

      {/* Cara a cara */}
      <div className="relative h-[280px] sm:h-[340px] -mt-4">
        <Fighter p={left} side="left" glow={color} dim={played && final!.winner_id !== left?.id} />
        <Fighter p={right} side="right" glow={GREEN} dim={played && final!.winner_id !== right?.id} />
        <div className="absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 z-20 font-display font-black italic text-white select-none text-7xl sm:text-8xl"
             style={{ textShadow: `0 0 34px ${color}, 0 0 70px ${GREEN}88, 0 5px 0 #000` }}>
          VS
        </div>
      </div>

      {/* Nombres */}
      <div className="relative z-20 grid grid-cols-2 gap-3 -mt-14 sm:-mt-16 px-4 sm:px-8 pb-4">
        {[left, right].map((p, i) => {
          const accent = i ? GREEN : color;
          const won = played && final!.winner_id === p?.id;
          const n = p ? splitName(p.name) : null;
          return (
            <div key={i} className={'min-w-0 ' + (i ? 'text-right' : '')}>
              {won && <span className="chip chip-success mb-1 inline-flex">🏆 Campeón</span>}
              <div className="text-[11px] sm:text-sm uppercase tracking-[0.25em] text-white/70 font-bold truncate">{n ? n.first : 'Por'}</div>
              <div className="font-display font-black uppercase leading-[0.9] text-2xl sm:text-4xl text-white truncate"
                   style={{ textShadow: '0 3px 14px rgba(0,0,0,.9)' }}>
                {n ? n.last : 'definir'}
              </div>
              {showPct && p && (
                <div className="font-mono font-black text-2xl sm:text-3xl leading-none mt-1" style={{ color: accent }}>{share(p.id)}%</div>
              )}
            </div>
          );
        })}
      </div>

      {/* Votación */}
      <div className="relative z-20 px-4 sm:px-8 pb-5">
        {!final ? (
          <p className="text-center text-sm text-white/55 italic">
            {known.length === 1 ? `${formatPlayerName(known[0].name)} espera rival` : 'Partido por definir'}
          </p>
        ) : !isLoggedIn ? (
          !closed && (
            <button onClick={onLogin}
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-4 py-2.5 text-sm font-semibold text-white hover:border-ctg-green/60 transition backdrop-blur-sm">
              Inicia sesión para votar por tu favorito
            </button>
          )
        ) : (
          <>
            <div className="h-2 rounded-full overflow-hidden flex bg-black/50">
              <span className="h-full transition-all" style={{ width: `${leftShare}%`, background: color, opacity: total ? 1 : 0.25 }} />
              <span className="h-full flex-1" style={{ background: GREEN, opacity: total ? 1 : 0.25 }} />
            </div>
            <div className="text-[11px] text-white/50 text-center mt-1">
              {total ? `${total} voto${total !== 1 ? 's' : ''} de socios` : 'Todavía no hay votos'}
            </div>
            <div className="grid grid-cols-2 gap-2 mt-3">
              {[left!, right!].map(p => {
                const mine = votes?.my_vote === p.id;
                return (
                  <button
                    key={p.id}
                    disabled={closed || sending || mine}
                    onClick={() => onVote(p.id)}
                    className={'rounded-xl border px-3 py-2.5 text-sm font-bold transition backdrop-blur-sm disabled:cursor-default ' +
                      (mine
                        ? 'border-ctg-green/80 bg-ctg-green/20 text-ctg-lime'
                        : closed
                          ? 'border-white/10 bg-black/30 text-white/40'
                          : 'border-white/15 bg-black/40 text-white hover:border-ctg-green/60')}
                  >
                    {mine ? '✓ Tu favorito' : closed ? formatPlayerName(p.name) : `Voto por ${splitName(p.name).first}`}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
    </article>
  );
}

/** Cabeza del finalista para el botón chico: el recorte, su foto de perfil o las iniciales. */
function Mini({ p, color }: { p: FinalPlayer | null; color: string }) {
  const cut = p ? finalistCutout(p.name) : null;
  const src = cut?.src ?? p?.avatar_url ?? null;
  return (
    <span className="relative w-9 h-9 rounded-full overflow-hidden border-2 bg-black/40 flex items-center justify-center shrink-0"
          style={{ borderColor: color }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt=""
             className={cut ? 'absolute top-0 left-1/2 w-[190%] max-w-none' : 'w-full h-full object-cover'}
             style={cut ? { transform: `translate(-${cut.faceX * 100}%, -${cut.faceY * 100}%)` } : undefined} />
      ) : (
        <span className="text-[11px] font-black" style={{ color }}>{p ? initials(p.name) : '?'}</span>
      )}
    </span>
  );
}

function shortName(p: FinalPlayer | null) {
  return p ? splitName(p.name).last : '?';
}

export default function FinalsVsSection({ data, isLoggedIn, onLogin, onError }: Props) {
  const [votes, setVotes] = useState<MasterFinalVotes[]>([]);
  const [sending, setSending] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!isLoggedIn) { setVotes([]); return; }
    api.getMasterFinalVotes().then(setVotes).catch(() => {});
  }, [isLoggedIn]);
  useEffect(() => { load(); }, [load]);

  const close = useCallback(() => setOpen(null), []);
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') close(); }
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open, close]);

  async function vote(matchId: string, playerId: string) {
    setSending(matchId);
    try {
      const res = await api.voteMasterFinal(matchId, playerId);
      setVotes(prev => [...prev.filter(v => v.match_id !== matchId), res]);
    } catch (e: any) {
      onError(e.message || 'No se pudo registrar el voto');
      load();
    } finally {
      setSending(null);
    }
  }

  if (data.categories.length === 0) return null;
  const allPlayed = data.categories.every(c => !!c.final?.winner_id);
  const anyOpen = data.categories.some(c => c.final && !c.final.winner_id && c.final.status === 'pending');
  const current = data.categories.find(c => c.category === open) ?? null;

  return (
    <section id="votacion-final" className="mt-8 max-w-xl scroll-mt-24">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="text-[10px] uppercase tracking-[0.3em] text-ctg-green font-bold">
          Master · {allPlayed ? 'Campeones' : 'Finales'}
        </div>
        {isLoggedIn && anyOpen && <span className="text-[11px] text-[#F0F7E8]/50">Toca una final para votar</span>}
        {!isLoggedIn && <span className="text-[11px] text-[#F0F7E8]/50">Toca una final para ver el cara a cara</span>}
      </div>

      <div className="grid grid-cols-3 gap-2">
        {data.categories.map(c => {
          const color = FINALS_CAT_COLORS[c.category] ?? GREEN;
          const known = semifinalWinners(c);
          const l = c.final ? c.final.player1 : known[0] ?? null;
          const r = c.final ? c.final.player2 : known[1] ?? null;
          const winner = c.final?.winner_id ? (c.final.winner_id === c.final.player1.id ? c.final.player1 : c.final.player2) : null;
          const mine = c.final ? votes.find(v => v.match_id === c.final!.id)?.my_vote : null;
          return (
            <button
              key={c.category}
              onClick={() => setOpen(c.category)}
              className="group relative rounded-xl border bg-[#0f2211]/90 backdrop-blur-md px-2.5 py-2.5 text-left transition hover:-translate-y-0.5"
              style={{ borderColor: `${color}55`, boxShadow: `0 0 0 0 ${color}` }}
            >
              <div className="font-display font-black italic uppercase text-sm sm:text-base leading-none" style={{ color }}>
                Final {c.category}
              </div>
              <div className="flex items-center mt-2">
                <Mini p={l} color={color} />
                <span className="text-[9px] font-black text-[#F0F7E8]/60 mx-1">VS</span>
                <Mini p={r} color={GREEN} />
              </div>
              <div className="text-[11px] text-[#F0F7E8]/70 mt-1.5 truncate">
                {winner
                  ? `🏆 ${shortName(winner)}`
                  : c.final ? `${shortName(l)} vs ${shortName(r)}` : 'Por definir'}
              </div>
              {mine && <div className="text-[10px] text-ctg-green mt-0.5">✓ Ya votaste</div>}
            </button>
          );
        })}
      </div>

      {current && (
        <div className="fixed inset-0 z-[85] flex items-center justify-center px-3 py-6 animate-fade-in">
          <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={close} />
          <div className="relative w-full max-w-md max-h-full overflow-y-auto scrollbar-hide animate-scale-in rounded-3xl">
            <Poster
              cat={current}
              seasonName={data.season?.name ?? null}
              final={current.final}
              votes={current.final ? votes.find(v => v.match_id === current.final!.id) : undefined}
              isLoggedIn={isLoggedIn}
              sending={!!current.final && sending === current.final.id}
              onVote={pid => vote(current.final!.id, pid)}
              onLogin={() => { close(); onLogin(); }}
              onClose={close}
            />
          </div>
        </div>
      )}
    </section>
  );
}
