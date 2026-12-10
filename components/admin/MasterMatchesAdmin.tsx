'use client';
import { useMemo, useState } from 'react';
import { MasterGroup, MasterMatch, MasterSeason, Player } from '@/types';
import { isInLadder } from '@/lib/ladder';
import { api } from '@/lib/api';

const ROUND_LABEL: Record<MasterMatch['round'], string> = {
  playoff: 'Playoff',
  group: 'Round Robin',
  semifinal: 'Semifinal',
  final: 'Final',
};

function formatDate(iso: string) {
  const d = new Date(iso);
  return (
    d.toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' }) +
    ' · ' +
    d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false })
  );
}

/**
 * Partidos de un cuadro Master para el admin: cargar o resolver resultados
 * (disputas, W.O.) y reemplazar a quien no pueda jugar el playoff.
 */
export default function MasterMatchesAdmin({
  season,
  allSeasons,
  players,
  onChanged,
  notify,
}: {
  season: MasterSeason;
  /** Todos los cuadros de la temporada, para no ofrecer de reemplazo a quien ya juega. */
  allSeasons: MasterSeason[];
  players: Player[];
  onChanged: () => Promise<void> | void;
  notify: { success: (m: string) => void; error: (m: string) => void };
}) {
  const [resultFor, setResultFor] = useState<MasterMatch | null>(null);
  const [replaceFor, setReplaceFor] = useState<MasterMatch | null>(null);
  const [groupReplaceFor, setGroupReplaceFor] = useState<MasterGroup | null>(null);

  const sections = useMemo(() => {
    const outside = season.matches ?? [];
    const byRound = (r: MasterMatch['round']) => outside.filter((m) => m.round === r);
    return [
      { title: 'Playoff', matches: byRound('playoff'), group: null as MasterGroup | null },
      ...season.groups.map((g) => ({
        title: g.name,
        matches: g.matches.filter((m) => m.round === 'group'),
        group: g as MasterGroup | null,
      })),
      { title: 'Semifinales', matches: byRound('semifinal'), group: null },
      { title: 'Final', matches: byRound('final'), group: null },
    ].filter((s) => s.matches.length > 0);
  }, [season]);

  const busyIds = useMemo(() => {
    const ids = new Set<string>();
    for (const s of allSeasons) {
      (s.seed_player_ids ?? []).forEach((id) => ids.add(id));
      for (const m of [...(s.matches ?? []), ...s.groups.flatMap((g) => g.matches)]) {
        ids.add(m.player1_id);
        ids.add(m.player2_id);
      }
    }
    return ids;
  }, [allSeasons]);

  // Para el round robin puede entrar quien quedó fuera en el playoff: solo se
  // descarta a quien está en un grupo o tiene un partido por jugar.
  const playingIds = useMemo(() => {
    const ids = new Set<string>();
    for (const s of allSeasons) {
      for (const g of s.groups) g.players.forEach((gp) => ids.add(gp.player_id));
      for (const m of [...(s.matches ?? []), ...s.groups.flatMap((g) => g.matches)]) {
        if (m.status === 'completed') continue;
        ids.add(m.player1_id);
        ids.add(m.player2_id);
      }
    }
    return ids;
  }, [allSeasons]);

  // Borrar un resultado mal ingresado: el partido vuelve a pendiente. Si ya se
  // había armado la fase siguiente y nadie la jugó, el backend la deshace.
  const clearResult = async (m: MasterMatch) => {
    const next =
      m.round === 'playoff'
        ? '\n\nSi los grupos del round robin ya estaban armados (y nadie jugó todavía), se deshacen hasta que se cargue de nuevo.'
        : m.round === 'group'
          ? '\n\nSe descuenta de la tabla del grupo. Si las semifinales ya estaban armadas (y nadie las jugó), se deshacen.'
          : m.round === 'semifinal'
            ? '\n\nSi la final ya estaba armada (y no se jugó), se deshace.'
            : '';
    if (!confirm(`¿Borrar el resultado de ${m.player1.name} vs ${m.player2.name}?\n\nEl partido vuelve a quedar pendiente para que se ingrese de nuevo.${next}`)) return;
    try {
      const res = await api.clearMasterResult(m.id);
      notify.success(`✅ ${res.message}`);
      await onChanged();
    } catch (e) {
      notify.error(e instanceof Error ? e.message : 'No se pudo borrar el resultado.');
    }
  };

  // Borrar solo lo que ingresó un jugador (se equivocó): el del otro queda.
  const clearReport = async (m: MasterMatch, playerId: string) => {
    const name = playerId === m.player1_id ? m.player1.name : m.player2.name;
    if (!confirm(`¿Borrar el resultado que ingresó ${name}?\n\nEl del otro jugador se mantiene y ${name} podrá ingresarlo de nuevo.`)) return;
    try {
      const res = await api.clearMasterResult(m.id, playerId);
      notify.success(`✅ ${res.message}`);
      await onChanged();
    } catch (e) {
      notify.error(e instanceof Error ? e.message : 'No se pudo borrar el resultado.');
    }
  };

  if (sections.length === 0) {
    return <p className="text-sm text-[#F0F7E8]/40">Este cuadro todavía no tiene partidos.</p>;
  }

  return (
    <div className="space-y-4">
      {sections.map((section) => (
        <div key={section.title}>
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-[#F0F7E8]/40 uppercase tracking-wider">{section.title}</p>
            {section.group && season.status === 'active' && (
              <button
                type="button"
                onClick={() => setGroupReplaceFor(section.group)}
                className="text-xs text-amber-300 border border-amber-500/30 rounded-lg px-2 py-1 hover:bg-amber-900/20 transition"
              >
                Reemplazar jugador
              </button>
            )}
          </div>
          <div className="space-y-2">
            {section.matches.map((m) => (
              <MatchRow
                key={m.id}
                match={m}
                onResult={() => setResultFor(m)}
                onReplace={() => setReplaceFor(m)}
                onClear={() => clearResult(m)}
                onClearReport={(playerId) => clearReport(m, playerId)}
              />
            ))}
          </div>
        </div>
      ))}

      {resultFor && (
        <ResultModal
          match={resultFor}
          onClose={() => setResultFor(null)}
          onSubmit={async (winnerId, score) => {
            if (resultFor.status === 'completed') {
              const res = await api.editMasterResult(resultFor.id, winnerId, score);
              setResultFor(null);
              notify.success(`✅ ${res.message}`);
            } else {
              await api.adminMasterResult(resultFor.id, winnerId, score);
              setResultFor(null);
              notify.success('✅ Resultado registrado.');
            }
            await onChanged();
          }}
        />
      )}

      {replaceFor && (
        <ReplaceModal
          match={replaceFor}
          candidates={players
            .filter((p) => isInLadder(p.position) && !busyIds.has(p.id))
            .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))}
          onClose={() => setReplaceFor(null)}
          onSubmit={async (oldId, newId, newName) => {
            await api.replaceMasterPlayer(replaceFor.id, oldId, newId);
            setReplaceFor(null);
            notify.success(`✅ ${newName} entra al playoff.`);
            await onChanged();
          }}
        />
      )}

      {groupReplaceFor && (
        <GroupReplaceModal
          group={groupReplaceFor}
          candidates={players
            .filter((p) => isInLadder(p.position) && !playingIds.has(p.id))
            .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))}
          onClose={() => setGroupReplaceFor(null)}
          onSubmit={async (oldId, newId) => {
            const res = await api.replaceMasterGroupPlayer(groupReplaceFor.id, oldId, newId);
            setGroupReplaceFor(null);
            notify.success(`✅ ${res.message}`);
            await onChanged();
          }}
        />
      )}
    </div>
  );
}

function MatchRow({
  match,
  onResult,
  onReplace,
  onClear,
  onClearReport,
}: {
  match: MasterMatch;
  onResult: () => void;
  onReplace: () => void;
  onClear: () => void;
  onClearReport: (playerId: string) => void;
}) {
  const completed = match.status === 'completed';
  const disputed = match.status === 'disputed';
  const hasReport = !!(match.player1_result || match.player2_result);
  const canReplace = match.round === 'playoff' && match.status === 'pending' && !hasReport;

  const name = (id: string | undefined) =>
    id === match.player1_id ? match.player1.name : id === match.player2_id ? match.player2.name : '?';

  return (
    <div
      className={
        'rounded-lg border p-3 text-sm ' +
        (completed
          ? 'bg-ctg-green/5 border-ctg-green/20'
          : disputed
            ? 'bg-red-900/10 border-red-500/30'
            : 'bg-[#152b18] border-[#1e4020]')
      }
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-[#F0F7E8]">
          <span className={match.winner_id === match.player1_id ? 'font-bold text-ctg-green' : ''}>
            {match.player1.name}
          </span>
          <span className="text-[#F0F7E8]/30 mx-2">vs</span>
          <span className={match.winner_id === match.player2_id ? 'font-bold text-ctg-green' : ''}>
            {match.player2.name}
          </span>
        </p>
        <span className="text-xs text-[#F0F7E8]/50">
          {completed
            ? `✅ ${match.score}`
            : disputed
              ? '⚠️ En disputa'
              : match.scheduled_date
                ? `📅 ${formatDate(match.scheduled_date)}`
                : 'Por jugar'}
        </span>
      </div>

      {!completed && hasReport && (
        <div className="mt-2 text-xs text-[#F0F7E8]/50 space-y-1.5">
          {match.player1_result && (
            <div className="flex items-start justify-between gap-2">
              <p>
                {match.player1.name} reportó: gana {name(match.player1_result.winnerId)} · {match.player1_result.score}
              </p>
              <button
                type="button"
                onClick={() => onClearReport(match.player1_id)}
                className="shrink-0 text-red-300 border border-red-500/30 rounded-md px-2 py-0.5 hover:bg-red-900/20 transition"
              >
                Borrar
              </button>
            </div>
          )}
          {match.player2_result && (
            <div className="flex items-start justify-between gap-2">
              <p>
                {match.player2.name} reportó: gana {name(match.player2_result.winnerId)} · {match.player2_result.score}
              </p>
              <button
                type="button"
                onClick={() => onClearReport(match.player2_id)}
                className="shrink-0 text-red-300 border border-red-500/30 rounded-md px-2 py-0.5 hover:bg-red-900/20 transition"
              >
                Borrar
              </button>
            </div>
          )}
        </div>
      )}

      {!completed && (
        <div className="flex flex-wrap gap-2 mt-2">
          <button
            type="button"
            onClick={onResult}
            className={
              'flex-1 text-xs rounded-lg py-1.5 font-bold transition ' +
              (disputed
                ? 'bg-red-500/80 text-white hover:bg-red-500'
                : 'bg-ctg-green text-[#0a1608] hover:bg-ctg-lime')
            }
          >
            {disputed ? 'Resolver disputa' : 'Ingresar resultado'}
          </button>
          {canReplace && (
            <button
              type="button"
              onClick={onReplace}
              className="flex-1 text-xs text-amber-300 border border-amber-500/30 rounded-lg py-1.5 hover:bg-amber-900/20 transition"
            >
              Reemplazar jugador
            </button>
          )}
          {hasReport && (
            <button
              type="button"
              onClick={onClear}
              className="text-xs text-red-300 border border-red-500/30 rounded-lg px-3 py-1.5 hover:bg-red-900/20 transition"
            >
              {match.player1_result && match.player2_result ? 'Borrar ambos' : 'Borrar resultado'}
            </button>
          )}
        </div>
      )}

      {completed && (
        <div className="flex gap-2 mt-2">
          <button
            type="button"
            onClick={onResult}
            className="flex-1 text-xs text-[#F0F7E8]/70 border border-[#1e4020] rounded-lg py-1.5 hover:border-ctg-green/40 hover:text-[#F0F7E8] transition"
          >
            Editar resultado
          </button>
          <button
            type="button"
            onClick={onClear}
            className="flex-1 text-xs text-red-300 border border-red-500/30 rounded-lg py-1.5 hover:bg-red-900/20 transition"
          >
            Borrar resultado
          </button>
        </div>
      )}
    </div>
  );
}

function ModalShell({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center px-4 py-8 animate-fade-in">
      <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md bg-[#0f2211] border border-ctg-green/15 rounded-2xl shadow-2xl overflow-hidden max-h-[85vh] overflow-y-auto animate-scale-in">
        <div className="bg-[#152b18] border-b border-[#1e4020] px-6 py-4 flex items-center justify-between sticky top-0 z-10">
          <div>
            <h3 className="font-display text-xl font-bold text-[#F0F7E8]">{title}</h3>
            <p className="text-sm text-[#F0F7E8]/45 mt-0.5">{subtitle}</p>
          </div>
          <button onClick={onClose} className="text-[#F0F7E8]/30 hover:text-[#F0F7E8] text-2xl leading-none transition">
            ×
          </button>
        </div>
        <div className="p-6 space-y-4">{children}</div>
      </div>
    </div>
  );
}

function ResultModal({
  match,
  onClose,
  onSubmit,
}: {
  match: MasterMatch;
  onClose: () => void;
  onSubmit: (winnerId: string, score: string) => Promise<void>;
}) {
  // Si ya está completado (corrección) se precarga el resultado actual; si no,
  // lo que reportaron (los dos el mismo ganador, o uno solo).
  const isEdit = match.status === 'completed';
  const reported = isEdit
    ? { winnerId: match.winner_id ?? '', score: match.score ?? '' }
    : (match.player1_result ?? match.player2_result ?? null);
  const [winnerId, setWinnerId] = useState(reported?.winnerId ?? '');
  const [score, setScore] = useState(reported?.score ?? '');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const submit = async () => {
    if (saving) return;
    if (!winnerId || !score.trim()) {
      setFormError('Elige al ganador e ingresa el marcador.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await onSubmit(winnerId, score.trim());
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'No se pudo registrar el resultado.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title={isEdit ? '✏️ Editar resultado' : match.status === 'disputed' ? '⚠️ Resolver disputa' : 'Ingresar resultado'}
      subtitle={`${ROUND_LABEL[match.round]} · ${match.player1.name} vs ${match.player2.name}`}
      onClose={onClose}
    >
      <div>
        <p className="label mb-2">Ganador</p>
        <div className="grid grid-cols-2 gap-2">
          {[match.player1, match.player2].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setWinnerId(p.id)}
              className={
                'p-3 rounded-xl border-2 text-sm font-semibold transition ' +
                (winnerId === p.id
                  ? 'border-ctg-green bg-ctg-green/10 text-ctg-green'
                  : 'border-[#1e4020] bg-[#152b18] text-[#F0F7E8]/60 hover:border-ctg-green/40')
              }
            >
              {p.name}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className="label block mb-2" htmlFor="master-score">
          Marcador, con los games de {match.player1.name} primero
        </label>
        <input
          id="master-score"
          className="field w-full"
          placeholder="6-3, 6-4"
          value={score}
          onChange={(e) => setScore(e.target.value)}
        />
        <button
          type="button"
          onClick={() => setScore('W.O.')}
          className="mt-2 text-xs text-[#F0F7E8]/50 hover:text-[#F0F7E8] underline"
        >
          Marcar como W.O.
        </button>
      </div>
      {isEdit && (
        <p className="text-xs text-amber-300/80 bg-amber-900/20 border border-amber-500/20 rounded-xl p-3">
          Se recalcula la tabla del grupo. Si cambias el ganador y la fase siguiente ya estaba armada, se vuelve a armar
          (solo si nadie la jugó todavía).
        </p>
      )}
      {formError && (
        <div className="bg-red-900/30 border border-red-500/30 text-red-400 rounded-xl p-3 text-sm">{formError}</div>
      )}
      <div className="flex gap-3">
        <button type="button" onClick={onClose} className="btn-ghost flex-1">
          Cancelar
        </button>
        <button type="button" onClick={submit} disabled={saving} className="btn-primary flex-1 disabled:opacity-50">
          {saving ? 'Guardando...' : isEdit ? 'Guardar corrección' : 'Confirmar resultado'}
        </button>
      </div>
    </ModalShell>
  );
}

function ReplaceModal({
  match,
  candidates,
  onClose,
  onSubmit,
}: {
  match: MasterMatch;
  candidates: Player[];
  onClose: () => void;
  onSubmit: (oldId: string, newId: string, newName: string) => Promise<void>;
}) {
  const [outId, setOutId] = useState('');
  const [inId, setInId] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const incoming = candidates.find((c) => c.id === inId);

  const submit = async () => {
    if (saving) return;
    if (!outId || !incoming) {
      setFormError('Elige quién sale y quién entra.');
      return;
    }
    const outName = outId === match.player1_id ? match.player1.name : match.player2.name;
    if (!confirm(`¿${incoming.name} reemplaza a ${outName} en el playoff?`)) return;
    setSaving(true);
    setFormError('');
    try {
      await onSubmit(outId, incoming.id, incoming.name);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'No se pudo hacer el reemplazo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title="Reemplazar jugador"
      subtitle={`Playoff · ${match.player1.name} vs ${match.player2.name}`}
      onClose={onClose}
    >
      <div>
        <p className="label mb-2">¿Quién no puede jugar?</p>
        <div className="grid grid-cols-2 gap-2">
          {[match.player1, match.player2].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setOutId(p.id)}
              className={
                'p-3 rounded-xl border-2 text-sm font-semibold transition ' +
                (outId === p.id
                  ? 'border-amber-400 bg-amber-900/20 text-amber-300'
                  : 'border-[#1e4020] bg-[#152b18] text-[#F0F7E8]/60 hover:border-amber-500/40')
              }
            >
              {p.name}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className="label block mb-2" htmlFor="master-replacement">
          Reemplazante
        </label>
        <select
          id="master-replacement"
          className="field w-full"
          value={inId}
          onChange={(e) => setInId(e.target.value)}
        >
          <option value="">Elegir jugador…</option>
          {candidates.map((c) => (
            <option key={c.id} value={c.id}>
              #{c.position} · {c.name}
            </option>
          ))}
        </select>
        <p className="text-xs text-[#F0F7E8]/40 mt-2">
          Hereda el lugar de quien sale. Si la cancha la había reservado quien sale, la reserva se cancela y hay que
          volver a agendar.
        </p>
      </div>
      {formError && (
        <div className="bg-red-900/30 border border-red-500/30 text-red-400 rounded-xl p-3 text-sm">{formError}</div>
      )}
      <div className="flex gap-3">
        <button type="button" onClick={onClose} className="btn-ghost flex-1">
          Cancelar
        </button>
        <button type="button" onClick={submit} disabled={saving} className="btn-primary flex-1 disabled:opacity-50">
          {saving ? 'Guardando...' : 'Reemplazar'}
        </button>
      </div>
    </ModalShell>
  );
}

function GroupReplaceModal({
  group,
  candidates,
  onClose,
  onSubmit,
}: {
  group: MasterGroup;
  candidates: Player[];
  onClose: () => void;
  onSubmit: (oldId: string, newId: string) => Promise<void>;
}) {
  const [outId, setOutId] = useState('');
  const [inId, setInId] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const matchesOf = (id: string) =>
    group.matches.filter((m) => m.round === 'group' && (m.player1_id === id || m.player2_id === id));
  const outgoing = group.players.find((gp) => gp.player_id === outId);
  const incoming = candidates.find((c) => c.id === inId);
  const played = outId ? matchesOf(outId).filter((m) => m.status === 'completed').length : 0;
  const pending = outId ? matchesOf(outId).length - played : 0;

  const submit = async () => {
    if (saving) return;
    if (!outgoing || !incoming) {
      setFormError('Elige quién sale y quién entra.');
      return;
    }
    if (
      !confirm(
        `¿${incoming.name} reemplaza a ${outgoing.player.name} en el ${group.name}?\n\n` +
          `Los ${played} partido(s) ya jugados quedan a nombre de ${outgoing.player.name}. ` +
          `${incoming.name} juega los ${pending} que faltan y hereda su récord en la tabla.`,
      )
    )
      return;
    setSaving(true);
    setFormError('');
    try {
      await onSubmit(outgoing.player_id, incoming.id);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'No se pudo hacer el reemplazo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title="Reemplazar jugador" subtitle={`Round robin · ${group.name}`} onClose={onClose}>
      <div>
        <p className="label mb-2">¿Quién no sigue?</p>
        <div className="grid grid-cols-2 gap-2">
          {group.players.map((gp) => {
            const left = matchesOf(gp.player_id).filter((m) => m.status !== 'completed').length;
            return (
              <button
                key={gp.id}
                type="button"
                disabled={left === 0}
                onClick={() => setOutId(gp.player_id)}
                className={
                  'p-3 rounded-xl border-2 text-sm font-semibold transition disabled:opacity-30 ' +
                  (outId === gp.player_id
                    ? 'border-amber-400 bg-amber-900/20 text-amber-300'
                    : 'border-[#1e4020] bg-[#152b18] text-[#F0F7E8]/60 hover:border-amber-500/40')
                }
              >
                {gp.player.name}
                <span className="block text-xs font-normal text-[#F0F7E8]/40">
                  {left === 0 ? 'Sin partidos pendientes' : `Le quedan ${left}`}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <label className="label block mb-2" htmlFor="master-group-replacement">
          Reemplazante
        </label>
        <select
          id="master-group-replacement"
          className="field w-full"
          value={inId}
          onChange={(e) => setInId(e.target.value)}
        >
          <option value="">Elegir jugador…</option>
          {candidates.map((c) => (
            <option key={c.id} value={c.id}>
              #{c.position} · {c.name}
            </option>
          ))}
        </select>
        <p className="text-xs text-[#F0F7E8]/40 mt-2">
          Los partidos ya jugados quedan como están. El reemplazante juega los que faltan (puede fijar fecha, reservar
          cancha e ingresar resultados) y toma su lugar en la tabla con el récord que traía. Si una cancha la había
          reservado quien sale, esa reserva se cancela y hay que volver a agendar.
        </p>
      </div>
      {formError && (
        <div className="bg-red-900/30 border border-red-500/30 text-red-400 rounded-xl p-3 text-sm">{formError}</div>
      )}
      <div className="flex gap-3">
        <button type="button" onClick={onClose} className="btn-ghost flex-1">
          Cancelar
        </button>
        <button type="button" onClick={submit} disabled={saving} className="btn-primary flex-1 disabled:opacity-50">
          {saving ? 'Guardando...' : 'Reemplazar'}
        </button>
      </div>
    </ModalShell>
  );
}
