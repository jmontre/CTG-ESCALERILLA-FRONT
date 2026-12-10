'use client';
import { CATEGORIES as LADDER_CATEGORIES, categoryBounds, isAdminPlayer, isInLadder } from '@/lib/ladder';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Header from '@/components/Header';
import Toast from '@/components/Toast';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/useToast';
import { Player, Challenge, MasterSeason } from '@/types';
import { api } from '@/lib/api';
import { getStatusBadge } from '@/lib/challengeStatus';
import AddPlayerModal from '@/components/admin/AddPlayerModal';
import EditPlayerModal from '@/components/admin/EditPlayerModal';
import ChallengeManagementModal from '@/components/admin/ChallengeManagementModal';
import LadderEditor from '@/components/admin/LadderEditor';
import MasterMatchesAdmin from '@/components/admin/MasterMatchesAdmin';
import MasterDatesEditor from '@/components/admin/MasterDatesEditor';
import MasterGeneratePanel from '@/components/admin/MasterGeneratePanel';
import { masterDraw } from '@/lib/master';

const CATEGORIES = [...LADDER_CATEGORIES];
const CATEGORY_NAMES: Record<string, string> = { A: 'Oro', B: 'Plata', C: 'Bronce', D: 'Verde' };
// Rangos vigentes (lib/ladder). Antes estaban fijos en los 4 rangos de 12 del
// esquema viejo y el panel decía "Posiciones 1-12" para la A.
const categoryRange = (cat: (typeof CATEGORIES)[number]) => {
  const { from, to } = categoryBounds(cat);
  return to === null ? `${from}° en adelante` : `${from}-${to}`;
};

export default function AdminPage() {
  const router = useRouter();
  const { player, loading } = useAuth();
  const { toasts, removeToast, success, error } = useToast();

  const [players, setPlayers] = useState<Player[]>([]);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [masterSeasons, setMasterSeasons] = useState<MasterSeason[]>([]);
  const [deactivated, setDeactivated] = useState<Player[]>([]);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'players' | 'escalerilla' | 'challenges' | 'master' | 'temporadas'>('dashboard');
  const [loadingData, setLoadingData] = useState(true);

  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showChallengeModal, setShowChallengeModal] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState<Player | null>(null);
  const [selectedChallenge, setSelectedChallenge] = useState<Challenge | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Temporadas
  const [nextSeason, setNextSeason] = useState<{
    current: { slug: string; name: string };
    next: { slug: string; name: string };
  } | null>(null);
  const [bajas, setBajas] = useState<Set<string>>(new Set());
  const [rollingOver, setRollingOver] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [entryLimit, setEntryLimit] = useState<number | null>(null);
  const [savingLimit, setSavingLimit] = useState(false);

  // Master
  const [generatingCategory, setGeneratingCategory] = useState<string | null>(null);
  const [deletingSeasonId, setDeletingSeasonId] = useState<string | null>(null);
  // El nombre del cuadro ya no se escribe acá: lo deriva el backend de la
  // temporada abierta, que es lo que después lo engancha con el cierre.
  // Jugadores marcados como "no juega" por categoría, antes de generar.
  const [masterExcluded, setMasterExcluded] = useState<Record<string, Set<string>>>({});
  const toggleExcluded = (cat: string, playerId: string) =>
    setMasterExcluded((prev) => {
      const next = new Set(prev[cat] ?? []);
      if (next.has(playerId)) next.delete(playerId);
      else next.add(playerId);
      return { ...prev, [cat]: next };
    });
  const [masterDates, setMasterDates] = useState({
    round_robin_start: '',
    round_robin_end: '',
    final_date: '',
  });

  useEffect(() => {
    if (!loading && (!player || !player.is_admin)) { router.push('/'); return; }
    if (player?.is_admin) fetchData();
  }, [player, loading, router]);

  const fetchData = async () => {
    try {
      const [playersData, challengesData, masterData, seasonData, limit, bajas] = await Promise.all([
        api.getAllPlayersAdmin(),   // endpoint admin: incluye email/phone/has_debt
        api.getChallenges(),
        api.getMaster(),
        api.adminNextSeason(),
        api.adminGetEntryLimit(),
        api.getDeactivatedPlayers(),
      ]);
      setPlayers(playersData || []);
      setDeactivated(bajas || []);
      setChallenges(challengesData);
      setMasterSeasons(masterData || []);
      setNextSeason(seasonData);
      setEntryLimit(limit);
    } catch (err) {
      console.error('Error cargando datos:', err);
    } finally {
      setLoadingData(false);
    }
  };

  const handleDeletePlayer = async (id: string, name: string) => {
    if (!confirm(
      `¿Dar de baja la cuenta de ${name}?\n\n` +
      `Desaparece del panel y de la escalerilla, y no vuelve a poder entrar.\n\n` +
      `Sus reservas futuras se cancelan y esas canchas quedan libres para el resto.\n\n` +
      `No se borra ningún dato: si vuelve, lo restauras con su misma cuenta, su misma ` +
      `contraseña y su récord. Sus partidos siguen en el fixture y en el historial de ` +
      `sus rivales, con su nombre.`
    )) return;
    try {
      const res = await api.deletePlayer(id);
      await fetchData();
      success(res.message);
    } catch (err: any) { error(err.message || 'Error al dar de baja al jugador'); }
  };

  const handleRestorePlayer = async (id: string, name: string) => {
    try {
      const res = await api.adminRestorePlayer(id);
      await fetchData();
      success(res.message || `${name} vuelve a estar activo.`);
    } catch (err: any) { error(err.message || 'Error al restaurar'); }
  };

  const handlePurgePlayer = async (id: string, name: string) => {
    if (!confirm(
      `¿Eliminar definitivamente a ${name}?\n\n` +
      `Esto sí es irreversible: se borra la cuenta y no se puede restaurar.\n\n` +
      `Solo funciona con cuentas que nunca jugaron ni reservaron nada — si tiene ` +
      `partidos, el sistema lo va a rechazar, porque esos partidos también son del rival.`
    )) return;
    try {
      const res = await api.adminPurgePlayer(id);
      await fetchData();
      success(res.message);
    } catch (err: any) { error(err.message || 'Error al eliminar'); }
  };

  const handleReorderLadder = async (playerIds: string[]) => {
    setSavingOrder(true);
    try {
      const res = await api.adminReorderLadder(playerIds);
      await fetchData();
      success(res.message);
    } catch (err: any) {
      error(err.message || 'Error al guardar el orden');
      await fetchData();   // la escalerilla cambió: se recarga el orden real
    } finally {
      setSavingOrder(false);
    }
  };

  // ── Escalerilla: bajas y reincorporaciones ────────────────────────────────

  const handleRetire = async (id: string, name: string) => {
    if (!confirm(
      `¿Sacar a ${name} de la escalerilla?\n\n` +
      `Los de abajo suben un puesto. NO se borra nada suyo: récord, historial, ` +
      `logros y temporadas jugadas quedan guardados, y puede volver cuando quiera.`
    )) return;
    try {
      const res = await api.adminRetirePlayer(id);
      await fetchData();
      success(res.message || `${name} salió de la escalerilla.`);
    } catch (err: any) { error(err.message || 'Error al sacar de la escalerilla'); }
  };

  const handleRejoin = async (id: string, name: string) => {
    const respuesta = prompt(
      `Reincorporar a ${name}.\n\n` +
      `Deja el campo vacío para que juegue su partido de ingreso (elige rival y ` +
      `se gana el puesto), o escribe un número de puesto para ubicarlo directo.`,
      ''
    );
    if (respuesta === null) return;
    const puesto = respuesta.trim() === '' ? undefined : Number(respuesta.trim());
    if (puesto !== undefined && (!Number.isFinite(puesto) || puesto < 1)) {
      error('El puesto debe ser un número mayor o igual a 1.');
      return;
    }
    try {
      const res = await api.adminRejoinPlayer(id, puesto);
      await fetchData();
      success(res.message || `${name} reincorporado.`);
    } catch (err: any) { error(err.message || 'Error al reincorporar'); }
  };

  // ── Cambio de temporada ───────────────────────────────────────────────────

  const toggleBaja = (id: string) => {
    setBajas(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const handleRollover = async () => {
    if (!nextSeason) return;
    const nombres = players
      .filter(p => bajas.has(p.id))
      .map(p => p.name)
      .join(', ');
    if (!confirm(
      `¿Cerrar ${nextSeason.current.name} y abrir ${nextSeason.next.name}?\n\n` +
      `· Cada categoría se reordena según cómo terminó su Master.\n` +
      `· Se congela el histórico del semestre (posiciones, récord y campeones).\n` +
      (nombres ? `· Salen de la escalerilla: ${nombres}.\n` : '· Nadie sale de la escalerilla.\n') +
      `\nEsto no se deshace con un botón.`
    )) return;

    setRollingOver(true);
    try {
      const res = await api.adminRollover({ retire_player_ids: [...bajas] });
      setBajas(new Set());
      await fetchData();
      const reordenadas = res.closed?.reorder?.reordered ?? [];
      success(
        `${res.opened.name} abierta con ${res.opened.players} jugadores. ` +
        (reordenadas.length
          ? `Reordenadas por Master: ${reordenadas.join(', ')}.`
          : 'Ninguna categoría se reordenó (sin Master terminado).')
      );
    } catch (err: any) {
      error(err.message || 'Error al cambiar de temporada');
    } finally {
      setRollingOver(false);
    }
  };

  const handleSaveEntryLimit = async (value: number) => {
    setSavingLimit(true);
    try {
      const res = await api.adminSetEntryLimit(value);
      setEntryLimit(res.top_limit);
      success(res.message);
    } catch (err: any) { error(err.message || 'Error al guardar el tope'); }
    finally { setSavingLimit(false); }
  };

  const handleResetImmunity = async (id: string) => {
    try { await api.resetImmunity(id); await fetchData(); success('Inmunidad reseteada.'); }
    catch (err: any) { error(err.message || 'Error'); }
  };

  const handleResetVulnerability = async (id: string) => {
    try { await api.resetVulnerability(id); await fetchData(); success('Vulnerabilidad reseteada.'); }
    catch (err: any) { error(err.message || 'Error'); }
  };

  // Si la escalerilla se movió desde ese partido, el backend no devuelve las
  // posiciones solo (desordenaría esos otros cambios) y pregunta: se puede
  // seguir dejando las posiciones como están.
  const askKeepPositions = (err: any) =>
    err?.code === 'LADDER_CHANGED' &&
    confirm(`⚠️ ${err.message}\n\n¿Continuar sin mover posiciones?`);

  const handleResolveChallenge = async (challengeId: string, winnerId: string, score: string) => {
    const wasCompleted = selectedChallenge?.status === 'completed';
    const done = async () => {
      await fetchData();
      setShowChallengeModal(false); setSelectedChallenge(null);
      success(wasCompleted ? 'Resultado corregido.' : 'Desafío resuelto correctamente.');
    };
    try {
      await api.resolveChallenge(challengeId, winnerId, score);
      await done();
    } catch (err: any) {
      if (askKeepPositions(err)) {
        try { await api.resolveChallenge(challengeId, winnerId, score, true); await done(); }
        catch (e: any) { error(e.message || 'Error al corregir el resultado'); }
        return;
      }
      error(err.message || 'Error al resolver desafío');
    }
  };

  const handleDeletePlayerReport = async (challengeId: string, playerId: string) => {
    try {
      const res = await api.deleteChallengeResult(challengeId, false, playerId);
      await fetchData();
      setShowChallengeModal(false); setSelectedChallenge(null);
      success(res.message);
    } catch (err: any) { error(err.message || 'Error al borrar el resultado'); }
  };

  const handleDeleteResult = async (challengeId: string) => {
    const done = async (message: string) => {
      await fetchData();
      setShowChallengeModal(false); setSelectedChallenge(null);
      success(message);
    };
    try {
      const res = await api.deleteChallengeResult(challengeId);
      await done(res.message);
    } catch (err: any) {
      if (askKeepPositions(err)) {
        try { const res = await api.deleteChallengeResult(challengeId, true); await done(res.message); }
        catch (e: any) { error(e.message || 'Error al borrar el resultado'); }
        return;
      }
      error(err.message || 'Error al borrar el resultado');
    }
  };

  const handleCancelChallenge = async (challengeId: string, fromModal = false) => {
    const challenge = challenges.find(c => c.id === challengeId);
    const isCompleted = challenge?.status === 'completed';
    const message = isCompleted
      ? '⚠️ Este desafío ya está completado.\n\nSe revertirán las estadísticas (W-L) pero NO los cambios de ranking.\n\n¿Continuar?'
      : '¿Estás seguro de cancelar este desafío?';
    if (!confirm(message)) return;
    setCancellingId(challengeId);
    try {
      await api.cancelChallenge(challengeId);
      await fetchData();
      if (fromModal) { setShowChallengeModal(false); setSelectedChallenge(null); }
      success('Desafío cancelado correctamente.');
    } catch (err: any) { error(err.message || 'Error al cancelar desafío'); }
    finally { setCancellingId(null); }
  };

  const handleForceDelete = async (challengeId: string) => {
    if (!confirm('⚠️ ELIMINAR PERMANENTEMENTE\n\nEsto borrará el desafío de la base de datos sin posibilidad de recuperación.\n\n¿Estás seguro?')) return;
    setDeletingId(challengeId);
    try {
      await api.forceDeleteChallenge(challengeId);
      await fetchData();
      success('Desafío eliminado permanentemente.');
    } catch (err: any) { error(err.message || 'Error al eliminar desafío'); }
    finally { setDeletingId(null); }
  };

  const handleExtendDeadline = async (challengeId: string, hours: number, type: 'accept' | 'play') => {
    try {
      await api.extendDeadline(challengeId, hours, type);
      await fetchData();
      setShowChallengeModal(false); setSelectedChallenge(null);
      success(`Plazo extendido ${hours} horas correctamente.`);
    } catch (err: any) { error(err.message || 'Error al extender plazo'); }
  };

  // ── Master ───────────────────────────────────────────────────────────────────

  const handleGenerateMaster = async (category: (typeof CATEGORIES)[number]) => {
    const excluded = masterExcluded[category] ?? new Set<string>();
    const draw = masterDraw(players, category, excluded);
    if (!draw.enough) { error(`La Categoría ${category} no tiene jugadores suficientes.`); return; }
    if (!masterDates.round_robin_start) { error('Falta la fecha de inicio del round robin.'); return; }
    if (!confirm(
      `¿Generar el Master de la Categoría ${category}?\n\n` +
      `Directos: ${draw.direct.map(p => p.name).join(', ')}\n\n` +
      `Playoff:\n${draw.pairs.map(([a, b], i) => `  ${i + 1}. ${a.name} vs ${b.name}`).join('\n')}\n\n` +
      (excluded.size ? `No juegan: ${draw.pool.filter(p => excluded.has(p.id)).map(p => p.name).join(', ')}\n\n` : '') +
      `Se avisa por WhatsApp a cada jugador y al grupo.`
    )) return;
    setGeneratingCategory(category);
    try {
      await api.generateMaster({ ...masterDates, category, exclude_player_ids: [...excluded] });
      await fetchData();
      success(`✅ Torneo Master Categoría ${category} generado correctamente.`);
    } catch (err: any) {
      error(err.message || 'Error al generar torneo');
    } finally {
      setGeneratingCategory(null);
    }
  };

  const handleDeleteSeason = async (seasonId: string, category: string) => {
    if (!confirm(`¿Eliminar el torneo Master de Categoría ${category}?\n\nSe borrarán todos los grupos y partidos.`)) return;
    setDeletingSeasonId(seasonId);
    try {
      await api.deleteMaster(seasonId);
      await fetchData();
      success(`Torneo Categoría ${category} eliminado.`);
    } catch (err: any) {
      error(err.message || 'Error al eliminar torneo');
    } finally {
      setDeletingSeasonId(null);
    }
  };

  const canCancel = (status: string) => ['pending', 'accepted', 'disputed', 'completed'].includes(status);

  if (loading || loadingData) {
    return (
      <div className="min-h-screen bg-[#0a1608] flex items-center justify-center">
        <div className="w-10 h-10 rounded-full border-2 border-ctg-green/20 border-t-ctg-green animate-spin" />
      </div>
    );
  }

  if (!player?.is_admin) return null;

  const stats = {
    totalPlayers: players.filter(p => (p.position ?? 0) > 0).length,
    activeChallenges: challenges.filter(c => c.status === 'pending' || c.status === 'accepted').length,
    completedMatches: challenges.filter(c => c.status === 'completed').length,
    disputes: challenges.filter(c => c.status === 'disputed').length,
  };

  return (
    <div className="min-h-screen bg-[#0a1608]">
      <Header onLoginClick={() => { }} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-28 pb-24 md:pb-10">
        <div className="mb-8">
          <div className="text-ctg-green text-xs uppercase tracking-[0.28em] font-bold mb-2">Administración</div>
          <h1 className="font-display font-extrabold text-[#F0F7E8] text-4xl md:text-5xl tracking-tight">Panel <span className="text-ctg-green">Escalerilla</span></h1>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 mb-8 bg-[#0f2211] border border-[#1e4020] rounded-2xl p-1.5 overflow-x-auto">
          {(['dashboard', 'players', 'escalerilla', 'challenges', 'master', 'temporadas'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={activeTab === tab
                ? 'px-4 py-2.5 rounded-xl text-sm font-semibold whitespace-nowrap transition bg-ctg-green text-[#0a1608]'
                : 'px-4 py-2.5 rounded-xl text-sm font-semibold whitespace-nowrap transition text-[#F0F7E8]/60 hover:text-[#F0F7E8] hover:bg-ctg-green/8'}
            >
              {tab === 'dashboard' ? 'Dashboard'
                : tab === 'players' ? 'Jugadores'
                  : tab === 'escalerilla' ? 'Escalerilla'
                    : tab === 'challenges' ? 'Desafíos'
                      : tab === 'master' ? 'Master'
                        : 'Temporadas'}
            </button>
          ))}
        </div>

        {/* Dashboard */}
        {activeTab === 'dashboard' && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
            {[
              { label: 'Jugadores',        value: stats.totalPlayers,     color: 'text-[#F0F7E8]' },
              { label: 'Desafíos Activos', value: stats.activeChallenges, color: 'text-amber-400'  },
              { label: 'Partidos Jugados', value: stats.completedMatches, color: 'text-ctg-green'  },
              { label: 'Disputas',         value: stats.disputes,         color: 'text-red-400'    },
            ].map((s) => (
              <div key={s.label} className="bg-[#0f2211] border border-[#1e4020] rounded-2xl p-5">
                <div className="text-[10px] uppercase tracking-wider text-[#F0F7E8]/40 font-semibold">{s.label}</div>
                <div className={`font-display font-black text-3xl mt-1 ${s.color}`}>{s.value}</div>
              </div>
            ))}
          </div>
        )}

        {/* Players */}
        {activeTab === 'players' && (
          <div className="bg-[#0f2211] border border-[#1e4020] rounded-2xl p-6">
            <div className="flex justify-between items-center mb-6">
              <h2 className="font-display font-bold text-[#F0F7E8] text-xl">Gestión de Jugadores</h2>
              <button onClick={() => setShowAddModal(true)} className="btn-primary">
                + Agregar Jugador
              </button>
            </div>
            <div className="overflow-x-auto rounded-2xl border border-[#1e4020]">
              <table className="w-full">
                <thead className="bg-[#152b18] text-[#F0F7E8]/45 text-xs uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold">Pos</th>
                    <th className="px-4 py-3 text-left font-semibold">Nombre</th>
                    <th className="px-4 py-3 text-left font-semibold">Email</th>
                    <th className="px-4 py-3 text-left font-semibold">Teléfono</th>
                    <th className="px-4 py-3 text-left font-semibold">W-L</th>
                    <th className="px-4 py-3 text-left font-semibold">Estado</th>
                    <th className="px-4 py-3 text-right font-semibold">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1e4020]">
                  {players.filter(p => (p.position ?? 0) > 0).sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map((p) => (
                    <tr key={p.id} className="hover:bg-ctg-green/4 transition-colors">
                      <td className="px-4 py-3 text-sm font-mono font-bold text-ctg-green">#{p.position ?? '—'}</td>
                      <td className="px-4 py-3 text-sm font-semibold text-[#F0F7E8]">{p.name}</td>
                      <td className="px-4 py-3 text-sm text-[#F0F7E8]/50">{p.email}</td>
                      <td className="px-4 py-3 text-sm text-[#F0F7E8]/50">{p.phone || '-'}</td>
                      <td className="px-4 py-3 text-sm">
                        <span className="text-ctg-green font-medium">{p.wins}</span>-
                        <span className="text-red-400 font-medium">{p.losses}</span>
                      </td>
                      <td className="px-4 py-3 text-sm">
                        <div className="flex flex-col gap-1">
                          {p.immune_until && new Date(p.immune_until) > new Date() && (
                            <span className="chip chip-info">
                              🛡️ Inmune
                              <button onClick={() => handleResetImmunity(p.id)} className="ml-1 hover:opacity-70">×</button>
                            </span>
                          )}
                          {p.vulnerable_until && new Date(p.vulnerable_until) > new Date() && (
                            <span className="chip chip-warning">
                              ⚠️ Vulnerable
                              <button onClick={() => handleResetVulnerability(p.id)} className="ml-1 hover:opacity-70">×</button>
                            </span>
                          )}
                          {(!p.immune_until || new Date(p.immune_until) <= new Date()) &&
                            (!p.vulnerable_until || new Date(p.vulnerable_until) <= new Date()) && (
                              <span className="chip chip-muted">Normal</span>
                            )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm text-right whitespace-nowrap">
                        <button onClick={() => { setSelectedPlayer(p); setShowEditModal(true); }} className="btn-ghost text-xs px-2.5 py-1.5 mr-2">Editar</button>
                        <button onClick={() => handleRetire(p.id, p.name)} className="btn-ghost text-xs px-2.5 py-1.5 mr-2" title="Sale de la escalerilla conservando todos sus datos">Sacar</button>
                        <button onClick={() => handleDeletePlayer(p.id, p.name)} className="btn-danger text-xs px-2.5 py-1.5" title="Cierra la cuenta; sus partidos quedan en el historial del club, con su nombre">Dar de baja</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Fuera de la escalerilla — no están borrados, solo no juegan */}
            {players.filter(p => !isAdminPlayer(p) && !isInLadder(p.position)).length > 0 && (
              <div className="mt-8">
                <h3 className="font-display font-bold text-[#F0F7E8] text-base mb-1">Fuera de la escalerilla</h3>
                <p className="text-[#F0F7E8]/40 text-sm mb-4">
                  Conservan récord, historial y logros. Al reincorporarlos pueden jugar su
                  partido de ingreso o entrar directo en un puesto.
                </p>
                <div className="overflow-x-auto rounded-2xl border border-[#1e4020]">
                  <table className="w-full">
                    <thead className="bg-[#152b18] text-[#F0F7E8]/45 text-xs uppercase tracking-wider">
                      <tr>
                        <th className="px-4 py-3 text-left font-semibold">Nombre</th>
                        <th className="px-4 py-3 text-left font-semibold">Email</th>
                        <th className="px-4 py-3 text-left font-semibold">W-L</th>
                        <th className="px-4 py-3 text-left font-semibold">Estado</th>
                        <th className="px-4 py-3 text-right font-semibold">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1e4020]">
                      {players.filter(p => !isAdminPlayer(p) && !isInLadder(p.position)).map((p) => (
                        <tr key={p.id} className="hover:bg-ctg-green/4 transition-colors">
                          <td className="px-4 py-3 text-sm font-semibold text-[#F0F7E8]">{p.name}</td>
                          <td className="px-4 py-3 text-sm text-[#F0F7E8]/50">{p.email}</td>
                          <td className="px-4 py-3 text-sm">
                            <span className="text-ctg-green font-medium">{p.wins}</span>-
                            <span className="text-red-400 font-medium">{p.losses}</span>
                          </td>
                          <td className="px-4 py-3 text-sm">
                            {p.entry_match_available
                              ? <span className="chip chip-info">🎾 Partido de ingreso pendiente</span>
                              : <span className="chip chip-muted">Sin escalerilla</span>}
                          </td>
                          <td className="px-4 py-3 text-sm text-right whitespace-nowrap">
                            <button onClick={() => { setSelectedPlayer(p); setShowEditModal(true); }} className="btn-ghost text-xs px-2.5 py-1.5 mr-2">Editar</button>
                            <button onClick={() => handleRejoin(p.id, p.name)} className="btn-primary text-xs px-2.5 py-1.5 mr-2">Reincorporar</button>
                            <button onClick={() => handleDeletePlayer(p.id, p.name)} className="btn-danger text-xs px-2.5 py-1.5" title="Cierra la cuenta; sus partidos quedan en el historial del club, con su nombre">Dar de baja</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Cuentas dadas de baja — no aparecen en ningún otro listado */}
            {deactivated.length > 0 && (
              <div className="mt-8">
                <h3 className="font-display font-bold text-[#F0F7E8] text-base mb-1">Dados de baja</h3>
                <p className="text-[#F0F7E8]/40 text-sm mb-4">
                  No aparecen en la app ni pueden entrar, pero no se borró nada de lo suyo.
                  Al restaurarlos vuelven con su misma cuenta, su contraseña y su récord.
                </p>
                <div className="overflow-x-auto rounded-2xl border border-[#1e4020]">
                  <table className="w-full">
                    <thead className="bg-[#152b18] text-[#F0F7E8]/45 text-xs uppercase tracking-wider">
                      <tr>
                        <th className="px-4 py-3 text-left font-semibold">Nombre</th>
                        <th className="px-4 py-3 text-left font-semibold">Email</th>
                        <th className="px-4 py-3 text-left font-semibold">W-L</th>
                        <th className="px-4 py-3 text-right font-semibold">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1e4020]">
                      {deactivated.map((p) => (
                        <tr key={p.id} className="hover:bg-ctg-green/4 transition-colors opacity-70">
                          <td className="px-4 py-3 text-sm font-semibold text-[#F0F7E8]">{p.name}</td>
                          <td className="px-4 py-3 text-sm text-[#F0F7E8]/50">{p.email}</td>
                          <td className="px-4 py-3 text-sm">
                            <span className="text-ctg-green font-medium">{p.wins}</span>-
                            <span className="text-red-400 font-medium">{p.losses}</span>
                          </td>
                          <td className="px-4 py-3 text-sm text-right whitespace-nowrap">
                            <button onClick={() => handleRestorePlayer(p.id, p.name)} className="btn-primary text-xs px-2.5 py-1.5 mr-2">Restaurar</button>
                            <button onClick={() => handlePurgePlayer(p.id, p.name)} className="btn-danger text-xs px-2.5 py-1.5"
                              title="Irreversible. Solo para cuentas que nunca jugaron nada">
                              Eliminar definitivamente
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Escalerilla — orden por arrastrar y soltar */}
        {activeTab === 'escalerilla' && (
          <LadderEditor players={players} saving={savingOrder} onSave={handleReorderLadder} />
        )}

        {/* Temporadas */}
        {activeTab === 'temporadas' && (
          <div className="space-y-6">
            <div className="bg-[#0f2211] border border-[#1e4020] rounded-2xl p-6">
              <h2 className="font-display font-bold text-[#F0F7E8] text-xl mb-1">Cambio de temporada</h2>
              <p className="text-[#F0F7E8]/45 text-sm mb-6">
                Un solo paso: cierra el semestre reordenando cada categoría por su Master,
                da de baja a los que no siguen y abre la temporada nueva.
              </p>

              {!nextSeason ? (
                <p className="text-[#F0F7E8]/40 text-sm">
                  No hay ninguna temporada abierta. Ábrela desde la API antes de cerrar.
                </p>
              ) : (
                <>
                  <div className="grid sm:grid-cols-2 gap-3 mb-6">
                    <div className="bg-[#152b18] border border-[#1e4020] rounded-xl p-4">
                      <p className="text-[10px] uppercase tracking-widest text-[#F0F7E8]/35 font-semibold mb-1">Se cierra</p>
                      <p className="text-[#F0F7E8] font-semibold">{nextSeason.current.name}</p>
                      <p className="text-[#F0F7E8]/35 text-xs mt-0.5">{nextSeason.current.slug}</p>
                    </div>
                    <div className="bg-[#152b18] border border-ctg-green/30 rounded-xl p-4">
                      <p className="text-[10px] uppercase tracking-widest text-ctg-green/70 font-semibold mb-1">Se abre</p>
                      <p className="text-[#F0F7E8] font-semibold">{nextSeason.next.name}</p>
                      <p className="text-[#F0F7E8]/35 text-xs mt-0.5">{nextSeason.next.slug}</p>
                    </div>
                  </div>

                  <h3 className="font-semibold text-[#F0F7E8] text-sm mb-1">
                    ¿Quién no juega el semestre nuevo?
                  </h3>
                  <p className="text-[#F0F7E8]/40 text-sm mb-3">
                    Marca a los que salen. Se van de la escalerilla conservando todos sus
                    datos, y los de abajo suben para no dejar huecos.
                    {bajas.size > 0 && <span className="text-ctg-green font-semibold"> {bajas.size} marcado{bajas.size === 1 ? '' : 's'}.</span>}
                  </p>
                  <div className="max-h-72 overflow-y-auto border border-[#1e4020] rounded-xl divide-y divide-[#1e4020] mb-6">
                    {players
                      .filter(p => !isAdminPlayer(p) && isInLadder(p.position))
                      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
                      .map(p => (
                        <label key={p.id}
                          className="flex items-center gap-3 px-4 py-2.5 cursor-pointer hover:bg-ctg-green/5 transition-colors">
                          <input type="checkbox" checked={bajas.has(p.id)} onChange={() => toggleBaja(p.id)}
                            className="w-4 h-4 accent-ctg-green" />
                          <span className="font-mono text-xs font-bold text-ctg-green w-9">#{p.position}</span>
                          <span className={`text-sm ${bajas.has(p.id) ? 'text-[#F0F7E8]/40 line-through' : 'text-[#F0F7E8]'}`}>
                            {p.name}
                          </span>
                        </label>
                      ))}
                  </div>

                  <button onClick={handleRollover} disabled={rollingOver} className="btn-primary">
                    {rollingOver ? 'Cambiando de temporada…' : `Cerrar y abrir ${nextSeason.next.slug}`}
                  </button>
                </>
              )}
            </div>

            <div className="bg-[#0f2211] border border-[#1e4020] rounded-2xl p-6">
              <h2 className="font-display font-bold text-[#F0F7E8] text-xl mb-1">Partido de ingreso</h2>
              <p className="text-[#F0F7E8]/45 text-sm mb-5">
                Quien entra o vuelve a la escalerilla elige un rival de este puesto hacia
                abajo. Si gana entra en su puesto; si pierde, entra último.
              </p>
              <div className="flex items-end gap-3 flex-wrap">
                <div>
                  <label className="block text-[10px] uppercase tracking-widest text-[#F0F7E8]/35 font-semibold mb-1.5">
                    Puesto más alto al que puede apuntar
                  </label>
                  <input type="number" min={1} value={entryLimit ?? ''}
                    onChange={(e) => setEntryLimit(Number(e.target.value))}
                    className="w-32 bg-[#152b18] border border-[#1e4020] rounded-xl px-4 py-2.5 text-sm text-[#F0F7E8] focus:outline-none focus:border-ctg-green/50" />
                </div>
                <button onClick={() => entryLimit && handleSaveEntryLimit(entryLimit)}
                  disabled={savingLimit || !entryLimit} className="btn-primary">
                  {savingLimit ? 'Guardando…' : 'Guardar tope'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Challenges */}
        {activeTab === 'challenges' && (
          <div className="bg-[#0f2211] border border-[#1e4020] rounded-2xl p-6">
            <h2 className="font-display font-bold text-[#F0F7E8] text-xl mb-6">Gestión de Desafíos</h2>
            <div className="space-y-3">
              {challenges.length === 0 ? (
                <p className="text-[#F0F7E8]/35 text-center py-8">No hay desafíos registrados</p>
              ) : (
                challenges.map((challenge) => (
                  <div key={challenge.id} className="border border-[#1e4020] rounded-xl p-4 hover:border-ctg-green/30 transition-colors bg-[#152b18]/50">
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <p className="font-semibold text-[#F0F7E8] text-sm">
                            {challenge.challenger?.name} vs {challenge.challenged?.name}
                          </p>
                          {getStatusBadge(challenge.status)}
                        </div>
                        <div className="flex flex-wrap gap-3 text-xs text-[#F0F7E8]/40">
                          <span>{new Date(challenge.created_at).toLocaleDateString('es-CL')}</span>
                          {challenge.final_score && <span className="font-mono">{challenge.final_score}</span>}
                          {challenge.winner_id && (
                            <span>{challenge.winner_id === challenge.challenger_id ? challenge.challenger?.name : challenge.challenged?.name}</span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {canCancel(challenge.status) && (
                          <button
                            onClick={() => handleCancelChallenge(challenge.id)}
                            disabled={cancellingId === challenge.id}
                            className="btn-danger text-xs px-2.5 py-1.5 disabled:opacity-50"
                          >
                            {cancellingId === challenge.id ? '...' : 'Cancelar'}
                          </button>
                        )}
                        <button
                          onClick={() => handleForceDelete(challenge.id)}
                          disabled={deletingId === challenge.id}
                          className="btn-danger text-xs px-2.5 py-1.5 disabled:opacity-50"
                          title="Eliminar permanentemente de la DB"
                        >
                          {deletingId === challenge.id ? '...' : '🗑️'}
                        </button>
                        <button
                          onClick={() => { setSelectedChallenge(challenge); setShowChallengeModal(true); }}
                          className={challenge.status === 'disputed'
                            ? 'btn-danger text-xs px-2.5 py-1.5'
                            : 'btn-primary text-xs px-2.5 py-1.5'}
                        >
                          {challenge.status === 'disputed' ? 'Resolver' : 'Gestionar'}
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Master */}
        {activeTab === 'master' && (
          <div className="space-y-6">
            {/* Config fechas */}
            <div className="bg-[#0f2211] border border-[#1e4020] rounded-2xl p-6">
              <h2 className="font-display font-bold text-[#F0F7E8] text-xl mb-1">Configuración del Master</h2>
              <p className="text-sm text-[#F0F7E8]/40 mb-4">
                Estas fechas se aplicarán al generar cada categoría. El cuadro queda ligado a{' '}
                <strong className="text-[#F0F7E8]/70">{nextSeason?.current.name ?? 'la temporada abierta'}</strong>,
                que es lo que hace que la página muestre el Master del semestre correcto.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="label block mb-1">Inicio Round Robin</label>
                  <input
                    type="date"
                    value={masterDates.round_robin_start}
                    onChange={(e) => setMasterDates(d => ({ ...d, round_robin_start: e.target.value }))}
                    className="field w-full"
                  />
                </div>
                <div>
                  <label className="label block mb-1">Fin Round Robin</label>
                  <input
                    type="date"
                    value={masterDates.round_robin_end}
                    onChange={(e) => setMasterDates(d => ({ ...d, round_robin_end: e.target.value }))}
                    className="field w-full"
                  />
                </div>
                <div>
                  <label className="label block mb-1">Fecha Final</label>
                  <input
                    type="date"
                    value={masterDates.final_date}
                    onChange={(e) => setMasterDates(d => ({ ...d, final_date: e.target.value }))}
                    className="field w-full"
                  />
                </div>
              </div>
            </div>

            {/* Categorías */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {CATEGORIES.map(cat => {
                const season = masterSeasons.find(s => s.category === cat);
                const isGenerating = generatingCategory === cat;
                const isDeleting = deletingSeasonId === season?.id;

                return (
                  <div key={cat} className="bg-[#0f2211] border border-[#1e4020] rounded-2xl p-5">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h3 className={`font-bold text-lg cat-letter-${cat}`}>Categoría {cat} — {CATEGORY_NAMES[cat]}</h3>
                        <p className="text-sm text-[#F0F7E8]/40">Posiciones {categoryRange(cat)}</p>
                      </div>
                      {season ? (
                        <span className="chip chip-success">Activo</span>
                      ) : (
                        <span className="chip chip-muted">Sin generar</span>
                      )}
                    </div>

                    {season ? (
                      <div className="space-y-3">
                        <div className="bg-[#152b18] border border-[#1e4020] rounded-lg p-3 text-sm text-[#F0F7E8]/60 space-y-1">
                          <p>Estado: <strong className="text-[#F0F7E8]">{season.status}</strong></p>
                          <p>Grupos: <strong className="text-[#F0F7E8]">{season.groups.length}</strong></p>
                          <p>Partidos: <strong className="text-[#F0F7E8]">{season.groups.flatMap(g => g.matches).length + (season.matches?.length ?? 0)}</strong></p>
                        </div>
                        <details>
                          <summary className="cursor-pointer text-sm font-semibold text-ctg-green hover:text-ctg-lime select-none">
                            Fechas del cuadro
                          </summary>
                          <div className="mt-3">
                            <MasterDatesEditor
                              key={`${season.id}-${season.round_robin_start}-${season.round_robin_end}-${season.final_date}`}
                              season={season}
                              onChanged={fetchData}
                              notify={{ success, error }}
                            />
                          </div>
                        </details>
                        <details className="group">
                          <summary className="cursor-pointer text-sm font-semibold text-ctg-green hover:text-ctg-lime select-none">
                            Partidos y resultados
                          </summary>
                          <div className="mt-3">
                            <MasterMatchesAdmin
                              season={season}
                              allSeasons={masterSeasons}
                              players={players}
                              onChanged={fetchData}
                              notify={{ success, error }}
                            />
                          </div>
                        </details>
                        <button
                          onClick={() => handleDeleteSeason(season.id, cat)}
                          disabled={isDeleting}
                          className="btn-danger w-full text-sm py-2 disabled:opacity-50"
                        >
                          {isDeleting ? 'Eliminando...' : '🗑️ Eliminar torneo'}
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <MasterGeneratePanel
                          draw={masterDraw(players, cat, masterExcluded[cat] ?? new Set())}
                          excluded={masterExcluded[cat] ?? new Set()}
                          onToggle={(id) => toggleExcluded(cat, id)}
                        />
                        <button
                          onClick={() => handleGenerateMaster(cat)}
                          disabled={isGenerating}
                          className="btn-primary w-full py-3 disabled:opacity-50"
                        >
                          {isGenerating ? 'Generando...' : 'Generar Master'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Modals */}
      <AddPlayerModal isOpen={showAddModal} onClose={() => setShowAddModal(false)} onSuccess={() => { fetchData(); setShowAddModal(false); }} />
      <EditPlayerModal isOpen={showEditModal} onClose={() => { setShowEditModal(false); setSelectedPlayer(null); }} onSuccess={() => { fetchData(); setShowEditModal(false); setSelectedPlayer(null); }} player={selectedPlayer} allPlayers={players} />
      <ChallengeManagementModal
        isOpen={showChallengeModal}
        onClose={() => { setShowChallengeModal(false); setSelectedChallenge(null); }}
        challenge={selectedChallenge}
        onResolve={handleResolveChallenge}
        onCancel={(id) => handleCancelChallenge(id, true)}
        onDeleteResult={handleDeleteResult}
        onDeletePlayerReport={handleDeletePlayerReport}
        onExtend={handleExtendDeadline}
      />

      {toasts.map((toast) => (
        <Toast key={toast.id} message={toast.message} type={toast.type} onClose={() => removeToast(toast.id)} />
      ))}
    </div>
  );
}