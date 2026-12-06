import AsyncStorage from "@react-native-async-storage/async-storage";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../firebaseConfig";
import {
  applyDailyPenaltyIfNeeded,
  generateDailyQuests,
  getTodayKey,
  PlayerRPGState,
} from "./rpgSystem";

const LOCAL_STATE_KEY_PREFIX = "solo-fitness:player:";

type LocalPlayerSnapshot = {
  state: PlayerRPGState;
  updatedAt: number;
};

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

function localStateKey(uid: string): string {
  return `${LOCAL_STATE_KEY_PREFIX}${uid}`;
}

async function readLocalSnapshot(uid: string): Promise<LocalPlayerSnapshot | null> {
  const stored = await AsyncStorage.getItem(localStateKey(uid));
  if (!stored) return null;

  try {
    const parsed = JSON.parse(stored) as Partial<LocalPlayerSnapshot>;
    if (!parsed.state || typeof parsed.state !== "object") return null;
    return {
      state: parsed.state as PlayerRPGState,
      updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0,
    };
  } catch {
    return null;
  }
}

async function writeLocalSnapshot(
  uid: string,
  state: PlayerRPGState,
  updatedAt: number
): Promise<void> {
  await AsyncStorage.setItem(
    localStateKey(uid),
    JSON.stringify({ state, updatedAt } satisfies LocalPlayerSnapshot)
  );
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
  let localSnapshot: LocalPlayerSnapshot | null = null;
  let localReadError: unknown = null;

  try {
    localSnapshot = await readLocalSnapshot(uid);
  } catch (error: unknown) {
    localReadError = error;
  }

  let snap;
  try {
    snap = await getDoc(doc(db, "users", uid));
  } catch (error: unknown) {
    if (!localSnapshot) throw error;

    const baseState = normalizePlayerState(localSnapshot.state, regiaoPadrao);
    const { nextState, mensagemSistema } = applyDailyPenaltyIfNeeded(baseState);
    const updatedAt = Date.now();
    try {
      await writeLocalSnapshot(uid, nextState, updatedAt);
    } catch {
      // Keep using the previously cached state if local storage is temporarily unavailable.
    }

    return {
      state: nextState,
      mensagemSistema:
        mensagemSistema || "Sem conexão com a nuvem. Progresso carregado do aparelho.",
    };
  }

  const cloudData = snap.exists() ? snap.data() : undefined;
  const rawCloudState = cloudData?.rpg as Partial<PlayerRPGState> | undefined;

  if (!rawCloudState) {
    const state = localSnapshot
      ? normalizePlayerState(localSnapshot.state, regiaoPadrao)
      : createInitialPlayerState(regiaoPadrao);
    const { nextState, mensagemSistema } = applyDailyPenaltyIfNeeded(state);
    let mensagem = mensagemSistema;

    try {
      await savePlayerState(uid, nextState);
    } catch (error: unknown) {
      mensagem =
        error instanceof Error
          ? error.message
          : "Progresso salvo no aparelho, mas não foi possível sincronizar com a nuvem.";
    }

    return { state: nextState, mensagemSistema: mensagem };
  }

  const cloudUpdatedAt =
    typeof cloudData?.rpgSavedAt === "number" ? cloudData.rpgSavedAt : null;
  const localIsNewer =
    localSnapshot !== null &&
    (cloudUpdatedAt === null || localSnapshot.updatedAt > cloudUpdatedAt);
  const baseState = normalizePlayerState(
    localIsNewer ? localSnapshot!.state : rawCloudState,
    regiaoPadrao
  );
  const { nextState, mensagemSistema } = applyDailyPenaltyIfNeeded(baseState);
  const dailyStateChanged = nextState.ultimoResetDiario !== baseState.ultimoResetDiario;
  const shouldSyncCloud = localIsNewer || cloudUpdatedAt === null || dailyStateChanged;
  const updatedAt = shouldSyncCloud ? Date.now() : cloudUpdatedAt;
  let message = mensagemSistema;

  try {
    await writeLocalSnapshot(uid, nextState, updatedAt);
  } catch (error: unknown) {
    localReadError = error;
  }

  if (shouldSyncCloud) {
    try {
      await setDoc(doc(db, "users", uid), { rpg: nextState, rpgSavedAt: updatedAt }, { merge: true });
    } catch (error: unknown) {
      message =
        error instanceof Error
          ? `Progresso carregado, mas a sincronização com a nuvem falhou: ${error.message}`
          : "Progresso carregado, mas a sincronização com a nuvem falhou.";
    }
  }

  if (localReadError && !message) {
    message = "Não foi possível atualizar o salvamento local neste aparelho.";
  }

  return { state: nextState, mensagemSistema: message };
}

export async function savePlayerState(uid: string, state: PlayerRPGState): Promise<void> {
  const updatedAt = Date.now();
  const localSave = writeLocalSnapshot(uid, state, updatedAt);
  const cloudSave = setDoc(
    doc(db, "users", uid),
    { rpg: state, rpgSavedAt: updatedAt },
    { merge: true }
  );
  const [localResult, cloudResult] = await Promise.allSettled([localSave, cloudSave]);

  if (localResult.status === "rejected" && cloudResult.status === "rejected") {
    throw new Error("Não foi possível salvar o progresso neste aparelho nem na nuvem.");
  }

  if (cloudResult.status === "rejected" && localResult.status === "fulfilled") {
    const detail =
      cloudResult.reason instanceof Error ? ` ${cloudResult.reason.message}` : "";
    throw new Error(`Progresso salvo neste aparelho, mas não sincronizado com a nuvem.${detail}`);
  }

  if (localResult.status === "rejected" && cloudResult.status === "fulfilled") {
    throw new Error("Progresso sincronizado com a nuvem, mas não salvo neste aparelho.");
  }
}
