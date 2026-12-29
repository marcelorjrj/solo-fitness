import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Platform, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { auth } from "../firebaseConfig";
import { CoachPanel } from "./CoachPanel";
import {
  approveGuild,
  approveGuildMember,
  createGuild,
  deleteGuild,
  donateToGuild,
  guildBanner,
  loadGuildTreasuries,
  ensureSeedGuilds,
  GuildDoc,
  GuildMember,
  isMasterEmail,
  loadAllGuildMembers,
  loadGuildMembers,
  loadGuilds,
  loadMyMemberships,
  loadPublicProfiles,
  PublicProfile,
  removeGuildMember,
  requestJoinGuild,
  requestProfessorRole,
  ROLE_LABEL,
  setGuildMember,
  updateGuild,
} from "../services/community";
import { friendlyDisplayName } from "../services/displayName";
import { pickAndUploadPhoto } from "../services/photoUpload";
import { isValidCnpj, submitProfessionalRequest } from "../services/professional";
import { shareMoment } from "../services/shareMoment";
import {
  createGuildMembership,
  GuildMembership,
  loadGuildMembership,
  saveGuildMembership,
} from "../services/guildService";
import { HunterPrescriptionItem } from "../services/prescribedWorkout";

interface GuildPanelProps {
  uid: string;
  moedas: number;
  onSpendCoins: (amount: number, label: string) => boolean;
  regiao: string;
  saving: boolean;
  onSyncPrescriptions?: (items: HunterPrescriptionItem[]) => Promise<void> | void;
  onViewInventory?: () => void;
}

export function GuildPanel({ uid, moedas, onSpendCoins, regiao, saving, onSyncPrescriptions, onViewInventory }: GuildPanelProps) {
  const master = isMasterEmail(auth.currentUser?.email);
  const displayName = friendlyDisplayName(auth.currentUser?.displayName, auth.currentUser?.email, uid);
  const [guilds, setGuilds] = useState<GuildDoc[]>([]);
  const [myMemberships, setMyMemberships] = useState<GuildMember[]>([]);
  const [legacy, setLegacy] = useState<GuildMembership | null>(null);
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [manageGuildId, setManageGuildId] = useState<string | null>(null);
  const [members, setMembers] = useState<GuildMember[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [showGuidance, setShowGuidance] = useState(false);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newGuildName, setNewGuildName] = useState("");
  const [newGuildKind, setNewGuildKind] = useState<"academia" | "comunidade">("academia");
  const [newGuildCnpj, setNewGuildCnpj] = useState("");
  const [newGuildPhoto, setNewGuildPhoto] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [treasuries, setTreasuries] = useState<Record<string, number>>({});
  const [editPhoto, setEditPhoto] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [joinRequests, setJoinRequests] = useState<Array<{ guild: GuildDoc; member: GuildMember }>>([]);
  const [allMembers, setAllMembers] = useState<GuildMember[]>([]);
  const [showGuildList, setShowGuildList] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [showVerify, setShowVerify] = useState(false);
  const [showTreasury, setShowTreasury] = useState(false);
  const [showRequests, setShowRequests] = useState(true);
  const [showTournament, setShowTournament] = useState(false);
  const [showMembers, setShowMembers] = useState(false);

  const myProfile: PublicProfile = useMemo(
    () =>
      profiles.find((person) => person.uid === uid) ?? {
        uid,
        displayName,
        photoURL: auth.currentUser?.photoURL ?? null,
        regiao,
        nivel: 1,
        updatedAt: 0,
      },
    [profiles, uid, displayName, regiao]
  );

  const activeMembership = myMemberships.find((member) => member.status === "active") ?? null;
  const manageGuild = guilds.find((guild) => guild.guildId === manageGuildId) ?? null;
  const myRoleInManage = manageGuildId
    ? myMemberships.find((member) => member.guildId === manageGuildId && member.status === "active")?.role ?? null
    : null;
  const canManage = master || myRoleInManage === "owner";
  const canStaff = canManage || myRoleInManage === "professor";

  const visibleGuilds = useMemo(() => {
    // Guilda aguardando verificação só aparece para o master e para o dono.
    const list = guilds.filter(
      (guild) =>
        guild.verificationStatus === "verified" ||
        master ||
        guild.ownerUid === uid ||
        myMemberships.some((member) => member.guildId === guild.guildId)
    );
    const region = list.filter((guild) => guild.regiao === regiao);
    return showAll ? list : region.length ? region : list;
  }, [guilds, regiao, showAll, master, uid, myMemberships]);
  const pendingGuilds = master ? guilds.filter((guild) => guild.verificationStatus === "pending") : [];

  // Rank regional das guildas: soma o XP de todos os membros ativos.
  const currentWeekKey = (() => {
    const monday = new Date();
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    return `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, "0")}-${String(monday.getDate()).padStart(2, "0")}`;
  })();
  const guildStats = useMemo(() => {
    const profileByUid = new Map(profiles.map((person) => [person.uid, person]));
    const stats = new Map<string, { totalXp: number; weeklyXp: number; members: number }>();
    for (const member of allMembers) {
      if (member.status !== "active") continue;
      const profile = profileByUid.get(member.uid);
      const entry = stats.get(member.guildId) ?? { totalXp: 0, weeklyXp: 0, members: 0 };
      entry.totalXp += profile?.totalXp ?? 0;
      entry.weeklyXp += profile?.weeklyXpWeekKey === currentWeekKey ? profile.weeklyXp ?? 0 : 0;
      entry.members += 1;
      stats.set(member.guildId, entry);
    }
    return stats;
  }, [allMembers, profiles, currentWeekKey]);
  const regionalGuildRank = useMemo(() => {
    const byRegion = new Map<string, GuildDoc[]>();
    for (const guild of guilds) {
      if (guild.verificationStatus !== "verified") continue;
      byRegion.set(guild.regiao, [...(byRegion.get(guild.regiao) ?? []), guild]);
    }
    const positions = new Map<string, number>();
    for (const list of byRegion.values()) {
      [...list]
        .sort((a, b) => (guildStats.get(b.guildId)?.totalXp ?? 0) - (guildStats.get(a.guildId)?.totalXp ?? 0))
        .forEach((guild, index) => positions.set(guild.guildId, index + 1));
    }
    return positions;
  }, [guilds, guildStats]);
  const weeklySorted = useMemo(
    () =>
      guilds
        .filter((guild) => guild.verificationStatus === "verified" && guild.regiao === regiao)
        .sort((a, b) => (guildStats.get(b.guildId)?.weeklyXp ?? 0) - (guildStats.get(a.guildId)?.weeklyXp ?? 0)),
    [guilds, guildStats, regiao]
  );
  const weeklyChallenge = weeklySorted.slice(0, 5);
  // Torneio guilda x guilda: pareia as melhores da região (1ª x 2ª, 3ª x 4ª...).
  const tournamentPairs = useMemo(() => {
    const pairs: Array<{ a: GuildDoc; b: GuildDoc | null }> = [];
    for (let i = 0; i < Math.min(weeklySorted.length, 6); i += 2) {
      pairs.push({ a: weeklySorted[i], b: weeklySorted[i + 1] ?? null });
    }
    return pairs;
  }, [weeklySorted]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (master) await ensureSeedGuilds().catch(() => undefined);
      const [guildList, mine, legacyMembership, people, everyone] = await Promise.all([
        loadGuilds(),
        loadMyMemberships(uid).catch(() => [] as GuildMember[]),
        loadGuildMembership(uid),
        loadPublicProfiles().catch(() => [] as PublicProfile[]),
        loadAllGuildMembers().catch(() => [] as GuildMember[]),
      ]);
      setAllMembers(everyone);
      // Corrige pedido antigo do master que ficou pendente: aprova sozinho.
      if (master) {
        const pendingMine = mine.filter((member) => member.status === "pending");
        if (pendingMine.length) {
          await Promise.all(pendingMine.map((member) => approveGuildMember(member).catch(() => undefined)));
          mine.forEach((member) => {
            if (member.status === "pending") member.status = "active";
          });
        }
      }
      // Pedidos de entrada das guildas onde sou dono/professor (ou master):
      // aparecem direto na tela, com Aprovar e Recusar, sem abrir a gestão.
      const staffGuilds = guildList.filter(
        (guild) =>
          master ||
          guild.ownerUid === uid ||
          mine.some(
            (member) =>
              member.guildId === guild.guildId &&
              member.status === "active" &&
              (member.role === "owner" || member.role === "professor")
          )
      );
      const requests = (
        await Promise.all(
          staffGuilds.map(async (guild) => {
            const guildMembers = await loadGuildMembers(guild.guildId).catch(() => [] as GuildMember[]);
            return guildMembers
              .filter((member) => member.status === "pending")
              .map((member) => ({ guild, member }));
          })
        )
      ).flat();
      setJoinRequests(requests);
      setGuilds(guildList);
      setTreasuries(await loadGuildTreasuries().catch(() => ({} as Record<string, number>)));
      setMyMemberships(mine);
      setLegacy(legacyMembership);
      setProfiles(people);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar as guildas.");
    } finally {
      setLoading(false);
    }
  }, [master, uid]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const [qrHandled, setQrHandled] = useState(false);
  useEffect(() => {
    if (qrHandled || loading || Platform.OS !== "web" || typeof window === "undefined") return;
    const guildId = new URLSearchParams(window.location.search).get("guilda");
    if (!guildId) return;
    const guild = guilds.find((entry) => entry.guildId === guildId);
    if (!guild) return;
    setQrHandled(true);
    if (myMemberships.some((entry) => entry.guildId === guildId)) {
      setNotice(`Você já faz parte de ${guild.nome}.`);
      return;
    }
    void run(
      () => requestJoinGuild(guild.guildId, { uid, displayName, photoURL: auth.currentUser?.photoURL ?? null, regiao, nivel: 1, updatedAt: Date.now() }),
      `Pedido de entrada enviado para ${guild.nome}! O dono ou um professor precisa aprovar.`
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guilds, loading, qrHandled]);

  useEffect(() => {
    if (!manageGuild) return;
    setEditName(manageGuild.nome);
    setEditPhoto(manageGuild.photoURL ?? "");
    setEditDesc(manageGuild.descricao);
    void loadGuildMembers(manageGuild.guildId)
      .then(setMembers)
      .catch(() => setMembers([]));
  }, [manageGuildId]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (action: () => Promise<void>, success: string) => {
    if (updating || saving) return;
    setUpdating(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(success);
      await refresh();
      if (manageGuildId) setMembers(await loadGuildMembers(manageGuildId).catch(() => []));
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Não foi possível concluir.");
    } finally {
      setUpdating(false);
    }
  };

  /** Mantém o vínculo antigo (ranking/prescrições) alinhado ao papel novo. */
  const syncLegacy = async (guild: GuildDoc | null) => {
    await saveGuildMembership(uid, guild ? createGuildMembership(guild) : null);
    setLegacy(guild ? createGuildMembership(guild) : null);
  };

  const handleRequestJoin = (guild: GuildDoc) => {
    // Master não fica aguardando aprovação: entra direto. Se a guilda ainda
    // não tem dono (ex.: guildas iniciais), ele assume como dono.
    if (master) {
      const semDono = !guild.ownerUid;
      return run(async () => {
        await setGuildMember(guild.guildId, myProfile, semDono ? "owner" : "aluno");
        if (semDono) await updateGuild(guild.guildId, { ownerUid: uid });
        await syncLegacy(guild);
      }, semDono ? `Você entrou em ${guild.nome} como dono (master).` : `Você entrou em ${guild.nome}.`);
    }
    return run(async () => {
      await requestJoinGuild(guild.guildId, myProfile);
    }, `Pedido enviado para ${guild.nome}. O dono ou um professor precisa aprovar.`);
  };

  const handleLeave = (guild: GuildDoc) =>
    run(async () => {
      await removeGuildMember(guild.guildId, uid);
      if (legacy?.guildId === guild.guildId) await syncLegacy(null);
    }, `Você saiu de ${guild.nome}.`);

  const handleCreateGuild = () =>
    run(async () => {
      if (!newGuildName.trim())
        throw new Error(newGuildKind === "academia" ? "Dê um nome para a academia." : "Dê um nome para o grupo.");
      if (newGuildKind === "academia" && !master && !isValidCnpj(newGuildCnpj))
        throw new Error("Academia precisa de CNPJ válido. Confira os números. Grupo sem CNPJ? Escolha Grupo da comunidade.");
      if (newGuildKind === "academia" && !master && !newGuildPhoto)
        throw new Error("Anexe uma foto da fachada ou do alvará para o master conferir.");
      const guild = await createGuild(uid, newGuildName, regiao, "", master, newGuildKind);
      await setGuildMember(guild.guildId, myProfile, "owner");
      await syncLegacy(guild);
      if (newGuildKind === "academia" && !master) {
        // CNPJ vai para o pedido privado de verificação (só o master vê).
        await submitProfessionalRequest(uid, {
          tipo: "academia",
          nome: newGuildName.trim(),
          cnpj: newGuildCnpj,
          guildId: guild.guildId,
          docPhotoURL: newGuildPhoto ?? undefined,
        }).catch(() => undefined);
      }
      setNewGuildName("");
      setNewGuildCnpj("");
      setNewGuildPhoto(null);
      setManageGuildId(guild.guildId);
    }, newGuildKind === "comunidade"
      ? "👥 Guilda da comunidade criada! Já aparece para todo mundo."
      : master
        ? "Academia criada e verificada."
        : "Academia criada. Ela fica aguardando a verificação do master (CNPJ) para aparecer para todo mundo.");

  const handleDeleteGuild = (guild: GuildDoc) =>
    run(async () => {
      await deleteGuild(guild.guildId);
      if (legacy?.guildId === guild.guildId) await syncLegacy(null);
      if (manageGuildId === guild.guildId) setManageGuildId(null);
      setConfirmDeleteId(null);
    }, `Guilda ${guild.nome} excluída.`);

  const handleSaveGuildInfo = () => {
    if (!manageGuild) return;
    void run(async () => {
      await updateGuild(manageGuild.guildId, {
        nome: editName.trim() || manageGuild.nome,
        descricao: editDesc.trim(),
        photoURL: editPhoto.trim() || null,
        // Se o doc da guilda ainda não existe (catálogo inicial), o dono
        // grava a si mesmo como dono; master preserva o dono atual.
        ownerUid: manageGuild.ownerUid ?? (master ? null : uid),
      });
    }, "Dados da academia atualizados.");
  };

  /**
   * Cartaz imprimível da guilda (1080x1350): nome, QR de entrada e instruções.
   * Na web gera a imagem e compartilha/baixa; no nativo, compartilha o texto
   * com o link de entrada.
   */
  const shareGuildPoster = async (guild: GuildDoc) => {
    const joinLink = `https://marcelorjrj.github.io/solo-fitness/?guilda=${guild.guildId}`;
    const text = [
      `⚔️ ${guild.nome} no Solo Fitness!`,
      "Escaneie o QR Code, entre no app e peça entrada na nossa guilda.",
      joinLink,
    ].join("\n");
    if (Platform.OS !== "web" || typeof document === "undefined") {
      await Share.share({ title: `Cartaz • ${guild.nome}`, message: text }).catch(() => undefined);
      return;
    }
    try {
      const W = 1080;
      const H = 1350;
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas");
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, "#020617");
      bg.addColorStop(0.55, "#0B1728");
      bg.addColorStop(1, "#164E63");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = "#22D3EE";
      ctx.lineWidth = 6;
      ctx.strokeRect(36, 36, W - 72, H - 72);
      ctx.textAlign = "center";
      ctx.fillStyle = "#67E8F9";
      ctx.font = "900 44px sans-serif";
      ctx.fillText("⚔️ SOLO FITNESS", W / 2, 140);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "900 76px sans-serif";
      const nameWords = guild.nome.split(/\s+/);
      const nameLines: string[] = [];
      let line = "";
      for (const word of nameWords) {
        const candidate = line ? `${line} ${word}` : word;
        if (ctx.measureText(candidate).width <= W - 160 || !line) line = candidate;
        else { nameLines.push(line); line = word; }
      }
      if (line) nameLines.push(line);
      nameLines.slice(0, 2).forEach((nameLine, index) =>
        ctx.fillText(nameLine, W / 2, 250 + index * 88)
      );
      const qrTop = 250 + Math.min(nameLines.length, 2) * 88 + 30;
      ctx.fillStyle = "#94A3B8";
      ctx.font = "700 38px sans-serif";
      ctx.fillText(guild.regiao, W / 2, qrTop);
      // QR de entrada (mesma API já usada no QR da academia).
      const qrSize = 560;
      const qrX = (W - qrSize) / 2;
      const qrY = qrTop + 50;
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(qrX - 24, qrY - 24, qrSize + 48, qrSize + 48);
      const qrLoaded = await new Promise<boolean>((resolve) => {
        const img = new window.Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
          ctx.drawImage(img, qrX, qrY, qrSize, qrSize);
          resolve(true);
        };
        img.onerror = () => resolve(false);
        img.src = `https://api.qrserver.com/v1/create-qr-code/?size=640x640&margin=8&data=${encodeURIComponent(joinLink)}`;
      });
      if (!qrLoaded) {
        ctx.fillStyle = "#0F172A";
        ctx.font = "800 34px sans-serif";
        ctx.fillText("Abra o link abaixo para entrar:", W / 2, qrY + qrSize / 2);
      }
      ctx.fillStyle = "#E2E8F0";
      ctx.font = "800 42px sans-serif";
      ctx.fillText("1. Escaneie o QR Code", W / 2, qrY + qrSize + 110);
      ctx.fillText("2. Entre no app e peça entrada na guilda", W / 2, qrY + qrSize + 170);
      ctx.fillText("3. Treine, ganhe XP e suba de rank! 🏆", W / 2, qrY + qrSize + 230);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("blob");
      const nav = typeof navigator !== "undefined" ? navigator : undefined;
      if (nav?.share) {
        const file = new File([blob], `cartaz-${guild.guildId}.png`, { type: "image/png" });
        const payload = { title: `Cartaz • ${guild.nome}`, text, files: [file] };
        try {
          if (!nav.canShare || nav.canShare(payload)) {
            await nav.share(payload);
            setNotice("Cartaz pronto para compartilhar/imprimir!");
            return;
          }
        } catch (shareError) {
          if (shareError instanceof Error && shareError.name === "AbortError") return;
        }
      }
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `cartaz-${guild.guildId}.png`;
      anchor.click();
      URL.revokeObjectURL(url);
      setNotice("Cartaz baixado! Imprima e cole na academia.");
    } catch {
      // Sem canvas/QR: cai para o compartilhamento de texto com o link.
      const nav = typeof navigator !== "undefined" ? navigator : undefined;
      if (nav?.share) await nav.share({ title: `Cartaz • ${guild.nome}`, text, url: joinLink }).catch(() => undefined);
      else setNotice(`Link de entrada da guilda: ${joinLink}`);
    }
  };

  const profileOf = (member: GuildMember): PublicProfile =>
    profiles.find((person) => person.uid === member.uid) ?? {
      uid: member.uid,
      displayName: member.displayName,
      photoURL: member.photoURL,
      regiao: "",
      nivel: 1,
      updatedAt: 0,
    };

  useEffect(() => {
    if (!activeMembership || legacy?.guildId === activeMembership.guildId) return;
    const guild = guilds.find((entry) => entry.guildId === activeMembership.guildId);
    if (guild) void syncLegacy(guild).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMembership?.guildId, guilds.length]);

  const membershipOf = (guildId: string) => myMemberships.find((member) => member.guildId === guildId) ?? null;
  const myGuild = activeMembership ? guilds.find((guild) => guild.guildId === activeMembership.guildId) ?? null : null;
  const myGuildMembers = myGuild
    ? allMembers.filter((member) => member.guildId === myGuild.guildId && member.status === "active")
    : [];
  const myGuildStaff =
    !!myGuild &&
    (master || myGuild.ownerUid === uid || activeMembership?.role === "owner" || activeMembership?.role === "professor");

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>🏰 Guilda{master ? " • MASTER" : ""}</Text>
        </View>
        <TouchableOpacity onPress={() => void refresh()} disabled={loading || updating} style={styles.refresh}>
          <Text style={styles.link}>{loading ? "Carregando…" : "Atualizar"}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.currentCard}>
        
        {loading ? (
          <View style={styles.loading}>
            <ActivityIndicator color="#22D3EE" />
            <Text style={styles.muted}>Carregando vínculo…</Text>
          </View>
        ) : activeMembership && myGuild ? (
          <>
            <View style={styles.guildHeader}>
              {myGuild.photoURL ? <Image source={{ uri: myGuild.photoURL }} style={styles.guildPhoto} /> : <Text style={styles.shield}>🛡️</Text>}
              <View style={styles.memberInfo}>
                <Text style={styles.currentName}>{myGuild.nome}</Text>
                <Text style={styles.meta}>
                  🏆 #{regionalGuildRank.get(myGuild.guildId) ?? "-"} da cidade • 👥 {guildStats.get(myGuild.guildId)?.members ?? myGuildMembers.length} membros • {ROLE_LABEL[activeMembership.role]}
                </Text>
              </View>
              {myGuildStaff && (
                <TouchableOpacity
                  style={styles.dotsButton}
                  onPress={() => setManageGuildId(manageGuildId === myGuild.guildId ? null : myGuild.guildId)}
                >
                  <Text style={styles.dotsText}>•••</Text>
                </TouchableOpacity>
              )}
            </View>
            <TouchableOpacity style={styles.membersRow} onPress={() => setShowMembers((v) => !v)}>
              {myGuildMembers.slice(0, 6).map((member) =>
                member.photoURL ? (
                  <Image key={member.uid} source={{ uri: member.photoURL }} style={styles.face} />
                ) : (
                  <View key={member.uid} style={[styles.face, styles.faceFallback]}>
                    <Text style={styles.faceLetter}>{member.displayName.slice(0, 1).toUpperCase()}</Text>
                  </View>
                )
              )}
              <Text style={styles.membersMore}>
                {myGuildMembers.length > 6 ? `+${myGuildMembers.length - 6} ` : ""}{showMembers ? "▾" : "▸"}
              </Text>
            </TouchableOpacity>
            {showMembers &&
              myGuildMembers.map((member) => (
                <Text key={member.uid} style={styles.memberLine}>
                  {member.displayName} • {ROLE_LABEL[member.role]}
                </Text>
              ))}
            <View style={styles.row}>
              <TouchableOpacity style={styles.leaveButton} disabled={updating || saving} onPress={() => void handleLeave(myGuild)}>
                <Text style={styles.leaveText}>Sair da guilda</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.manageButton} onPress={() => setShowGuildList((v) => !v)}>
                <Text style={styles.manageText}>🏰 Outras guildas {showGuildList ? "▾" : "▸"}</Text>
              </TouchableOpacity>
            </View>
          </>
        ) : legacy ? (
          <>
            <Text style={styles.muted}>Vínculo antigo em {legacy.guildNome}. Peça entrada para regularizar seu papel.</Text>
            <TouchableOpacity style={styles.joinButton} onPress={() => setShowGuildList(true)}>
              <Text style={styles.joinText}>Ver guildas e entrar</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <Text style={styles.muted}>Sem guilda ainda. Entre numa ou crie a sua:</Text>
            <View style={styles.row}>
              <TouchableOpacity style={styles.joinButton} onPress={() => setShowGuildList(true)}>
                <Text style={styles.joinText}>🏰 Ver guildas</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.manageButton} onPress={() => setShowCreate(true)}>
                <Text style={styles.manageText}>＋ Criar guilda</Text>
              </TouchableOpacity>
            </View>
          </>
        )}
      </View>

      {weeklyChallenge.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>🏆 Desafio da semana • {regiao}</Text>
          <Text style={styles.muted}>XP da semana • zera segunda</Text>
          {weeklyChallenge.map((guild, index) => {
            const xp = guildStats.get(guild.guildId)?.weeklyXp ?? 0;
            const leaderXp = Math.max(1, guildStats.get(weeklyChallenge[0].guildId)?.weeklyXp ?? 0);
            const mine = guild.guildId === myGuild?.guildId;
            return (
              <View key={guild.guildId} style={styles.versusRow}>
                <View style={styles.versusHead}>
                  <Text style={[styles.body, mine && styles.versusMine]} numberOfLines={1}>
                    {index === 0 ? "👑" : `#${index + 1}`} {guild.nome}{mine ? " (você)" : ""}
                  </Text>
                  <Text style={styles.versusXp}>{xp} XP</Text>
                </View>
                <View style={styles.versusBar}>
                  <View style={[styles.versusFill, mine && styles.versusFillMine, { width: `${Math.max(4, Math.round((xp / leaderXp) * 100))}%` }]} />
                </View>
              </View>
            );
          })}
          <TouchableOpacity style={styles.collapseHead} onPress={() => setShowTournament((v) => !v)}>
            <Text style={styles.collapseTitle}>⚔️ Torneio guilda x guilda</Text>
            <Text style={styles.collapseChevron}>{showTournament ? "▾" : "▸"}</Text>
          </TouchableOpacity>
          {showTournament && (<>
          {tournamentPairs.length === 0 ? (
<Text style={styles.muted}>Sem guildas verificadas na região. Crie a sua!</Text>
          ) : tournamentPairs.length === 1 && !tournamentPairs[0].b ? (
<Text style={styles.muted}>Só {tournamentPairs[0].a.nome} por enquanto. Convide outra academia!</Text>
          ) : (
            tournamentPairs.map(({ a, b }, index) => {
              const xpA = guildStats.get(a.guildId)?.weeklyXp ?? 0;
              const xpB = b ? guildStats.get(b.guildId)?.weeklyXp ?? 0 : 0;
              const winnerId = !b ? a.guildId : xpA === xpB ? null : xpA > xpB ? a.guildId : b.guildId;
              const side = (guild: GuildDoc, xp: number) => (
                <View
                  style={[styles.tournamentSide, winnerId === guild.guildId && styles.tournamentWinner]}
                >
                  <Text style={styles.body} numberOfLines={2}>
                    {winnerId === guild.guildId ? "👑 " : ""}{guild.nome}
                  </Text>
                  <Text style={styles.meta}>{xp} XP</Text>
                  {winnerId === guild.guildId && <Text style={styles.winnerLabel}>VENCENDO</Text>}
                </View>
              );
              return (
                <View key={a.guildId} style={styles.tournamentPair}>
                  <Text style={styles.meta}>Duelo {index + 1}</Text>
                  <View style={styles.tournamentRow}>
                    {side(a, xpA)}
                    <Text style={styles.tournamentVs}>VS</Text>
                    {b ? side(b, xpB) : (
                      <View style={styles.tournamentSide}>
                        <Text style={styles.body}>Sem adversária ainda</Text>
                        <Text style={styles.meta}>Aguardando outra guilda</Text>
                      </View>
                    )}
                  </View>
                  {b && xpA === xpB && <Text style={styles.meta}>Empate — quem treinar mais leva!</Text>}
                </View>
              );
            })
          )}
          </>)}
          <TouchableOpacity
            style={styles.shareBig}
            onPress={() => {
              const leader = weeklyChallenge[0];
              void shareMoment({
                kind: "conquista",
                playerName: displayName,
                rankTitle: "Caçador",
                nivel: 1,
                regiao,
                title: `Desafio semanal das guildas de ${regiao}`,
                subtitle: leader ? `${leader.nome} lidera com ${guildStats.get(leader.guildId)?.weeklyXp ?? 0} XP na semana. Sua academia aguenta?` : "Sua academia aguenta?",
                stats: weeklyChallenge.slice(0, 3).map((guild, index) => ({
                  label: `#${index + 1}`,
                  value: `${guild.nome} • ${guildStats.get(guild.guildId)?.weeklyXp ?? 0} XP`,
                })),
                accent: "#FBBF24",
              }).catch(() => undefined);
            }}
          >
            <Text style={styles.shareBigText}>📣 COMPARTILHAR DESAFIO</Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.tiles}>
        <TouchableOpacity style={[styles.tile, showGuidance && styles.tileOn]} onPress={() => setShowGuidance((v) => !v)}>
          <Text style={styles.tileIcon}>🎓</Text>
          <Text style={styles.tileLabel}>Professor</Text>
          <Text style={styles.tileSub}>séries {showGuidance ? "▾" : "▸"}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tile, showTreasury && styles.tileOn]} onPress={() => setShowTreasury((v) => !v)}>
          <Text style={styles.tileIcon}>🪙</Text>
          <Text style={styles.tileLabel}>Tesouro</Text>
          <Text style={styles.tileSub}>{myGuild ? treasuries[myGuild.guildId] ?? 0 : "—"} {showTreasury ? "▾" : "▸"}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tile, joinRequests.length > 0 && styles.tileAlert]} onPress={() => setShowRequests((v) => !v)}>
          <Text style={styles.tileIcon}>📥</Text>
          <Text style={styles.tileLabel}>Pedidos</Text>
          <Text style={styles.tileSub}>{joinRequests.length > 0 ? `${joinRequests.length} novo${joinRequests.length > 1 ? "s" : ""}` : "nenhum"}</Text>
        </TouchableOpacity>
      </View>

      {showTreasury && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>🪙 Tesouro{myGuild ? ` • ${myGuild.nome}` : ""}</Text>
          {myGuild ? (
            <>
              <Text style={styles.treasuryValue}>{treasuries[myGuild.guildId] ?? 0} moedas</Text>
              {(treasuries[myGuild.guildId] ?? 0) < 1000 && (
                <Text style={styles.muted}>Faltam {1000 - (treasuries[myGuild.guildId] ?? 0)} pro estandarte 🏳️</Text>
              )}
              <View style={styles.row}>
                {[100, 500].map((amount) => (
                  <TouchableOpacity
                    key={amount}
                    style={styles.joinButton}
                    disabled={updating || saving || moedas < amount}
                    onPress={() =>
                      void run(async () => {
                        if (!onSpendCoins(amount, `Doação para ${myGuild.nome}`))
                          throw new Error("Moedas insuficientes.");
                        await donateToGuild(myGuild.guildId, uid, amount);
                        setTreasuries((current) => ({
                          ...current,
                          [myGuild.guildId]: (current[myGuild.guildId] ?? 0) + amount,
                        }));
                      }, `🪙 Você doou ${amount} moedas para ${myGuild.nome}!`)
                    }
                  >
                    <Text style={styles.joinText}>Doar {amount}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {moedas < 100 && <Text style={styles.muted}>Você tem {moedas} moedas. Treine para ganhar mais.</Text>}
            </>
          ) : (
            <Text style={styles.muted}>Entre numa guilda para doar ao tesouro dela.</Text>
          )}
        </View>
      )}


      {guilds.find((guild) => guild.guildId === activeMembership?.guildId)?.kind === "comunidade" &&
      !myMemberships.some(
        (member) =>
          member.status === "active" &&
          (member.role === "owner" || member.role === "professor") &&
          guilds.find((guild) => guild.guildId === member.guildId)?.kind === "academia"
      ) &&
      !master ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>👥 Grupo da comunidade</Text>
          <Text style={styles.muted}>Desafio e social. Prescrever treino é só em academia verificada, com professor liberado.</Text>
        </View>
      ) : (
        <>
          {showGuidance && (
            <CoachPanel uid={uid} displayName={displayName} onSyncPrescriptions={onSyncPrescriptions} onViewInventory={onViewInventory} />
          )}
        </>
      )}
      {joinRequests.length > 0 && showRequests && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>📥 Pedidos para entrar • {joinRequests.length}</Text>
          <Text style={styles.muted}>Dono e professores aprovam ou recusam.</Text>
          {joinRequests.map(({ guild, member }) => (
            <View key={`${guild.guildId}_${member.uid}`} style={styles.memberRow}>
              <View style={styles.memberInfo}>
                <Text style={styles.body}>{member.displayName}</Text>
                <Text style={styles.meta}>quer entrar em {guild.nome}</Text>
              </View>
              <View style={styles.row}>
                <TouchableOpacity
                  style={styles.smallButton}
                  disabled={updating}
                  onPress={() => void run(() => approveGuildMember(member), `${member.displayName} entrou em ${guild.nome}.`)}
                >
                  <Text style={styles.smallButtonText}>Aprovar</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.dangerOutline}
                  disabled={updating}
                  onPress={() => void run(() => removeGuildMember(guild.guildId, member.uid), `Pedido de ${member.displayName} recusado.`)}
                >
                  <Text style={styles.dangerOutlineText}>Recusar</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      )}

      {master && (
        <View style={styles.card}>
          <TouchableOpacity style={styles.collapseHead} onPress={() => setShowVerify((v) => !v)}>
            <Text style={styles.collapseTitle}>✅ Verificação master • {pendingGuilds.length} aguardando</Text>
            <Text style={styles.collapseChevron}>{showVerify ? "▾" : "▸"}</Text>
          </TouchableOpacity>
          {showVerify && (<>
          <Text style={styles.muted}>Confira CNPJ e foto (privados, só você vê) antes de liberar.</Text>
          {pendingGuilds.length === 0 && <Text style={styles.muted}>Nenhuma academia aguardando. 🎉</Text>}
          {pendingGuilds.map((guild) => (
            <View key={guild.guildId} style={styles.memberRow}>
              <View style={styles.memberInfo}>
                <Text style={styles.body}>{guild.nome}</Text>
                <Text style={styles.meta}>{guild.regiao}</Text>
              </View>
              <View style={styles.row}>
                <TouchableOpacity
                  style={styles.smallButton}
                  disabled={updating}
                  onPress={() => void run(() => approveGuild(guild.guildId), `${guild.nome} verificada e liberada.`)}
                >
                  <Text style={styles.smallButtonText}>Verificar e liberar</Text>
                </TouchableOpacity>
                {confirmDeleteId === guild.guildId ? (
                  <TouchableOpacity style={styles.dangerButton} disabled={updating} onPress={() => void handleDeleteGuild(guild)}>
                    <Text style={styles.dangerText}>Confirmar exclusão</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity style={styles.ghostButton} disabled={updating} onPress={() => setConfirmDeleteId(guild.guildId)}>
                    <Text style={styles.ghostText}>Excluir</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          ))}
          </>)}
        </View>
      )}

      <TouchableOpacity style={styles.collapseCard} onPress={() => setShowGuildList((v) => !v)}>
        <Text style={styles.collapseTitle}>🏰 Guildas • {visibleGuilds.length}</Text>
        <Text style={styles.collapseChevron}>{showGuildList ? "▾" : "▸"}</Text>
      </TouchableOpacity>
      {showGuildList && (
        <>
      <View style={styles.listHeader}>
        <Text style={styles.sectionTitle}>{showAll ? "TODAS AS REGIÕES" : `📍 ${regiao}`}</Text>
        <TouchableOpacity style={styles.regionToggle} onPress={() => setShowAll((value) => !value)}>
          <Text style={styles.link}>{showAll ? "Minha região" : "Todas as regiões"}</Text>
        </TouchableOpacity>
      </View>

      {!loading && visibleGuilds.length === 0 && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Nenhuma guilda por aqui</Text>
<Text style={styles.muted}>Veja todas as regiões ou crie a sua abaixo.</Text>
          <TouchableOpacity style={styles.joinButton} onPress={() => setShowAll(true)}>
            <Text style={styles.joinText}>Ver guildas de todas as regiões</Text>
          </TouchableOpacity>
        </View>
      )}

      {visibleGuilds.map((guild) => {
        const mine = membershipOf(guild.guildId);
        const isOwner = master || guild.ownerUid === uid || mine?.role === "owner";
        const isStaff = isOwner || (mine?.status === "active" && mine.role === "professor");
        return (
          <View key={guild.guildId} style={[styles.guildCard, mine?.status === "active" && styles.guildCurrent]}>
            <View style={styles.guildHeader}>
              {guild.photoURL ? <Image source={{ uri: guild.photoURL }} style={styles.guildPhoto} /> : null}
              <Text style={styles.guildName}>{guild.nome}</Text>
              <Text style={styles.badge}>
                {guild.verificationStatus === "pending"
                  ? "AGUARDANDO VERIFICAÇÃO"
                  : guild.kind === "comunidade"
                    ? "👥 Comunidade"
                    : "🏢 Academia ✅"}
              </Text>
            </View>
            <Text style={styles.meta}>
              {guild.regiao}
              {mine ? ` • Você: ${ROLE_LABEL[mine.role]}${mine.status === "pending" ? " (aguardando aprovação)" : ""}` : ""}
            </Text>
            {guild.verificationStatus === "verified" && (
              <Text style={styles.meta}>
                🏆 #{regionalGuildRank.get(guild.guildId) ?? "-"} • {guildStats.get(guild.guildId)?.totalXp ?? 0} XP • 👥 {guildStats.get(guild.guildId)?.members ?? 0}
              </Text>
            )}
            {!!guild.descricao && <Text style={styles.description}>{guild.descricao}</Text>}
            {(() => {
              const treasury = treasuries[guild.guildId] ?? 0;
              const banner = guildBanner(treasury);
              return (
                <View style={{ gap: 6 }}>
                  <Text style={[styles.meta, banner ? { color: banner.color, fontWeight: "800" } : null]}>
                    {banner ? `${banner.label} • ` : ""}🪙 Tesouro: {treasury}
                    {treasury < 1000 ? ` (faltam ${1000 - treasury} pro estandarte)` : ""}
                  </Text>
                  {mine?.status === "active" && (
                    <View style={styles.row}>
                      {[100, 500].map((amount) => (
                        <TouchableOpacity
                          key={amount}
                          style={styles.smallButton}
                          disabled={updating || saving || moedas < amount}
                          onPress={() =>
                            void run(async () => {
                              if (!onSpendCoins(amount, `Doação para ${guild.nome}`))
                                throw new Error("Moedas insuficientes.");
                              await donateToGuild(guild.guildId, uid, amount);
                              setTreasuries((current) => ({
                                ...current,
                                [guild.guildId]: (current[guild.guildId] ?? 0) + amount,
                              }));
                            }, `🪙 Você doou ${amount} moedas para ${guild.nome}!`)
                          }
                        >
                          <Text style={styles.smallButtonText}>Doar {amount}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </View>
              );
            })()}
            <View style={styles.row}>
              {!mine && guild.verificationStatus === "verified" && (
                <TouchableOpacity style={styles.joinButton} disabled={updating || saving} onPress={() => void handleRequestJoin(guild)}>
                  <Text style={styles.joinText}>{master ? "Entrar (master)" : "Pedir entrada"}</Text>
                </TouchableOpacity>
              )}
              {mine?.status === "pending" && (
                <TouchableOpacity style={styles.leaveButton} disabled={updating || saving} onPress={() => void handleLeave(guild)}>
                  <Text style={styles.leaveText}>Cancelar pedido</Text>
                </TouchableOpacity>
              )}
              {mine?.status === "active" && (
                <TouchableOpacity style={styles.leaveButton} disabled={updating || saving} onPress={() => void handleLeave(guild)}>
                  <Text style={styles.leaveText}>Sair da guilda</Text>
                </TouchableOpacity>
              )}
              {guild.kind === "academia" && mine?.status === "active" && mine.role === "aluno" && (
                mine.professorRequest ? (
                  <TouchableOpacity
                    style={styles.leaveButton}
                    disabled={updating || saving}
                    onPress={() => void run(() => requestProfessorRole(guild.guildId, uid, false), "Pedido de professor cancelado.")}
                  >
                    <Text style={styles.leaveText}>Pedido de professor enviado • Cancelar</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={styles.manageButton}
                    disabled={updating || saving}
                    onPress={() =>
                      void run(
                        () => requestProfessorRole(guild.guildId, uid, true),
                        "Pedido enviado. O dono da guilda ou o master precisa liberar você como professor."
                      )
                    }
                  >
                    <Text style={styles.manageText}>🎓 Sou professor</Text>
                  </TouchableOpacity>
                )
              )}
              {isStaff && (
                <TouchableOpacity
                  style={styles.manageButton}
                  onPress={() => setManageGuildId(manageGuildId === guild.guildId ? null : guild.guildId)}
                >
                  <Text style={styles.manageText}>{manageGuildId === guild.guildId ? "▲ Fechar" : "••• Gerenciar"}</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        );
      })}
        </>
      )}

      <View style={styles.card}>
        <TouchableOpacity style={styles.collapseHead} onPress={() => setShowCreate((v) => !v)}>
          <Text style={styles.collapseTitle}>＋ Criar guilda</Text>
          <Text style={styles.collapseChevron}>{showCreate ? "▾" : "▸"}</Text>
        </TouchableOpacity>
        {showCreate && (<>
        <View style={styles.row}>
          <TouchableOpacity
            style={[styles.kindChoice, newGuildKind === "academia" && styles.kindChoiceActive]}
            onPress={() => setNewGuildKind("academia")}
          >
            <Text style={styles.kindChoiceText}>🏢 Academia</Text>
            <Text style={styles.meta}>Com CNPJ • prescreve treino</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.kindChoice, newGuildKind === "comunidade" && styles.kindChoiceActive]}
            onPress={() => setNewGuildKind("comunidade")}
          >
            <Text style={styles.kindChoiceText}>👥 Grupo da comunidade</Text>
            <Text style={styles.meta}>Sem CNPJ • só desafio e social</Text>
          </TouchableOpacity>
        </View>
        <TextInput
          style={styles.input}
          placeholder={newGuildKind === "academia" ? "Nome da academia" : "Nome do grupo"}
          placeholderTextColor="#64748B"
          value={newGuildName}
          onChangeText={setNewGuildName}
        />
        {newGuildKind === "academia" && !master && (
          <>
            <TextInput
              style={styles.input}
              placeholder="CNPJ da academia (ex.: 12.345.678/0001-90)"
              placeholderTextColor="#64748B"
              keyboardType="number-pad"
              value={newGuildCnpj}
              onChangeText={setNewGuildCnpj}
            />
            <Text style={styles.muted}>
              O CNPJ e a foto ficam privados: só o master confere.
            </Text>
            <TouchableOpacity
              style={styles.manageButton}
              disabled={updating || saving}
              onPress={() =>
                void run(async () => {
                  const url = await pickAndUploadPhoto(uid, "reportPhotos");
                  if (url) setNewGuildPhoto(url);
                }, "Foto anexada!")
              }
            >
              <Text style={styles.manageText}>
                {newGuildPhoto ? "✅ Foto da fachada/alvará anexada" : "📷 Anexar foto da fachada ou do alvará"}
              </Text>
            </TouchableOpacity>
          </>
        )}
        <TouchableOpacity style={[styles.joinButton, (updating || saving) && styles.disabled]} disabled={updating || saving} onPress={() => void handleCreateGuild()}>
          <Text style={styles.joinText}>
            {newGuildKind === "comunidade"
              ? "Criar grupo da comunidade"
              : master
                ? "Criar academia verificada"
                : "Criar e pedir verificação"}
          </Text>
        </TouchableOpacity>
        </>)}
      </View>

      {manageGuild && canStaff && (
        <View style={styles.card}>
          <View style={styles.listHeader}>
          <Text style={styles.cardTitle}>••• {manageGuild.nome}</Text>
          <TouchableOpacity style={styles.regionToggle} onPress={() => setManageGuildId(null)}>
            <Text style={styles.link}>Fechar</Text>
          </TouchableOpacity>
        </View>
          {canManage && (
            <>
              <TextInput style={styles.input} placeholder="Nome da academia" placeholderTextColor="#64748B" value={editName} onChangeText={setEditName} />
              {!!editPhoto.trim() && <Image source={{ uri: editPhoto.trim() }} style={styles.guildPhoto} />}
              <TouchableOpacity
                style={[styles.smallButton, (updating || saving) && styles.disabled]}
                disabled={updating || saving}
                onPress={() =>
                  void run(async () => {
                    const url = await pickAndUploadPhoto(uid, "guildPhotos");
                    if (url) setEditPhoto(url);
                  }, "Foto enviada! Toque em Salvar dados da academia para aplicar.")
                }
              >
                <Text style={styles.smallButtonText}>📷 Enviar foto da academia</Text>
              </TouchableOpacity>
              <TextInput style={styles.input} placeholder="Descrição" placeholderTextColor="#64748B" value={editDesc} onChangeText={setEditDesc} />
              <TouchableOpacity style={styles.joinButton} disabled={updating || saving} onPress={handleSaveGuildInfo}>
                <Text style={styles.joinText}>Salvar dados da academia</Text>
              </TouchableOpacity>
              <Text style={styles.sectionTitle}>QR CODE DA ACADEMIA</Text>
              <Text style={styles.muted}>Cole na academia: o aluno escaneia e pede entrada.</Text>
              <Image
                source={{
                  uri: `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&data=${encodeURIComponent(
                    `https://marcelorjrj.github.io/solo-fitness/?guilda=${manageGuild.guildId}`
                  )}`,
                }}
                style={styles.qrImage}
              />
            </>
          )}

          <Text style={styles.sectionTitle}>CARTAZ DA GUILDA</Text>

          <TouchableOpacity
            style={styles.joinButton}
            onPress={() => void shareGuildPoster(manageGuild)}
          >
            <Text style={styles.joinText}>🖨️ Cartaz da guilda</Text>
          </TouchableOpacity>

          <Text style={styles.sectionTitle}>PEDIDOS DE ENTRADA • {members.filter((m) => m.status === "pending").length}</Text>
          {members.filter((m) => m.status === "pending").length ? (
            members
              .filter((m) => m.status === "pending")
              .map((member) => (
                <View key={member.uid} style={styles.memberRow}>
                  <Text style={styles.body}>{member.displayName}</Text>
                  <View style={styles.row}>
                    <TouchableOpacity
                      style={styles.smallButton}
                      disabled={updating}
                      onPress={() =>
                        void run(async () => {
                          await approveGuildMember(member);
                        }, `${member.displayName} entrou na guilda.`)
                      }
                    >
                      <Text style={styles.smallButtonText}>Aprovar</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.dangerOutline}
                      disabled={updating}
                      onPress={() => void run(() => removeGuildMember(manageGuild.guildId, member.uid), "Pedido recusado.")}
                    >
                      <Text style={styles.dangerOutlineText}>Recusar</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
          ) : (
            <Text style={styles.muted}>Nenhum pedido aguardando.</Text>
          )}

          <Text style={styles.sectionTitle}>MEMBROS • {members.filter((m) => m.status === "active").length}</Text>
          {members.filter((m) => m.status === "active").length === 0 && (
            <View style={{ gap: 8 }}>
<Text style={styles.muted}>Sem membros ainda. Compartilhe o cartaz ou adicione alunos abaixo.</Text>
              <TouchableOpacity
                style={styles.smallButton}
                onPress={() => void shareGuildPoster(manageGuild)}
              >
                <Text style={styles.smallButtonText}>🖨️ Compartilhar cartaz da guilda</Text>
              </TouchableOpacity>
            </View>
          )}
          {members
            .filter((m) => m.status === "active")
            .map((member) => (
              <View key={member.uid} style={styles.memberRow}>
                <View style={styles.memberInfo}>
                  <Text style={styles.body}>{member.displayName}</Text>
                  <Text style={styles.meta}>
                    {ROLE_LABEL[member.role]}
                    {profileOf(member).professorVerificado ? " • ✅ Professor verificado" : ""}
                    {member.professorRequest && member.role === "aluno" ? " • pediu para ser professor" : ""}
                    {member.professorRequest && member.role === "aluno" && !profileOf(member).professorVerificado
                      ? " • CREF ainda não conferido"
                      : ""}
                  </Text>
                </View>
                <View style={styles.row}>
                  {manageGuild.kind === "academia" && canManage && member.role === "aluno" && member.professorRequest && (
                    <>
                      <TouchableOpacity
                        style={styles.smallButton}
                        disabled={updating}
                        onPress={() => void run(() => setGuildMember(manageGuild.guildId, profileOf(member), "professor"), `${member.displayName} liberado como professor.`)}
                      >
                        <Text style={styles.smallButtonText}>Liberar professor</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.ghostButton}
                        disabled={updating}
                        onPress={() => void run(() => requestProfessorRole(manageGuild.guildId, member.uid, false), "Pedido de professor recusado.")}
                      >
                        <Text style={styles.ghostText}>Recusar</Text>
                      </TouchableOpacity>
                    </>
                  )}
                  {manageGuild.kind === "academia" && canManage && member.role !== "professor" && !member.professorRequest && (
                    <TouchableOpacity
                      style={styles.smallButton}
                      disabled={updating}
                      onPress={() => void run(() => setGuildMember(manageGuild.guildId, profileOf(member), "professor"), `${member.displayName} agora é professor.`)}
                    >
                      <Text style={styles.smallButtonText}>Tornar professor</Text>
                    </TouchableOpacity>
                  )}
                  {canManage && member.role === "professor" && (
                    <TouchableOpacity
                      style={styles.smallButton}
                      disabled={updating}
                      onPress={() => void run(() => setGuildMember(manageGuild.guildId, profileOf(member), "aluno"), `${member.displayName} voltou a aluno.`)}
                    >
                      <Text style={styles.smallButtonText}>Remover professor</Text>
                    </TouchableOpacity>
                  )}
                  {master && member.role !== "owner" && (
                    <TouchableOpacity
                      style={styles.smallButton}
                      disabled={updating}
                      onPress={() =>
                        void run(async () => {
                          await setGuildMember(manageGuild.guildId, profileOf(member), "owner");
                          await updateGuild(manageGuild.guildId, { ownerUid: member.uid });
                        }, `${member.displayName} agora é dono da academia.`)
                      }
                    >
                      <Text style={styles.smallButtonText}>Tornar dono</Text>
                    </TouchableOpacity>
                  )}
                  {(canManage || member.role === "aluno") && member.uid !== uid && (
                    <TouchableOpacity
                      style={styles.ghostButton}
                      disabled={updating}
                      onPress={() => void run(() => removeGuildMember(manageGuild.guildId, member.uid), `${member.displayName} removido da guilda.`)}
                    >
                      <Text style={styles.ghostText}>Remover</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            ))}

          {canManage && (
            <>
              <Text style={styles.sectionTitle}>EXCLUIR GUILDA</Text>
              <Text style={styles.muted}>Apaga a guilda e os vínculos dos membros. Não tem volta.</Text>
              {confirmDeleteId === manageGuild.guildId ? (
                <View style={styles.row}>
                  <TouchableOpacity style={styles.dangerButton} disabled={updating} onPress={() => void handleDeleteGuild(manageGuild)}>
                    <Text style={styles.dangerText}>Confirmar exclusão de {manageGuild.nome}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.ghostButton} disabled={updating} onPress={() => setConfirmDeleteId(null)}>
                    <Text style={styles.ghostText}>Voltar</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity style={styles.dangerOutline} disabled={updating} onPress={() => setConfirmDeleteId(manageGuild.guildId)}>
                  <Text style={styles.dangerOutlineText}>Excluir esta guilda</Text>
                </TouchableOpacity>
              )}
            </>
          )}

          <Text style={styles.sectionTitle}>ADICIONAR ALUNO</Text>
          {profiles.filter((person) => !members.some((m) => m.uid === person.uid)).length ? (
            profiles
              .filter((person) => !members.some((m) => m.uid === person.uid))
              .map((person) => (
                <View key={person.uid} style={styles.memberRow}>
                  <Text style={styles.body}>{person.displayName}</Text>
                  <TouchableOpacity
                    style={styles.smallButton}
                    disabled={updating}
                    onPress={() => void run(() => setGuildMember(manageGuild.guildId, person, "aluno"), `${person.displayName} adicionado como aluno.`)}
                  >
                    <Text style={styles.smallButtonText}>Adicionar</Text>
                  </TouchableOpacity>
                </View>
              ))
          ) : (
            <Text style={styles.muted}>Todas as pessoas cadastradas já estão nesta guilda.</Text>
          )}
        </View>
      )}

      {notice && <Text style={styles.notice}>{notice}</Text>}
      {error && <Text style={styles.errorText}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12, paddingVertical: 8 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  kicker: { color: "#22D3EE", fontSize: 10, fontWeight: "900", letterSpacing: 1.4 },
  title: { color: "#F8FAFC", fontSize: 26, fontWeight: "900" },
  subtitle: { color: "#94A3B8", fontSize: 13, lineHeight: 19 },
  currentCard: { gap: 7, padding: 14, borderRadius: 8, backgroundColor: "#0B1728", borderWidth: 1, borderColor: "rgba(34,211,238,0.3)" },
  currentLabel: { color: "#22D3EE", fontWeight: "900", fontSize: 11 },
  currentName: { color: "#F8FAFC", fontWeight: "900", fontSize: 24 },
  meta: { color: "#A8B8CC", fontSize: 14 },
  muted: { color: "#A8B8CC", fontSize: 14, lineHeight: 19 },
  body: { color: "#E2E8F0", fontSize: 17, fontWeight: "700", flexShrink: 1 },
  loading: { flexDirection: "row", gap: 8, alignItems: "center" },
  listHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 },
  sectionTitle: { color: "#E2E8F0", fontWeight: "900", fontSize: 16 },
  link: { color: "#38BDF8", fontWeight: "900", fontSize: 15 },
  guildCard: { gap: 7, padding: 13, borderRadius: 8, borderWidth: 1, borderColor: "#26364A", backgroundColor: "#0B1728" },
  guildCurrent: { borderColor: "#22D3EE" },
  guildHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  guildPhoto: { width: 64, height: 64, borderRadius: 18 },
  guildName: { color: "#F8FAFC", fontWeight: "900", fontSize: 19, flexShrink: 1, flex: 1 },
  badge: { color: "#67E8F9", fontSize: 10, fontWeight: "800" },
  description: { color: "#CBD5E1", fontSize: 12, lineHeight: 18 },
  row: { flexDirection: "row", gap: 8, flexWrap: "wrap", alignItems: "center" },
  joinButton: { backgroundColor: "#22D3EE", padding: 10, borderRadius: 6, alignItems: "center", justifyContent: "center", minHeight: 56 },
  joinText: { color: "#06101B", fontWeight: "900", fontSize: 16 },
  leaveButton: { borderWidth: 1, borderColor: "#64748B", padding: 9, borderRadius: 6, justifyContent: "center", minHeight: 56 },
  leaveText: { color: "#E2E8F0", fontWeight: "900", fontSize: 15 },
  manageButton: { borderWidth: 1, borderColor: "#22D3EE", padding: 9, borderRadius: 6, justifyContent: "center", minHeight: 56 },
  manageText: { color: "#67E8F9", fontWeight: "900", fontSize: 15 },
  disabled: { opacity: 0.5 },
  card: { gap: 10, padding: 14, backgroundColor: "rgba(46,16,80,0.55)", borderWidth: 1, borderColor: "rgba(192,132,252,0.45)", borderRadius: 16 },
  cardTitle: { color: "#22D3EE", fontWeight: "900", letterSpacing: 0.5, fontSize: 18 },
  collapseHead: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 60 },
  collapseCard: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 64, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, borderColor: "rgba(192,132,252,0.45)", backgroundColor: "rgba(46,16,80,0.55)" },
  collapseTitle: { color: "#F8FAFC", fontWeight: "900", fontSize: 18, flex: 1 },
  collapseChevron: { color: "#E9D5FF", fontWeight: "900", fontSize: 18 },
  shield: { fontSize: 44 },
  dotsButton: { width: 56, height: 56, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center" },
  dotsText: { color: "#F8FAFC", fontWeight: "900", fontSize: 18 },
  membersRow: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 60 },
  face: { width: 52, height: 52, borderRadius: 26 },
  faceFallback: { backgroundColor: "#7C3AED", alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "rgba(255,255,255,0.25)" },
  faceLetter: { color: "#FFFFFF", fontWeight: "900", fontSize: 20 },
  membersMore: { color: "#E9D5FF", fontWeight: "900", fontSize: 17 },
  memberLine: { color: "#E2E8F0", fontSize: 16, paddingVertical: 4 },
  versusRow: { gap: 5, paddingVertical: 5 },
  versusHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 },
  versusMine: { color: "#F0ABFC" },
  versusXp: { color: "#FBBF24", fontWeight: "900", fontSize: 16 },
  versusBar: { height: 16, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.45)", overflow: "hidden" },
  versusFill: { height: "100%", borderRadius: 999, backgroundColor: "#64748B" },
  versusFillMine: { backgroundColor: "#D946EF" },
  shareBig: { width: "100%", minHeight: 64, borderRadius: 18, backgroundColor: "#9333EA", alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  shareBigText: { color: "#FFFFFF", fontSize: 18, fontWeight: "900", textAlign: "center" },
  tiles: { flexDirection: "row", gap: 10 },
  tile: { flex: 1, minHeight: 104, borderRadius: 20, borderWidth: 2, borderColor: "rgba(192,132,252,0.4)", backgroundColor: "rgba(46,16,80,0.55)", alignItems: "center", justifyContent: "center", gap: 2, padding: 8 },
  tileOn: { borderColor: "#E879F9", backgroundColor: "rgba(147,51,234,0.35)" },
  tileAlert: { borderColor: "#F59E0B", backgroundColor: "rgba(245,158,11,0.2)" },
  tileIcon: { fontSize: 34 },
  tileLabel: { color: "#FFFFFF", fontWeight: "900", fontSize: 17 },
  tileSub: { color: "#E9D5FF", fontSize: 14, fontWeight: "700" },
  treasuryValue: { color: "#FBBF24", fontSize: 28, fontWeight: "900" },
  regionToggle: { minHeight: 56, justifyContent: "center", paddingHorizontal: 10 },
  input: { color: "#F8FAFC", fontSize: 16, backgroundColor: "#050B14", borderWidth: 1, borderColor: "rgba(34,211,238,0.25)", borderRadius: 10, padding: 12, minHeight: 56 },
  memberRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#1E293B", flexWrap: "wrap" },
  memberInfo: { flex: 1, minWidth: 120, gap: 2 },
  qrImage: { width: 180, height: 180, alignSelf: "center", borderRadius: 8, backgroundColor: "#FFFFFF" },
  smallButton: { borderWidth: 1, borderColor: "#22D3EE", paddingHorizontal: 10, paddingVertical: 7, borderRadius: 7, justifyContent: "center", minHeight: 56 },
  smallButtonText: { color: "#67E8F9", fontWeight: "900", fontSize: 15 },
  dangerButton: { backgroundColor: "#DC2626", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, minHeight: 56, justifyContent: "center" },
  dangerText: { color: "#FFFFFF", fontWeight: "900", fontSize: 12 },
  dangerOutline: { alignSelf: "flex-start", borderWidth: 1, borderColor: "#DC2626", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, minHeight: 56, justifyContent: "center" },
  dangerOutlineText: { color: "#FCA5A5", fontWeight: "900", fontSize: 12 },
  ghostButton: { paddingHorizontal: 10, paddingVertical: 7, minHeight: 56, justifyContent: "center" },
  ghostText: { color: "#CBD5E1", fontWeight: "800", fontSize: 15 },
  notice: { color: "#67E8F9", padding: 9, backgroundColor: "rgba(34,211,238,0.1)", borderRadius: 6 },
  errorText: { color: "#FCA5A5", fontSize: 12 },
  refresh: { padding: 10, minHeight: 56, justifyContent: "center" },
  guidanceHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12, paddingTop: 14, borderTopWidth: 1, borderTopColor: "#26364A" },
  guidanceToggle: { borderWidth: 1, borderColor: "#22D3EE", paddingHorizontal: 12, paddingVertical: 9, borderRadius: 7 },
  guidanceToggleText: { color: "#67E8F9", fontWeight: "900", fontSize: 12 },
  kindChoice: { flexGrow: 1, flexBasis: 140, minHeight: 72, justifyContent: "center", borderWidth: 1, borderColor: "#26364A", borderRadius: 10, padding: 12, gap: 3, backgroundColor: "#0B1728" },
  kindChoiceActive: { borderColor: "#22D3EE", backgroundColor: "#164E63" },
  kindChoiceText: { color: "#ECFEFF", fontWeight: "900", fontSize: 14 },
  tournamentPair: { gap: 6, paddingVertical: 6 },
  tournamentRow: { flexDirection: "row", alignItems: "stretch", gap: 8 },
  tournamentSide: { flex: 1, minWidth: 0, gap: 2, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: "#26364A", backgroundColor: "#0B1728" },
  tournamentWinner: { borderColor: "#FBBF24", backgroundColor: "rgba(120,80,4,0.35)" },
  winnerLabel: { color: "#FBBF24", fontSize: 11, fontWeight: "900", letterSpacing: 0.6 },
  tournamentVs: { alignSelf: "center", color: "#67E8F9", fontWeight: "900", fontSize: 13 },
});
