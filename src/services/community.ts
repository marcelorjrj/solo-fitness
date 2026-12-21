import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "../firebaseConfig";
import { Guild, SEED_GUILDS } from "./guildService";

/**
 * Hierarquia do app:
 *   master (conta do Marcelo) > dono da guilda/academia > professor > aluno
 *
 * Conta master confirmada pelo Marcelo. Se um dia trocar, mude aqui E em
 * firestore.rules (função isMaster).
 */
export const MASTER_EMAILS = ["marcelonogueirabarros@gmail.com"];

export function isMasterEmail(email: string | null | undefined): boolean {
  return !!email && MASTER_EMAILS.includes(email.trim().toLowerCase());
}

export type GuildRole = "owner" | "professor" | "aluno";
export type MemberStatus = "active" | "pending";

export const ROLE_LABEL: Record<GuildRole, string> = {
  owner: "Dono da academia",
  professor: "Professor",
  aluno: "Aluno",
};

export interface PublicProfile {
  uid: string;
  displayName: string;
  photoURL: string | null;
  regiao: string;
  nivel: number;
  updatedAt: number;
  /** XP total da jornada (soma no rank da guilda). */
  totalXp?: number;
  /** XP da semana atual (desafio semanal das guildas). */
  weeklyXp?: number;
  weeklyXpWeekKey?: string;
  streakDays?: number;
}

export interface GuildDoc extends Guild {
  ownerUid: string | null;
  photoURL: string | null;
  /** "pending" até o master confirmar que é uma academia de verdade. */
  verificationStatus: "pending" | "verified";
}

export interface GuildMember {
  guildId: string;
  uid: string;
  role: GuildRole;
  status: MemberStatus;
  displayName: string;
  photoURL: string | null;
  requestedAt: number;
  updatedAt: number;
  /** Aluno pediu para ser reconhecido como professor; dono/master aprova. */
  professorRequest?: boolean;
}

export interface Connection {
  pairId: string;
  members: string[];
  requestedBy: string;
  status: "pending" | "accepted";
  updatedAt: number;
}

export interface ChatMessage {
  id: string;
  senderUid: string;
  text: string;
  createdAt: number;
}

export function pairIdFor(a: string, b: string): string {
  return [a, b].sort().join("_");
}

export function memberDocId(guildId: string, uid: string): string {
  return `${guildId}_${uid}`;
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}
function num(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

// ---------- Perfil público ----------

export async function ensurePublicProfile(profile: Omit<PublicProfile, "updatedAt">): Promise<PublicProfile> {
  const ref = doc(db, "publicProfiles", profile.uid);
  const snap = await getDoc(ref);
  const existing = snap.exists() ? snap.data() : null;
  // Não sobrescreve nome/foto que a própria pessoa já editou no app.
  const next: PublicProfile = {
    uid: profile.uid,
    displayName: str(existing?.displayName) || profile.displayName,
    photoURL: typeof existing?.photoURL === "string" ? existing.photoURL : profile.photoURL,
    regiao: profile.regiao,
    nivel: profile.nivel,
    updatedAt: Date.now(),
    totalXp: profile.totalXp ?? num(existing?.totalXp),
    weeklyXp: profile.weeklyXp ?? num(existing?.weeklyXp),
    weeklyXpWeekKey: profile.weeklyXpWeekKey ?? str(existing?.weeklyXpWeekKey),
    streakDays: profile.streakDays ?? num(existing?.streakDays),
  };
  await setDoc(ref, next, { merge: true });
  return next;
}

export async function updatePublicProfile(
  uid: string,
  patch: Partial<Pick<PublicProfile, "displayName" | "photoURL">>
): Promise<void> {
  await setDoc(doc(db, "publicProfiles", uid), { ...patch, uid, updatedAt: Date.now() }, { merge: true });
}

export async function loadPublicProfiles(max = 100): Promise<PublicProfile[]> {
  const snap = await getDocs(query(collection(db, "publicProfiles"), limit(max)));
  return snap.docs
    .map((entry) => {
      const data = entry.data();
      return {
        uid: entry.id,
        displayName: str(data.displayName, `Caçador #${entry.id.slice(0, 6)}`),
        photoURL: typeof data.photoURL === "string" && data.photoURL ? data.photoURL : null,
        regiao: str(data.regiao),
        nivel: num(data.nivel, 1),
        updatedAt: num(data.updatedAt),
        totalXp: num(data.totalXp),
        weeklyXp: num(data.weeklyXp),
        weeklyXpWeekKey: str(data.weeklyXpWeekKey),
        streakDays: num(data.streakDays),
      };
    })
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

// ---------- Guildas (academias) ----------

function seedAsDoc(guild: Guild): GuildDoc {
  return { ...guild, ownerUid: null, photoURL: null, verificationStatus: "verified" };
}

/** Cria os docs das guildas iniciais (só o master consegue, pelas regras). */
export async function ensureSeedGuilds(): Promise<void> {
  await Promise.all(
    SEED_GUILDS.map(async (guild) => {
      const ref = doc(db, "guilds", guild.guildId);
      const snap = await getDoc(ref);
      if (!snap.exists()) await setDoc(ref, { ...seedAsDoc(guild), updatedAt: Date.now() });
    })
  );
}

export async function loadGuilds(): Promise<GuildDoc[]> {
  const byId = new Map<string, GuildDoc>(SEED_GUILDS.map((guild) => [guild.guildId, seedAsDoc(guild)]));
  try {
    const snap = await getDocs(collection(db, "guilds"));
    snap.docs.forEach((entry) => {
      const data = entry.data();
      const base = byId.get(entry.id);
      byId.set(entry.id, {
        guildId: entry.id,
        nome: str(data.nome, base?.nome ?? entry.id),
        regiao: str(data.regiao, base?.regiao ?? ""),
        descricao: str(data.descricao, base?.descricao ?? ""),
        ativa: data.ativa !== false,
        categoria: str(data.categoria, base?.categoria ?? "Mista"),
        ownerUid: typeof data.ownerUid === "string" ? data.ownerUid : null,
        photoURL: typeof data.photoURL === "string" && data.photoURL ? data.photoURL : null,
        verificationStatus: data.verificationStatus === "pending" ? "pending" : "verified",
      });
    });
  } catch (error) {
    console.warn("[community] Guildas do Firestore indisponíveis; usando catálogo local:", error);
  }
  return [...byId.values()].filter((guild) => guild.ativa).sort((a, b) => a.nome.localeCompare(b.nome));
}

export async function createGuild(
  ownerUid: string,
  nome: string,
  regiao: string,
  descricao: string,
  verified = false
): Promise<GuildDoc> {
  const guildId = `guilda-${ownerUid.slice(0, 6)}-${Date.now().toString(36)}`;
  const guild: GuildDoc = {
    guildId,
    nome: nome.trim(),
    regiao,
    descricao: descricao.trim(),
    ativa: true,
    categoria: "Academia",
    ownerUid,
    photoURL: null,
    // Academia criada por usuário comum só vale depois que o master verifica.
    verificationStatus: verified ? "verified" : "pending",
  };
  await setDoc(doc(db, "guilds", guildId), { ...guild, updatedAt: Date.now() });
  return guild;
}

export async function updateGuild(
  guildId: string,
  patch: Partial<Pick<GuildDoc, "nome" | "descricao" | "photoURL" | "ownerUid" | "verificationStatus">>
): Promise<void> {
  await setDoc(doc(db, "guilds", guildId), { ...patch, guildId, updatedAt: Date.now() }, { merge: true });
}

/** Master confirma que a academia é de verdade e libera a guilda. */
export async function approveGuild(guildId: string): Promise<void> {
  await updateGuild(guildId, { verificationStatus: "verified" });
}

/** Exclui a guilda e todos os vínculos de membros dela. */
export async function deleteGuild(guildId: string): Promise<void> {
  const members = await loadGuildMembers(guildId).catch(() => [] as GuildMember[]);
  await Promise.all(members.map((member) => removeGuildMember(guildId, member.uid).catch(() => undefined)));
  await deleteDoc(doc(db, "guilds", guildId));
}

// ---------- Membros e papéis ----------

function parseMember(id: string, data: Record<string, unknown>): GuildMember {
  const role = data.role === "owner" || data.role === "professor" ? data.role : "aluno";
  return {
    guildId: str(data.guildId),
    uid: str(data.uid, id.split("_").pop() ?? ""),
    role,
    status: data.status === "pending" ? "pending" : "active",
    displayName: str(data.displayName, "Caçador"),
    photoURL: typeof data.photoURL === "string" && data.photoURL ? data.photoURL : null,
    requestedAt: num(data.requestedAt),
    updatedAt: num(data.updatedAt),
    professorRequest: data.professorRequest === true,
  };
}

export async function loadGuildMembers(guildId: string): Promise<GuildMember[]> {
  const snap = await getDocs(query(collection(db, "guildMembers"), where("guildId", "==", guildId)));
  return snap.docs
    .map((entry) => parseMember(entry.id, entry.data()))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

export async function loadMyMemberships(uid: string): Promise<GuildMember[]> {
  const snap = await getDocs(query(collection(db, "guildMembers"), where("uid", "==", uid)));
  return snap.docs.map((entry) => parseMember(entry.id, entry.data()));
}

/** Todos os vínculos (para somar XP das guildas no rank regional). */
export async function loadAllGuildMembers(max = 1000): Promise<GuildMember[]> {
  const snap = await getDocs(query(collection(db, "guildMembers"), limit(max)));
  return snap.docs.map((entry) => parseMember(entry.id, entry.data()));
}

export async function loadMyGuildRole(guildId: string, uid: string): Promise<GuildMember | null> {
  const snap = await getDoc(doc(db, "guildMembers", memberDocId(guildId, uid)));
  return snap.exists() ? parseMember(snap.id, snap.data()) : null;
}

async function writeMember(member: GuildMember): Promise<void> {
  await setDoc(doc(db, "guildMembers", memberDocId(member.guildId, member.uid)), {
    ...member,
    updatedAt: Date.now(),
  });
}

/** Aluno solicita entrada (fica pendente até dono/professor/master aprovar). */
export async function requestJoinGuild(guildId: string, profile: PublicProfile): Promise<void> {
  await writeMember({
    guildId,
    uid: profile.uid,
    role: "aluno",
    status: "pending",
    displayName: profile.displayName,
    photoURL: profile.photoURL,
    requestedAt: Date.now(),
    updatedAt: Date.now(),
    professorRequest: false,
  });
}

/** Dono/professor/master adiciona alguém já como membro ativo (ou define papel). */
export async function setGuildMember(
  guildId: string,
  profile: Pick<PublicProfile, "uid" | "displayName" | "photoURL">,
  role: GuildRole,
  status: MemberStatus = "active"
): Promise<void> {
  await writeMember({
    guildId,
    uid: profile.uid,
    role,
    status,
    displayName: profile.displayName,
    photoURL: profile.photoURL,
    requestedAt: Date.now(),
    updatedAt: Date.now(),
    professorRequest: false,
  });
}

export async function approveGuildMember(member: GuildMember): Promise<void> {
  await updateDoc(doc(db, "guildMembers", memberDocId(member.guildId, member.uid)), {
    status: "active",
    updatedAt: Date.now(),
  });
}

export async function removeGuildMember(guildId: string, uid: string): Promise<void> {
  await deleteDoc(doc(db, "guildMembers", memberDocId(guildId, uid)));
}

/** Aluno pede reconhecimento como professor (dono da guilda ou master aprova). */
export async function requestProfessorRole(guildId: string, uid: string, request = true): Promise<void> {
  await updateDoc(doc(db, "guildMembers", memberDocId(guildId, uid)), {
    professorRequest: request,
    updatedAt: Date.now(),
  });
}

export function canPrescribe(role: GuildRole | null, status: MemberStatus | null, master: boolean): boolean {
  return master || (status === "active" && (role === "owner" || role === "professor"));
}

// ---------- Amizades ----------

export async function loadConnections(uid: string): Promise<Connection[]> {
  const snap = await getDocs(query(collection(db, "connections"), where("members", "array-contains", uid)));
  return snap.docs.map((entry) => {
    const data = entry.data();
    return {
      pairId: entry.id,
      members: Array.isArray(data.members) ? data.members.filter((m): m is string => typeof m === "string") : [],
      requestedBy: str(data.requestedBy),
      status: data.status === "accepted" ? "accepted" : "pending",
      updatedAt: num(data.updatedAt),
    };
  });
}

export async function requestConnection(fromUid: string, toUid: string): Promise<void> {
  const pairId = pairIdFor(fromUid, toUid);
  await setDoc(doc(db, "connections", pairId), {
    members: [fromUid, toUid].sort(),
    requestedBy: fromUid,
    status: "pending",
    updatedAt: Date.now(),
  });
}

export async function acceptConnection(pairId: string): Promise<void> {
  await updateDoc(doc(db, "connections", pairId), { status: "accepted", updatedAt: Date.now() });
}

export async function removeConnection(pairId: string): Promise<void> {
  await deleteDoc(doc(db, "connections", pairId));
}

// ---------- Mensagens ----------

export async function loadMessages(pairId: string, max = 100): Promise<ChatMessage[]> {
  const snap = await getDocs(query(collection(db, "conversations", pairId, "messages"), orderBy("createdAt", "desc"), limit(max)));
  return snap.docs
    .map((entry) => {
      const data = entry.data();
      return {
        id: entry.id,
        senderUid: str(data.senderUid),
        text: str(data.text),
        createdAt: num(data.createdAt),
      };
    })
    .sort((a, b) => a.createdAt - b.createdAt);
}

export async function sendMessage(fromUid: string, toUid: string, text: string): Promise<void> {
  const pairId = pairIdFor(fromUid, toUid);
  const clean = text.trim().slice(0, 1000);
  if (!clean) return;
  await setDoc(
    doc(db, "conversations", pairId),
    { members: [fromUid, toUid].sort(), updatedAt: Date.now(), lastMessage: clean },
    { merge: true }
  );
  await addDoc(collection(db, "conversations", pairId, "messages"), {
    senderUid: fromUid,
    text: clean,
    createdAt: Date.now(),
  });
}

// ---------- Bloqueio e denúncia ----------

export async function blockUser(uid: string, blockedUid: string): Promise<void> {
  await setDoc(doc(db, "blocks", `${uid}_${blockedUid}`), {
    uid,
    blockedUid,
    createdAt: Date.now(),
  });
  await removeConnection(pairIdFor(uid, blockedUid)).catch(() => undefined);
}

export async function unblockUser(uid: string, blockedUid: string): Promise<void> {
  await deleteDoc(doc(db, "blocks", `${uid}_${blockedUid}`));
}

export async function loadBlockedUids(uid: string): Promise<string[]> {
  const snap = await getDocs(query(collection(db, "blocks"), where("uid", "==", uid)));
  return snap.docs.map((entry) => str(entry.data().blockedUid)).filter(Boolean);
}

export async function reportUser(
  uid: string,
  reportedUid: string,
  reason: string,
  photoURL?: string | null,
  evidenceMessages?: string[]
): Promise<void> {
  await addDoc(collection(db, "reports"), {
    uid,
    reportedUid,
    reason: reason.slice(0, 1000),
    photoURL: photoURL?.trim() ? photoURL.trim().slice(0, 700000) : null,
    evidenceMessages: (evidenceMessages ?? []).slice(-10).map((text) => text.slice(0, 500)),
    createdAt: Date.now(),
  });
}

export interface UserReport {
  id: string;
  uid: string;
  reportedUid: string;
  reason: string;
  photoURL: string | null;
  evidenceMessages: string[];
  createdAt: number;
}

/** Denúncias recebidas (só o master consegue ler, pelas regras). */
export async function loadReports(max = 100): Promise<UserReport[]> {
  const snap = await getDocs(query(collection(db, "reports"), orderBy("createdAt", "desc"), limit(max)));
  return snap.docs.map((entry) => {
    const data = entry.data();
    return {
      id: entry.id,
      uid: str(data.uid),
      reportedUid: str(data.reportedUid),
      reason: str(data.reason),
      photoURL: typeof data.photoURL === "string" && data.photoURL ? data.photoURL : null,
      evidenceMessages: Array.isArray(data.evidenceMessages)
        ? data.evidenceMessages.filter((text): text is string => typeof text === "string")
        : [],
      createdAt: num(data.createdAt),
    };
  });
}

export async function deleteReport(reportId: string): Promise<void> {
  await deleteDoc(doc(db, "reports", reportId));
}

// ---------- Banimento (master) ----------

export interface UserBan {
  uid: string;
  /** null = banimento definitivo. */
  bannedUntil: number | null;
  reason: string;
  createdAt: number;
}

export function isBanActive(ban: UserBan | null): boolean {
  return !!ban && (ban.bannedUntil === null || ban.bannedUntil > Date.now());
}

export async function loadBan(uid: string): Promise<UserBan | null> {
  const snap = await getDoc(doc(db, "bans", uid));
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    uid,
    bannedUntil: typeof data.bannedUntil === "number" ? data.bannedUntil : null,
    reason: str(data.reason),
    createdAt: num(data.createdAt),
  };
}

export async function loadAllBans(): Promise<UserBan[]> {
  const snap = await getDocs(collection(db, "bans"));
  return snap.docs.map((entry) => {
    const data = entry.data();
    return {
      uid: entry.id,
      bannedUntil: typeof data.bannedUntil === "number" ? data.bannedUntil : null,
      reason: str(data.reason),
      createdAt: num(data.createdAt),
    };
  });
}

/** hours null = definitivo. */
export async function banUser(uid: string, hours: number | null, reason: string): Promise<void> {
  await setDoc(doc(db, "bans", uid), {
    uid,
    bannedUntil: hours === null ? null : Date.now() + hours * 3_600_000,
    reason: reason.slice(0, 500),
    createdAt: Date.now(),
  });
}

export async function unbanUser(uid: string): Promise<void> {
  await deleteDoc(doc(db, "bans", uid));
}
