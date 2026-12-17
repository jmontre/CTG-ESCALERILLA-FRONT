'use client';

import { useCallback, useEffect, useState } from 'react';
import type { MasterFinals, MasterFinalVotes, MasterFinalsMatch } from '@/types';
import { api } from '@/lib/api';
import { formatPlayerName } from '@/lib/formatName';
import { FINALS_CAT_COLORS, FINAL_PHOTOS, finalistsInPhotoOrder, formatFinalDate, semifinalWinners } from '@/lib/masterFinals';

/**
 * Votación de favorito de las finales del Master. Solo se monta con sesión:
 * el backend también exige sesión, así que el público no ve ni votos ni
 * porcentajes. Cada final es un cara a cara con la foto de los dos finalistas
 * (o sus fotos de perfil) y el porcentaje de votos de cada uno.
 */
interface Props {
  data: MasterFinals;
  onError: (msg: string) => void;
}

function pct(n: number, total: number) {
  return total ? Math.round((n / total) * 100) : 0;
}

function initials(name: string) {
  return formatPlayerName(name).split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
}

/** Sin foto de la final: foto de perfil o iniciales, enfrentadas. */
function Avatar({ p }: { p: MasterFinalsMatch['player1'] }) {
  return p.avatar_url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={p.avatar_url} alt="" className="w-20 h-20 md:w-24 md:h-24 rounded-full object-cover border-2 border-ctg-green/40" />
  ) : (
    <div className="w-20 h-20 md:w-24 md:h-24 rounded-full bg-[#152b18] border-2 border-ctg-green/30 flex items-center justify-center font-display text-2xl font-black text-ctg-green">
      {initials(p.name)}
    </div>
  );
}

function FinalVote({ category, final, votes, onVote, sending }: {
  category: string;
  final: MasterFinalsMatch;
  votes?: MasterFinalVotes;
  onVote: (playerId: string) => void;
  sending: boolean;
}) {
  const closed = !!final.winner_id || final.status !== 'pending';
  const total = votes?.total ?? 0;
  const [left, right] = finalistsInPhotoOrder(category, final.player1, final.player2);
  const photo = FINAL_PHOTOS[category];
  const share = (id: string) => pct(votes?.counts[id] ?? 0, total);
  const leftShare = total ? share(left.id) : 50;

  return (
    <div className="rounded-2xl overflow-hidden border border-[#1e4020] bg-[#152b18]">
      {/* Cara a cara */}
      {photo ? (
        <div className="relative aspect-[4/3] sm:aspect-[16/10]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.src} alt={`${formatPlayerName(left.name)} vs. ${formatPlayerName(right.name)}`}
               className="absolute inset-0 w-full h-full object-cover" style={{ objectPosition: 'center 70%' }} />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent no-grain" />
          <div className="absolute bottom-0 inset-x-0 p-3 flex justify-between items-end gap-2 text-white">
            <span className="order-2 self-center font-display font-black text-lg text-white bg-black/55 border border-white/20 rounded-full w-10 h-10 flex items-center justify-center backdrop-blur-sm shrink-0">
              VS
            </span>
            {[left, right].map((p, i) => (
              <div key={p.id} className={'min-w-0 flex-1 ' + (i ? 'text-right order-3' : 'order-1')}>
                <div className="text-sm md:text-base font-bold leading-tight drop-shadow">{formatPlayerName(p.name)} {final.winner_id === p.id && '🏆'}</div>
                {total > 0 && <div className="font-mono text-ctg-lime text-lg font-black leading-none mt-0.5">{share(p.id)}%</div>}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-around gap-2 px-3 pt-5 pb-3">
          {[left, right].map((p, i) => (
            <div key={p.id} className="flex flex-col items-center gap-2 text-center min-w-0 flex-1" style={{ order: i ? 3 : 1 }}>
              <Avatar p={p} />
              <div className="text-sm font-bold text-[#F0F7E8] leading-tight">{formatPlayerName(p.name)} {final.winner_id === p.id && '🏆'}</div>
              {total > 0 && <div className="font-mono text-ctg-green text-lg font-black leading-none">{share(p.id)}%</div>}
            </div>
          ))}
          <span className="font-display font-black text-xl text-[#F0F7E8]/50 order-2">VS</span>
        </div>
      )}

      {/* Barra de votos */}
      <div className="px-3 pt-3">
        <div className="h-2 rounded-full overflow-hidden flex bg-[#0a1608]">
          <span className="h-full bg-ctg-green transition-all" style={{ width: `${leftShare}%`, opacity: total ? 1 : 0.25 }} />
          <span className="h-full flex-1 bg-[#F0F7E8]/35" style={{ opacity: total ? 1 : 0.25 }} />
        </div>
        <div className="text-[11px] text-[#F0F7E8]/45 text-center mt-1">
          {total ? `${total} voto${total !== 1 ? 's' : ''} de socios` : 'Todavía no hay votos'}
        </div>
      </div>

      {/* Botones */}
      <div className="grid grid-cols-2 gap-2 p-3">
        {[left, right].map(p => {
          const mine = votes?.my_vote === p.id;
          return (
            <button
              key={p.id}
              disabled={closed || sending || mine}
              onClick={() => onVote(p.id)}
              className={'rounded-xl border px-3 py-2 text-sm font-semibold transition disabled:cursor-default ' +
                (mine
                  ? 'border-ctg-green/70 bg-ctg-green/15 text-ctg-green'
                  : closed
                    ? 'border-[#1e4020] text-[#F0F7E8]/40'
                    : 'border-[#1e4020] text-[#F0F7E8] hover:border-ctg-green/50')}
            >
              {mine ? '✓ Tu favorito' : closed ? formatPlayerName(p.name) : `Voto por ${formatPlayerName(p.name).split(' ')[0]}`}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function FavoriteVoteCard({ data, onError }: Props) {
  const [votes, setVotes] = useState<MasterFinalVotes[]>([]);
  const [sending, setSending] = useState<string | null>(null);

  const load = useCallback(() => {
    api.getMasterFinalVotes().then(setVotes).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);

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

  const allClosed = data.categories.length > 0 && data.categories.every(c => !!c.final?.winner_id);

  return (
    <section id="votacion-final" className="mt-10 max-w-xl scroll-mt-24">
      <div className="bg-[#0f2211]/90 backdrop-blur-md border border-ctg-green/25 rounded-2xl p-5">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <div className="text-[10px] uppercase tracking-[0.25em] text-ctg-green font-bold">Master · Finales</div>
            <h2 className="font-display text-xl font-bold text-[#F0F7E8] mt-1">
              {allClosed ? 'Así votaron los socios' : '¿Quién es tu favorito?'}
            </h2>
          </div>
          <span className="chip chip-muted shrink-0">Solo socios</span>
        </div>

        <div className="space-y-4">
          {data.categories.map(c => {
            const color = FINALS_CAT_COLORS[c.category];
            const date = formatFinalDate(c.final_date);
            const known = semifinalWinners(c);
            return (
              <div key={c.category}>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs font-bold" style={{ color }}>Categoría {c.category}</span>
                  {date && <span className="text-[11px] text-[#F0F7E8]/40">{date}</span>}
                </div>
                {c.final ? (
                  <FinalVote
                    category={c.category}
                    final={c.final}
                    votes={votes.find(v => v.match_id === c.final!.id)}
                    sending={sending === c.final.id}
                    onVote={pid => vote(c.final!.id, pid)}
                  />
                ) : (
                  <div className="rounded-xl border border-dashed border-[#1e4020] px-3 py-3 text-sm text-[#F0F7E8]/50 italic">
                    {known.length === 1
                      ? `${formatPlayerName(known[0].name)} vs. por definir`
                      : 'Partido por definir'}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <p className="text-[11px] text-[#F0F7E8]/40 mt-4">
          {allClosed
            ? 'La votación cerró con las finales. 🏆 marca al campeón.'
            : 'Puedes cambiar tu voto hasta que se juegue la final.'}
        </p>
      </div>
    </section>
  );
}
