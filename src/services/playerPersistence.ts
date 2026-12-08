import AsyncStorage from "@react-native-async-storage/async-storage";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../firebaseConfig";
import {
  applyDailyPenaltyIfNeeded,
  generateDailyQuests,
  getTodayKey,
  PlayerRPGState,
} from "./rpgSystem";

const PLAYER_CACHE_PREFIX = "@solo-fitness/player/";
const FIRESTORE_TIMEOUT_MS = 10_000;
const saveQueues = new Map<string, Promise<void>>();

type PlayerStateWithExerciseHistory = PlayerRPGState & { recentExerciseIds: string[] };

function withTimeout<T>(promise: Promise<T>, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(message)), FIRESTORE_TIMEOUT_MS);
    promise.then(
      (value) => { clearTimeout(timeout); resolve(value); },
      (error: unknown) => { clearTimeout(timeout); reject(error); }
    );
  });
}

function sanitizeForFirestore(value: unknown): unknown {
  if (value === undefined) return null;
  if (Array.isArray(value)) return value.map(sanitizeForFirestore);
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, nested]) => nested !== undefined)
        .map(([key, nested]) => [key, sanitizeForFirestore(nested)])
    );
  }
  return value;
}

function getPlayerCacheKey(uid: string): string {
  return `${PLAYER_CACHE_PREFIX}${uid}`;
}

function isPlayerState(value: unknown): value is Partial<PlayerRPGState> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function readCachedPlayerState(uid: string): Promise<PlayerRPGState | null> {
  try {
    const stored = await AsyncStorage.getItem(getPlayerCacheKey(uid));
    if (!stored) return null;
    const parsed: unknown = JSON.parse(stored);
    return isPlayerState(parsed) ? normalizePlayerState(parsed, "RJ - Teresópolis") : null;
  } catch (error) {
    console.warn("[playerPersistence] Falha ao ler cache local:", error);
    return null;
  }
}

async function cachePlayerState(uid: string, state: PlayerRPGState): Promise<void> {
  try {
    await AsyncStorage.setItem(getPlayerCacheKey(uid), JSON.stringify(sanitizeForFirestore(state)));
  } catch (error) {
    console.warn("[playerPersistence] Falha ao gravar cache local:", error);
  }
}

export function createInitialPlayerState(regiao = "RJ - Teresópolis"): PlayerRPGState {
  const nivelInicial = 1;
  return {
    regiao,
    nivel: nivelInicial,
    xp: 0,
    moedas: 100,
    stats: { forca: 10, agilidade: 10, resistencia: 10, vitalidade: 10 },
    aparencia: { corPele: "#E0AC69", cabelo: "preto", aura: "nenhuma" },
    equipados: { cabeca: null, torso: null, maos: null, pernas: null, acessorio: null },
    inventario: [],
    ultimoResetDiario: getTodayKey(),
    desafiosDiarios: generateDailyQuests(nivelInicial),
    desafioInstantaneoAtivo: null,
    recentExerciseIds: [],
  } as PlayerStateWithExerciseHistory;
}

function normalizePlayerState(raw: Partial<PlayerRPGState>, regiaoPadrao: string): PlayerRPGState {
  const fallback = createInitialPlayerState(raw.regiao || regiaoPadrao);
  const rawRecentIds = (raw as Partial<PlayerStateWithExerciseHistory>).recentExerciseIds;
  const recentExerciseIds = Array.isArray(rawRecentIds)
    ? [...new Set(rawRecentIds.filter((id): id is string => typeof id === "string" && id.length > 0))].slice(-20)
    : [];

  return {
    ...fallback,
    ...raw,
    regiao: typeof raw.regiao === "string" ? raw.regiao : fallback.regiao,
    nivel: typeof raw.nivel === "number" ? raw.nivel : fallback.nivel,
    xp: typeof raw.xp === "number" ? raw.xp : fallback.xp,
    moedas: typeof raw.moedas === "number" ? raw.moedas : fallback.moedas,
    stats: { ...fallback.stats, ...(raw.stats || {}) },
    aparencia: { ...fallback.aparencia, ...(raw.aparencia || {}) },
    equipados: { ...fallback.equipados, ...(raw.equipados || {}) },
    inventario: Array.isArray(raw.inventario) ? raw.inventario : fallback.inventario,
    desafiosDiarios:
      Array.isArray(raw.desafiosDiarios) && raw.desafiosDiarios.length > 0
        ? raw.desafiosDiarios
        : generateDailyQuests(raw.nivel || 1),
    desafioInstantaneoAtivo: raw.desafioInstantaneoAtivo ?? null,
    ultimoResetDiario: raw.ultimoResetDiario || getTodayKey(),
    recentExerciseIds,
  } as PlayerStateWithExerciseHistory;
}

export async function loadAndSyncPlayerState(
  uid: string,
  regiaoPadrao = "RJ - Teresópolis"
): Promise<{ state: PlayerRPGState; mensagemSistema: string | null }> {
  const ref = doc(db, "users", uid);
  try {
    const snap = await withTimeout(
      getDoc(ref),
      "A conexão com o servidor demorou demais. O progresso local será usado."
    );
    const cloudState = snap.exists() ? snap.data()?.rpg : null;
    let baseState: PlayerRPGState;
    if (isPlayerState(cloudState)) {
      baseState = normalizePlayerState(cloudState, regiaoPadrao);
    } else {
      baseState = (await readCachedPlayerState(uid)) || createInitialPlayerState(regiaoPadrao);
    }
    const { nextState, mensagemSistema } = applyDailyPenaltyIfNeeded(baseState);
    await cachePlayerState(uid, nextState);
    if (!isPlayerState(cloudState) || nextState.ultimoResetDiario !== baseState.ultimoResetDiario) {
      await withTimeout(
        setDoc(ref, { rpg: sanitizeForFirestore(nextState) }, { merge: true }),
        "O servidor não respondeu ao salvar o progresso inicial."
      );
    }
    return { state: nextState, mensagemSistema };
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    console.warn("[playerPersistence] Falha ao carregar/sincronizar:", code || error);
    const cachedState = await readCachedPlayerState(uid);
    const fallback = cachedState ? normalizePlayerState(cachedState, regiaoPadrao) : createInitialPlayerState(regiaoPadrao);
    const detail = error instanceof Error ? error.message : "Sem conexão ou erro de permissão da nuvem.";
    return {
      state: fallback,
      mensagemSistema: `${detail} Progresso local carregado; tente sincronizar quando a conexão voltar.`,
    };
  } finally {
    console.info("[playerPersistence] loadAndSyncPlayerState finalizado:", uid);
  }
}

export async function savePlayerState(uid: string, state: PlayerRPGState): Promise<void> {
  try {
    await cachePlayerState(uid, state);
    const ref = doc(db, "users", uid);
    const previousSave = saveQueues.get(uid) ?? Promise.resolve();
    const sanitizedState = sanitizeForFirestore(state) as PlayerRPGState;
    const currentSave = previousSave
      .catch(() => undefined)
      .then(() => withTimeout(
        setDoc(ref, { rpg: sanitizedState }, { merge: true }),
        "O salvamento na nuvem excedeu 10 segundos. Seu progresso está salvo neste dispositivo."
      ))
      .catch((error: unknown) => {
        const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
        console.error("[playerPersistence] Falha ao salvar:", code || error);
        throw error;
      });
    saveQueues.set(uid, currentSave);
    await currentSave;
  } finally {
    console.info("[playerPersistence] savePlayerState finalizado:", uid);
  }
}
