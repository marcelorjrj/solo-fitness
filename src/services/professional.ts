import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "../firebaseConfig";
import { updateGuild } from "./community";

/**
 * Verificação profissional (professor com CREF / academia com CNPJ).
 *
 * O documento fica em `professionalProfiles/{uid}` e é PRIVADO: pelas regras
 * do Firestore, só a própria pessoa e o master leem. CREF, CNPJ e foto do
 * documento nunca aparecem para outros usuários — o que os outros veem é só
 * o selo público (`professorVerificado` no perfil público, gravado pelo
 * master ao aprovar; as regras impedem a pessoa de ligar o próprio selo).
 * Ninguém se autoverifica: criar nasce "pending" e só o master aprova.
 */
export type ProfessionalType = "professor" | "academia";
export type ProfessionalStatus = "pending" | "verified" | "rejected";

export interface ProfessionalProfile {
  uid: string;
  tipo: ProfessionalType;
  nome: string;
  cref?: string;
  uf?: string;
  cnpj?: string;
  guildId?: string;
  /** Foto do documento (base64 comprimida, como as denúncias). Privada. */
  docPhotoURL?: string;
  status: ProfessionalStatus;
  rejectionReason?: string;
  createdAt: number;
  reviewedAt?: number;
  reviewedBy?: string;
}

export const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS",
  "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC",
  "SP", "SE", "TO",
];

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function toProfile(uid: string, data: Record<string, unknown>): ProfessionalProfile {
  return {
    uid,
    tipo: data.tipo === "academia" ? "academia" : "professor",
    nome: str(data.nome),
    cref: str(data.cref) || undefined,
    uf: str(data.uf) || undefined,
    cnpj: str(data.cnpj) || undefined,
    guildId: str(data.guildId) || undefined,
    docPhotoURL: str(data.docPhotoURL) || undefined,
    status:
      data.status === "verified" ? "verified" : data.status === "rejected" ? "rejected" : "pending",
    rejectionReason: str(data.rejectionReason) || undefined,
    createdAt: typeof data.createdAt === "number" ? data.createdAt : 0,
    reviewedAt: typeof data.reviewedAt === "number" ? data.reviewedAt : undefined,
    reviewedBy: str(data.reviewedBy) || undefined,
  };
}

// ---------- Validações ----------

export function onlyDigits(value: string): string {
  return value.replace(/\D/g, "");
}

/** CREF: só números, de 4 a 10 dígitos. */
export function isValidCref(value: string): boolean {
  const digits = onlyDigits(value);
  return digits.length >= 4 && digits.length <= 10;
}

export function isValidUf(value: string): boolean {
  return UFS.includes(value.trim().toUpperCase());
}

/** CNPJ com conferência dos dois dígitos verificadores. */
export function isValidCnpj(value: string): boolean {
  const cnpj = onlyDigits(value);
  if (cnpj.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(cnpj)) return false;
  const checkDigit = (length: number): number => {
    let sum = 0;
    let weight = length - 7;
    for (let i = 0; i < length; i += 1) {
      sum += Number(cnpj[i]) * weight;
      weight = weight === 2 ? 9 : weight - 1;
    }
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  return checkDigit(12) === Number(cnpj[12]) && checkDigit(13) === Number(cnpj[13]);
}

export function formatCnpj(value: string): string {
  const d = onlyDigits(value);
  if (d.length !== 14) return value;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

// ---------- Leitura ----------

export async function loadMyProfessionalProfile(uid: string): Promise<ProfessionalProfile | null> {
  const snap = await getDoc(doc(db, "professionalProfiles", uid));
  return snap.exists() ? toProfile(uid, snap.data()) : null;
}

export function subscribeMyProfessionalProfile(
  uid: string,
  callback: (profile: ProfessionalProfile | null) => void
): () => void {
  return onSnapshot(
    doc(db, "professionalProfiles", uid),
    (snap) => callback(snap.exists() ? toProfile(uid, snap.data()) : null),
    () => callback(null)
  );
}

/** Pedidos aguardando revisão (só o master consegue ler, pelas regras). */
export async function loadPendingProfessionalRequests(): Promise<ProfessionalProfile[]> {
  const snap = await getDocs(
    query(collection(db, "professionalProfiles"), where("status", "==", "pending"))
  );
  return snap.docs
    .map((entry) => toProfile(entry.id, entry.data()))
    .sort((a, b) => a.createdAt - b.createdAt);
}

// ---------- Envio do pedido ----------

export interface ProfessionalRequestInput {
  tipo: ProfessionalType;
  nome: string;
  cref?: string;
  uf?: string;
  cnpj?: string;
  guildId?: string;
  docPhotoURL?: string;
}

/**
 * Envia (ou reenvia, depois de recusado) o pedido de verificação.
 * Nasce sempre "pending" — quem aprova é o master.
 */
export async function submitProfessionalRequest(
  uid: string,
  input: ProfessionalRequestInput
): Promise<ProfessionalProfile> {
  const nome = input.nome.trim();
  if (!nome) throw new Error("Escreva seu nome completo (ou o nome da academia).");
  if (!input.docPhotoURL) {
    throw new Error(
      input.tipo === "professor"
        ? "Anexe a foto da sua carteirinha do CREF."
        : "Anexe uma foto da fachada ou do alvará da academia."
    );
  }
  if (input.docPhotoURL.length > 700_000) {
    throw new Error("A foto ficou muito grande. Tente uma foto menor.");
  }
  const profile: ProfessionalProfile = {
    uid,
    tipo: input.tipo,
    nome: nome.slice(0, 80),
    docPhotoURL: input.docPhotoURL,
    status: "pending",
    createdAt: Date.now(),
  };
  if (input.tipo === "professor") {
    if (!isValidCref(input.cref ?? "")) {
      throw new Error("Confira o número do CREF: só números, de 4 a 10 dígitos.");
    }
    if (!isValidUf(input.uf ?? "")) throw new Error("Escolha o estado (UF) do seu CREF.");
    profile.cref = onlyDigits(input.cref ?? "");
    profile.uf = (input.uf ?? "").trim().toUpperCase();
  } else {
    if (!isValidCnpj(input.cnpj ?? "")) {
      throw new Error("Esse CNPJ não confere. Confira os números e tente de novo.");
    }
    profile.cnpj = onlyDigits(input.cnpj ?? "");
    if (input.guildId) profile.guildId = input.guildId;
  }
  await setDoc(doc(db, "professionalProfiles", uid), profile);
  return profile;
}

// ---------- Revisão (master) ----------

/**
 * Master aprova ou recusa. Ao aprovar professor, liga o selo público
 * "✅ Professor verificado" (sem expor CREF/foto). Ao aprovar academia com
 * guilda ligada, libera a guilda. Recusar desliga o selo.
 */
export async function reviewProfessionalRequest(
  profile: ProfessionalProfile,
  approve: boolean,
  reason: string,
  reviewedBy: string
): Promise<void> {
  await updateDoc(doc(db, "professionalProfiles", profile.uid), {
    status: approve ? "verified" : "rejected",
    rejectionReason: approve ? "" : reason.trim().slice(0, 500) || "Documento não conferiu.",
    reviewedAt: Date.now(),
    reviewedBy,
  });
  if (profile.tipo === "professor") {
    const existing = await getDoc(doc(db, "publicProfiles", profile.uid)).catch(() => null);
    const existingName =
      existing?.exists() && typeof existing.data().displayName === "string"
        ? existing.data().displayName
        : profile.nome.slice(0, 80);
    await setDoc(
      doc(db, "publicProfiles", profile.uid),
      {
        uid: profile.uid,
        displayName: existingName,
        professorVerificado: approve,
        updatedAt: Date.now(),
      },
      { merge: true }
    ).catch(() => undefined);
  }
  if (approve && profile.tipo === "academia" && profile.guildId) {
    await updateGuild(profile.guildId, { verificationStatus: "verified" }).catch(() => undefined);
  }
}
