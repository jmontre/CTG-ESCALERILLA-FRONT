'use client';

import { useState } from 'react';
import { Challenge } from '@/types';
import { getStatusBadge } from '@/lib/challengeStatus';

interface ChallengeManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
  challenge: Challenge | null;
  onResolve: (challengeId: string, winnerId: string, score: string) => void | Promise<void>;
  onCancel: (challengeId: string) => void;
  /** Borra el resultado ingresado: el desafío vuelve a "por jugar". */
  onDeleteResult: (challengeId: string) => void | Promise<void>;
  /** Borra solo lo que ingresó un jugador (el del otro queda). */
  onDeletePlayerReport: (challengeId: string, playerId: string) => void | Promise<void>;
  onExtend: (challengeId: string, hours: number, type: 'accept' | 'play') => void;
}

export default function ChallengeManagementModal({
  isOpen,
  onClose,
  challenge,
  onResolve,
  onCancel,
  onDeleteResult,
  onDeletePlayerReport,
  onExtend,
}: ChallengeManagementModalProps) {
  const [winnerId, setWinnerId] = useState('');
  const [score, setScore] = useState('');
  const [formError, setFormError] = useState('');
  // Resolver tarda varios segundos (corrimiento, logros). Sin esto el botón
  // quedaba activo, el admin volvía a apretarlo y el resultado se procesaba
  // dos veces. El backend ya lo rechaza, pero no hay que llegar a eso.
  const [resolving, setResolving] = useState(false);

  if (!isOpen || !challenge) return null;

  const handleResolve = async () => {
    if (resolving) return;
    if (!winnerId || !score) {
      setFormError('Debes seleccionar un ganador e ingresar el marcador.');
      return;
    }
    setFormError('');
    setResolving(true);
    try {
      await onResolve(challenge.id, winnerId, score);
    } finally {
      setResolving(false);
    }
  };

  const handleDeleteResult = async () => {
    if (resolving) return;
    const message = challenge.status === 'completed'
      ? '¿Borrar el resultado de este partido?\n\nSe deshacen los cambios de posición, las estadísticas (W-L) y la inmunidad/vulnerabilidad que dejó. El desafío vuelve a "por jugar" para que los jugadores ingresen el resultado de nuevo.'
      : '¿Borrar los resultados ingresados?\n\nEl desafío vuelve a "por jugar" para que los jugadores lo ingresen de nuevo.';
    if (!confirm(message)) return;
    setResolving(true);
    try {
      await onDeleteResult(challenge.id);
    } finally {
      setResolving(false);
    }
  };

  const handleDeletePlayerReport = async (playerId: string, name?: string) => {
    if (resolving) return;
    if (!confirm(`¿Borrar el resultado que ingresó ${name ?? 'este jugador'}?\n\nEl del otro jugador se mantiene. ${name ?? 'El jugador'} podrá ingresarlo de nuevo.`)) return;
    setResolving(true);
    try {
      await onDeletePlayerReport(challenge.id, playerId);
    } finally {
      setResolving(false);
    }
  };

  const handleCancel = () => {
    const isCompleted = challenge.status === 'completed';
    const message = isCompleted
      ? '⚠️ Este desafío ya está completado.\n\nSe revertirán las estadísticas (W-L) pero NO los cambios de ranking.\n\n¿Continuar?'
      : '¿Estás seguro de cancelar este desafío?\n\nEsto no afectará estadísticas ni ranking.';
    if (!confirm(message)) return;
    onCancel(challenge.id);
  };

  const handleExtendAccept = (hours: number) => {
    if (!confirm(`¿Extender el plazo para aceptar ${hours} horas?`)) return;
    onExtend(challenge.id, hours, 'accept');
  };

  const handleExtendPlay = (hours: number) => {
    if (!confirm(`¿Extender el plazo para jugar ${hours} horas?`)) return;
    onExtend(challenge.id, hours, 'play');
  };

  const isDisputed = challenge.status === 'disputed';
  const isCompleted = challenge.status === 'completed';
  const isPending   = challenge.status === 'pending';
  const isAccepted  = challenge.status === 'accepted';
  // Hay algo que borrar: resultado final, disputa, o uno de los dos ya lo ingresó.
  const hasResult = isCompleted || isDisputed ||
    (isAccepted && (!!challenge.challenger_result || !!challenge.challenged_result));

  const getTimeLeft = (deadline: string) => {
    const diff = new Date(deadline).getTime() - Date.now();
    if (diff <= 0) return 'Expirado';
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const days  = Math.floor(hours / 24);
    return days > 0 ? `${days}d ${hours % 24}h restantes` : `${hours}h restantes`;
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center px-4 py-8 animate-fade-in">
      <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" />
      <div className="relative w-full max-w-2xl animate-scale-in">
        <div className="bg-[#0f2211] border border-ctg-green/15 rounded-2xl shadow-2xl shadow-black/60 overflow-hidden max-h-[85vh] overflow-y-auto">
          <div className="bg-[#152b18] border-b border-[#1e4020] px-6 py-4 flex items-center justify-between sticky top-0 z-10">
            <h3 className="font-display text-xl font-bold text-[#F0F7E8]">
              {isDisputed ? '⚠️ Resolver Disputa' : isCompleted ? '✏️ Editar Resultado' : 'Gestionar Desafío'}
            </h3>
            <button onClick={onClose} className="text-[#F0F7E8]/30 hover:text-[#F0F7E8] text-2xl leading-none transition">×</button>
          </div>

          <div className="p-6 space-y-4">
            {/* Info */}
            <div className="bg-[#152b18] border border-[#1e4020] rounded-xl p-4">
              <div className="flex items-center justify-center gap-4 mb-4">
                <div className="text-center">
                  <p className="text-lg font-bold text-[#F0F7E8]">{challenge.challenger?.name}</p>
                  <p className="text-sm text-[#F0F7E8]/50">Pos #{challenge.challenger?.position}</p>
                </div>
                <span className="text-3xl">⚔️</span>
                <div className="text-center">
                  <p className="text-lg font-bold text-[#F0F7E8]">{challenge.challenged?.name}</p>
                  <p className="text-sm text-[#F0F7E8]/50">Pos #{challenge.challenged?.position}</p>
                </div>
              </div>

              <div className="space-y-2 text-sm">
                <div className="flex justify-between items-center">
                  <span className="text-[#F0F7E8]/50">Estado:</span>
                  {getStatusBadge(challenge.status)}
                </div>
                <div className="flex justify-between">
                  <span className="text-[#F0F7E8]/50">Creado:</span>
                  <span className="text-[#F0F7E8]">{new Date(challenge.created_at).toLocaleDateString()}</span>
                </div>

                {isPending && (
                  <div className="border-t border-[#1e4020] pt-2 mt-2">
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-[#F0F7E8]/50">Plazo para aceptar:</span>
                      <span className="font-medium text-amber-400">{getTimeLeft(challenge.accept_deadline)}</span>
                    </div>
                    <div className="flex gap-2">
                      {[12, 24, 48].map(h => (
                        <button key={h} onClick={() => handleExtendAccept(h)}
                          className="flex-1 px-3 py-1 text-xs bg-blue-900/30 border border-blue-500/20 text-blue-300 rounded hover:bg-blue-900/50 transition">+{h}h</button>
                      ))}
                    </div>
                  </div>
                )}

                {(isPending || isAccepted) && (
                  <div className="border-t border-[#1e4020] pt-2 mt-2">
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-[#F0F7E8]/50">Plazo para jugar:</span>
                      <span className="font-medium text-ctg-green">{getTimeLeft(challenge.play_deadline)}</span>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => handleExtendPlay(24)}
                        className="flex-1 px-3 py-1 text-xs bg-ctg-green/10 border border-ctg-green/25 text-ctg-green rounded hover:bg-ctg-green/20 transition">+1 día</button>
                      <button onClick={() => handleExtendPlay(72)}
                        className="flex-1 px-3 py-1 text-xs bg-ctg-green/10 border border-ctg-green/25 text-ctg-green rounded hover:bg-ctg-green/20 transition">+3 días</button>
                      <button onClick={() => handleExtendPlay(168)}
                        className="flex-1 px-3 py-1 text-xs bg-ctg-green/10 border border-ctg-green/25 text-ctg-green rounded hover:bg-ctg-green/20 transition">+1 semana</button>
                    </div>
                  </div>
                )}

                {challenge.final_score && (
                  <div className="flex justify-between border-t border-[#1e4020] pt-2">
                    <span className="text-[#F0F7E8]/50">Resultado actual:</span>
                    <span className="font-medium text-[#F0F7E8]">{challenge.final_score}</span>
                  </div>
                )}
                {challenge.winner_id && (
                  <div className="flex justify-between">
                    <span className="text-[#F0F7E8]/50">Ganador actual:</span>
                    <span className="font-medium text-[#F0F7E8]">
                      {challenge.winner_id === challenge.challenger_id ? challenge.challenger?.name : challenge.challenged?.name}
                    </span>
                  </div>
                )}
              </div>

              {(isDisputed || isAccepted) && (challenge.challenger_result || challenge.challenged_result) && (
                <div className="mt-4 space-y-3">
                  {challenge.challenger_result && (
                    <div className="bg-blue-900/20 border border-blue-500/20 rounded-lg p-3">
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <p className="text-sm font-semibold text-blue-300">Resultado de {challenge.challenger?.name}:</p>
                        <button type="button" disabled={resolving}
                          onClick={() => handleDeletePlayerReport(challenge.challenger_id, challenge.challenger?.name)}
                          className="shrink-0 text-xs text-red-300 border border-red-500/30 rounded-lg px-2.5 py-1 hover:bg-red-900/20 transition disabled:opacity-40">
                          Borrar
                        </button>
                      </div>
                      <p className="text-sm text-blue-300/80">
                        Marcador: {challenge.challenger_result.score}<br />
                        Ganador: {challenge.challenger_result.winnerId === challenge.challenger_id ? challenge.challenger?.name : challenge.challenged?.name}
                      </p>
                    </div>
                  )}
                  {challenge.challenged_result && (
                    <div className="bg-ctg-green/10 border border-ctg-green/25 rounded-lg p-3">
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <p className="text-sm font-semibold text-ctg-green">Resultado de {challenge.challenged?.name}:</p>
                        <button type="button" disabled={resolving}
                          onClick={() => handleDeletePlayerReport(challenge.challenged_id, challenge.challenged?.name)}
                          className="shrink-0 text-xs text-red-300 border border-red-500/30 rounded-lg px-2.5 py-1 hover:bg-red-900/20 transition disabled:opacity-40">
                          Borrar
                        </button>
                      </div>
                      <p className="text-sm text-ctg-green/80">
                        Marcador: {challenge.challenged_result.score}<br />
                        Ganador: {challenge.challenged_result.winnerId === challenge.challenger_id ? challenge.challenger?.name : challenge.challenged?.name}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Formulario */}
            <div className="space-y-4">
              <div>
                <label className="label block mb-1.5">{isCompleted ? 'Nuevo Ganador' : 'Ganador'} *</label>
                <select
                  value={winnerId}
                  onChange={(e) => { setWinnerId(e.target.value); setFormError(''); }}
                  className="field select"
                >
                  <option value="">Seleccionar ganador...</option>
                  <option value={challenge.challenger_id}>{challenge.challenger?.name} (Pos #{challenge.challenger?.position})</option>
                  <option value={challenge.challenged_id}>{challenge.challenged?.name} (Pos #{challenge.challenged?.position})</option>
                </select>
              </div>

              <div>
                <label className="label block mb-1.5">{isCompleted ? 'Nuevo Marcador' : 'Marcador'} *</label>
                <input
                  type="text"
                  value={score}
                  onChange={(e) => { setScore(e.target.value); setFormError(''); }}
                  className="field"
                  placeholder="6-4, 7-5"
                />
                <p className="text-xs text-[#F0F7E8]/40 mt-1">Formato: 6-4, 7-5 (o con super tiebreak: 6-3, 4-6, 10-8)</p>
              </div>

              {formError && (
                <div className="bg-red-900/30 border border-red-500/30 text-red-400 rounded-xl p-3 text-sm">
                  {formError}
                </div>
              )}

              {isCompleted && (
                <div className="bg-amber-900/20 border border-amber-500/20 rounded-xl p-3">
                  <p className="text-sm text-amber-300/80">
                    ⚠️ <strong className="text-amber-300">Nota:</strong> Si cambias el ganador, se deshace el resultado anterior (posiciones, W-L, inmunidad) y se aplica el nuevo. Con el mismo ganador solo se corrige el marcador.
                  </p>
                </div>
              )}
            </div>

            {/* Botones */}
            <div className="grid grid-cols-2 gap-3 pt-2 sm:flex sm:flex-wrap">
              <button onClick={onClose} disabled={resolving} className="btn-ghost flex-1 disabled:opacity-40">
                Cerrar
              </button>
              {hasResult && (
                <button onClick={handleDeleteResult} disabled={resolving} className="btn-danger disabled:opacity-40">
                  {isCompleted ? 'Borrar resultado' : 'Borrar ambos'}
                </button>
              )}
              <button onClick={handleCancel} disabled={resolving} className="btn-danger disabled:opacity-40">
                {isCompleted ? 'Anular Partido' : 'Cancelar Desafío'}
              </button>
              <button onClick={handleResolve} disabled={resolving} className="btn-primary flex-1 disabled:opacity-60 disabled:cursor-wait">
                {resolving ? 'Guardando…' : isCompleted ? 'Actualizar Resultado' : 'Resolver'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
