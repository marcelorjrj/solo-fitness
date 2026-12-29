import { addDoc, collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../firebaseConfig";
import { friendlyDisplayName } from "./displayName";

export type ActivityTipo = "missao" | "missao_extra" | "corrida" | "treino";

export interface ActivityInput {
  tipo: ActivityTipo;
  titulo: string;
  detalhe?: string;
  xp?: number;
  verificado?: boolean;
}

export interface Activity extends ActivityInput {
  id: string;
  uid: string;
  displayName: string;
  createdAt: number;
}

/** Nome público seguro: nunca expõe e-mail como nome. */
export function safeDisplayName(name: string | null | undefined, uid: string): string {
  return friendlyDisplayName(name, null, uid);
}

/**
 * Grava a atividade concluída. Fire-and-forget: qualquer falha (regras ainda
 * não republicadas, rede) é engolida — nunca quebra a conclusão do treino.
 */
export function recordActivity(
  uid: string,
  displayName: string | null | undefined,
  input: ActivityInput
): void {
  const titulo = input.titulo.trim().slice(0, 120);
  if (!uid || !titulo) return;
  void addDoc(collection(db, "activities"), {
    uid,
    displayName: safeDisplayName(displayName, uid),
    tipo: input.tipo,
    titulo,
    detalhe: (input.detalhe ?? "").trim().slice(0, 200),
    xp: Math.max(0, Math.min(10000, Math.round(input.xp ?? 0))),
    verificado: input.verificado === true,
    createdAt: Date.now(),
  }).catch((error) => {
    console.warn("[activities] Não foi possível gravar a atividade:", error);
  });
}

/**
 * Últimas atividades da pessoa. Query só por uid (sem índice composto) e
 * ordenação no cliente.
 */
export async function loadRecentActivities(uid: string, limite = 3): Promise<Activity[]> {
  const snap = await getDocs(query(collection(db, "activities"), where("uid", "==", uid)));
  return snap.docs
    .map((entry) => {
      const data = entry.data();
      return {
        id: entry.id,
        uid: typeof data.uid === "string" ? data.uid : uid,
        displayName: safeDisplayName(typeof data.displayName === "string" ? data.displayName : null, typeof data.uid === "string" ? data.uid : uid),
        tipo: (["missao", "missao_extra", "corrida", "treino"].includes(data.tipo)
          ? data.tipo
          : "treino") as ActivityTipo,
        titulo: typeof data.titulo === "string" ? data.titulo : "Treino",
        detalhe: typeof data.detalhe === "string" ? data.detalhe : "",
        xp: typeof data.xp === "number" ? data.xp : 0,
        verificado: data.verificado === true,
        createdAt: typeof data.createdAt === "number" ? data.createdAt : 0,
      } satisfies Activity;
    })
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, Math.max(0, limite));
}

export function activityIcon(tipo: ActivityTipo): string {
  switch (tipo) {
    case "corrida":
      return "🏃";
    case "missao_extra":
      return "⚡";
    case "missao":
      return "⚔️";
    default:
      return "🏋️";
  }
}

/** "hoje", "ontem", "há N dias" — simples pra qualquer pessoa entender. */
export function relativeDay(timestamp: number): string {
  if (!timestamp) return "";
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfDay(new Date()) - startOfDay(new Date(timestamp))) / 86_400_000);
  if (diffDays <= 0) return "hoje";
  if (diffDays === 1) return "ontem";
  if (diffDays < 30) return `há ${diffDays} dias`;
  return new Date(timestamp).toLocaleDateString();
}
