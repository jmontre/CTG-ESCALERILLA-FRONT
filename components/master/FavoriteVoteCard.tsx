'use client';

import { useCallback, useEffect, useState } from 'react';
import type { MasterFinals, MasterFinalVotes, MasterFinalsMatch } from '@/types';
import { api } from '@/lib/api';
import { formatPlayerName } from '@/lib/formatName';
import { FINALS_CAT_COLORS, formatFinalDate, semifinalWinners } from '@/lib/masterFinals';

/**
 * Votación de favorito de las finales del Master. Solo se monta con sesión:
 * el backend también exige sesión, así que el público no ve ni votos ni
 * porcentajes. Los porcentajes aparecen después de votar, para no influir.
 */
interface Props {
  data: MasterFinals;
  onError: (msg: string) => void;
}

function pct(n: number, total: number) {
  return total ? Math.round((n / total) * 100) : 0;
}

function FinalVote({ final, votes, onVote, sending }: {
  final: MasterFinalsMatch;
  votes?: MasterFinalVotes;
  onVote: (playerId: string) => void;
  sending: boolean;
}) {
  const closed = !!final.winner_id || final.status !== 'pending';
  const showResults = closed || !!votes?.my_vote;
  const total = votes?.total ?? 0;

  return (
    <div className="grid grid-cols-2 gap-2">
      {[final.player1, final.player2].map(p => {
        const mine = votes?.my_vote === p.id;
        const won = final.winner_id === p.id;
        const n = votes?.counts[p.id] ?? 0;
        const share = pct(n, total);
        return (
          <button
            key={p.id}
            disabled={closed || sending || mine}
            onClick={() => onVote(p.id)}
            className={'relative overflow-hidden rounded-xl border px-3 py-2.5 text-left transition disabled:cursor-default ' +
              (mine
                ? 'border-ctg-green/70 bg-ctg-green/10'
                : closed
                  ? 'border-[#1e4020] bg-[#152b18]'
                  : 'border-[#1e4020] bg-[#152b18] hover:border-ctg-green/50')}
          >
            {showResults && (
              <span className="absolute inset-y-0 left-0 bg-ctg-green/15 transition-all" style={{ width: `${share}%` }} aria-hidden="true" />
            )}
            <span className="relative block text-sm font-bold text-[#F0F7E8] leading-tight">
              {formatPlayerName(p.name)} {won && '🏆'}
            </span>
            <span className="relative block text-[11px] mt-0.5 text-[#F0F7E8]/50">
              {showResults
                ? <><span className="font-mono text-ctg-green font-bold">{share}%</span> · {n} voto{n !== 1 ? 's' : ''}{mine ? ' · tu voto' : ''}</>
                : 'Votar'}
            </span>
          </button>
        );
      })}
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
            : 'Puedes cambiar tu voto hasta que se juegue la final. Los porcentajes aparecen al votar.'}
        </p>
      </div>
    </section>
  );
}
