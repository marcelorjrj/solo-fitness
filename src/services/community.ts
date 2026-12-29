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
import type { EquipmentSlot, ItemRarity, PlayerRPGState } from "./rpgSystem";
import { friendlyDisplayName, isEmailLike } from "./displayName";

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
  inviteCode?: string;
  /** Selo público ligado só pelo master ao aprovar o CREF. */
  professorVerificado?: boolean;
  /** Avatar público: sexo, aura e raridade de cada slot equipado. */
  avatarSexo?: "masculino" | "feminino" | null;
  avatarAura?: string | null;
  avatarEquipados?: Record<EquipmentSlot, ItemRarity | null> | null;
  /** Cosméticos equipados da loja (kind -> valor), p/ outros verem o avatar. */
  avatarCosmeticos?: Record<string, string>;
}

/** Campos públicos do avatar a partir do estado do jogador. */
export function avatarFieldsFromPlayer(
  state: PlayerRPGState
): Pick<PublicProfile, "avatarSexo" | "avatarAura" | "avatarEquipados" | "avatarCosmeticos"> {
  const rarity = (slot: EquipmentSlot): ItemRarity | null =>
    state.equipados[slot]?.raridade ?? null;
  return {
    avatarSexo: state.aparencia.sexo ?? "masculino",
    avatarAura: state.aparencia.aura || "azul_sistema",
    avatarEquipados: {
      cabeca: rarity("cabeca"),
      torso: rarity("torso"),
      maos: rarity("maos"),
      pernas: rarity("pernas"),
      acessorio: rarity("acessorio"),
    },
    avatarCosmeticos: { ...(state.equippedCosmetics ?? {}) },
  };
}

function parseAvatarCosmeticos(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const out: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (typeof entry === "string" && key.length <= 40) out[key] = entry.slice(0, 80);
    if (Object.keys(out).length >= 20) break;
  }
  return Object.keys(out).length ? out : undefined;
}

const RARITIES: ItemRarity[] = ["comum", "raro", "epico", "lendario"];
function parseAvatarEquipados(
  value: unknown
): Record<EquipmentSlot, ItemRarity | null> | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string, unknown>;
  const rarity = (slot: EquipmentSlot): ItemRarity | null =>
    RARITIES.includes(data[slot] as ItemRarity) ? (data[slot] as ItemRarity) : null;
  return {
    cabeca: rarity("cabeca"),
    torso: rarity("torso"),
    maos: rarity("maos"),
    pernas: rarity("pernas"),
    acessorio: rarity("acessorio"),
  };
}

export type GuildKind = "academia" | "comunidade";

export interface GuildDoc extends Guild {
  ownerUid: string | null;
  photoURL: string | null;
  /** "pending" até o master conferir os dados da academia. */
  verificationStatus: "pending" | "verified";
  /**
   * "academia" (com CNPJ, prescreve treino) ou "comunidade" (grupo sem CNPJ:
   * só social/desafio, sem prescrição). Guildas antigas = academia.
   */
  kind: GuildKind;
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
    displayName: friendlyDisplayName(
      isEmailLike(str(existing?.displayName)) ? profile.displayName : str(existing?.displayName) || profile.displayName,
      isEmailLike(str(existing?.displayName)) ? str(existing?.displayName) : profile.displayName,
      profile.uid
    ),
    photoURL: typeof existing?.photoURL === "string" ? existing.photoURL : profile.photoURL,
    regiao: profile.regiao,
    nivel: profile.nivel,
    updatedAt: Date.now(),
    totalXp: profile.totalXp ?? num(existing?.totalXp),
    weeklyXp: profile.weeklyXp ?? num(existing?.weeklyXp),
    weeklyXpWeekKey: profile.weeklyXpWeekKey ?? str(existing?.weeklyXpWeekKey),
    streakDays: profile.streakDays ?? num(existing?.streakDays),
    inviteCode: profile.uid.slice(0, 8).toUpperCase(),
    avatarSexo:
      profile.avatarSexo ??
      (existing?.avatarSexo === "feminino" || existing?.avatarSexo === "masculino"
        ? existing.avatarSexo
        : null),
    avatarAura: profile.avatarAura ?? (typeof existing?.avatarAura === "string" ? existing.avatarAura : null),
    avatarEquipados: profile.avatarEquipados ?? parseAvatarEquipados(existing?.avatarEquipados),
    avatarCosmeticos: profile.avatarCosmeticos ?? parseAvatarCosmeticos(existing?.avatarCosmeticos) ?? {},
  };
  await setDoc(ref, next, { merge: true });
  return next;
}

export async function updatePublicProfile(
  uid: string,
  patch: Partial<Pick<PublicProfile, "displayName" | "photoURL">>
): Promise<void> {
  const cleanPatch = patch.displayName !== undefined
    ? { ...patch, displayName: friendlyDisplayName(patch.displayName, patch.displayName, uid) }
    : patch;
  await setDoc(doc(db, "publicProfiles", uid), { ...cleanPatch, uid, updatedAt: Date.now() }, { merge: true });
}

/**
 * E-mail privado da conta: fica em users/{uid}, que as regras só deixam
 * ler o próprio dono ou o master. NUNCA gravar em publicProfiles
 * (legível por qualquer usuário logado).
 */
export async function syncPrivateEmail(uid: string, email: string | null | undefined): Promise<void> {
  const clean = (email ?? "").trim().toLowerCase();
  if (!uid || !clean) return;
  await setDoc(doc(db, "users", uid), { email: clean, emailUpdatedAt: Date.now() }, { merge: true });
}

/** Só o master consegue ler users/ inteiro pelas regras; usar só para ele. */
export async function loadMasterEmails(): Promise<Record<string, string>> {
  const snap = await getDocs(collection(db, "users"));
  const emails: Record<string, string> = {};
  snap.docs.forEach((entry) => {
    const email = entry.data()?.email;
    if (typeof email === "string" && email.includes("@")) emails[entry.id] = email;
  });
  return emails;
}

export async function loadPublicProfiles(max = 100): Promise<PublicProfile[]> {
  const snap = await getDocs(query(collection(db, "publicProfiles"), limit(max)));
  return snap.docs
    .map((entry) => {
      const data = entry.data();
      return {
        uid: entry.id,
        displayName: friendlyDisplayName(str(data.displayName), str(data.displayName), entry.id),
        photoURL: typeof data.photoURL === "string" && data.photoURL ? data.photoURL : null,
        regiao: str(data.regiao),
        nivel: num(data.nivel, 1),
        updatedAt: num(data.updatedAt),
        totalXp: num(data.totalXp),
        weeklyXp: num(data.weeklyXp),
        weeklyXpWeekKey: str(data.weeklyXpWeekKey),
        streakDays: num(data.streakDays),
        professorVerificado: data.professorVerificado === true,
        avatarSexo:
          data.avatarSexo === "feminino" || data.avatarSexo === "masculino"
            ? data.avatarSexo
            : null,
        avatarAura: typeof data.avatarAura === "string" ? data.avatarAura.slice(0, 40) : null,
        avatarEquipados: parseAvatarEquipados(data.avatarEquipados),
        avatarCosmeticos: parseAvatarCosmeticos(data.avatarCosmeticos),
      };
    })
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

// ---------- Guildas (academias) ----------

function seedAsDoc(guild: Guild): GuildDoc {
  return { ...guild, ownerUid: null, photoURL: null, verificationStatus: "verified", kind: "academia" };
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
        kind: data.kind === "comunidade" ? "comunidade" : "academia",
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
  verified = false,
  kind: GuildKind = "academia"
): Promise<GuildDoc> {
  const guildId = `guilda-${ownerUid.slice(0, 6)}-${Date.now().toString(36)}`;
  const guild: GuildDoc = {
    guildId,
    nome: nome.trim(),
    regiao,
    descricao: descricao.trim(),
    ativa: true,
    categoria: kind === "comunidade" ? "Comunidade" : "Academia",
    ownerUid,
    photoURL: null,
    kind,
    // Academia criada por usuário comum só vale depois que o master verifica.
    // Grupo da comunidade (sem CNPJ) já nasce liberado, mas sem prescrição.
    verificationStatus: verified || kind === "comunidade" ? "verified" : "pending",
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

/** Master confere os dados da academia e libera a guilda. */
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
    displayName: friendlyDisplayName(str(data.displayName), str(data.displayName), str(data.uid, id.split("_").pop() ?? "")),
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
    displayName: friendlyDisplayName(profile.displayName, profile.displayName, profile.uid),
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
    displayName: friendlyDisplayName(profile.displayName, profile.displayName, profile.uid),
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

export interface ReportUserOptions {
  /** Post do feed denunciado (quando a denúncia é de uma publicação). */
  postId?: string;
  /** Tipo da denúncia, ex.: "post", "comentario", "chat", "perfil". */
  kind?: string;
}

export async function reportUser(
  uid: string,
  reportedUid: string,
  reason: string,
  photoURL?: string | null,
  evidenceMessages?: string[],
  opts?: ReportUserOptions
): Promise<void> {
  await addDoc(collection(db, "reports"), {
    uid,
    reportedUid,
    reason: reason.slice(0, 1000),
    photoURL: photoURL?.trim() ? photoURL.trim().slice(0, 700000) : null,
    evidenceMessages: (evidenceMessages ?? []).slice(-10).map((text) => text.slice(0, 500)),
    ...(opts?.postId ? { postId: opts.postId.slice(0, 200) } : {}),
    ...(opts?.kind ? { kind: opts.kind.slice(0, 40) } : {}),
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
  postId?: string;
  kind?: string;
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
      postId: typeof data.postId === "string" && data.postId ? data.postId : undefined,
      kind: typeof data.kind === "string" && data.kind ? data.kind : undefined,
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
  /** null = suspensão sem prazo. */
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

// ---------- Duelos entre caçadores ----------

export interface Duel {
  id: string;
  challengerUid: string;
  challengerName: string;
  challengerPower: number;
  opponentUid: string;
  opponentName: string;
  opponentPower: number;
  status: "pending" | "resolved" | "declined";
  winnerUid: string | null;
  log: string[];
  claimedBy: string[];
  wager: number;
  createdAt: number;
}

function duelFromDoc(id: string, data: Record<string, unknown>): Duel {
  return {
    id,
    challengerUid: str(data.challengerUid),
    challengerName: friendlyDisplayName(str(data.challengerName), str(data.challengerName), str(data.challengerUid)),
    challengerPower: num(data.challengerPower),
    opponentUid: str(data.opponentUid),
    opponentName: friendlyDisplayName(str(data.opponentName), str(data.opponentName), str(data.opponentUid)),
    opponentPower: num(data.opponentPower),
    status: data.status === "resolved" || data.status === "declined" ? data.status : "pending",
    winnerUid: typeof data.winnerUid === "string" ? data.winnerUid : null,
    log: Array.isArray(data.log) ? data.log.filter((t): t is string => typeof t === "string") : [],
    claimedBy: Array.isArray(data.claimedBy) ? data.claimedBy.filter((t): t is string => typeof t === "string") : [],
    wager: num(data.wager),
    createdAt: num(data.createdAt),
  };
}

export async function createDuel(
  challenger: { uid: string; name: string; power: number },
  opponent: { uid: string; name: string; power: number },
  wager = 0
): Promise<void> {
  await addDoc(collection(db, "duels"), {
    challengerUid: challenger.uid,
    challengerName: friendlyDisplayName(challenger.name, challenger.name, challenger.uid),
    challengerPower: challenger.power,
    opponentUid: opponent.uid,
    opponentName: friendlyDisplayName(opponent.name, opponent.name, opponent.uid),
    opponentPower: opponent.power,
    status: "pending",
    winnerUid: null,
    log: [],
    claimedBy: [],
    wager,
    createdAt: Date.now(),
  });
}

export async function loadMyDuels(uid: string): Promise<Duel[]> {
  const [sent, received] = await Promise.all([
    getDocs(query(collection(db, "duels"), where("challengerUid", "==", uid))),
    getDocs(query(collection(db, "duels"), where("opponentUid", "==", uid))),
  ]);
  const map = new Map<string, Duel>();
  [...sent.docs, ...received.docs].forEach((entry) => map.set(entry.id, duelFromDoc(entry.id, entry.data())));
  return [...map.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, 30);
}

/** Aceita e resolve o duelo na hora, com registro dos golpes. */
export async function acceptDuel(duel: Duel): Promise<Duel> {
  let hpA = 100 + duel.challengerPower;
  let hpB = 100 + duel.opponentPower;
  const log: string[] = [];
  let turn = 0;
  while (hpA > 0 && hpB > 0 && turn < 30) {
    turn += 1;
    const critA = Math.random() < 0.15;
    const dmgA = Math.round((6 + duel.challengerPower * 0.35) * (0.7 + Math.random() * 0.6) * (critA ? 1.8 : 1));
    hpB -= dmgA;
    log.push(`⚔️ ${duel.challengerName} golpeia${critA ? " CRÍTICO" : ""}: -${dmgA} HP`);
    if (hpB <= 0) break;
    const critB = Math.random() < 0.15;
    const dmgB = Math.round((6 + duel.opponentPower * 0.35) * (0.7 + Math.random() * 0.6) * (critB ? 1.8 : 1));
    hpA -= dmgB;
    log.push(`🛡️ ${duel.opponentName} revida${critB ? " CRÍTICO" : ""}: -${dmgB} HP`);
  }
  const winnerUid = hpB <= 0 ? duel.challengerUid : duel.opponentUid;
  const winnerName = winnerUid === duel.challengerUid ? duel.challengerName : duel.opponentName;
  log.push(`🏆 ${winnerName} venceu o duelo!`);
  await updateDoc(doc(db, "duels", duel.id), { status: "resolved", winnerUid, log });
  return { ...duel, status: "resolved", winnerUid, log };
}

export async function declineDuel(duelId: string): Promise<void> {
  await updateDoc(doc(db, "duels", duelId), { status: "declined" });
}

export async function claimDuelReward(duel: Duel, uid: string): Promise<void> {
  await updateDoc(doc(db, "duels", duel.id), { claimedBy: [...duel.claimedBy, uid] });
}

// ---------- Convite com bônus ----------

export function inviteCodeFor(uid: string): string {
  return uid.slice(0, 8).toUpperCase();
}

export interface Referral {
  inviteeUid: string;
  inviteeName: string;
  inviterUid: string;
  claimedByInviter: boolean;
  createdAt: number;
}

/** Registra quem convidou (uma vez por conta). Retorna false se já tinha convite. */
export async function registerReferral(
  inviteeUid: string,
  inviteeName: string,
  code: string
): Promise<boolean> {
  const existing = await getDoc(doc(db, "referrals", inviteeUid));
  if (existing.exists()) return false;
  const snap = await getDocs(
    query(collection(db, "publicProfiles"), where("inviteCode", "==", code.trim().toUpperCase()), limit(1))
  );
  if (snap.empty) throw new Error("Código de convite não encontrado. Confira e tente de novo.");
  const inviterUid = snap.docs[0].id;
  if (inviterUid === inviteeUid) throw new Error("Você não pode usar o próprio código de convite.");
  await setDoc(doc(db, "referrals", inviteeUid), {
    inviteeUid,
    inviteeName: friendlyDisplayName(inviteeName, inviteeName, inviteeUid),
    inviterUid,
    claimedByInviter: false,
    createdAt: Date.now(),
  });
  return true;
}

export async function loadMyReferrals(uid: string): Promise<Referral[]> {
  const snap = await getDocs(query(collection(db, "referrals"), where("inviterUid", "==", uid)));
  return snap.docs.map((entry) => {
    const data = entry.data();
    return {
      inviteeUid: entry.id,
      inviteeName: friendlyDisplayName(str(data.inviteeName), str(data.inviteeName), str(data.inviteeUid)),
      inviterUid: uid,
      claimedByInviter: data.claimedByInviter === true,
      createdAt: num(data.createdAt),
    };
  });
}

export async function claimReferralBonus(inviteeUid: string): Promise<void> {
  await updateDoc(doc(db, "referrals", inviteeUid), { claimedByInviter: true });
}

// ---------- Tesouro da guilda ----------

export async function donateToGuild(guildId: string, uid: string, amount: number): Promise<void> {
  await addDoc(collection(db, "guildDonations"), { guildId, uid, amount, createdAt: Date.now() });
}

export async function loadGuildTreasuries(): Promise<Record<string, number>> {
  const snap = await getDocs(collection(db, "guildDonations"));
  const totals: Record<string, number> = {};
  snap.docs.forEach((entry) => {
    const data = entry.data();
    const guildId = str(data.guildId);
    if (guildId) totals[guildId] = (totals[guildId] ?? 0) + num(data.amount);
  });
  return totals;
}

export function guildBanner(treasury: number): { label: string; color: string } | null {
  if (treasury >= 20000) return { label: "🏰 Estandarte Lendário", color: "#F59E0B" };
  if (treasury >= 8000) return { label: "⚜️ Estandarte Épico", color: "#C084FC" };
  if (treasury >= 3000) return { label: "🛡️ Estandarte Raro", color: "#38BDF8" };
  if (treasury >= 1000) return { label: "🚩 Estandarte da Guilda", color: "#34D399" };
  return null;
}
