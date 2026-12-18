'use client';

import { useEffect } from 'react';
import type { MasterFinals, MasterFinalsMatch } from '@/types';
import { formatPlayerName } from '@/lib/formatName';
import { FINALS_CAT_COLORS, allFinalsPlayed, formatFinalDate, matchSides, semifinalWinners } from '@/lib/masterFinals';

/**
 * Anuncio de finalistas del Master, en el inicio. Lo ven todos (es lo mismo
 * que se publica en el grupo del club); la votación de favorito queda solo para
 * socios con sesión.
 */
interface Props {
  data: MasterFinals;
  isLoggedIn: boolean;
  onClose: () => void;
  onVote: () => void;
  onLogin: () => void;
}

function SemiRow({ m }: { m: MasterFinalsMatch }) {
  if (!m.winner_id) {
    return (
      <li className="flex items-center justify-between gap-3 text-sm">
        <span className="text-[#F0F7E8]/75">
          {formatPlayerName(m.player1.name)} <span className="text-[#F0F7E8]/35">vs.</span> {formatPlayerName(m.player2.name)}
        </span>
        <span className="chip chip-muted shrink-0">Por jugar</span>
      </li>
    );
  }
  const winner = m.winner_id === m.player1.id ? m.player1 : m.player2;
  const loser = m.winner_id === m.player1.id ? m.player2 : m.player1;
  return (
    <li className="flex items-center justify-between gap-3 text-sm">
      <span className="text-[#F0F7E8]/75 min-w-0">
        <span className="font-bold text-[#F0F7E8]">{formatPlayerName(winner.name)} 🏆</span>{' '}
        <span className="text-[#F0F7E8]/35">vs.</span> {formatPlayerName(loser.name)}
      </span>
      {m.score && <span className="font-mono text-xs text-ctg-green shrink-0">{m.score}</span>}
    </li>
  );
}

export default function FinalsAnnouncementModal({ data, isLoggedIn, onClose, onVote, onLogin }: Props) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose(); }
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [onClose]);

  const cats = data.categories;
  const anyVotable = cats.some(c => c.final && !c.final.winner_id);
  const champions = allFinalsPlayed(data);

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center px-4 py-8 animate-fade-in">
      <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-lg max-h-full overflow-y-auto scrollbar-hide animate-scale-in rounded-2xl">
        <div className="bg-[#0f2211] border border-ctg-green/20 rounded-2xl shadow-2xl shadow-black/60 overflow-hidden">
          {/* Encabezado */}
          <div className="relative px-6 pt-7 pb-5 text-center bg-gradient-to-b from-ctg-green/15 to-transparent">
            <button
              onClick={onClose}
              aria-label="Cerrar"
              className="absolute top-3 right-3 w-8 h-8 rounded-full text-[#F0F7E8]/50 hover:text-[#F0F7E8] hover:bg-[#152b18] transition"
            >
              ✕
            </button>
            <div className="text-5xl mb-2" aria-hidden="true">🏆</div>
            <p className="text-ctg-green font-bold text-[11px] uppercase tracking-[0.25em]">
              Master · {data.season?.name ?? 'Temporada en curso'}
            </p>
            <h2 className="font-display text-2xl md:text-3xl font-black text-[#F0F7E8] mt-1.5">
              {champions ? '¡Tenemos campeones!' : '¡Tenemos finalistas!'}
            </h2>
          </div>

          <div className="px-6 pb-6 space-y-5">
            {/* Semifinales */}
            <section>
              <h3 className="text-[10px] uppercase tracking-[0.25em] text-[#F0F7E8]/45 font-bold mb-2.5">
                🎾 Resultados semifinales
              </h3>
              <div className="space-y-3">
                {cats.map(c => (
                  <div key={c.category} className="bg-[#152b18] border border-[#1e4020] rounded-xl p-3.5">
                    <div className="text-xs font-bold mb-2" style={{ color: FINALS_CAT_COLORS[c.category] }}>
                      Categoría {c.category}
                    </div>
                    <ul className="space-y-1.5">
                      {c.semifinals.map(m => <SemiRow key={m.id} m={m} />)}
                    </ul>
                  </div>
                ))}
              </div>
            </section>

            {/* Finales */}
            <section>
              <h3 className="text-[10px] uppercase tracking-[0.25em] text-[#F0F7E8]/45 font-bold mb-2.5">
                🏆 Finales
              </h3>
              <div className="space-y-2">
                {cats.map(c => {
                  const color = FINALS_CAT_COLORS[c.category];
                  const date = formatFinalDate(c.final_date);
                  const known = semifinalWinners(c);
                  return (
                    <div key={c.category} className="flex items-center gap-3 rounded-xl border p-3.5"
                         style={{ borderColor: `${color}40`, background: `${color}0d` }}>
                      <span className="font-display font-black text-lg w-7 text-center shrink-0" style={{ color }}>{c.category}</span>
                      <div className="min-w-0 flex-1">
                        {c.final && matchSides(c.final) ? (
                          <div className="flex items-center justify-between gap-3">
                            <div className="text-sm text-[#F0F7E8]/75 min-w-0">
                              <span className="font-bold text-[#F0F7E8]">{formatPlayerName(matchSides(c.final)!.winner.name)} 🏆</span>{' '}
                              <span className="text-[#F0F7E8]/40">vs.</span> {formatPlayerName(matchSides(c.final)!.loser.name)}
                            </div>
                            {c.final.score && <span className="font-mono text-xs text-ctg-green shrink-0">{c.final.score}</span>}
                          </div>
                        ) : c.final ? (
                          <div className="text-sm font-bold text-[#F0F7E8]">
                            {formatPlayerName(c.final.player1.name)} <span className="text-[#F0F7E8]/40 font-normal">vs.</span> {formatPlayerName(c.final.player2.name)}
                          </div>
                        ) : (
                          <div className="text-sm font-bold text-[#F0F7E8]/70">
                            {known.length === 1
                              ? <>{formatPlayerName(known[0].name)} <span className="text-[#F0F7E8]/40 font-normal">vs.</span> <span className="italic font-semibold text-[#F0F7E8]/50">Por definir</span></>
                              : <span className="italic">Partido por definir</span>}
                          </div>
                        )}
                        {c.final?.winner_id
                          ? <div className="text-[11px] mt-0.5 font-semibold" style={{ color }}>Campeón categoría {c.category}</div>
                          : date && <div className="text-[11px] text-[#F0F7E8]/45 mt-0.5">{date}</div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <p className="text-center text-[#F0F7E8]/80 font-semibold">{champions ? '¡Felicitaciones a los campeones y finalistas! 🎾👏' : '¡Felicitaciones a los finalistas! 🎾👏'}</p>

            <div className="flex flex-col-reverse sm:flex-row gap-2.5">
              <button onClick={onClose} className="btn-ghost flex-1 py-3">Cerrar</button>
              {anyVotable && (
                isLoggedIn ? (
                  <button onClick={onVote} className="btn-primary flex-1 py-3">¿Quién es tu favorito? Vota</button>
                ) : (
                  <button onClick={onLogin} className="btn-primary flex-1 py-3">Inicia sesión para votar</button>
                )
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
