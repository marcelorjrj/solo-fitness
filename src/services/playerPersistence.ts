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
const saveQueues = new Map<string, Promise<void>>();

function getPlayerCacheKey(uid: string): string {
  return `${PLAYER_CACHE_PREFIX}${uid}`;
}

function isPlayerState(value: unknown): value is Partial<PlayerRPGState> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readCachedPlayerState(uid: string): Promise<Partial<PlayerRPGState> | null> {
  try {
    const stored = await AsyncStorage.getItem(getPlayerCacheKey(uid));
    if (!stored) return null;

    const parsed: unknown = JSON.parse(stored);
    return isPlayerState(parsed) ? parsed : null;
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
    stats: {
      forca: 10,
      agilidade: 10,
      resistencia: 10,
      vitalidade: 10,
    },
    aparencia: {
      corPele: "#E0AC69",
      cabelo: "preto",
      aura: "nenhuma",
    },
    equipados: {
      cabeca: null,
      torso: null,
      maos: null,
      pernas: null,
      acessorio: null,
    },
    inventario: [],
    ultimoResetDiario: getTodayKey(),
    desafiosDiarios: generateDailyQuests(nivelInicial),
    desafioInstantaneoAtivo: null,
  };
}

function normalizePlayerState(
  raw: Partial<PlayerRPGState>,
  regiaoPadrao: string
): PlayerRPGState {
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
): Promise<{
  state: PlayerRPGState;
  mensagemSistema: string | null;
}> {
  const ref = doc(db, "users", uid);
  let snap;

  try {
    snap = await getDoc(ref);
  } catch (error) {
    const cachedState = await readCachedPlayerState(uid);
    if (!cachedState) throw error;

    const state = normalizePlayerState(cachedState, regiaoPadrao);
    return {
      state,
      mensagemSistema:
        "Sem conexão com o servidor. Progresso local carregado; conecte-se para sincronizar.",
    };
  }

  const cloudState = snap.exists() ? snap.data()?.rpg : null;
  const cachedState = await readCachedPlayerState(uid);
  let baseState: PlayerRPGState;

  if (isPlayerState(cloudState)) {
    // O servidor é a fonte principal, mantendo a sincronização entre dispositivos.
    baseState = normalizePlayerState(cloudState, regiaoPadrao);
  } else if (cachedState) {
    // Recupera o progresso local se a ficha ainda não existe no Firestore.
    baseState = normalizePlayerState(cachedState, regiaoPadrao);
  } else {
    baseState = createInitialPlayerState(regiaoPadrao);
  }

  const { nextState, mensagemSistema } = applyDailyPenaltyIfNeeded(baseState);
  await cachePlayerState(uid, nextState);

  if (!isPlayerState(cloudState) || nextState.ultimoResetDiario !== baseState.ultimoResetDiario) {
    await setDoc(ref, { rpg: nextState }, { merge: true });
  }

  return { state: nextState, mensagemSistema };
}

export async function savePlayerState(uid: string, state: PlayerRPGState): Promise<void> {
  const ref = doc(db, "users", uid);
  const previousSave = saveQueues.get(uid) ?? Promise.resolve();

  // Serializa gravações para que um salvamento antigo não sobrescreva um mais recente.
  const currentSave = previousSave
    .catch(() => undefined)
    .then(async () => {
      try {
        await cachePlayerState(uid, state);
      } catch {
        // A gravação remota ainda deve ser tentada se o armazenamento local falhar.
      }
      await setDoc(ref, { rpg: state }, { merge: true });
    });

  saveQueues.set(uid, currentSave);
  try {
    await currentSave;
  } finally {
    if (saveQueues.get(uid) === currentSave) saveQueues.delete(uid);
  }
}
