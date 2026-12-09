import AsyncStorage from "@react-native-async-storage/async-storage";
import { collection, doc, getDoc, getDocs, query, setDoc, where } from "firebase/firestore";
import { db } from "../firebaseConfig";
import { Exercise } from "./exerciseCatalog";

export type PrescriptionStatus = "assigned" | "in_progress" | "pending_review";

export interface PrescribedExercise {
  exercise: Exercise;
  sets: number;
  reps: number;
  durationSeconds: number;
  load: string;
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
  coachUid: string;
  guildId: string;
  status: "in_progress" | "pending_review";
  startedAt: number;
  updatedAt: number;
  completedAt: number | null;
  exercises: ExerciseExecution[];
}

export interface GuildHunter {
  uid: string;
  name: string;
  level: number;
  rankTitle: string;
  guildId: string;
}

const CACHE_PREFIX = "@solo-fitness/prescriptions/";
const REQUEST_TIMEOUT_MS = 10_000;

function sanitize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => item === undefined ? null : sanitize(item));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).map(([key, item]) => [key, sanitize(item)]));
  }
  return value;
}

function withTimeout<T>(promise: Promise<T>, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), REQUEST_TIMEOUT_MS);
    promise.then((value) => { clearTimeout(timer); resolve(value); }, (error: unknown) => { clearTimeout(timer); reject(error); });
  });
}

function parsePrescription(value: unknown): PrescribedWorkout | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Partial<PrescribedWorkout>;
  if (typeof item.id !== "string" || typeof item.hunterUid !== "string" || typeof item.coachUid !== "string" || !Array.isArray(item.exercises)) return null;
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
    exercises: item.exercises.filter((entry): entry is PrescribedExercise => Boolean(entry && typeof entry === "object" && (entry as PrescribedExercise).exercise?.id)),
    status: item.status === "pending_review" || item.status === "in_progress" ? item.status : "assigned",
    createdAt: Number.isFinite(item.createdAt) ? Number(item.createdAt) : 0,
  };
}

function parseExecution(value: unknown): PrescriptionExecution | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Partial<PrescriptionExecution>;
  if (typeof item.prescriptionId !== "string" || typeof item.hunterUid !== "string" || typeof item.coachUid !== "string") return null;
  return {
    prescriptionId: item.prescriptionId,
    hunterUid: item.hunterUid,
    coachUid: item.coachUid,
    guildId: typeof item.guildId === "string" ? item.guildId : "",
    status: item.status === "pending_review" ? "pending_review" : "in_progress",
    startedAt: Number.isFinite(item.startedAt) ? Number(item.startedAt) : Date.now(),
    updatedAt: Number.isFinite(item.updatedAt) ? Number(item.updatedAt) : Date.now(),
    completedAt: Number.isFinite(item.completedAt) ? Number(item.completedAt) : null,
    exercises: Array.isArray(item.exercises) ? item.exercises.filter((entry): entry is ExerciseExecution => Boolean(entry && typeof entry === "object" && typeof (entry as ExerciseExecution).exerciseId === "string")) : [],
  };
}

export async function loadCoachEnabled(uid: string): Promise<boolean> {
  try {
    const cached = await AsyncStorage.getItem(`${CACHE_PREFIX}coach/${uid}`);
    const snapshot = await withTimeout(getDoc(doc(db, "users", uid)), "A leitura do perfil de Professor demorou demais.");
    const enabled = snapshot.exists() && snapshot.data()?.coachProfile?.active === true;
    await AsyncStorage.setItem(`${CACHE_PREFIX}coach/${uid}`, JSON.stringify(enabled));
    return enabled;
  } catch (error) {
    console.warn("[prescribedWorkout] Usando papel local após falha de leitura:", error);
    try { return (await AsyncStorage.getItem(`${CACHE_PREFIX}coach/${uid}`)) === "true"; } catch { return false; }
  }
}

export async function saveCoachEnabled(uid: string, active: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(`${CACHE_PREFIX}coach/${uid}`, JSON.stringify(active));
    await withTimeout(setDoc(doc(db, "users", uid), { coachProfile: { active, updatedAt: Date.now() } }, { merge: true }), "Não foi possível salvar o papel de Professor.");
    await withTimeout(setDoc(doc(db, "regionalRanking", uid), { uid, coachActive: active }, { merge: true }), "Não foi possível publicar o papel de Professor.");
  } finally {
    console.info("[prescribedWorkout] saveCoachEnabled finalizado:", uid);
  }
}

export async function loadGuildHunters(guildId: string): Promise<GuildHunter[]> {
  try {
    const snapshot = await withTimeout(getDocs(query(collection(db, "regionalRanking"), where("guildId", "==", guildId))), "A lista da guilda demorou demais.");
    return snapshot.docs.map((entry) => {
      const data = entry.data();
      const level = Number.isFinite(data.nivel) ? Number(data.nivel) : 1;
      return { uid: entry.id, name: typeof data.nomeExibicao === "string" ? data.nomeExibicao : typeof data.nome === "string" ? data.nome : `Caçador #${entry.id.slice(0, 6)}`, level, rankTitle: typeof data.rankTitle === "string" ? data.rankTitle : `Nível ${level}`, guildId };
    }).sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    console.warn("[prescribedWorkout] Falha ao consultar caçadores publicados:", error);
    throw error;
  } finally {
    console.info("[prescribedWorkout] loadGuildHunters finalizado:", guildId);
  }
}

export async function savePrescribedWorkout(workout: PrescribedWorkout): Promise<void> {
  const ref = doc(db, "regionalRanking", workout.coachUid);
  try {
    const snapshot = await withTimeout(getDoc(ref), "Não foi possível carregar o perfil público do Professor.");
    const data = snapshot.exists() ? snapshot.data() : {};
    const existing = Array.isArray(data.coachPrescriptions) ? data.coachPrescriptions.map(parsePrescription).filter((item): item is PrescribedWorkout => Boolean(item)) : [];
    const next = [...existing.filter((item) => item.id !== workout.id), parsePrescription(sanitize(workout)) as PrescribedWorkout];
    const recipients = Array.isArray(data.prescriptionRecipientUids) ? data.prescriptionRecipientUids.filter((uid): uid is string => typeof uid === "string") : [];
    await withTimeout(setDoc(ref, { uid: workout.coachUid, coachPrescriptions: sanitize(next), prescriptionRecipientUids: [...new Set([...recipients, workout.hunterUid])] }, { merge: true }), "O envio da série excedeu o tempo limite.");
  } finally {
    console.info("[prescribedWorkout] savePrescribedWorkout finalizado:", workout.id);
  }
}

export async function loadHunterPrescriptions(uid: string): Promise<{ workout: PrescribedWorkout; execution: PrescriptionExecution | null }[]> {
  const cacheKey = `${CACHE_PREFIX}hunter/${uid}`;
  try {
    const snapshot = await withTimeout(getDocs(query(collection(db, "regionalRanking"), where("prescriptionRecipientUids", "array-contains", uid))), "A leitura das séries prescritas demorou demais.");
    const results: { workout: PrescribedWorkout; execution: PrescriptionExecution | null }[] = [];
    snapshot.docs.forEach((entry) => {
      const data = entry.data();
      const prescriptions = Array.isArray(data.coachPrescriptions) ? data.coachPrescriptions.map(parsePrescription).filter((item): item is PrescribedWorkout => Boolean(item && item.hunterUid === uid)) : [];
      const executions = Array.isArray(data.prescriptionExecutions) ? data.prescriptionExecutions.map(parseExecution).filter((item): item is PrescriptionExecution => Boolean(item)) : [];
      prescriptions.forEach((workout) => results.push({ workout, execution: executions.find((item) => item.prescriptionId === workout.id) ?? null }));
    });
    results.sort((a, b) => b.workout.createdAt - a.workout.createdAt);
    await AsyncStorage.setItem(cacheKey, JSON.stringify(sanitize(results)));
    return results;
  } catch (error) {
    console.warn("[prescribedWorkout] Usando cache das séries após falha:", error);
    try {
      const cached = await AsyncStorage.getItem(cacheKey);
      if (cached) return JSON.parse(cached) as { workout: PrescribedWorkout; execution: PrescriptionExecution | null }[];
    } catch (cacheError) { console.warn("[prescribedWorkout] Cache ilegível:", cacheError); }
    throw error;
  } finally {
    console.info("[prescribedWorkout] loadHunterPrescriptions finalizado:", uid);
  }
}

export async function savePrescriptionExecution(execution: PrescriptionExecution): Promise<void> {
  const ref = doc(db, "regionalRanking", execution.hunterUid);
  try {
    const snapshot = await withTimeout(getDoc(ref), "Não foi possível carregar o registro do Caçador.");
    const data = snapshot.exists() ? snapshot.data() : {};
    const existing = Array.isArray(data.prescriptionExecutions) ? data.prescriptionExecutions.map(parseExecution).filter((item): item is PrescriptionExecution => Boolean(item)) : [];
    const next = [...existing.filter((item) => item.prescriptionId !== execution.prescriptionId), parseExecution(sanitize(execution)) as PrescriptionExecution];
    await withTimeout(setDoc(ref, { uid: execution.hunterUid, prescriptionExecutions: sanitize(next) }, { merge: true }), "O salvamento da execução excedeu o tempo limite.");
    await AsyncStorage.setItem(`${CACHE_PREFIX}execution/${execution.hunterUid}/${execution.prescriptionId}`, JSON.stringify(sanitize(execution)));
  } finally {
    console.info("[prescribedWorkout] savePrescriptionExecution finalizado:", execution.prescriptionId);
  }
}

export async function loadGuildReviews(guildId: string, coachUid: string): Promise<PrescriptionExecution[]> {
  const hunters = await loadGuildHunters(guildId);
  if (hunters.length === 0) return [];
  const snapshots = await Promise.all(hunters.map((hunter) => getDoc(doc(db, "regionalRanking", hunter.uid))));
  return snapshots.flatMap((snapshot) => snapshot.exists() && Array.isArray(snapshot.data().prescriptionExecutions) ? snapshot.data().prescriptionExecutions.map(parseExecution).filter((item): item is PrescriptionExecution => Boolean(item && item.coachUid === coachUid && item.status === "pending_review")) : []).sort((a, b) => b.updatedAt - a.updatedAt);
}
