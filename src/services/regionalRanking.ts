import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { db } from "../firebaseConfig";
import { getTotalEffectiveStats, PlayerRPGState } from "./rpgSystem";
import { GuildMembership } from "./guildService";

export interface RankingEntry {
  uid: string;
  nome: string;
  regiao: string;
  nivel: number;
  xp: number;
  rankTitle: string;
  updatedAt: number;
  poderTotal: number;
  nomeExibicao: string;
  guildId?: string | null;
  guildName?: string | null;
  guildRegiao?: string | null;
}

export const REGIOES_DISPONIVEIS = ["RJ - Teresópolis", "RJ - Rio de Janeiro", "RJ - Nova Friburgo", "RJ - Petrópolis", "SP - São Paulo", "MG - Belo Horizonte"];
export function getHunterRankTitle(nivel: number): string {
  if (nivel >= 30) return "Rank S";
  if (nivel >= 20) return "Rank A";
  if (nivel >= 12) return "Rank B";
  if (nivel >= 6) return "Rank C";
  if (nivel >= 3) return "Rank D";
  return "Rank E";
}
function sanitizeRankingEntry(entry: RankingEntry): RankingEntry {
  return Object.fromEntries(Object.entries(entry).filter(([, value]) => value !== undefined)) as RankingEntry;
}
const RANKING_TIMEOUT_MS = 10_000;
function withRankingTimeout<T>(promise: Promise<T>, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => { const timeout = setTimeout(() => reject(new Error(message)), RANKING_TIMEOUT_MS); promise.then((value) => { clearTimeout(timeout); resolve(value); }, (error: unknown) => { clearTimeout(timeout); reject(error); }); });
}

export async function syncRegionalRankingEntry(uid: string, state: PlayerRPGState, nomeExibicao?: string): Promise<void> {
  try {
    const efetivos = getTotalEffectiveStats(state);
    const poderTotal = efetivos.forca + efetivos.agilidade + efetivos.resistencia + efetivos.vitalidade;
    const name = nomeExibicao?.trim() || `Caçador #${uid.slice(0, 6)}`;
    // This is the authenticated player's own profile (allowed by existing rules). Read failure must not block ranking sync.
    let membership: GuildMembership | null = null;
    try {
      const profile = await withRankingTimeout(getDoc(doc(db, "users", uid)), "A leitura do vínculo da guilda demorou demais.");
      const raw = profile.exists() ? profile.data()?.guildMembership : null;
      if (raw && typeof raw.guildId === "string" && typeof raw.guildNome === "string" && typeof raw.guildRegiao === "string") membership = raw as GuildMembership;
    } catch (membershipError) { console.warn("[regionalRanking] Vínculo indisponível; sincronizando dados básicos:", membershipError); }

    const entry = sanitizeRankingEntry({
      uid, nome: name, nomeExibicao: name, regiao: state.regiao, nivel: state.nivel, xp: state.xp,
      rankTitle: getHunterRankTitle(state.nivel), poderTotal, updatedAt: Date.now(),
      guildId: membership?.guildId ?? null,
      guildName: membership?.guildNome ?? null,
      guildRegiao: membership?.guildRegiao ?? null,
    });
    // Public ranking remains the only cross-user readable collection. The private user profile is still owner-only.
    await withRankingTimeout(Promise.all([
      setDoc(doc(db, "users", uid), { rankingEntry: entry }, { merge: true }),
      setDoc(doc(db, "regionalRanking", uid), entry, { merge: true }),
    ]).then(() => undefined), "O ranking regional excedeu 10 segundos para sincronizar.");
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    console.error("[regionalRanking] Falha ao sincronizar entrada:", code || error);
  } finally { console.info("[regionalRanking] syncRegionalRankingEntry finalizado:", uid); }
}

export async function fetchRegionalRanking(regiao: string, maxResultados = 20): Promise<RankingEntry[]> {
  try {
    const snapshot = await withRankingTimeout(getDocs(query(collection(db, "regionalRanking"), where("regiao", "==", regiao))), "A consulta do ranking excedeu 10 segundos.");
    return snapshot.docs.map((snapshotDoc) => {
      const data = snapshotDoc.data(); const nivel = typeof data.nivel === "number" ? data.nivel : 1;
      const nome = typeof data.nome === "string" ? data.nome : typeof data.nomeExibicao === "string" ? data.nomeExibicao : "Caçador";
      return sanitizeRankingEntry({
        uid: typeof data.uid === "string" ? data.uid : snapshotDoc.id, nome,
        nomeExibicao: typeof data.nomeExibicao === "string" ? data.nomeExibicao : nome,
        regiao: typeof data.regiao === "string" ? data.regiao : regiao, nivel,
        xp: typeof data.xp === "number" ? data.xp : 0,
        rankTitle: typeof data.rankTitle === "string" ? data.rankTitle : getHunterRankTitle(nivel),
        updatedAt: typeof data.updatedAt === "number" ? data.updatedAt : 0,
        poderTotal: typeof data.poderTotal === "number" ? data.poderTotal : 0,
        guildId: typeof data.guildId === "string" ? data.guildId : null,
        guildName: typeof data.guildName === "string" ? data.guildName : null,
        guildRegiao: typeof data.guildRegiao === "string" ? data.guildRegiao : null,
      });
    }).sort((a, b) => b.nivel - a.nivel || b.xp - a.xp || b.poderTotal - a.poderTotal || b.updatedAt - a.updatedAt || a.uid.localeCompare(b.uid)).slice(0, Math.max(0, maxResultados));
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    console.error("[regionalRanking] Falha ao buscar ranking:", code || error); throw error;
  } finally { console.info("[regionalRanking] fetchRegionalRanking finalizado:", regiao); }
}
