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
const FIRESTORE_TIMEOUT_MS = 10000;
const saveQueues = new Map<string, Promise<void>>();

function withTimeout<T>(promise: Promise<T>, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(message)), FIRESTORE_TIMEOUT_MS);
    promise.then(
      (value) => {
        clearTimeout(timeout);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timeout);
        reject(error);
      }
    );
  });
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
  } catch {
    return null;
  }
}

async function cachePlayerState(uid: string, state: PlayerRPGState): Promise<void> {
  await AsyncStorage.setItem(getPlayerCacheKey(uid), JSON.stringify(state));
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
  };
}

function normalizePlayerState(raw: Partial<PlayerRPGState>, regiaoPadrao: string): PlayerRPGState {
  const fallback = createInitialPlayerState(raw.regiao || regiaoPadrao);

  return {
    ...fallback,
    ...raw,
    stats: { ...fallback.stats, ...(raw.stats || {}) },
    aparencia: { ...fallback.aparencia, ...(raw.aparencia || {}) },
    equipados: { ...fallback.equipados, ...(raw.equipados || {}) },
    inventario: Array.isArray(raw.inventario) ? raw.inventario : [],
    desafiosDiarios:
      Array.isArray(raw.desafiosDiarios) && raw.desafiosDiarios.length > 0
        ? raw.desafiosDiarios
        : generateDailyQuests(raw.nivel || 1),
    desafioInstantaneoAtivo: raw.desafioInstantaneoAtivo || null,
    ultimoResetDiario: raw.ultimoResetDiario || getTodayKey(),
  };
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
        setDoc(ref, { rpg: nextState }, { merge: true }),
        "O servidor não respondeu ao salvar o progresso inicial."
      );
    }

    return { state: nextState, mensagemSistema };
  } catch (error) {
    const cachedState = await readCachedPlayerState(uid);
    if (cachedState) {
      return {
        state: cachedState,
        mensagemSistema: error instanceof Error
          ? `${error.message} Progresso local carregado; tente sincronizar quando a conexão voltar.`
          : "Sem conexão. Progresso local carregado; tente sincronizar quando a conexão voltar.",
      };
    }
    throw error;
  }
}

export async function savePlayerState(uid: string, state: PlayerRPGState): Promise<void> {
  // Grava localmente primeiro para não perder progresso se a rede ou Firestore estiver indisponível.
  await cachePlayerState(uid, state);

  const ref = doc(db, "users", uid);
  const previousSave = saveQueues.get(uid) ?? Promise.resolve();
  const currentSave = previousSave
    .catch(() => undefined)
    .then(() => withTimeout(
      setDoc(ref, { rpg: state }, { merge: true }),
      "O salvamento na nuvem excedeu 10 segundos. Seu progresso está salvo neste dispositivo; tente novamente quando a conexão voltar."
    ));

  saveQueues.set(uid, currentSave);
  try {
    await currentSave;
  } finally {
    if (saveQueues.get(uid) === currentSave) saveQueues.delete(uid);
  }
}
