import { applyDailyXpCap, PlayerRPGState, getHunterRankTitle } from "./rpgSystem";

export type ExtraMissionStatus = "active" | "completed" | "expired" | "none";
export type ExtraMissionKind = "volume" | "cardio" | "consistencia";

export interface ExtraDailyMission {
  id: string;
  titulo: string;
  descricao: string;
  metaTexto: string;
  kind: ExtraMissionKind;
  dateKey: string;
  createdAt: number;
  expiresAt: number;
  status: ExtraMissionStatus;
  xpReward: number;
  xpPenalty: number;
  /** Quando a pessoa apertou "Começar" (anti-burla: mínimo de 60s). */
  startedAt?: number;
  verifiedProof?: boolean;
}

export type PlayerWithExtraMission = PlayerRPGState & { extraDailyMission?: ExtraDailyMission };

const MISSION_WINDOW_MS = 4 * 60 * 60 * 1000;
const MISSIONS: Array<{
  id: string;
  titulo: string;
  descricao: string;
  meta: (nivel: number, multiplier: number) => string;
  kind: ExtraMissionKind;
  minRank: number;
}> = [
  { id: "extra-flexoes", titulo: "Volume Extra: Empurrar", descricao: "Acumule o volume indicado em séries confortáveis, mantendo a técnica.", meta: (n, m) => `${Math.round((20 + n * 2) * m)} flexões (adaptadas se necessário)`, kind: "volume", minRank: 0 },
  { id: "extra-agachamentos", titulo: "Volume Extra: Base de Pernas", descricao: "Complete o total de agachamentos com amplitude segura.", meta: (n, m) => `${Math.round((30 + n * 2) * m)} agachamentos`, kind: "volume", minRank: 0 },
  { id: "extra-caminhada", titulo: "Ritmo do Caçador", descricao: "Faça uma caminhada em ritmo confortável e contínuo.", meta: (n, m) => `${Math.round((15 + Math.min(n, 20)) * m)} minutos de caminhada`, kind: "cardio", minRank: 0 },
  { id: "extra-cardio", titulo: "Fôlego Extra", descricao: "Complete cardio leve ou moderado, respeitando seus limites.", meta: (n, m) => `${Math.round((10 + Math.min(n, 25)) * m)} minutos de cardio`, kind: "cardio", minRank: 1 },
  { id: "extra-consistencia", titulo: "Compromisso do Dia", descricao: "Faça uma sessão curta com aquecimento e desaquecimento.", meta: (n) => `${Math.round(10 + Math.min(n, 20))} minutos de atividade consciente`, kind: "consistencia", minRank: 0 },
  { id: "extra-volume-avancado", titulo: "Desafio de Volume Avançado", descricao: "Distribua o trabalho em séries e mantenha repetições sob controle.", meta: (n, m) => `${Math.round((40 + n * 3) * m)} repetições de um exercício liberado`, kind: "volume", minRank: 3 },
];

export function getLocalDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function nextLocalMidnight(timestamp: number): number {
  const next = new Date(timestamp);
  next.setHours(24, 0, 0, 0);
  return next.getTime();
}

function rankNumber(level: number): number {
  const match = getHunterRankTitle(level).match(/([EDCBAS])/);
  return match ? "EDCBAS".indexOf(match[1]) : 0;
}

function drawMission(state: PlayerRPGState, now: number, previousId?: string): ExtraDailyMission {
  const level = Math.max(1, Math.floor(state.nivel || 1));
  const available = MISSIONS.filter((mission) => mission.minRank <= rankNumber(level));
  const alternatives = available.filter((mission) => mission.id !== previousId);
  const pool = alternatives.length ? alternatives : available;
  const selected = pool[Math.floor(Math.random() * pool.length)] || MISSIONS[0];
  const multiplier = 1 + Math.floor(Math.max(0, level - 1) / 10) * 0.15;
  return {
    id: selected.id,
    titulo: selected.titulo,
    descricao: selected.descricao,
    metaTexto: selected.meta(level, multiplier),
    kind: selected.kind,
    dateKey: getLocalDateKey(new Date(now)),
    createdAt: now,
    // A missão nunca permanece válida depois da virada do dia civil.
    expiresAt: Math.min(now + MISSION_WINDOW_MS, nextLocalMidnight(now)),
    status: "active",
    xpReward: 25 + level * 8 + rankNumber(level) * 5,
    xpPenalty: Math.max(5, 10 + level * 2),
  };
}

function addXp(state: PlayerWithExtraMission, amount: number): Pick<PlayerWithExtraMission, "nivel" | "xp"> {
  let nivel = Math.max(1, state.nivel);
  let xp = Math.max(0, state.xp + amount);
  while (xp >= 100 * Math.pow(1.25, Math.max(0, nivel - 1))) {
    xp -= Math.round(100 * Math.pow(1.25, Math.max(0, nivel - 1)));
    nivel += 1;
  }
  return { nivel, xp };
}

/** Daily reconciliation is idempotent: penalties only happen in active -> expired transition. */
export function reconcileExtraDailyMission(
  state: PlayerWithExtraMission,
  now = Date.now()
): { state: PlayerWithExtraMission; changed: boolean; message: string | null } {
  const today = getLocalDateKey(new Date(now));
  let next = state;
  let changed = false;
  let message: string | null = null;
  let current = next.extraDailyMission;

  // Date mismatch also closes malformed/old active missions, so they cannot be overwritten unpaid.
  if (current?.status === "active" && (now >= current.expiresAt || current.dateKey !== today)) {
    const penalty = Math.max(0, Number.isFinite(current.xpPenalty) ? current.xpPenalty : 0);
    const actualPenalty = Math.min(Math.max(0, next.xp), penalty);
    next = {
      ...next,
      xp: Math.max(0, next.xp - penalty),
      extraDailyMission: { ...current, status: "expired" },
    };
    current = next.extraDailyMission;
    changed = true;
    message = `Missão Extra expirada. Penalidade aplicada uma única vez: -${actualPenalty} XP.`;
  }

  if (!current || current.dateKey !== today || current.status === "none") {
    const mission = drawMission(next, now, current?.id);
    next = { ...next, extraDailyMission: mission };
    changed = true;
    message = `Nova Missão Extra: ${mission.titulo}. Conclua antes do prazo!`;
  }
  return { state: next, changed, message };
}

export function completeExtraDailyMission(
  state: PlayerWithExtraMission,
  now = Date.now()
): { state: PlayerWithExtraMission; message: string; completed: boolean } {
  const reconciled = reconcileExtraDailyMission(state, now);
  const mission = reconciled.state.extraDailyMission;
  if (!mission || mission.status !== "active" || now >= mission.expiresAt) {
    return { state: reconciled.state, message: reconciled.message || "O prazo desta Missão Extra já terminou.", completed: false };
  }
  const cap = applyDailyXpCap(reconciled.state, mission.xpReward);
  const xpUpdate = addXp(reconciled.state, cap.xpAwarded);
  return {
    state: {
      ...reconciled.state,
      ...xpUpdate,
      xpEarnedToday: cap.xpEarnedToday,
      xpEarnedDateKey: cap.xpEarnedDateKey,
      extraDailyMission: { ...mission, status: "completed" },
    },
    message: cap.capped
      ? "Missão Extra concluída! Você atingiu o limite de XP de treino de hoje. Amanhã tem mais!"
      : `Missão Extra concluída! +${cap.xpAwarded} XP.${xpUpdate.nivel > reconciled.state.nivel ? " NÍVEL AUMENTADO!" : ""}`,
    completed: true,
  };
}
