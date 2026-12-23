import {
  completeExtraDailyMission,
  PlayerWithExtraMission,
} from "./extraDailyMission";
import {
  applyDailyXpCap,
  completeQuestWithRewards,
  getXpForNextLevel,
  PlayerRPGState,
} from "./rpgSystem";

export const RUN_HISTORY_LIMIT = 20;
export const RUN_COMPLETED_IDS_LIMIT = 100;
export const RUN_DAILY_XP_CAP = 80;
export const RUN_MIN_DISTANCE_KM = 0.5;
export const RUN_MIN_DURATION_SECONDS = 5 * 60;
export const RUN_MAX_SPEED_KMH = 25;

export type RunSource = "gps" | "manual";

export interface RunSession {
  id: string;
  startedAt: number;
  completedAt: number;
  distanceKm: number;
  durationSeconds: number;
  paceMinPerKm: number;
  averageSpeedKmh: number;
  source: RunSource;
  xpEarned: number;
  missionStatus: string;
}

export interface RunProgress {
  dateKey: string;
  xpEarned: number;
  completedSessionIds: string[];
}

export type PlayerWithRuns = PlayerRPGState & {
  totalRunKm?: number;
  runHistory?: RunSession[];
  runProgress?: RunProgress;
};

export interface RunDraft {
  id: string;
  startedAt: number;
  completedAt: number;
  distanceKm: number;
  durationSeconds: number;
  source: RunSource;
}

export interface RunCompletionResult {
  state: PlayerRPGState;
  session: RunSession;
  duplicate: boolean;
  xpEarned: number;
  missionMessages: string[];
  leveledUp: boolean;
}

export function runLocalDateKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function awardXp(state: PlayerRPGState, amount: number): Pick<PlayerRPGState, "nivel" | "xp"> {
  let nivel = Math.max(1, Math.floor(state.nivel || 1));
  let xp = Math.max(0, state.xp || 0) + amount;
  while (xp >= getXpForNextLevel(nivel)) {
    xp -= getXpForNextLevel(nivel);
    nivel += 1;
  }
  return { nivel, xp };
}

function numericGoal(text: string, fallback: number): number {
  const match = text.match(/(\d+(?:[.,]\d+)?)/);
  return match ? Number(match[1].replace(",", ".")) : fallback;
}

function validateDraft(draft: RunDraft): void {
  if (!draft.id || !Number.isFinite(draft.startedAt) || !Number.isFinite(draft.completedAt)) {
    throw new Error("Não foi possível validar a identificação e os horários desta corrida.");
  }
  if (!Number.isFinite(draft.distanceKm) || !Number.isFinite(draft.durationSeconds)) {
    throw new Error("A distância ou o tempo da corrida não é válido.");
  }
  if (draft.distanceKm < RUN_MIN_DISTANCE_KM || draft.durationSeconds < RUN_MIN_DURATION_SECONDS) {
    throw new Error(`Corrida inválida: são necessários pelo menos ${RUN_MIN_DISTANCE_KM.toFixed(1)} km e 5 minutos.`);
  }
  if (draft.distanceKm / (draft.durationSeconds / 3600) > RUN_MAX_SPEED_KMH) {
    throw new Error(
      "Ritmo impossível detectado — corrida não contou XP. Confira a distância e o tempo e tente de novo."
    );
  }
  if (draft.completedAt < draft.startedAt || draft.completedAt - draft.startedAt < draft.durationSeconds * 1000) {
    throw new Error("Os horários informados não correspondem à duração da corrida.");
  }
}

/** Completes a validated run once per stable session ID and keeps run-only XP under a local-day cap. */
export function completeRun(
  state: PlayerRPGState,
  draft: RunDraft,
  now = Date.now(),
): RunCompletionResult {
  const extended = state as PlayerWithRuns & PlayerWithExtraMission;
  const history = Array.isArray(extended.runHistory) ? extended.runHistory : [];
  const oldProgress = extended.runProgress;
  const today = runLocalDateKey(new Date(now));
  const progress: RunProgress = oldProgress?.dateKey === today
    ? { ...oldProgress, completedSessionIds: [...(oldProgress.completedSessionIds || [])] }
    : { dateKey: today, xpEarned: 0, completedSessionIds: [] };
  const alreadyCompleted = progress.completedSessionIds.includes(draft.id);
  const existing = history.find((run) => run.id === draft.id);
  if (alreadyCompleted || existing) {
    if (!existing) throw new Error("Esta corrida já foi registrada. Atualize os dados do jogador antes de tentar novamente.");
    return {
      state,
      session: existing,
      duplicate: true,
      xpEarned: existing.xpEarned,
      missionMessages: existing.missionStatus && existing.missionStatus !== "Sem missão concluída"
        ? [existing.missionStatus]
        : [],
      leveledUp: false,
    };
  }

  validateDraft(draft);
  const distanceKm = Math.round(draft.distanceKm * 1000) / 1000;
  const durationSeconds = Math.floor(draft.durationSeconds);
  const paceMinPerKm = distanceKm > 0 ? durationSeconds / 60 / distanceKm : 0;
  const averageSpeedKmh = distanceKm / (durationSeconds / 3600);
  const xpBase = Math.min(40, Math.max(5, Math.round(distanceKm * 10) + 5));
  const runCapXp = Math.min(xpBase, Math.max(0, RUN_DAILY_XP_CAP - progress.xpEarned));
  // O XP da corrida também respeita o teto diário de XP de treino.
  const dailyCap = applyDailyXpCap(state, runCapXp);
  const xpEarned = dailyCap.xpAwarded;
  let next: PlayerRPGState = {
    ...state,
    ...awardXp(state, xpEarned),
    xpEarnedToday: dailyCap.xpEarnedToday,
    xpEarnedDateKey: dailyCap.xpEarnedDateKey,
  };
  const messages: string[] = [];

  // A continuous run fulfills the daily cardio quest when its stated minute goal is met.
  const dailyCardio = next.desafiosDiarios.find((quest) => quest.id === "daily-cardio" && !quest.concluida);
  const minutes = durationSeconds / 60;
  if (dailyCardio && minutes >= numericGoal(dailyCardio.metaTexto, 15)) {
    const result = completeQuestWithRewards(next, dailyCardio.id);
    next = result.nextState;
    messages.push(`Missão diária concluída: ${dailyCardio.titulo}`);
  }

  // The Extra Mission can be completed by a run only for its cardio/time-based variants.
  const mission = (next as PlayerWithExtraMission).extraDailyMission;
  const eligibleExtraIds = ["extra-caminhada", "extra-cardio", "extra-consistencia"];
  if (mission?.status === "active" && eligibleExtraIds.includes(mission.id)) {
    const fallbackGoal = mission.id === "extra-consistencia" ? 10 : mission.id === "extra-caminhada" ? 15 : 10;
    if (minutes >= numericGoal(mission.metaTexto, fallbackGoal)) {
      const completed = completeExtraDailyMission(next as PlayerWithExtraMission, now);
      if (completed.completed) {
        next = completed.state as PlayerRPGState;
        messages.push(completed.message);
      }
    }
  }

  // Instant cardio quests also require non-cardio repetitions, so a run alone must not auto-complete them.
  const missionStatus = messages.length ? messages.join(" • ") : "Sem missão concluída";
  const session: RunSession = {
    id: draft.id,
    startedAt: draft.startedAt,
    completedAt: draft.completedAt,
    distanceKm,
    durationSeconds,
    paceMinPerKm: Math.round(paceMinPerKm * 100) / 100,
    averageSpeedKmh: Math.round(averageSpeedKmh * 100) / 100,
    source: draft.source,
    xpEarned,
    missionStatus,
  };
  progress.xpEarned += xpEarned;
  progress.completedSessionIds = [...new Set([...progress.completedSessionIds, draft.id])].slice(-RUN_COMPLETED_IDS_LIMIT);
  const nextExtended = next as PlayerWithRuns;
  const nextState: PlayerWithRuns = {
    ...nextExtended,
    totalRunKm: Math.round(((Number(extended.totalRunKm) || 0) + distanceKm) * 1000) / 1000,
    runHistory: [session, ...history.filter((run) => run.id !== draft.id)].slice(0, RUN_HISTORY_LIMIT),
    runProgress: progress,
  };
  return {
    state: nextState,
    session,
    duplicate: false,
    xpEarned,
    missionMessages: messages,
    leveledUp: nextState.nivel > state.nivel,
  };
}
