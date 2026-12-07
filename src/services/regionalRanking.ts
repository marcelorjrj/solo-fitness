import {
  collection,
  doc,
  getDocs,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { db } from "../firebaseConfig";
import { getTotalEffectiveStats, PlayerRPGState } from "./rpgSystem";

export interface RankingEntry {
  uid: string;
  nomeExibicao: string;
  regiao: string;
  nivel: number;
  xp: number;
  poderTotal: number;
  atualizadoEm: number;
}

export const REGIOES_DISPONIVEIS = [
  "RJ - Teresópolis",
  "RJ - Rio de Janeiro",
  "RJ - Nova Friburgo",
  "RJ - Petrópolis",
  "SP - São Paulo",
  "MG - Belo Horizonte",
];

export function getHunterRankTitle(nivel: number): string {
  if (nivel >= 30) return "Rank S";
  if (nivel >= 20) return "Rank A";
  if (nivel >= 12) return "Rank B";
  if (nivel >= 6) return "Rank C";
  if (nivel >= 3) return "Rank D";
  return "Rank E";
}

export async function syncRegionalRankingEntry(
  uid: string,
  state: PlayerRPGState,
  nomeExibicao?: string
): Promise<void> {
  const efetivos = getTotalEffectiveStats(state);
  const poderTotal =
    efetivos.forca + efetivos.agilidade + efetivos.resistencia + efetivos.vitalidade;

  const entry: RankingEntry = {
    uid,
    nomeExibicao: nomeExibicao?.trim() || `Caçador #${uid.slice(0, 6)}`,
    regiao: state.regiao,
    nivel: state.nivel,
    xp: state.xp,
    poderTotal,
    atualizadoEm: Date.now(),
  };

  await Promise.all([
    setDoc(doc(db, "users", uid), { rankingEntry: entry }, { merge: true }),
    setDoc(doc(db, "regional_rankings", uid), entry, { merge: true }),
  ]);
}

export async function fetchRegionalRanking(
  regiao: string,
  maxResultados = 20
): Promise<RankingEntry[]> {
  // Filtrar pela região e ordenar aqui evita exigir um índice composto no Firestore.
  const q = query(collection(db, "regional_rankings"), where("regiao", "==", regiao));
  const snapshot = await getDocs(q);
  return snapshot.docs
    .map((d) => d.data() as RankingEntry)
    .sort((a, b) => b.nivel - a.nivel || b.xp - a.xp || b.poderTotal - a.poderTotal)
    .slice(0, maxResultados);
}
