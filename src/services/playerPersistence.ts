import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../firebaseConfig";
import {
  applyDailyPenaltyIfNeeded,
  generateDailyQuests,
  getTodayKey,
  PlayerRPGState,
} from "./rpgSystem";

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

export async function loadAndSyncPlayerState(
  uid: string,
  regiaoPadrao = "RJ - Teresópolis"
): Promise<{
  state: PlayerRPGState;
  mensagemSistema: string | null;
}> {
  const ref = doc(db, "users", uid);
  const snap = await getDoc(ref);

  let baseState: PlayerRPGState;

  if (!snap.exists() || !snap.data()?.rpg) {
    baseState = createInitialPlayerState(regiaoPadrao);
    await setDoc(ref, { rpg: baseState }, { merge: true });
    return { state: baseState, mensagemSistema: null };
  }

  const raw = snap.data()!.rpg as Partial<PlayerRPGState>;
  const fallback = createInitialPlayerState(raw.regiao || regiaoPadrao);

  baseState = {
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

  const { nextState, mensagemSistema } = applyDailyPenaltyIfNeeded(baseState);

  if (mensagemSistema || nextState.ultimoResetDiario !== baseState.ultimoResetDiario) {
    await setDoc(ref, { rpg: nextState }, { merge: true });
  }

  return { state: nextState, mensagemSistema };
}

export async function savePlayerState(uid: string, state: PlayerRPGState): Promise<void> {
  const ref = doc(db, "users", uid);
  await setDoc(ref, { rpg: state }, { merge: true });
}
