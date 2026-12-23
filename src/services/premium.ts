import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
} from "firebase/firestore";
import { db } from "../firebaseConfig";

/**
 * Premium do Solo Fitness.
 *
 * A concessão fica em `premiumGrants/{uid}` e, pelas regras do Firestore,
 * só o master pode criar/alterar/apagar (o gateway de pagamento futuro vai
 * gravar via Admin SDK, que ignora as regras). Usuário comum lê só o
 * próprio grant — ninguém consegue se autoconceder Premium.
 * O master é Premium sempre, sem precisar de documento.
 */
export interface PremiumGrant {
  uid: string;
  plan: "premium";
  source: "master" | "gateway";
  grantedBy: string;
  createdAt: number;
  /** null = sem prazo (permanente). */
  expiresAt: number | null;
}

function toGrant(uid: string, data: Record<string, unknown> | undefined): PremiumGrant | null {
  if (!data) return null;
  return {
    uid,
    plan: "premium",
    source: data.source === "gateway" ? "gateway" : "master",
    grantedBy: typeof data.grantedBy === "string" ? data.grantedBy : "",
    createdAt: typeof data.createdAt === "number" ? data.createdAt : 0,
    expiresAt: typeof data.expiresAt === "number" ? data.expiresAt : null,
  };
}

export function isPremiumActive(grant: PremiumGrant | null | undefined): boolean {
  if (!grant) return false;
  return grant.expiresAt === null || grant.expiresAt > Date.now();
}

export async function loadPremiumGrant(uid: string): Promise<PremiumGrant | null> {
  const snap = await getDoc(doc(db, "premiumGrants", uid));
  return snap.exists() ? toGrant(uid, snap.data()) : null;
}

/** Assina o grant do usuário; chama o callback a cada mudança. Retorna o cancelamento. */
export function subscribePremiumGrant(
  uid: string,
  callback: (grant: PremiumGrant | null) => void
): () => void {
  return onSnapshot(
    doc(db, "premiumGrants", uid),
    (snap) => callback(snap.exists() ? toGrant(uid, snap.data()) : null),
    () => callback(null)
  );
}

/**
 * Concede (ou renova) Premium. Só funciona logado como master — as regras
 * do Firestore barram qualquer outro usuário. `days` null = permanente.
 * Se já houver grant ativo, o prazo novo soma a partir do vencimento atual.
 */
export async function grantPremium(
  uid: string,
  days: number | null,
  grantedBy: string
): Promise<void> {
  let expiresAt: number | null = null;
  if (days !== null) {
    const current = await loadPremiumGrant(uid).catch(() => null);
    const base =
      current && current.expiresAt !== null && current.expiresAt > Date.now()
        ? current.expiresAt
        : Date.now();
    expiresAt = base + days * 86_400_000;
  }
  const grant: PremiumGrant = {
    uid,
    plan: "premium",
    source: "master",
    grantedBy,
    createdAt: Date.now(),
    expiresAt,
  };
  await setDoc(doc(db, "premiumGrants", uid), grant);
}

export async function revokePremium(uid: string): Promise<void> {
  await deleteDoc(doc(db, "premiumGrants", uid));
}

/** Todos os grants (só o master consegue ler a coleção inteira). */
export async function loadAllPremiumGrants(): Promise<PremiumGrant[]> {
  const snap = await getDocs(collection(db, "premiumGrants"));
  return snap.docs
    .map((entry) => toGrant(entry.id, entry.data()))
    .filter((grant): grant is PremiumGrant => grant !== null);
}
