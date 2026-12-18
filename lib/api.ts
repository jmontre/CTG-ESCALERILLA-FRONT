import {
  Player, Challenge, AuthResponse, MasterSeason, ApiNotification,
  MyAchievements, UnlockedAchievement, RecentMatch, SeasonSummary, HistoryResponse, HistoryPeriod,
  MasterSeasonOption, EntryMatchInfo, MasterFinals, MasterFinalVotes, ReservationExportRow,
} from '@/types';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

// Safari iOS (ITP) bloquea cookies cross-domain aunque sean SameSite=None; Secure.
// Solución: leer la cookie de routing (vercel.app, no httpOnly) y enviarla como
// Authorization: Bearer. El guard del backend prioriza ese header sobre la cookie.
// Chrome/Android siguen usando la cookie httpOnly via credentials: include.
function getAuthToken(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  return document.cookie.match(/(?:^|;\s*)auth_token=([^;]+)/)?.[1];
}

async function authFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = getAuthToken();
  return fetch(url, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init.headers as Record<string, string>),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
}

const JSON_HEADERS = { 'Content-Type': 'application/json' };

/** Error del backend con su `code` (ej. 'LADDER_CHANGED'), para decidir qué preguntar. */
export class AdminApiError extends Error {
  constructor(message: string, public code?: string) {
    super(message);
  }
}

export const api = {
  // Auth
  login: async (username: string, password: string): Promise<AuthResponse> => {
    const res = await fetch(`${API_URL}/auth/login`, {
      method: 'POST', headers: JSON_HEADERS,
      credentials: 'include', body: JSON.stringify({ username, password }),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al iniciar sesión'); }
    return res.json();
  },

  register: async (data: { username: string; email: string; password: string; name: string; phone?: string }): Promise<AuthResponse> => {
    const res = await fetch(`${API_URL}/auth/register`, {
      method: 'POST', headers: JSON_HEADERS,
      credentials: 'include', body: JSON.stringify(data),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al registrar usuario'); }
    return res.json();
  },

  validateToken: async (): Promise<{ user: any; player: Player }> => {
    const res = await authFetch(`${API_URL}/auth/me`);
    if (!res.ok) throw new Error('Sin sesión activa');
    return res.json();
  },

  logout: async (): Promise<void> => {
    await authFetch(`${API_URL}/auth/logout`, { method: 'POST' });
  },

  forgotPassword: async (username: string): Promise<{ message: string }> => {
    const res = await fetch(`${API_URL}/auth/forgot-password`, {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ username }),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al procesar la solicitud'); }
    return res.json();
  },

  resetPassword: async (token: string, password: string): Promise<{ message: string }> => {
    const res = await fetch(`${API_URL}/auth/reset-password`, {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ token, password }),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al restablecer la contraseña'); }
    return res.json();
  },

  // Players
  getPlayers: async (): Promise<Player[]> => {
    const res = await authFetch(`${API_URL}/players`);
    if (!res.ok) throw new Error('Sin sesión activa');
    return res.json();
  },

  getPlayerByUserId: async (userId: string): Promise<Player> => {
    const res = await authFetch(`${API_URL}/players/user/${userId}`);
    if (!res.ok) throw new Error('Sin sesión activa');
    return res.json();
  },

  getPlayer: async (id: string): Promise<Player> => {
    const res = await authFetch(`${API_URL}/players/${id}`);
    if (!res.ok) throw new Error('Sin sesión activa');
    return res.json();
  },

  // Challenges
  getChallenges: async (): Promise<Challenge[]> => {
    const res = await authFetch(`${API_URL}/challenges`);
    if (!res.ok) throw new Error('Sin sesión activa');
    return res.json();
  },

  createChallenge: async (challengerId: string, challengedId: string): Promise<Challenge> => {
    const res = await authFetch(`${API_URL}/challenges`, {
      method: 'POST', headers: JSON_HEADERS,
      body: JSON.stringify({ challenger_id: challengerId, challenged_id: challengedId }),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al crear desafío'); }
    return res.json();
  },

  acceptChallenge: async (challengeId: string, playerId: string): Promise<Challenge> => {
    const res = await authFetch(`${API_URL}/challenges/${challengeId}/accept`, {
      method: 'POST', headers: JSON_HEADERS,
      body: JSON.stringify({ player_id: playerId }),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al aceptar desafío'); }
    return res.json();
  },

  rejectChallenge: async (challengeId: string, playerId: string): Promise<Challenge> => {
    const res = await authFetch(`${API_URL}/challenges/${challengeId}/reject`, {
      method: 'POST', headers: JSON_HEADERS,
      body: JSON.stringify({ player_id: playerId }),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al rechazar desafío'); }
    return res.json();
  },

  submitResult: async (challengeId: string, playerId: string, winnerId: string, score: string): Promise<Challenge> => {
    const res = await authFetch(`${API_URL}/challenges/${challengeId}/result`, {
      method: 'POST', headers: JSON_HEADERS,
      body: JSON.stringify({ player_id: playerId, winner_id: winnerId, score }),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al enviar resultado'); }
    return res.json();
  },

  scheduleMatch: async (challengeId: string, playerId: string, scheduledDate: string, courtId: string): Promise<{ message: string; challenge: Challenge }> => {
    const res = await authFetch(`${API_URL}/challenges/${challengeId}/schedule`, {
      method: 'POST', headers: JSON_HEADERS,
      body: JSON.stringify({ player_id: playerId, scheduled_date: scheduledDate, court_id: courtId }),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al fijar la fecha del partido'); }
    return res.json();
  },

  // Admin - Players
  createPlayer: async (data: any): Promise<Player> => {
    const res = await authFetch(`${API_URL}/admin/players`, {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(data),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al crear jugador'); }
    return res.json();
  },

  updatePlayer: async (id: string, data: any): Promise<Player> => {
    const res = await authFetch(`${API_URL}/admin/players/${id}`, {
      method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify(data),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al actualizar jugador'); }
    return res.json();
  },

  /**
   * Da de baja la cuenta: soft delete. El socio desaparece de la app y no puede
   * entrar, pero no se borra ni un dato — se restaura con `restorePlayer`.
   */
  deletePlayer: async (id: string): Promise<{ message: string; mode: 'deactivated' }> => {
    const res = await authFetch(`${API_URL}/admin/players/${id}`, { method: 'DELETE' });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al dar de baja al jugador'); }
    return res.json();
  },

  /** Cuentas dadas de baja. Es la única vista donde aparecen. */
  getDeactivatedPlayers: async (): Promise<Player[]> => {
    try {
      const res = await authFetch(`${API_URL}/admin/players/deactivated`);
      if (!res.ok) return [];
      return res.json();
    } catch {
      return [];
    }
  },

  /** Deshace la baja: el socio vuelve con su cuenta y su récord intactos. */
  adminRestorePlayer: async (id: string) => {
    const res = await authFetch(`${API_URL}/admin/players/${id}/restore`, { method: 'POST' });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al restaurar'); }
    return res.json();
  },

  /** Borrado definitivo. Solo cuentas ya dadas de baja y sin ningún partido. */
  adminPurgePlayer: async (id: string) => {
    const res = await authFetch(`${API_URL}/admin/players/${id}/purge`, { method: 'DELETE' });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al eliminar'); }
    return res.json();
  },

  movePlayer: async (id: string, newPosition: number): Promise<Player> => {
    const res = await authFetch(`${API_URL}/admin/players/${id}/move`, {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ newPosition }),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al mover jugador'); }
    return res.json();
  },

  resetImmunity: async (id: string): Promise<Player> => {
    const res = await authFetch(`${API_URL}/admin/players/${id}/reset-immunity`, { method: 'POST' });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error'); }
    return res.json();
  },

  resetVulnerability: async (id: string): Promise<Player> => {
    const res = await authFetch(`${API_URL}/admin/players/${id}/reset-vulnerability`, { method: 'POST' });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error'); }
    return res.json();
  },

  // Admin - Challenges
  /**
   * Resolver un desafío o corregir uno ya completado. Si se cambia el ganador
   * y la escalerilla se movió desde ese partido, el backend responde 409 con
   * `code: 'LADDER_CHANGED'` (ver `AdminApiError`); se reintenta con
   * `keepPositions` para guardar sin mover posiciones.
   */
  resolveChallenge: async (challengeId: string, winnerId: string, score: string, keepPositions = false): Promise<Challenge> => {
    const res = await authFetch(`${API_URL}/admin/challenges/${challengeId}/resolve`, {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ winnerId, score, keepPositions }),
    });
    if (!res.ok) { const e = await res.json().catch(() => ({})); throw new AdminApiError(e.message || 'Error al resolver desafío', e.code); }
    return res.json();
  },

  /**
   * Borra el resultado ingresado de un desafío: vuelve a "por jugar" y se
   * deshacen posiciones y estadísticas. Mismo 409 `LADDER_CHANGED` que arriba.
   */
  deleteChallengeResult: async (challengeId: string, keepPositions = false, playerId?: string): Promise<{ message: string; positions_reverted: boolean }> => {
    // Con playerId borra solo lo que ingresó ese jugador (el del otro queda).
    const params = new URLSearchParams();
    if (keepPositions) params.set('keepPositions', 'true');
    if (playerId) params.set('player', playerId);
    const qs = params.toString() ? `?${params}` : '';
    const res = await authFetch(`${API_URL}/admin/challenges/${challengeId}/result${qs}`, { method: 'DELETE' });
    if (!res.ok) { const e = await res.json().catch(() => ({})); throw new AdminApiError(e.message || 'Error al borrar el resultado', e.code); }
    return res.json();
  },

  cancelChallenge: async (challengeId: string): Promise<void> => {
    const res = await authFetch(`${API_URL}/admin/challenges/${challengeId}`, { method: 'DELETE' });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al cancelar desafío'); }
  },

  forceDeleteChallenge: async (challengeId: string): Promise<void> => {
    const res = await authFetch(`${API_URL}/admin/challenges/${challengeId}/force`, { method: 'DELETE' });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al eliminar desafío'); }
  },

  extendDeadline: async (challengeId: string, hours: number, type: 'accept' | 'play'): Promise<Challenge> => {
    const res = await authFetch(`${API_URL}/admin/challenges/${challengeId}/extend`, {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ hours, type }),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al extender deadline'); }
    const data = await res.json();
    return data.challenge;
  },

  // Profile
  updateProfile: async (data: { name?: string; phone?: string; current_password?: string; new_password?: string }): Promise<{ message: string; player: any }> => {
    const res = await authFetch(`${API_URL}/players/me`, {
      method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify(data),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al actualizar perfil'); }
    return res.json();
  },

  uploadAvatar: async (base64Image: string): Promise<{ message: string; avatar_url: string }> => {
    const res = await authFetch(`${API_URL}/players/me/avatar`, {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ image: base64Image }),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al subir avatar'); }
    return res.json();
  },

  deleteAvatar: async (): Promise<{ message: string }> => {
    const res = await authFetch(`${API_URL}/players/me/avatar`, { method: 'DELETE' });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al eliminar foto'); }
    return res.json();
  },

  // Master
  /**
   * Cuadros de una temporada. Sin `season`, los de la temporada abierta —que
   * puede no tener ninguno todavía, y ahí la página avisa que aún no está
   * disponible en vez de mostrar el del semestre pasado.
   */
  getMaster: async (season?: string): Promise<MasterSeason[]> => {
    const query = season ? `?season=${encodeURIComponent(season)}` : '';
    const res = await authFetch(`${API_URL}/master${query}`);
    if (!res.ok) throw new Error('Sin sesión activa');
    return res.json();
  },

  /**
   * Semis jugadas y finales de la temporada abierta, para el anuncio del
   * inicio. Público (no pide sesión). Ante cualquier falla, vacío: el anuncio
   * simplemente no aparece.
   */
  getMasterFinals: async (): Promise<MasterFinals> => {
    try {
      const res = await fetch(`${API_URL}/master/finals`);
      if (!res.ok) return { season: null, categories: [] };
      return res.json();
    } catch {
      return { season: null, categories: [] };
    }
  },

  /** Votos de favorito de cada final (solo socios con sesión). */
  getMasterFinalVotes: async (): Promise<MasterFinalVotes[]> => {
    const res = await authFetch(`${API_URL}/master/finals/votes`);
    if (!res.ok) throw new Error('No se pudo cargar la votación');
    return res.json();
  },

  /** Vota (o cambia el voto) por el favorito de una final. */
  voteMasterFinal: async (matchId: string, playerId: string): Promise<MasterFinalVotes> => {
    const res = await authFetch(`${API_URL}/master/finals/${matchId}/vote`, {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ player_id: playerId }),
    });
    if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.message || 'No se pudo registrar el voto'); }
    return res.json();
  },

  /** Temporadas elegibles en el filtro del Master, de la más nueva a la más vieja. */
  getMasterSeasons: async (): Promise<MasterSeasonOption[]> => {
    try {
      const res = await authFetch(`${API_URL}/master/seasons`);
      if (!res.ok) return [];
      return res.json();
    } catch {
      return [];
    }
  },

  /**
   * Genera el cuadro Master de una categoría en la temporada abierta (admin).
   * Manda los WhatsApp a todos los jugadores y al grupo.
   */
  generateMaster: async (data: {
    category: string;
    round_robin_start?: string;
    round_robin_end?: string;
    final_date?: string;
    exclude_player_ids?: string[];
  }): Promise<MasterSeason> => {
    const res = await authFetch(`${API_URL}/master/generate`, {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(data),
    });
    if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.message || 'Error al generar el Master'); }
    return res.json();
  },

  deleteMaster: async (masterSeasonId: string): Promise<void> => {
    const res = await authFetch(`${API_URL}/master/${masterSeasonId}`, { method: 'DELETE' });
    if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.message || 'Error al eliminar el torneo'); }
  },

  /** Resultado de un partido del Master cargado o resuelto por el admin. */
  adminMasterResult: async (matchId: string, winnerId: string, score: string): Promise<void> => {
    const res = await authFetch(`${API_URL}/master/matches/${matchId}/result`, {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ winner_id: winnerId, score }),
    });
    if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.message || 'Error al registrar el resultado'); }
  },

  /** Corrige ganador y/o marcador de un partido del Master ya completado (admin). */
  editMasterResult: async (matchId: string, winnerId: string, score: string): Promise<{ message: string }> => {
    const res = await authFetch(`${API_URL}/master/matches/${matchId}/result`, {
      method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify({ winner_id: winnerId, score }),
    });
    if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.message || 'Error al corregir el resultado'); }
    return res.json();
  },

  /** Borra el resultado de un partido del Master: vuelve a pendiente (admin). */
  clearMasterResult: async (matchId: string, playerId?: string): Promise<{ message: string }> => {
    const qs = playerId ? `?player=${encodeURIComponent(playerId)}` : '';
    const res = await authFetch(`${API_URL}/master/matches/${matchId}/result${qs}`, { method: 'DELETE' });
    if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.message || 'Error al borrar el resultado'); }
    return res.json();
  },

  /** Reemplaza a un jugador de un partido de playoff pendiente (admin). */
  replaceMasterPlayer: async (matchId: string, oldPlayerId: string, newPlayerId: string): Promise<void> => {
    const res = await authFetch(`${API_URL}/master/matches/${matchId}/replace-player`, {
      method: 'PATCH', headers: JSON_HEADERS,
      body: JSON.stringify({ old_player_id: oldPlayerId, new_player_id: newPlayerId }),
    });
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      throw new Error((Array.isArray(e.message) ? e.message.join(', ') : e.message) || 'Error al reemplazar');
    }
  },

  /**
   * Reemplaza a un jugador del round robin ya comenzado (admin). Sus partidos
   * jugados quedan; los pendientes pasan al reemplazante.
   */
  replaceMasterGroupPlayer: async (groupId: string, oldPlayerId: string, newPlayerId: string): Promise<{ message: string }> => {
    const res = await authFetch(`${API_URL}/master/groups/${groupId}/replace-player`, {
      method: 'PATCH', headers: JSON_HEADERS,
      body: JSON.stringify({ old_player_id: oldPlayerId, new_player_id: newPlayerId }),
    });
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      throw new Error((Array.isArray(e.message) ? e.message.join(', ') : e.message) || 'Error al reemplazar');
    }
    return res.json();
  },

  /** Cambia las fechas (AAAA-MM-DD) de un cuadro Master ya generado (admin). */
  updateMasterDates: async (
    masterSeasonId: string,
    dates: { round_robin_start?: string; round_robin_end?: string; final_date?: string },
  ): Promise<void> => {
    const res = await authFetch(`${API_URL}/master/${masterSeasonId}/dates`, {
      method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(dates),
    });
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      throw new Error((Array.isArray(e.message) ? e.message.join(', ') : e.message) || 'Error al cambiar las fechas');
    }
  },

  getMasterCategory: async (category: string, season?: string): Promise<MasterSeason | null> => {
    const query = season ? `?season=${encodeURIComponent(season)}` : '';
    const res = await authFetch(`${API_URL}/master/${category}${query}`);
    if (!res.ok) throw new Error('Sin sesión activa');
    return res.json();
  },

  // ── Partido de ingreso ────────────────────────────────────────────────────

  /** Puesto más alto al que puede apuntar un partido de ingreso (para mostrarlo a todos). */
  getEntryMatchLimit: async (): Promise<number | null> => {
    try {
      const res = await authFetch(`${API_URL}/challenges/entry/limit`);
      if (!res.ok) return null;
      return (await res.json()).top_limit ?? null;
    } catch {
      return null;
    }
  },

  /** Rivales a los que puede apuntar el jugador logueado, y el tope vigente. */
  getEntryMatchTargets: async (): Promise<EntryMatchInfo> => {
    try {
      const res = await authFetch(`${API_URL}/challenges/entry/targets`);
      if (!res.ok) return { available: false, top_limit: 0, targets: [], pending: null };
      return res.json();
    } catch {
      return { available: false, top_limit: 0, targets: [], pending: null };
    }
  },

  createEntryChallenge: async (challengedId: string) => {
    const res = await authFetch(`${API_URL}/challenges/entry`, {
      method: 'POST', headers: JSON_HEADERS,
      body: JSON.stringify({ challenged_id: challengedId }),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al crear el partido de ingreso'); }
    return res.json();
  },

  // ── Reservas ──────────────────────────────────────────────────────────────

  getCourts: async () => {
    const res = await authFetch(`${API_URL}/reservations/courts`);
    if (!res.ok) return [];
    return res.json();
  },

  getSeason: async (): Promise<{ season: string }> => {
    const res = await authFetch(`${API_URL}/reservations/season`);
    if (!res.ok) return { season: 'verano' };
    return res.json();
  },

  getAvailability: async (date: string) => {
    // authFetch envía el token: si hay sesión, el backend incluye partner_name/
    // guest_name en las reservas (PII solo para socios logueados). Anónimo → sin token.
    const res = await authFetch(`${API_URL}/reservations/availability?date=${date}`);
    if (!res.ok) return null;
    return res.json();
  },

  getMyReservations: async () => {
    const res = await authFetch(`${API_URL}/reservations/my`);
    if (!res.ok) return [];
    return res.json();
  },

  getPlayerReservations: async (playerId: string) => {
    const res = await authFetch(`${API_URL}/reservations/player/${playerId}`);
    if (!res.ok) return { reservations: [], weekUsage: null };
    return res.json();
  },

  getAllReservations: async (date?: string) => {
    const url = date ? `${API_URL}/reservations?date=${date}` : `${API_URL}/reservations`;
    const res = await authFetch(url);
    if (!res.ok) return [];
    return res.json();
  },

  createReservation: async (data: {
    court_id: string; date: string; time_slot: string; has_guest?: boolean; guest_name?: string; partner_name?: string; school_name?: string;
  }) => {
    const res = await authFetch(`${API_URL}/reservations`, {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(data),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al crear reserva'); }
    return res.json();
  },

  cancelReservation: async (id: string) => {
    const res = await authFetch(`${API_URL}/reservations/${id}`, { method: 'DELETE' });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al cancelar reserva'); }
    return res.json();
  },

  modifyReservation: async (id: string, data: {
    court_id: string; date: string; time_slot: string; has_guest?: boolean; guest_name?: string; partner_name?: string;
  }) => {
    const res = await authFetch(`${API_URL}/reservations/${id}/modify`, {
      method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(data),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al modificar reserva'); }
    return res.json();
  },

  adminCancelReservation: async (id: string, reason?: string) => {
    const res = await authFetch(`${API_URL}/reservations/${id}/admin`, {
      method: 'DELETE', headers: JSON_HEADERS, body: JSON.stringify({ reason }),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al cancelar reserva'); }
    return res.json();
  },

  adminSetSeason: async (season: string) => {
    const res = await authFetch(`${API_URL}/reservations/season`, {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ season }),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al actualizar temporada'); }
    return res.json();
  },

  getStats: async (month?: string) => {
    const url = month ? `${API_URL}/reservations/stats?month=${month}` : `${API_URL}/reservations/stats`;
    const res = await authFetch(url);
    if (!res.ok) throw new Error('Error al obtener estadísticas');
    return res.json();
  },

  // ── Bloqueos ──────────────────────────────────────────────────────────────

  getBlocks: async (date: string) => {
    const res = await authFetch(`${API_URL}/reservations/blocks?date=${date}`);
    if (!res.ok) return [];
    return res.json();
  },

  saveBlocks: async (data: { court_id: string; date: string; slots: string[]; reason?: string }) => {
    const res = await authFetch(`${API_URL}/reservations/blocks`, {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(data),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al guardar bloqueos'); }
    return res.json();
  },

  // ── Cobro de luz ──────────────────────────────────────────────────────────

  getLightConfig: async (date: string) => {
    const res = await authFetch(`${API_URL}/reservations/light-config?date=${date}`);
    if (!res.ok) return null;
    return res.json();
  },

  saveLightConfig: async (data: { date: string; time_slots: string[]; amount_per_slot: number }) => {
    const res = await authFetch(`${API_URL}/reservations/light-config`, {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(data),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al guardar cobro de luz'); }
    return res.json();
  },

  getLightSummary: async (month: string) => {
    const res = await authFetch(`${API_URL}/reservations/light-summary?month=${month}`);
    if (!res.ok) return null;
    return res.json();
  },

  getReservationsByMonth: async (month: string) => {
    const res = await authFetch(`${API_URL}/reservations?month=${month}`);
    if (!res.ok) throw new Error('Error al obtener reservas del mes');
    return res.json();
  },

  /** Export completo (admin) entre dos fechas YYYY-MM-DD, ambas inclusive. null = sin límite (los dos null: todo el historial). */
  getReservationsExport: async (from: string | null, to: string | null): Promise<{ from: string | null; to: string | null; rows: ReservationExportRow[] }> => {
    const qs = new URLSearchParams();
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    const res = await authFetch(`${API_URL}/reservations/export?${qs.toString()}`);
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      throw new Error(e.message || 'Error al obtener las reservas');
    }
    return res.json();
  },

  // ── Notificaciones ────────────────────────────────────────────────────────
  // Endpoints implementados en el backend (NotificationsModule). getNotifications
  // igual devuelve [] en error, por robustez ante caídas de red o backend.

  getNotifications: async (): Promise<ApiNotification[]> => {
    try {
      const res = await authFetch(`${API_URL}/notifications`);
      if (!res.ok) return [];
      return res.json();
    } catch {
      return [];
    }
  },

  markNotificationRead: async (id: string) => {
    const res = await authFetch(`${API_URL}/notifications/${id}/read`, { method: 'POST' });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al marcar notificación'); }
    return res.json();
  },

  markAllNotificationsRead: async () => {
    const res = await authFetch(`${API_URL}/notifications/read-all`, { method: 'POST' });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al marcar notificaciones'); }
    return res.json();
  },

  // ── Historial ─────────────────────────────────────────────────────────────

  /**
   * Historial del jugador con las stats del período elegido. Se calcula en el
   * backend desde los desafíos: las stats de `Player` se reinician en cada
   * cierre de temporada y no sirven para mirar hacia atrás.
   */
  getHistory: async (period = 'all'): Promise<HistoryResponse | null> => {
    try {
      const res = await authFetch(`${API_URL}/challenges/history?period=${encodeURIComponent(period)}`);
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  },

  /**
   * Períodos disponibles con sus rangos. Los calcula el backend para que el
   * fixture y el historial usen los mismos cortes de temporada.
   */
  getPeriods: async (): Promise<HistoryPeriod[]> => {
    try {
      const res = await authFetch(`${API_URL}/seasons/periods`);
      if (!res.ok) return [];
      return res.json();
    } catch {
      return [];
    }
  },

  // ── Desafíos disponibles ──────────────────────────────────────────────────

  /**
   * A quiénes puede desafiar este jugador, según el backend: filas, ocupación,
   * inmunidad y la espera de 5 días para repetir rival. Es la fuente de verdad;
   * el frontend no reimplementa esas reglas.
   */
  getAvailableChallenges: async (playerId: string): Promise<string[]> => {
    try {
      const res = await authFetch(`${API_URL}/players/${playerId}/available-challenges`);
      if (!res.ok) return [];
      const data = await res.json();
      return (data.available_challenges ?? []).map((p: { id: string }) => p.id);
    } catch {
      return [];
    }
  },

  // ── Logros ────────────────────────────────────────────────────────────────
  // Todos degradan a vacío en error: un fallo acá no debe romper el perfil ni
  // bloquear la carga de la app.

  getMyAchievements: async (): Promise<MyAchievements> => {
    try {
      const res = await authFetch(`${API_URL}/achievements/me`);
      if (!res.ok) return { total: 0, unlocked_count: 0, achievements: [] };
      return res.json();
    } catch {
      return { total: 0, unlocked_count: 0, achievements: [] };
    }
  },

  getPendingAchievements: async (): Promise<UnlockedAchievement[]> => {
    try {
      const res = await authFetch(`${API_URL}/achievements/me/pending`);
      if (!res.ok) return [];
      return res.json();
    } catch {
      return [];
    }
  },

  markAchievementsSeen: async (ids: string[]) => {
    if (ids.length === 0) return;
    await authFetch(`${API_URL}/achievements/me/seen`, {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ ids }),
    });
  },

  getPlayerAchievements: async (playerId: string): Promise<UnlockedAchievement[]> => {
    try {
      const res = await authFetch(`${API_URL}/achievements/player/${playerId}`);
      if (!res.ok) return [];
      return res.json();
    } catch {
      return [];
    }
  },

  /** Últimos partidos de un jugador, para su ficha. Si falla, la ficha se muestra igual. */
  getPlayerRecentMatches: async (playerId: string): Promise<RecentMatch[]> => {
    try {
      const res = await authFetch(`${API_URL}/players/${playerId}/recent-matches`);
      if (!res.ok) return [];
      return res.json();
    } catch {
      return [];
    }
  },

  // ── Temporadas ────────────────────────────────────────────────────────────

  getSeasonSummary: async (): Promise<SeasonSummary> => {
    try {
      const res = await authFetch(`${API_URL}/seasons/me/summary`);
      if (!res.ok) return { pending: false };
      return res.json();
    } catch {
      return { pending: false };
    }
  },

  markSeasonSummarySeen: async (slug: string) => {
    await authFetch(`${API_URL}/seasons/me/summary/seen`, {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ slug }),
    });
  },

  // ── Admin Players (extended) ──────────────────────────────────────────────

  getAllPlayersAdmin: async () => {
    const res = await authFetch(`${API_URL}/admin/players/all`);
    if (!res.ok) return null;
    return res.json();
  },

  /**
   * Guarda el orden completo de la escalerilla (drag & drop del panel).
   * El backend valida que la lista siga siendo exactamente la escalerilla de
   * hoy: si cambió mientras editabas, rechaza en vez de pisar ese cambio.
   */
  adminReorderLadder: async (playerIds: string[]) => {
    const res = await authFetch(`${API_URL}/admin/players/reorder`, {
      method: 'POST', headers: JSON_HEADERS,
      body: JSON.stringify({ player_ids: playerIds }),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al guardar el orden'); }
    return res.json();
  },

  /** Saca al jugador de la escalerilla sin borrar nada de lo suyo. */
  adminRetirePlayer: async (playerId: string) => {
    const res = await authFetch(`${API_URL}/admin/players/${playerId}/retire`, { method: 'POST' });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al sacar de la escalerilla'); }
    return res.json();
  },

  /**
   * Reincorpora al retirado. Sin `position` le habilita el partido de ingreso;
   * con `position` lo ubica directo en ese puesto.
   */
  adminRejoinPlayer: async (playerId: string, position?: number) => {
    const res = await authFetch(`${API_URL}/admin/players/${playerId}/rejoin`, {
      method: 'POST', headers: JSON_HEADERS,
      body: JSON.stringify(position != null ? { position } : {}),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al reincorporar'); }
    return res.json();
  },

  // ── Admin Temporadas ──────────────────────────────────────────────────────

  /** Temporada abierta y cómo se llamaría la siguiente. */
  adminNextSeason: async (): Promise<{
    current: { slug: string; name: string };
    next: { slug: string; name: string };
  } | null> => {
    try {
      const res = await authFetch(`${API_URL}/seasons/next`);
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  },

  /**
   * Cambio de temporada completo: cierra la abierta reordenando por el Master,
   * da de baja a los que no siguen y abre la nueva.
   */
  adminRollover: async (body: {
    retire_player_ids?: string[];
    next_slug?: string;
    next_name?: string;
  }) => {
    const res = await authFetch(`${API_URL}/seasons/rollover`, {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(body),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al cambiar de temporada'); }
    return res.json();
  },

  /** Tope de puesto del partido de ingreso. */
  adminGetEntryLimit: async (): Promise<number | null> => {
    try {
      const res = await authFetch(`${API_URL}/admin/challenges/entry-limit`);
      if (!res.ok) return null;
      return (await res.json()).top_limit;
    } catch {
      return null;
    }
  },

  adminSetEntryLimit: async (topLimit: number) => {
    const res = await authFetch(`${API_URL}/admin/challenges/entry-limit`, {
      method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ top_limit: topLimit }),
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.message || 'Error al guardar el tope'); }
    return res.json();
  },
};
