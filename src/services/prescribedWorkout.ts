import AsyncStorage from "@react-native-async-storage/async-storage";
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, where } from "firebase/firestore";
import { db } from "../firebaseConfig";
import { Exercise } from "./exerciseCatalog";
import { DAILY_PRESCRIBED_DROP_CAP, rollPrescribedWorkoutDrop } from "./itemDrops";
import { generateDailyQuests, getXpForNextLevel, ItemRarity, PlayerRPGState, Quest, RPGItem } from "./rpgSystem";

export type PrescriptionStatus = "assigned" | "in_progress" | "executed" | "pending_review" | "evaluated";
export type ExecutionStatus = "in_progress" | "executed" | "pending_review" | "evaluated";
export type ReviewOutcome = "approved" | "needs_adjustment";

export const PRESCRIBED_DAILY_XP_CAP = 300;
const REVIEW_HISTORY_LIMIT = 100;
const HUNTER_EVALUATION_HISTORY_LIMIT = 30;

export interface PrescribedExercise {
  exercise: Exercise;
  sets: number;
  reps: number;
  durationSeconds: number;
  load: string;
  /** Carga em texto livre (ex.: "20 kg"); espelho em pt-BR de `load`. */
  carga?: string;
  coachingNote: string;
}

export interface PrescribedWorkout {
  id: string;
  hunterUid: string;
  hunterName: string;
  coachUid: string;
  coachName: string;
  guildId: string;
  guildName: string;
  title: string;
  objective: string;
  exercises: PrescribedExercise[];
  status: PrescriptionStatus;
  createdAt: number;
  replaceDailyQuests?: boolean;
  replaceMissionDateKey?: string;
}

export interface ExerciseExecution {
  exerciseId: string;
  completedSets: number[];
  repsDone: number;
  durationDoneSeconds: number;
  loadDone: string;
  note: string;
}

export interface PrescriptionExecution {
  prescriptionId: string;
  hunterUid: string;
  hunterName?: string;
  coachUid: string;
  guildId: string;
  status: ExecutionStatus;
  startedAt: number;
  updatedAt: number;
  executedAt: number | null;
  submittedForReviewAt: number | null;
  completedAt: number | null;
  evaluatedAt: number | null;
  exercises: ExerciseExecution[];
  prescriptionTitle?: string;
  replaceDailyQuests?: boolean;
}

export interface PrescriptionReview {
  id: string;
  prescriptionId: string;
  hunterUid: string;
  hunterName: string;
  coachUid: string;
  coachName: string;
  guildId: string;
  prescriptionTitle: string;
  executionVersionAt: number;
  outcome: ReviewOutcome;
  executionNormal: boolean;
  feedbackNote: string;
  xpAwarded: number;
  coinsAwarded: number;
  eligibleForDrop: boolean;
  dropReason: string;
  droppedItem: RPGItem | null;
  evaluatedAt: number;
  dateKey: string;
}

export interface GuildHunter {
  uid: string;
  name: string;
  level: number;
  rankTitle: string;
  guildId: string;
}

export interface HunterPrescriptionItem {
  workout: PrescribedWorkout;
  execution: PrescriptionExecution | null;
  review: PrescriptionReview | null;
  effectiveStatus: PrescriptionStatus;
}

export interface CoachReviewQueueItem {
  workout: PrescribedWorkout | null;
  execution: PrescriptionExecution;
  hunterName: string;
  hunterLevel: number;
  hunterRankTitle: string;
  review: PrescriptionReview | null;
  effectiveStatus: ExecutionStatus;
}

export interface HunterWorkoutEvaluationRecord {
  reviewId: string;
  prescriptionId: string;
  prescriptionTitle: string;
  coachName: string;
  outcome: ReviewOutcome;
  executionNormal: boolean;
  feedbackNote: string;
  xpAwarded: number;
  coinsAwarded: number;
  droppedItemName: string | null;
  droppedItemRarity: ItemRarity | null;
  evaluatedAt: number;
  appliedAt: number;
}

export interface PrescribedRewardProgress {
  dateKey: string;
  xpEarned: number;
  dropCount: number;
}

export type PlayerWithPrescriptions = PlayerRPGState & {
  coachPrescriptionMissionId?: string;
  appliedCoachReviewIds?: string[];
  evaluatedWorkoutReviews?: HunterWorkoutEvaluationRecord[];
  prescribedRewardProgress?: PrescribedRewardProgress;
};

const CACHE_PREFIX = "@solo-fitness/prescriptions/";
const REQUEST_TIMEOUT_MS = 10_000;

function sanitize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => (item === undefined ? null : sanitize(item)));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, item]) => item !== undefined)
        .map(([key, item]) => [key, sanitize(item)])
    );
  }
  return value;
}

function withTimeout<T>(promise: Promise<T>, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), REQUEST_TIMEOUT_MS);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

export function todayKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function parsePrescriptionStatus(status: unknown): PrescriptionStatus {
  if (
    status === "in_progress" ||
    status === "executed" ||
    status === "pending_review" ||
    status === "evaluated"
  ) {
    return status;
  }
  return "assigned";
}

function parseExecutionStatus(status: unknown): ExecutionStatus {
  if (status === "executed" || status === "pending_review" || status === "evaluated") {
    return status;
  }
  return "in_progress";
}

function parseDroppedItem(value: unknown): RPGItem | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Partial<RPGItem>;
  if (typeof item.id !== "string" || typeof item.nome !== "string" || typeof item.slot !== "string") return null;
  const validRarity =
    item.raridade === "comum" || item.raridade === "raro" || item.raridade === "epico" || item.raridade === "lendario"
      ? item.raridade
      : "comum";
  return {
    id: item.id,
    nome: item.nome,
    slot: item.slot,
    raridade: validRarity,
    bonusStats: item.bonusStats && typeof item.bonusStats === "object" ? item.bonusStats : {},
    valorVenda: Number.isFinite(item.valorVenda) ? Number(item.valorVenda) : 50,
    visualId: typeof item.visualId === "string" ? item.visualId : "arma_sombra",
  };
}

function parsePrescription(value: unknown): PrescribedWorkout | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Partial<PrescribedWorkout>;
  if (
    typeof item.id !== "string" ||
    typeof item.hunterUid !== "string" ||
    typeof item.coachUid !== "string" ||
    !Array.isArray(item.exercises)
  ) {
    return null;
  }
  return {
    id: item.id,
    hunterUid: item.hunterUid,
    hunterName: typeof item.hunterName === "string" ? item.hunterName : "Caçador",
    coachUid: item.coachUid,
    coachName: typeof item.coachName === "string" ? item.coachName : "Professor",
    guildId: typeof item.guildId === "string" ? item.guildId : "",
    guildName: typeof item.guildName === "string" ? item.guildName : "Guilda",
    title: typeof item.title === "string" ? item.title : "Série prescrita",
    objective: typeof item.objective === "string" ? item.objective : "",
    exercises: item.exercises.filter((entry): entry is PrescribedExercise =>
      Boolean(entry && typeof entry === "object" && (entry as PrescribedExercise).exercise?.id)
    ),
    status: parsePrescriptionStatus(item.status),
    createdAt: Number.isFinite(item.createdAt) ? Number(item.createdAt) : 0,
    replaceDailyQuests: item.replaceDailyQuests === true,
    replaceMissionDateKey: typeof item.replaceMissionDateKey === "string" ? item.replaceMissionDateKey : undefined,
  };
}

function parseExecution(value: unknown): PrescriptionExecution | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Partial<PrescriptionExecution>;
  if (typeof item.prescriptionId !== "string" || typeof item.hunterUid !== "string" || typeof item.coachUid !== "string") {
    return null;
  }
  const updatedAt = Number.isFinite(item.updatedAt) ? Number(item.updatedAt) : Date.now();
  const completedAt = Number.isFinite(item.completedAt) ? Number(item.completedAt) : null;
  const executedAt = Number.isFinite(item.executedAt) ? Number(item.executedAt) : completedAt;
  const submittedForReviewAt = Number.isFinite(item.submittedForReviewAt)
    ? Number(item.submittedForReviewAt)
    : item.status === "pending_review" || item.status === "evaluated"
      ? updatedAt
      : null;

  return {
    prescriptionId: item.prescriptionId,
    hunterUid: item.hunterUid,
    hunterName: typeof item.hunterName === "string" ? item.hunterName : undefined,
    coachUid: item.coachUid,
    guildId: typeof item.guildId === "string" ? item.guildId : "",
    status: parseExecutionStatus(item.status),
    startedAt: Number.isFinite(item.startedAt) ? Number(item.startedAt) : Date.now(),
    updatedAt,
    executedAt,
    submittedForReviewAt,
    completedAt,
    evaluatedAt: Number.isFinite(item.evaluatedAt) ? Number(item.evaluatedAt) : null,
    exercises: Array.isArray(item.exercises)
      ? item.exercises.filter((entry): entry is ExerciseExecution =>
          Boolean(entry && typeof entry === "object" && typeof (entry as ExerciseExecution).exerciseId === "string")
        )
      : [],
    prescriptionTitle: typeof item.prescriptionTitle === "string" ? item.prescriptionTitle : undefined,
    replaceDailyQuests: item.replaceDailyQuests === true,
  };
}

function parseReview(value: unknown): PrescriptionReview | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Partial<PrescriptionReview>;
  if (
    typeof item.id !== "string" ||
    typeof item.prescriptionId !== "string" ||
    typeof item.hunterUid !== "string" ||
    typeof item.coachUid !== "string"
  ) {
    return null;
  }
  const evaluatedAt = Number.isFinite(item.evaluatedAt) ? Number(item.evaluatedAt) : Date.now();
  return {
    id: item.id,
    prescriptionId: item.prescriptionId,
    hunterUid: item.hunterUid,
    hunterName: typeof item.hunterName === "string" ? item.hunterName : "Caçador",
    coachUid: item.coachUid,
    coachName: typeof item.coachName === "string" ? item.coachName : "Professor",
    guildId: typeof item.guildId === "string" ? item.guildId : "",
    prescriptionTitle: typeof item.prescriptionTitle === "string" ? item.prescriptionTitle : "Série prescrita",
    executionVersionAt: Number.isFinite(item.executionVersionAt) ? Number(item.executionVersionAt) : evaluatedAt,
    outcome: item.outcome === "needs_adjustment" ? "needs_adjustment" : "approved",
    executionNormal: item.executionNormal === true || item.outcome === "approved",
    feedbackNote: typeof item.feedbackNote === "string" ? item.feedbackNote : "",
    xpAwarded: Math.max(0, Number.isFinite(item.xpAwarded) ? Number(item.xpAwarded) : 0),
    coinsAwarded: Math.max(0, Number.isFinite(item.coinsAwarded) ? Number(item.coinsAwarded) : 0),
    eligibleForDrop: item.eligibleForDrop === true,
    dropReason: typeof item.dropReason === "string" ? item.dropReason : "",
    droppedItem: parseDroppedItem(item.droppedItem),
    evaluatedAt,
    dateKey: typeof item.dateKey === "string" ? item.dateKey : todayKey(new Date(evaluatedAt)),
  };
}

function parseList<T>(raw: unknown, parser: (value: unknown) => T | null): T[] {
  if (!Array.isArray(raw)) return [];
  return (raw as unknown[]).map(parser).filter((entry): entry is T => entry !== null);
}

function parseStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return (raw as unknown[]).filter((entry): entry is string => typeof entry === "string");
}

export function getExecutionVersionTimestamp(execution: PrescriptionExecution): number {
  return execution.submittedForReviewAt ?? execution.updatedAt;
}

function resolveReviewForExecution(
  prescriptionId: string,
  hunterUid: string,
  execution: PrescriptionExecution | null,
  reviews: PrescriptionReview[],
): { matched: PrescriptionReview | null; latest: PrescriptionReview | null } {
  const candidates = reviews
    .filter((entry) => entry.prescriptionId === prescriptionId && entry.hunterUid === hunterUid)
    .sort((a, b) => b.evaluatedAt - a.evaluatedAt);
  const latest = candidates[0] ?? null;
  if (!execution) return { matched: null, latest };
  const versionTs = getExecutionVersionTimestamp(execution);
  const exact = candidates.find((entry) => entry.executionVersionAt === versionTs) ?? null;
  if (exact) return { matched: exact, latest };
  if (execution.status === "evaluated") return { matched: latest, latest };
  return { matched: null, latest };
}

function resolveEffectivePrescriptionStatus(
  execution: PrescriptionExecution | null,
  matchedReview: PrescriptionReview | null,
): PrescriptionStatus {
  if (!execution) return "assigned";
  if (execution.status === "pending_review" && matchedReview) return "evaluated";
  return execution.status;
}

export function hasExecutionProgress(execution: PrescriptionExecution | null): boolean {
  if (!execution) return false;
  return execution.exercises.some(
    (entry) => entry.completedSets.length > 0 || entry.repsDone > 0 || entry.durationDoneSeconds > 0
  );
}

export async function loadCoachEnabled(uid: string): Promise<boolean> {
  try {
    const snapshot = await withTimeout(getDoc(doc(db, "users", uid)), "A leitura do perfil de Professor demorou demais.");
    const active = snapshot.exists() && snapshot.data()?.coachProfile?.active === true;
    await AsyncStorage.setItem(`${CACHE_PREFIX}coach/${uid}`, JSON.stringify(active));
    return active;
  } catch (error) {
    console.warn("[prescribedWorkout] Usando papel local após falha de leitura:", error);
    try {
      return (await AsyncStorage.getItem(`${CACHE_PREFIX}coach/${uid}`)) === "true";
    } catch {
      return false;
    }
  } finally {
    console.info("[prescribedWorkout] loadCoachEnabled finalizado:", uid);
  }
}

export async function saveCoachEnabled(uid: string, active: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(`${CACHE_PREFIX}coach/${uid}`, JSON.stringify(active));
    await withTimeout(
      setDoc(doc(db, "users", uid), { coachProfile: { active, updatedAt: Date.now() } }, { merge: true }),
      "Não foi possível salvar o papel de Professor."
    );
    await withTimeout(
      setDoc(doc(db, "regionalRanking", uid), { uid, coachActive: active }, { merge: true }),
      "Não foi possível publicar o papel de Professor."
    );
  } finally {
    console.info("[prescribedWorkout] saveCoachEnabled finalizado:", uid);
  }
}

export async function loadGuildHunters(guildId: string): Promise<GuildHunter[]> {
  try {
    const snapshot = await withTimeout(
      getDocs(query(collection(db, "regionalRanking"), where("guildId", "==", guildId))),
      "A lista da guilda demorou demais."
    );
    return snapshot.docs
      .map((entry) => {
        const data = entry.data();
        const level = Number.isFinite(data.nivel) ? Number(data.nivel) : 1;
        return {
          uid: entry.id,
          name:
            typeof data.nomeExibicao === "string"
              ? data.nomeExibicao
              : typeof data.nome === "string"
                ? data.nome
                : `Caçador #${entry.id.slice(0, 6)}`,
          level,
          rankTitle: typeof data.rankTitle === "string" ? data.rankTitle : `Nível ${level}`,
          guildId,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    console.warn("[prescribedWorkout] Falha ao consultar caçadores publicados:", error);
    throw error;
  } finally {
    console.info("[prescribedWorkout] loadGuildHunters finalizado:", guildId);
  }
}

export async function savePrescribedWorkout(workout: PrescribedWorkout): Promise<void> {
  try {
    const ref = doc(db, "regionalRanking", workout.coachUid);
    const snapshot = await withTimeout(getDoc(ref), "Não foi possível carregar o perfil público do Professor.");
    const data = snapshot.exists() ? snapshot.data() : {};
    const existing = parseList(data.coachPrescriptions, parsePrescription);
    const next = [...existing.filter((entry) => entry.id !== workout.id), parsePrescription(sanitize(workout)) as PrescribedWorkout];
    const recipients = parseStringList(data.prescriptionRecipientUids);
    await withTimeout(
      setDoc(
        ref,
        {
          uid: workout.coachUid,
          coachPrescriptions: sanitize(next),
          prescriptionRecipientUids: [...new Set([...recipients, workout.hunterUid])],
        },
        { merge: true }
      ),
      "O envio da série excedeu o tempo limite."
    );
  } finally {
    console.info("[prescribedWorkout] savePrescribedWorkout finalizado:", workout.id);
  }
}

/** Séries que esta conta prescreveu (vivem no doc regionalRanking dela). */
export async function loadMyPrescriptions(coachUid: string): Promise<PrescribedWorkout[]> {
  const snapshot = await withTimeout(
    getDoc(doc(db, "regionalRanking", coachUid)),
    "Não foi possível carregar suas séries prescritas."
  );
  if (!snapshot.exists()) return [];
  return parseList(snapshot.data().coachPrescriptions, parsePrescription).sort(
    (a, b) => b.createdAt - a.createdAt
  );
}

/** Remove uma série prescrita por esta conta. */
export async function deletePrescribedWorkout(coachUid: string, prescriptionId: string): Promise<void> {
  const ref = doc(db, "regionalRanking", coachUid);
  const snapshot = await withTimeout(getDoc(ref), "Não foi possível carregar suas séries prescritas.");
  if (!snapshot.exists()) return;
  const data = snapshot.data();
  const existing = parseList(data.coachPrescriptions, parsePrescription);
  const next = existing.filter((entry) => entry.id !== prescriptionId);
  const recipients = [...new Set(next.map((entry) => entry.hunterUid))];
  await withTimeout(
    setDoc(
      ref,
      { uid: coachUid, coachPrescriptions: sanitize(next), prescriptionRecipientUids: recipients },
      { merge: true }
    ),
    "Não foi possível remover a série."
  );
}

export async function savePrescriptionExecution(execution: PrescriptionExecution): Promise<void> {
  try {
    const ref = doc(db, "regionalRanking", execution.hunterUid);
    const snapshot = await withTimeout(getDoc(ref), "Não foi possível carregar o registro do Caçador.");
    const existing = snapshot.exists() ? parseList(snapshot.data().prescriptionExecutions, parseExecution) : [];
    const normalized = parseExecution(sanitize(execution)) as PrescriptionExecution;
    const next = [...existing.filter((entry) => entry.prescriptionId !== execution.prescriptionId), normalized];
    await withTimeout(
      setDoc(ref, { uid: execution.hunterUid, prescriptionExecutions: sanitize(next) }, { merge: true }),
      "O salvamento da execução excedeu o tempo limite."
    );
    await AsyncStorage.setItem(
      `${CACHE_PREFIX}execution/${execution.hunterUid}/${execution.prescriptionId}`,
      JSON.stringify(sanitize(normalized))
    );
  } finally {
    console.info("[prescribedWorkout] savePrescriptionExecution finalizado:", execution.prescriptionId);
  }
}

export async function loadHunterPrescriptions(uid: string): Promise<HunterPrescriptionItem[]> {
  const cacheKey = `${CACHE_PREFIX}hunter/${uid}`;
  try {
    const coaches = await withTimeout(
      getDocs(query(collection(db, "regionalRanking"), where("prescriptionRecipientUids", "array-contains", uid))),
      "A leitura das séries prescritas demorou demais."
    );
    const workouts = coaches.docs.flatMap((entry) =>
      parseList(entry.data().coachPrescriptions, parsePrescription).filter((workout) => workout.hunterUid === uid)
    );
    const reviews = coaches.docs.flatMap((entry) =>
      parseList(entry.data().coachReviews, parseReview).filter((review) => review.hunterUid === uid)
    );

    const hunterSnapshot = await withTimeout(
      getDoc(doc(db, "regionalRanking", uid)),
      "A leitura do registro de execução demorou demais."
    );
    const storedExecutions = hunterSnapshot.exists()
      ? parseList(hunterSnapshot.data().prescriptionExecutions, parseExecution)
      : [];

    const executionsToSync: PrescriptionExecution[] = [];
    const results: HunterPrescriptionItem[] = workouts
      .map((workout) => {
        const storedExecution = storedExecutions.find((entry) => entry.prescriptionId === workout.id) ?? null;
        const { matched, latest } = resolveReviewForExecution(workout.id, uid, storedExecution, reviews);
        const effectiveStatus = resolveEffectivePrescriptionStatus(storedExecution, matched);
        let execution = storedExecution;
        if (storedExecution && storedExecution.status === "pending_review" && matched) {
          execution = {
            ...storedExecution,
            status: "evaluated",
            evaluatedAt: matched.evaluatedAt,
            updatedAt: Math.max(storedExecution.updatedAt, matched.evaluatedAt),
          };
          executionsToSync.push(execution);
        }
        return {
          workout,
          execution,
          review: matched ?? latest,
          effectiveStatus,
        };
      })
      .sort((a, b) => b.workout.createdAt - a.workout.createdAt);

    if (executionsToSync.length > 0) {
      const syncedMap = new Map(executionsToSync.map((item) => [item.prescriptionId, item]));
      const nextStored = storedExecutions.map((item) => syncedMap.get(item.prescriptionId) ?? item);
      void withTimeout(
        setDoc(doc(db, "regionalRanking", uid), { uid, prescriptionExecutions: sanitize(nextStored) }, { merge: true }),
        "Falha ao refletir status avaliado no registro público."
      ).catch((syncError) => console.warn("[prescribedWorkout] Falha ao atualizar execução avaliada:", syncError));
    }

    await AsyncStorage.setItem(cacheKey, JSON.stringify(sanitize(results)));
    return results;
  } catch (error) {
    console.warn("[prescribedWorkout] Usando cache das séries após falha:", error);
    try {
      const cached = await AsyncStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached) as Array<Partial<HunterPrescriptionItem>>;
        return parsed
          .filter((item): item is HunterPrescriptionItem => Boolean(item && item.workout))
          .map((item) => {
            const execution = item.execution ?? null;
            const review = item.review ?? null;
            return {
              workout: item.workout,
              execution,
              review,
              effectiveStatus: item.effectiveStatus ?? resolveEffectivePrescriptionStatus(execution, review),
            };
          });
      }
    } catch (cacheError) {
      console.warn("[prescribedWorkout] Cache ilegível:", cacheError);
    }
    throw error;
  } finally {
    console.info("[prescribedWorkout] loadHunterPrescriptions finalizado:", uid);
  }
}

export async function loadGuildReviews(
  guildId: string,
  coachUid: string,
): Promise<{ pending: CoachReviewQueueItem[]; evaluated: CoachReviewQueueItem[] }> {
  try {
    const [coachSnap, hunters] = await Promise.all([
      withTimeout(getDoc(doc(db, "regionalRanking", coachUid)), "A leitura das avaliações do Professor demorou demais."),
      loadGuildHunters(guildId),
    ]);
    const coachData = coachSnap.exists() ? coachSnap.data() : {};
    const coachPrescriptions = parseList(coachData.coachPrescriptions, parsePrescription);
    const coachReviews = parseList(coachData.coachReviews, parseReview);

    const snapshots = await Promise.all(
      hunters.map((hunter) =>
        withTimeout(getDoc(doc(db, "regionalRanking", hunter.uid)), "A leitura de uma avaliação da guilda demorou demais.")
      )
    );

    const hunterByUid = new Map(hunters.map((hunter) => [hunter.uid, hunter]));
    const pending: CoachReviewQueueItem[] = [];
    const evaluated: CoachReviewQueueItem[] = [];
    const representedReviewIds = new Set<string>();

    snapshots.forEach((snapshot) => {
      if (!snapshot.exists()) return;
      const executions = parseList(snapshot.data().prescriptionExecutions, parseExecution).filter(
        (entry) => entry.coachUid === coachUid
      );

      for (const execution of executions) {
        const hunter = hunterByUid.get(execution.hunterUid);
        const workout = coachPrescriptions.find((item) => item.id === execution.prescriptionId) ?? null;
        const { matched, latest } = resolveReviewForExecution(execution.prescriptionId, execution.hunterUid, execution, coachReviews);
        const effectiveStatus: ExecutionStatus =
          (execution.status === "pending_review" || execution.status === "evaluated") && matched
            ? "evaluated"
            : execution.status;
        if (matched) representedReviewIds.add(matched.id);

        const queueItem: CoachReviewQueueItem = {
          workout,
          execution,
          hunterName: hunter?.name ?? execution.hunterName ?? workout?.hunterName ?? `Caçador #${execution.hunterUid.slice(0, 6)}`,
          hunterLevel: hunter?.level ?? 1,
          hunterRankTitle: hunter?.rankTitle ?? "Rank E",
          review: matched ?? latest,
          effectiveStatus,
        };

        if (effectiveStatus === "pending_review") {
          pending.push(queueItem);
        } else if (effectiveStatus === "evaluated" && matched) {
          evaluated.push(queueItem);
        }
      }
    });

    for (const review of coachReviews) {
      if (representedReviewIds.has(review.id)) continue;
      const workout = coachPrescriptions.find((item) => item.id === review.prescriptionId) ?? null;
      const hunter = hunterByUid.get(review.hunterUid);
      evaluated.push({
        workout,
        execution: {
          prescriptionId: review.prescriptionId,
          hunterUid: review.hunterUid,
          hunterName: review.hunterName,
          coachUid: review.coachUid,
          guildId: review.guildId,
          status: "evaluated",
          startedAt: review.executionVersionAt,
          updatedAt: review.evaluatedAt,
          executedAt: review.executionVersionAt,
          submittedForReviewAt: review.executionVersionAt,
          completedAt: review.executionVersionAt,
          evaluatedAt: review.evaluatedAt,
          exercises: [],
          prescriptionTitle: review.prescriptionTitle,
          replaceDailyQuests: workout?.replaceDailyQuests,
        },
        hunterName: hunter?.name ?? review.hunterName,
        hunterLevel: hunter?.level ?? 1,
        hunterRankTitle: hunter?.rankTitle ?? "Rank E",
        review,
        effectiveStatus: "evaluated",
      });
    }

    pending.sort((a, b) => (b.execution.submittedForReviewAt ?? b.execution.updatedAt) - (a.execution.submittedForReviewAt ?? a.execution.updatedAt));
    evaluated.sort((a, b) => (b.review?.evaluatedAt ?? b.execution.updatedAt) - (a.review?.evaluatedAt ?? a.execution.updatedAt));
    return { pending, evaluated };
  } finally {
    console.info("[prescribedWorkout] loadGuildReviews finalizado:", guildId);
  }
}

export async function submitPrescriptionReview(params: {
  workout: PrescribedWorkout | null;
  execution: PrescriptionExecution;
  hunterName: string;
  hunterLevel: number;
  coachUid: string;
  coachName: string;
  outcome: ReviewOutcome;
  feedbackNote: string;
}): Promise<{ review: PrescriptionReview; duplicate: boolean }> {
  const { workout, execution, hunterName, hunterLevel, coachUid, coachName, outcome, feedbackNote } = params;
  const ref = doc(db, "regionalRanking", coachUid);
  const snapshot = await withTimeout(getDoc(ref), "Não foi possível carregar os dados do Professor.");
  const data = snapshot.exists() ? snapshot.data() : {};
  const existingPrescriptions = parseList(data.coachPrescriptions, parsePrescription);
  const existingReviews = parseList(data.coachReviews, parseReview);
  const recipients = parseStringList(data.prescriptionRecipientUids);

  const executionVersionAt = getExecutionVersionTimestamp(execution);
  const duplicateReview = existingReviews.find(
    (entry) =>
      entry.prescriptionId === execution.prescriptionId &&
      entry.hunterUid === execution.hunterUid &&
      entry.executionVersionAt === executionVersionAt
  );
  if (duplicateReview) return { review: duplicateReview, duplicate: true };

  const now = Date.now();
  const today = todayKey(new Date(now));
  const priorApproved = existingReviews.some(
    (entry) =>
      entry.prescriptionId === execution.prescriptionId &&
      entry.hunterUid === execution.hunterUid &&
      entry.outcome === "approved"
  );
  const dropsTodayCount = existingReviews.filter(
    (entry) => entry.hunterUid === execution.hunterUid && entry.dateKey === today && entry.droppedItem !== null
  ).length;

  const isFirstApproval = outcome === "approved" && !priorApproved;
  const replacesDaily = workout?.replaceDailyQuests === true || execution.replaceDailyQuests === true;
  const xpAwarded = isFirstApproval ? (replacesDaily ? 85 + hunterLevel * 12 : 60 + hunterLevel * 10) : 0;
  const coinsAwarded = isFirstApproval ? (replacesDaily ? 60 + hunterLevel * 6 : 40 + hunterLevel * 5) : 0;

  const totalPrescribedSets = workout
    ? workout.exercises.reduce((sum, item) => sum + Math.max(1, item.sets), 0)
    : execution.exercises.length;
  const exerciseGroups = workout ? workout.exercises.map((item) => item.exercise.grupoMuscular) : [];

  const dropRoll = rollPrescribedWorkoutDrop({
    outcome,
    exercises: execution.exercises,
    totalPrescribedSets,
    alreadyApprovedForPrescription: priorApproved,
    dropsTodayCount,
    hunterLevel,
    replaceDailyQuests: replacesDaily,
    exerciseGroups,
  });

  const review: PrescriptionReview = {
    id: `review-${execution.prescriptionId}-${executionVersionAt}-${Math.random().toString(36).slice(2, 7)}`,
    prescriptionId: execution.prescriptionId,
    hunterUid: execution.hunterUid,
    hunterName: hunterName || workout?.hunterName || execution.hunterName || "Caçador",
    coachUid,
    coachName: coachName || workout?.coachName || "Professor",
    guildId: execution.guildId || workout?.guildId || "",
    prescriptionTitle: workout?.title || execution.prescriptionTitle || "Série prescrita",
    executionVersionAt,
    outcome,
    executionNormal: outcome === "approved",
    feedbackNote: feedbackNote.trim(),
    xpAwarded,
    coinsAwarded,
    eligibleForDrop: dropRoll.eligibility.eligible,
    dropReason: dropRoll.eligibility.reason,
    droppedItem: dropRoll.item,
    evaluatedAt: now,
    dateKey: today,
  };

  const nextReviews = [review, ...existingReviews].slice(0, REVIEW_HISTORY_LIMIT);
  const nextPrescriptions = existingPrescriptions.map((item) =>
    item.id === execution.prescriptionId ? { ...item, status: "evaluated" as PrescriptionStatus } : item
  );

  await withTimeout(
    setDoc(
      ref,
      {
        uid: coachUid,
        coachPrescriptions: sanitize(nextPrescriptions),
        coachReviews: sanitize(nextReviews),
        prescriptionRecipientUids: [...new Set([...recipients, execution.hunterUid])],
      },
      { merge: true }
    ),
    "O envio da avaliação excedeu o tempo limite."
  );

  return { review, duplicate: false };
}

function awardXpAndCoins(
  state: PlayerRPGState,
  xpAmount: number,
  coinsAmount: number,
): { nivel: number; xp: number; moedas: number; leveledUp: boolean } {
  let nivel = Math.max(1, Math.floor(state.nivel || 1));
  let xp = Math.max(0, (state.xp || 0) + Math.max(0, xpAmount));
  let leveledUp = false;
  while (xp >= getXpForNextLevel(nivel)) {
    xp -= getXpForNextLevel(nivel);
    nivel += 1;
    leveledUp = true;
  }
  return {
    nivel,
    xp,
    moedas: Math.max(0, (state.moedas || 0) + Math.max(0, coinsAmount)),
    leveledUp,
  };
}

export function reconcileHunterPrescribedState(
  state: PlayerRPGState,
  prescriptions: HunterPrescriptionItem[],
): {
  state: PlayerRPGState;
  changed: boolean;
  leveledUp: boolean;
  droppedItems: RPGItem[];
  notices: string[];
} {
  const today = todayKey();
  const extended = state as PlayerWithPrescriptions;
  let nextState: PlayerWithPrescriptions = { ...extended };
  let changed = false;
  let leveledUp = false;
  const droppedItems: RPGItem[] = [];
  const notices: string[] = [];

  const appliedIds = new Set(
    Array.isArray(extended.appliedCoachReviewIds) ? extended.appliedCoachReviewIds : []
  );
  const existingEvaluations = Array.isArray(extended.evaluatedWorkoutReviews)
    ? [...extended.evaluatedWorkoutReviews]
    : [];
  const currentProgress: PrescribedRewardProgress =
    extended.prescribedRewardProgress?.dateKey === today
      ? { ...extended.prescribedRewardProgress }
      : { dateKey: today, xpEarned: 0, dropCount: 0 };

  const unappliedReviews = prescriptions
    .map((item) => ({ item, review: item.review }))
    .filter((entry): entry is { item: HunterPrescriptionItem; review: PrescriptionReview } =>
      Boolean(entry.review && !appliedIds.has(entry.review.id))
    )
    .sort((a, b) => a.review.evaluatedAt - b.review.evaluatedAt);

  for (const { item, review } of unappliedReviews) {
    appliedIds.add(review.id);
    changed = true;

    let xpGranted = 0;
    let coinsGranted = 0;
    let droppedItem: RPGItem | null = null;

    if (review.outcome === "approved") {
      const remainingXp = Math.max(0, PRESCRIBED_DAILY_XP_CAP - currentProgress.xpEarned);
      xpGranted = Math.min(review.xpAwarded, remainingXp);
      coinsGranted = review.coinsAwarded;

      const rewardUpdate = awardXpAndCoins(nextState, xpGranted, coinsGranted);
      if (rewardUpdate.leveledUp) leveledUp = true;
      currentProgress.xpEarned += xpGranted;

      const canReceiveDrop =
        review.droppedItem !== null &&
        currentProgress.dropCount < DAILY_PRESCRIBED_DROP_CAP &&
        !nextState.inventario.some((invItem) => invItem.id === review.droppedItem?.id);

      if (canReceiveDrop && review.droppedItem) {
        droppedItem = review.droppedItem;
        currentProgress.dropCount += 1;
        droppedItems.push(droppedItem);
      }

      const workoutExerciseIds = item.workout.exercises.map((entry) => entry.exercise.id);
      nextState = {
        ...nextState,
        nivel: rewardUpdate.nivel,
        xp: rewardUpdate.xp,
        moedas: rewardUpdate.moedas,
        inventario: droppedItem ? [...nextState.inventario, droppedItem] : nextState.inventario,
        recentExerciseIds: [...new Set([...(nextState.recentExerciseIds || []), ...workoutExerciseIds])].slice(-20),
      };

      const parts = [
        `Treino "${review.prescriptionTitle}" aprovado por ${review.coachName}: +${xpGranted} XP, +${coinsGranted} moedas`,
      ];
      if (rewardUpdate.leveledUp) parts.push("NÍVEL AUMENTADO!");
      if (droppedItem) parts.push(`Item obtido: ${droppedItem.nome}`);
      if (review.feedbackNote) parts.push(`Obs.: ${review.feedbackNote}`);
      notices.push(parts.join(" • "));
    } else {
      notices.push(
        `Treino "${review.prescriptionTitle}" avaliado por ${review.coachName}: ajuste solicitado.${review.feedbackNote ? ` Obs.: ${review.feedbackNote}` : ""}`
      );
    }

    const record: HunterWorkoutEvaluationRecord = {
      reviewId: review.id,
      prescriptionId: review.prescriptionId,
      prescriptionTitle: review.prescriptionTitle,
      coachName: review.coachName,
      outcome: review.outcome,
      executionNormal: review.executionNormal,
      feedbackNote: review.feedbackNote,
      xpAwarded: xpGranted,
      coinsAwarded: coinsGranted,
      droppedItemName: droppedItem?.nome ?? null,
      droppedItemRarity: droppedItem?.raridade ?? null,
      evaluatedAt: review.evaluatedAt,
      appliedAt: Date.now(),
    };
    existingEvaluations.unshift(record);
  }

  if (unappliedReviews.length > 0) {
    nextState = {
      ...nextState,
      appliedCoachReviewIds: [...appliedIds].slice(-REVIEW_HISTORY_LIMIT),
      evaluatedWorkoutReviews: existingEvaluations.slice(0, HUNTER_EVALUATION_HISTORY_LIMIT),
      prescribedRewardProgress: currentProgress,
    };
  }

  const dailyReplacements = prescriptions
    .filter(({ workout }) => workout.replaceDailyQuests === true && workout.replaceMissionDateKey === today)
    .sort((a, b) => b.workout.createdAt - a.workout.createdAt);
  const currentReplacement = dailyReplacements[0] ?? null;

  if (!currentReplacement) {
    if (nextState.coachPrescriptionMissionId) {
      const restored = generateDailyQuests(nextState.nivel);
      const restoredState = { ...nextState, desafiosDiarios: restored } as PlayerWithPrescriptions;
      delete restoredState.coachPrescriptionMissionId;
      return { state: restoredState, changed: true, leveledUp, droppedItems, notices };
    }
    return { state: nextState, changed, leveledUp, droppedItems, notices };
  }

  const { workout, effectiveStatus, review } = currentReplacement;
  const approved = effectiveStatus === "evaluated" && review?.outcome === "approved";
  const needsAdjustment = effectiveStatus === "evaluated" && review?.outcome === "needs_adjustment";
  const awaitingCoach = effectiveStatus === "executed" || effectiveStatus === "pending_review";

  const questTitle = approved
    ? `Série avaliada (Aprovada): ${workout.title}`
    : needsAdjustment
      ? `Série para ajuste: ${workout.title}`
      : `Série prescrita: ${workout.title}`;
  const questDescription = approved
    ? review?.feedbackNote || "Execução confirmada normalmente pelo Professor."
    : needsAdjustment
      ? review?.feedbackNote || "O Professor solicitou ajuste na execução. Refaça na aba Guilda."
      : awaitingCoach
        ? "Execução concluída pelo Caçador — aguardando avaliação do Professor."
        : workout.objective || "Missões diárias substituídas pela série do Professor.";

  const quest: Quest = {
    id: `coach-prescription-${workout.id}`,
    titulo: questTitle,
    descricao: questDescription,
    categoria: "forca",
    metaTexto: workout.exercises.map((item) => `${item.exercise.nome}: ${item.sets} séries`).join(" • "),
    xpRecompensa: approved ? (review?.xpAwarded ?? 0) : 0,
    moedasRecompensa: approved ? (review?.coinsAwarded ?? 0) : 0,
    chanceDropBase: 0,
    concluida: approved || awaitingCoach,
  };

  const existingQuest = nextState.desafiosDiarios[0];
  const questChanged =
    nextState.desafiosDiarios.length !== 1 ||
    existingQuest?.id !== quest.id ||
    existingQuest?.titulo !== quest.titulo ||
    existingQuest?.descricao !== quest.descricao ||
    existingQuest?.concluida !== quest.concluida ||
    existingQuest?.xpRecompensa !== quest.xpRecompensa ||
    existingQuest?.moedasRecompensa !== quest.moedasRecompensa ||
    nextState.coachPrescriptionMissionId !== workout.id;

  if (questChanged) {
    changed = true;
    nextState = {
      ...nextState,
      desafiosDiarios: [quest],
      coachPrescriptionMissionId: workout.id,
    };
  }

  return { state: nextState, changed, leveledUp, droppedItems, notices };
}

/** Keeps compatibility with existing daily-quest reconciliation callers while delegating to full hunter state reconciliation. */
export function reconcilePrescribedDailyQuests(
  state: PlayerRPGState,
  prescriptions: HunterPrescriptionItem[],
): { state: PlayerRPGState; changed: boolean } {
  const result = reconcileHunterPrescribedState(state, prescriptions);
  return { state: result.state, changed: result.changed };
}

// ---------- Modelos de série do professor (reusar sem redigitar) ----------

export interface WorkoutTemplate {
  id: string;
  coachUid: string;
  nome: string;
  objetivo?: string;
  exercicios: PrescribedExercise[];
  createdAt: number;
  updatedAt: number;
}

export interface SaveWorkoutTemplateInput {
  id?: string;
  coachUid: string;
  nome: string;
  objetivo?: string;
  exercicios: PrescribedExercise[];
}

function normalizeTemplateExercise(entry: PrescribedExercise): PrescribedExercise {
  const carga = entry.carga ?? entry.load ?? "";
  return { ...entry, load: entry.load ?? carga, carga };
}

function parseWorkoutTemplate(id: string, data: Record<string, unknown>): WorkoutTemplate | null {
  if (typeof data.coachUid !== "string" || !Array.isArray(data.exercicios)) return null;
  return {
    id,
    coachUid: data.coachUid,
    nome: typeof data.nome === "string" && data.nome ? data.nome : "Modelo de série",
    objetivo: typeof data.objetivo === "string" && data.objetivo ? data.objetivo : undefined,
    exercicios: (data.exercicios as PrescribedExercise[])
      .filter((entry) => Boolean(entry && typeof entry === "object" && entry.exercise?.id))
      .map(normalizeTemplateExercise),
    createdAt: Number.isFinite(data.createdAt) ? Number(data.createdAt) : 0,
    updatedAt: Number.isFinite(data.updatedAt) ? Number(data.updatedAt) : 0,
  };
}

/** Salva (ou atualiza, se vier `id`) um modelo de série do professor. */
export async function saveWorkoutTemplate(input: SaveWorkoutTemplateInput): Promise<WorkoutTemplate>;
export async function saveWorkoutTemplate(
  coachUid: string,
  nome: string,
  exercicios: PrescribedExercise[],
  objetivo?: string
): Promise<WorkoutTemplate>;
export async function saveWorkoutTemplate(
  inputOrCoachUid: SaveWorkoutTemplateInput | string,
  nomeArg?: string,
  exerciciosArg?: PrescribedExercise[],
  objetivoArg?: string
): Promise<WorkoutTemplate> {
  const input: SaveWorkoutTemplateInput =
    typeof inputOrCoachUid === "string"
      ? { coachUid: inputOrCoachUid, nome: nomeArg ?? "", exercicios: exerciciosArg ?? [], objetivo: objetivoArg }
      : inputOrCoachUid;
  const nome = input.nome.trim().slice(0, 80);
  if (!nome) throw new Error("Dê um nome ao modelo de série.");
  if (!input.exercicios.length) throw new Error("Adicione pelo menos um exercício ao modelo.");
  const ref = input.id
    ? doc(db, "workoutTemplates", input.id)
    : doc(collection(db, "workoutTemplates"));
  const existing = input.id ? await getDoc(ref).catch(() => null) : null;
  const now = Date.now();
  const template: WorkoutTemplate = {
    id: ref.id,
    coachUid: input.coachUid,
    nome,
    objetivo: input.objetivo?.trim().slice(0, 300) || undefined,
    exercicios: input.exercicios.slice(0, 50).map(normalizeTemplateExercise),
    createdAt:
      existing?.exists() && Number.isFinite(existing.data().createdAt)
        ? Number(existing.data().createdAt)
        : now,
    updatedAt: now,
  };
  await setDoc(ref, sanitize(template) as Record<string, unknown>);
  return template;
}

/** Modelos de série salvos pelo professor, mais recentes primeiro. */
export async function loadWorkoutTemplates(coachUid: string): Promise<WorkoutTemplate[]> {
  const snap = await getDocs(
    query(collection(db, "workoutTemplates"), where("coachUid", "==", coachUid))
  );
  return snap.docs
    .map((entry) => parseWorkoutTemplate(entry.id, entry.data()))
    .filter((entry): entry is WorkoutTemplate => entry !== null)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Apaga um modelo de série (dono ou master, pelas regras). */
export async function deleteWorkoutTemplate(templateId: string | WorkoutTemplate): Promise<void> {
  const id = typeof templateId === "string" ? templateId : templateId.id;
  await deleteDoc(doc(db, "workoutTemplates", id));
}
