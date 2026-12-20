import AsyncStorage from "@react-native-async-storage/async-storage";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../firebaseConfig";
import { applyDailyPenaltyIfNeeded, generateDailyQuests, getTodayKey, PlayerRPGState } from "./rpgSystem";
import { PlayerWithExtraMission, reconcileExtraDailyMission } from "./extraDailyMission";
import { FreeWorkoutProgress, FreeWorkoutSession, FreeWorkoutTemplate, PlayerWithFreeWorkouts } from "./freeWorkout";
import { PlayerWithRuns, RunProgress, RunSession, RUN_COMPLETED_IDS_LIMIT, RUN_HISTORY_LIMIT } from "./running";
import { HunterWorkoutEvaluationRecord, PlayerWithPrescriptions, PrescribedRewardProgress } from "./prescribedWorkout";

const PLAYER_CACHE_PREFIX = "@solo-fitness/player/";
const FIRESTORE_TIMEOUT_MS = 10_000;
const saveQueues = new Map<string, Promise<void>>();
type PlayerStateWithExerciseHistory = PlayerRPGState & { recentExerciseIds: string[] };

function withTimeout<T>(promise: Promise<T>, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(message)), FIRESTORE_TIMEOUT_MS);
    promise.then((value) => { clearTimeout(timeout); resolve(value); }, (error: unknown) => { clearTimeout(timeout); reject(error); });
  });
}
function sanitizeForFirestore(value: unknown): unknown {
  if (value === undefined) return null;
  if (Array.isArray(value)) return value.map(sanitizeForFirestore);
  if (typeof value === "object" && value !== null) return Object.fromEntries(Object.entries(value).filter(([, nested]) => nested !== undefined).map(([key, nested]) => [key, sanitizeForFirestore(nested)]));
  return value;
}
function getPlayerCacheKey(uid: string): string { return `${PLAYER_CACHE_PREFIX}${uid}`; }
function isPlayerState(value: unknown): value is Partial<PlayerRPGState> { return typeof value === "object" && value !== null && !Array.isArray(value); }

export async function readCachedPlayerState(uid: string): Promise<PlayerRPGState | null> {
  try { const stored = await AsyncStorage.getItem(getPlayerCacheKey(uid)); if (!stored) return null; const parsed: unknown = JSON.parse(stored); return isPlayerState(parsed) ? normalizePlayerState(parsed, "RJ - Teresópolis") : null; }
  catch (error) { console.warn("[playerPersistence] Falha ao ler cache local:", error); return null; }
}
async function cachePlayerState(uid: string, state: PlayerRPGState): Promise<void> {
  try { await AsyncStorage.setItem(getPlayerCacheKey(uid), JSON.stringify(sanitizeForFirestore(state))); }
  catch (error) { console.warn("[playerPersistence] Falha ao gravar cache local:", error); }
}
export function createInitialPlayerState(regiao = "RJ - Teresópolis"): PlayerRPGState {
  const nivelInicial = 1;
  return { regiao, nivel: nivelInicial, xp: 0, moedas: 100, stats: { forca: 10, agilidade: 10, resistencia: 10, vitalidade: 10 }, aparencia: { corPele: "#E0AC69", cabelo: "preto", aura: "nenhuma" }, equipados: { cabeca: null, torso: null, maos: null, pernas: null, acessorio: null }, inventario: [], ultimoResetDiario: getTodayKey(), desafiosDiarios: generateDailyQuests(nivelInicial), desafioInstantaneoAtivo: null, recentExerciseIds: [] };
}

function normalizePlayerState(raw: Partial<PlayerRPGState>, regiaoPadrao: string): PlayerRPGState {
  const fallback = createInitialPlayerState(raw.regiao || regiaoPadrao);
  const rawExtended = raw as Partial<PlayerWithFreeWorkouts> & Partial<PlayerWithExtraMission> & Partial<PlayerWithRuns> & Partial<PlayerWithPrescriptions>;
  const rawRecentIds = (raw as Partial<PlayerStateWithExerciseHistory>).recentExerciseIds;
  const recentExerciseIds = Array.isArray(rawRecentIds) ? [...new Set(rawRecentIds.filter((id): id is string => typeof id === "string" && id.length > 0))].slice(-20) : [];
  const rawMission = rawExtended.extraDailyMission;
  const defaultMission: NonNullable<PlayerWithExtraMission["extraDailyMission"]> = { id: "", titulo: "", descricao: "", metaTexto: "", kind: "consistencia", dateKey: "", createdAt: 0, expiresAt: 0, status: "none", xpReward: 0, xpPenalty: 0 };
  const validStatuses = ["active", "completed", "expired", "none"] as const;
  const extraDailyMission = rawMission && typeof rawMission === "object" ? { ...defaultMission, ...rawMission, id: typeof rawMission.id === "string" ? rawMission.id : "", dateKey: typeof rawMission.dateKey === "string" ? rawMission.dateKey : "", status: validStatuses.includes(rawMission.status) ? rawMission.status : "none" } : defaultMission;
  const history = Array.isArray(rawExtended.freeWorkoutHistory) ? rawExtended.freeWorkoutHistory.filter((item): item is FreeWorkoutSession => Boolean(item && typeof item.id === "string" && Array.isArray(item.exercises))).slice(0, 20) : [];
  const templates = Array.isArray(rawExtended.freeWorkoutTemplates) ? rawExtended.freeWorkoutTemplates.filter((item): item is FreeWorkoutTemplate => Boolean(item && typeof item.id === "string" && Array.isArray(item.exerciseIds))).slice(0, 10) : [];
  const rawProgress = rawExtended.freeWorkoutProgress;
  const progress: FreeWorkoutProgress = rawProgress && typeof rawProgress.dateKey === "string" ? { dateKey: rawProgress.dateKey, xpEarned: Math.max(0, Math.min(60, Number(rawProgress.xpEarned) || 0)), completedSessionIds: Array.isArray(rawProgress.completedSessionIds) ? rawProgress.completedSessionIds.filter((id): id is string => typeof id === "string").slice(-50) : [] } : { dateKey: "", xpEarned: 0, completedSessionIds: [] };
  const runHistory = Array.isArray(rawExtended.runHistory) ? rawExtended.runHistory.filter((run): run is RunSession => Boolean(run && typeof run.id === "string" && Number.isFinite(run.distanceKm) && Number.isFinite(run.durationSeconds) && Number.isFinite(run.completedAt))).slice(0, RUN_HISTORY_LIMIT).map((run) => ({ ...run, source: run.source === "gps" ? "gps" : "manual", missionStatus: typeof run.missionStatus === "string" ? run.missionStatus : "Sem missão concluída" })) : [];
  const rawRunProgress = rawExtended.runProgress;
  const runProgress: RunProgress = rawRunProgress && typeof rawRunProgress.dateKey === "string" ? { dateKey: rawRunProgress.dateKey, xpEarned: Math.max(0, Math.min(80, Number(rawRunProgress.xpEarned) || 0)), completedSessionIds: Array.isArray(rawRunProgress.completedSessionIds) ? [...new Set(rawRunProgress.completedSessionIds.filter((id): id is string => typeof id === "string"))].slice(-RUN_COMPLETED_IDS_LIMIT) : [] } : { dateKey: "", xpEarned: 0, completedSessionIds: [] };
  const totalRunKm = Number.isFinite(rawExtended.totalRunKm) ? Math.max(0, Number(rawExtended.totalRunKm)) : runHistory.reduce((total, run) => total + run.distanceKm, 0);
  const appliedCoachReviewIds = Array.isArray(rawExtended.appliedCoachReviewIds)
    ? [...new Set(rawExtended.appliedCoachReviewIds.filter((id): id is string => typeof id === "string" && id.length > 0))].slice(-100)
    : [];
  const evaluatedWorkoutReviews = Array.isArray(rawExtended.evaluatedWorkoutReviews)
    ? rawExtended.evaluatedWorkoutReviews
        .filter((item): item is HunterWorkoutEvaluationRecord => Boolean(item && typeof item.reviewId === "string" && typeof item.prescriptionId === "string"))
        .slice(0, 30)
        .map((item) => ({ ...item, droppedItemName: item.droppedItemName ?? null, droppedItemRarity: item.droppedItemRarity ?? null }))
    : [];
  const rawPrescribedProgress = rawExtended.prescribedRewardProgress;
  const prescribedRewardProgress: PrescribedRewardProgress =
    rawPrescribedProgress && typeof rawPrescribedProgress.dateKey === "string"
      ? {
          dateKey: rawPrescribedProgress.dateKey,
          xpEarned: Math.max(0, Number(rawPrescribedProgress.xpEarned) || 0),
          dropCount: Math.max(0, Number(rawPrescribedProgress.dropCount) || 0),
        }
      : { dateKey: "", xpEarned: 0, dropCount: 0 };
  const coachPrescriptionMissionId =
    typeof rawExtended.coachPrescriptionMissionId === "string" && rawExtended.coachPrescriptionMissionId.length > 0
      ? rawExtended.coachPrescriptionMissionId
      : undefined;
  return {
    ...fallback, ...raw,
    regiao: typeof raw.regiao === "string" ? raw.regiao : fallback.regiao,
    nivel: typeof raw.nivel === "number" ? raw.nivel : fallback.nivel,
    xp: typeof raw.xp === "number" ? raw.xp : fallback.xp,
    moedas: typeof raw.moedas === "number" ? raw.moedas : fallback.moedas,
    stats: { ...fallback.stats, ...(raw.stats || {}) }, aparencia: { ...fallback.aparencia, ...(raw.aparencia || {}) }, equipados: { ...fallback.equipados, ...(raw.equipados || {}) },
    inventario: Array.isArray(raw.inventario) ? raw.inventario : fallback.inventario,
    desafiosDiarios: Array.isArray(raw.desafiosDiarios) && raw.desafiosDiarios.length > 0 ? raw.desafiosDiarios : generateDailyQuests(raw.nivel || 1),
    desafioInstantaneoAtivo: raw.desafioInstantaneoAtivo ?? null,
    ultimoResetDiario: raw.ultimoResetDiario || getTodayKey(), recentExerciseIds, extraDailyMission,
    freeWorkoutHistory: history, freeWorkoutTemplates: templates, freeWorkoutProgress: progress,
    totalRunKm, runHistory, runProgress,
    appliedCoachReviewIds, evaluatedWorkoutReviews, prescribedRewardProgress,
    ...(coachPrescriptionMissionId ? { coachPrescriptionMissionId } : {}),
  } as PlayerWithRuns & PlayerWithFreeWorkouts & PlayerWithExtraMission & PlayerWithPrescriptions;
}

export async function loadAndSyncPlayerState(uid: string, regiaoPadrao = "RJ - Teresópolis"): Promise<{ state: PlayerRPGState; mensagemSistema: string | null }> {
  const ref = doc(db, "users", uid);
  try {
    const snap = await withTimeout(getDoc(ref), "A conexão com o servidor demorou demais. O progresso local será usado.");
    const cloudState = snap.exists() ? snap.data()?.rpg : null;
    const baseState = isPlayerState(cloudState) ? normalizePlayerState(cloudState, regiaoPadrao) : (await readCachedPlayerState(uid)) || createInitialPlayerState(regiaoPadrao);
    const daily = applyDailyPenaltyIfNeeded(baseState);
    const mission = reconcileExtraDailyMission(daily.nextState as PlayerWithExtraMission);
    const nextState = mission.state as PlayerRPGState;
    await cachePlayerState(uid, nextState);
    if (!isPlayerState(cloudState) || daily.nextState.ultimoResetDiario !== baseState.ultimoResetDiario || mission.changed) await withTimeout(setDoc(ref, { rpg: sanitizeForFirestore(nextState) }, { merge: true }), "Falha ao sincronizar a ficha inicial.");
    return { state: nextState, mensagemSistema: mission.message || daily.mensagemSistema };
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    console.warn("[playerPersistence] Falha ao carregar/sincronizar:", code || error);
    const cachedState = await readCachedPlayerState(uid);
    const fallbackBase = cachedState ? normalizePlayerState(cachedState, regiaoPadrao) : createInitialPlayerState(regiaoPadrao);
    const fallback = reconcileExtraDailyMission(fallbackBase as PlayerWithExtraMission).state as PlayerRPGState;
    const detail = error instanceof Error ? error.message : "Sem conexão ou erro de permissão da nuvem.";
    return { state: fallback, mensagemSistema: `${detail} Progresso local carregado; tente sincronizar quando a conexão voltar.` };
  } finally { console.info("[playerPersistence] loadAndSyncPlayerState finalizado:", uid); }
}
export async function savePlayerState(uid: string, state: PlayerRPGState): Promise<void> {
  try {
    await cachePlayerState(uid, state);
    const ref = doc(db, "users", uid);
    const previousSave = saveQueues.get(uid) ?? Promise.resolve();
    const sanitizedState = sanitizeForFirestore(state) as PlayerRPGState;
    const currentSave = previousSave.catch(() => undefined).then(() => withTimeout(setDoc(ref, { rpg: sanitizedState }, { merge: true }), "O salvamento na nuvem excedeu 10 segundos. Seu progresso local permanece salvo."));
    saveQueues.set(uid, currentSave); await currentSave;
  } finally { console.info("[playerPersistence] savePlayerState finalizado:", uid); }
}
