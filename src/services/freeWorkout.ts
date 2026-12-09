import { PlayerRPGState, getXpForNextLevel } from "./rpgSystem";
import { Exercise } from "./exerciseCatalog";

export const FREE_WORKOUT_HISTORY_LIMIT = 20;
export const FREE_WORKOUT_DAILY_XP_CAP = 60;
export const FREE_WORKOUT_BASE_XP = 20;

export interface FreeWorkoutSet {
  id: string;
  repetitions: number;
  loadKg: number;
  durationSeconds: number;
  distanceKm: number;
  completed: boolean;
}

export interface FreeWorkoutExerciseLog {
  exerciseId: string;
  exerciseName: string;
  group: string;
  sets: FreeWorkoutSet[];
  completed: boolean;
}

export interface FreeWorkoutSession {
  id: string;
  name: string;
  startedAt: number;
  completedAt: number;
  exercises: FreeWorkoutExerciseLog[];
  xpEarned: number;
}

export interface FreeWorkoutTemplate {
  id: string;
  name: string;
  exerciseIds: string[];
  updatedAt: number;
}

export interface FreeWorkoutProgress {
  dateKey: string;
  xpEarned: number;
  completedSessionIds: string[];
}

export type PlayerWithFreeWorkouts = PlayerRPGState & {
  freeWorkoutHistory?: FreeWorkoutSession[];
  freeWorkoutTemplates?: FreeWorkoutTemplate[];
  freeWorkoutProgress?: FreeWorkoutProgress;
};

export interface WorkoutDraftExercise {
  exercise: Exercise;
  sets: FreeWorkoutSet[];
}

export interface WorkoutDraft {
  id: string;
  name: string;
  startedAt: number;
  exercises: WorkoutDraftExercise[];
}

export function localDateKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function createWorkoutSet(index: number, exercise: Exercise): FreeWorkoutSet {
  const timed = exercise.grupoMuscular === "cardio" || exercise.grupoMuscular === "mobilidade";
  return {
    id: `set-${index}-${Math.random().toString(36).slice(2, 8)}`,
    repetitions: timed ? 0 : 10,
    loadKg: 0,
    durationSeconds: timed ? 60 : 0,
    distanceKm: 0,
    completed: false,
  };
}

function awardXp(state: PlayerRPGState, amount: number): Pick<PlayerRPGState, "nivel" | "xp"> {
  let nivel = Math.max(1, Math.floor(state.nivel));
  let xp = Math.max(0, state.xp + amount);
  while (xp >= getXpForNextLevel(nivel)) {
    xp -= getXpForNextLevel(nivel);
    nivel += 1;
  }
  return { nivel, xp };
}

/** Idempotent per session id; only completed sets qualify, and free training has a local-day XP cap. */
export function completeFreeWorkout(
  state: PlayerRPGState,
  draft: WorkoutDraft,
  now = Date.now(),
): { state: PlayerRPGState; session: FreeWorkoutSession; duplicate: boolean; xpEarned: number } {
  const extended = state as PlayerWithFreeWorkouts;
  const history = Array.isArray(extended.freeWorkoutHistory) ? extended.freeWorkoutHistory : [];
  const existing = history.find((session) => session.id === draft.id);
  if (existing) return { state, session: existing, duplicate: true, xpEarned: existing.xpEarned };

  const exercises: FreeWorkoutExerciseLog[] = draft.exercises.map(({ exercise, sets }) => ({
    exerciseId: exercise.id,
    exerciseName: exercise.nome,
    group: exercise.grupoMuscular,
    sets: sets.map((set) => ({
      id: set.id,
      repetitions: Math.max(0, Math.floor(Number(set.repetitions) || 0)),
      loadKg: Math.max(0, Number(set.loadKg) || 0),
      durationSeconds: Math.max(0, Math.floor(Number(set.durationSeconds) || 0)),
      distanceKm: Math.max(0, Number(set.distanceKm) || 0),
      completed: Boolean(set.completed),
    })),
    completed: sets.length > 0 && sets.every((set) => set.completed),
  }));
  const valid = exercises.some((exercise) => exercise.sets.some((set) => set.completed));
  if (!draft.id || exercises.length === 0 || !valid) {
    throw new Error("Conclua pelo menos uma série em um treino com exercícios antes de finalizar.");
  }

  const today = localDateKey(new Date(now));
  const previousProgress = extended.freeWorkoutProgress;
  const progress: FreeWorkoutProgress = previousProgress?.dateKey === today
    ? { ...previousProgress, completedSessionIds: [...previousProgress.completedSessionIds] }
    : { dateKey: today, xpEarned: 0, completedSessionIds: [] };
  const duplicate = progress.completedSessionIds.includes(draft.id);
  const remaining = Math.max(0, FREE_WORKOUT_DAILY_XP_CAP - progress.xpEarned);
  const xpEarned = duplicate ? 0 : Math.min(FREE_WORKOUT_BASE_XP, remaining);
  const xpUpdate = awardXp(state, xpEarned);
  const session: FreeWorkoutSession = {
    id: draft.id,
    name: draft.name.trim() || "Treino Livre",
    startedAt: draft.startedAt,
    completedAt: now,
    exercises,
    xpEarned,
  };
  progress.xpEarned += xpEarned;
  progress.completedSessionIds = [...new Set([...progress.completedSessionIds, draft.id])].slice(-50);

  const nextState: PlayerWithFreeWorkouts = {
    ...extended,
    ...xpUpdate,
    recentExerciseIds: [...new Set([...(state.recentExerciseIds || []), ...exercises.map((exercise) => exercise.exerciseId)])].slice(-20),
    freeWorkoutHistory: [session, ...history.filter((item) => item.id !== draft.id)].slice(0, FREE_WORKOUT_HISTORY_LIMIT),
    freeWorkoutProgress: progress,
  };
  return { state: nextState, session, duplicate, xpEarned };
}

export function saveFreeWorkoutTemplate(
  templates: FreeWorkoutTemplate[] | undefined,
  name: string,
  exerciseIds: string[],
  now = Date.now(),
): FreeWorkoutTemplate[] {
  const cleanName = name.trim().slice(0, 40);
  const cleanIds = [...new Set(exerciseIds.filter(Boolean))].slice(0, 20);
  if (!cleanName || cleanIds.length === 0) return templates || [];
  const entry: FreeWorkoutTemplate = {
    id: `template-${now}-${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    exerciseIds: cleanIds,
    updatedAt: now,
  };
  return [entry, ...(templates || []).filter((template) => template.name.toLowerCase() !== cleanName.toLowerCase())].slice(0, 10);
}
