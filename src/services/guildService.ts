import AsyncStorage from "@react-native-async-storage/async-storage";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../firebaseConfig";

export interface Guild {
  guildId: string;
  nome: string;
  regiao: string;
  descricao: string;
  ativa: boolean;
  categoria: string;
}

export interface GuildMembership {
  guildId: string;
  guildNome: string;
  guildRegiao: string;
  guildJoinedAt: number;
}

// Guilds are an app seed: no guild collection, extra index, or broader Firestore permission is required.
export const SEED_GUILDS: Guild[] = [
  { guildId: "rj-teresopolis-serra", nome: "Lobos da Serra", regiao: "RJ - Teresópolis", descricao: "Treino consistente nas montanhas. Força, cardio e comunidade.", ativa: true, categoria: "Mista" },
  { guildId: "rj-teresopolis-ascensao", nome: "Ascensão Teresópolis", regiao: "RJ - Teresópolis", descricao: "Pequenos passos, evolução diária.", ativa: true, categoria: "Condicionamento" },
  { guildId: "rj-rio-praia", nome: "Legião da Orla", regiao: "RJ - Rio de Janeiro", descricao: "Corrida, calistenia e treino ao ar livre.", ativa: true, categoria: "Cardio" },
  { guildId: "rj-rio-ferro", nome: "Forja Carioca", regiao: "RJ - Rio de Janeiro", descricao: "Disciplina e força para superar limites.", ativa: true, categoria: "Força" },
  { guildId: "rj-friburgo-neblina", nome: "Guardiões da Neblina", regiao: "RJ - Nova Friburgo", descricao: "Uma guilda para quem cresce em qualquer clima.", ativa: true, categoria: "Mista" },
  { guildId: "rj-petropolis-imperial", nome: "Ordem Imperial", regiao: "RJ - Petrópolis", descricao: "Treino com propósito e apoio mútuo.", ativa: true, categoria: "Mista" },
  { guildId: "sp-paulista-vanguarda", nome: "Vanguarda Paulista", regiao: "SP - São Paulo", descricao: "Constância urbana, resultado extraordinário.", ativa: true, categoria: "Mista" },
  { guildId: "mg-horizonte", nome: "Horizonte de Minas", regiao: "MG - Belo Horizonte", descricao: "Evolução compartilhada, um treino de cada vez.", ativa: true, categoria: "Mista" },
];

const CACHE_PREFIX = "@solo-fitness/guild/";
const REQUEST_TIMEOUT_MS = 8_000;

function sanitizeMembership(value: unknown): GuildMembership | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Partial<GuildMembership>;
  if (typeof item.guildId !== "string" || typeof item.guildNome !== "string" || typeof item.guildRegiao !== "string") return null;
  return { guildId: item.guildId, guildNome: item.guildNome, guildRegiao: item.guildRegiao, guildJoinedAt: Number.isFinite(item.guildJoinedAt) ? Number(item.guildJoinedAt) : 0 };
}
function withTimeout<T>(promise: Promise<T>, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => { const timer = setTimeout(() => reject(new Error(message)), REQUEST_TIMEOUT_MS); promise.then((value) => { clearTimeout(timer); resolve(value); }, (error: unknown) => { clearTimeout(timer); reject(error); }); });
}

export async function readCachedGuildMembership(uid: string): Promise<GuildMembership | null> {
  try { const value = await AsyncStorage.getItem(`${CACHE_PREFIX}${uid}`); return value ? sanitizeMembership(JSON.parse(value)) : null; }
  catch (error) { console.warn("[guildService] Falha ao ler cache local:", error); return null; }
}
export async function loadGuildMembership(uid: string): Promise<GuildMembership | null> {
  const cached = await readCachedGuildMembership(uid);
  try {
    const snapshot = await withTimeout(getDoc(doc(db, "users", uid)), "A leitura da guilda demorou demais.");
    const membership = snapshot.exists() ? sanitizeMembership(snapshot.data()?.guildMembership) : null;
    await AsyncStorage.setItem(`${CACHE_PREFIX}${uid}`, JSON.stringify(membership));
    return membership;
  } catch (error) { console.warn("[guildService] Usando vínculo local após falha de leitura:", error); return cached; }
}

/** Writes only the authenticated player's own user and regional-ranking documents. */
export async function saveGuildMembership(uid: string, membership: GuildMembership | null): Promise<void> {
  const clean = sanitizeMembership(membership);
  try {
    await AsyncStorage.setItem(`${CACHE_PREFIX}${uid}`, JSON.stringify(clean));
    await withTimeout(setDoc(doc(db, "users", uid), { guildMembership: clean }, { merge: true }), "O salvamento da guilda demorou demais. O vínculo foi mantido neste dispositivo. Tente sincronizar novamente.");
    // Publish only guild metadata on the player's own ranking record; never read/write another user's private profile.
    try {
      const rankingRef = doc(db, "regionalRanking", uid);
      const rankingSnapshot = await withTimeout(getDoc(rankingRef), "A leitura do ranking para atualizar a guilda demorou demais.");
      if (rankingSnapshot.exists()) {
        await withTimeout(setDoc(rankingRef, { uid, guildId: clean?.guildId ?? null, guildName: clean?.guildNome ?? null, guildRegiao: clean?.guildRegiao ?? null }, { merge: true }), "A publicação da guilda no ranking demorou demais.");
      }
    } catch (rankingError) {
      // Guild membership is already saved in the user's own profile. The ranking sync will publish this data later.
      console.warn("[guildService] Vínculo salvo; metadados do ranking serão sincronizados depois:", rankingError);
    }
  } catch (error) { console.warn("[guildService] Falha ao salvar vínculo da guilda:", error); throw error; }
  finally { console.info("[guildService] saveGuildMembership finalizado:", uid); }
}

export function createGuildMembership(guild: Guild, now = Date.now()): GuildMembership {
  return { guildId: guild.guildId, guildNome: guild.nome, guildRegiao: guild.regiao, guildJoinedAt: now };
}
