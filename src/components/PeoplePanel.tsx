import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, KeyboardAvoidingView, Modal, Platform, ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { deleteUser, updateProfile } from "firebase/auth";
import { deleteDoc, doc } from "firebase/firestore";
import { auth, db } from "../firebaseConfig";
import {
  acceptConnection,
  banUser,
  claimReferralBonus,
  createDuel,
  inviteCodeFor,
  loadMyReferrals,
  Referral,
  registerReferral,
  blockUser,
  deleteReport,
  isBanActive,
  ChatMessage,
  Connection,
  isMasterEmail,
  loadAllBans,
  loadBlockedUids,
  loadConnections,
  loadMasterEmails,
  loadMessages,
  loadMyMemberships,
  loadReports,
  loadPublicProfiles,
  pairIdFor,
  PublicProfile,
  removeConnection,
  reportUser,
  requestConnection,
  sendMessage,
  unbanUser,
  unblockUser,
  UserBan,
  UserReport,
  updatePublicProfile,
} from "../services/community";
import { pickAndUploadPhoto } from "../services/photoUpload";
import { friendlyDisplayName } from "../services/displayName";
import { ProfileActivityModal, ProfileSummary } from "./ProfileActivityModal";
import {
  grantPremium,
  isPremiumActive,
  loadAllPremiumGrants,
  PremiumGrant,
  revokePremium,
} from "../services/premium";

interface Props {
  uid: string;
  displayName: string;
  regiao: string;
  nivel: number;
  moedas: number;
  onReward: (xp: number, coins: number, label: string) => void;
  onSpendCoins: (amount: number, label: string) => boolean;
}

export function PeoplePanel({ uid, displayName, regiao, nivel, moedas, onReward, onSpendCoins }: Props) {
  const master = isMasterEmail(auth.currentUser?.email);
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [myName, setMyName] = useState(displayName);
  const [myPhoto, setMyPhoto] = useState("");
  const [chatWith, setChatWith] = useState<PublicProfile | null>(null);
  const [expandedPersonUid, setExpandedPersonUid] = useState<string | null>(null);
  const [selectedProfile, setSelectedProfile] = useState<ProfileSummary | null>(null);
  const chatScrollRef = useRef<any>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [blockedUids, setBlockedUids] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reports, setReports] = useState<UserReport[]>([]);
  const [bans, setBans] = useState<UserBan[]>([]);
  const [reporting, setReporting] = useState<PublicProfile | null>(null);
  const [reportText, setReportText] = useState("");
  const [reportPhoto, setReportPhoto] = useState("");
  const [banning, setBanning] = useState<PublicProfile | null>(null);
  const [banReason, setBanReason] = useState("");
  const [inviteInput, setInviteInput] = useState("");
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [premiumGrants, setPremiumGrants] = useState<PremiumGrant[]>([]);
  // E-mails privados: só o master carrega (regras de users/); nunca público.
  const [masterEmails, setMasterEmails] = useState<Record<string, string>>({});
  // Confirmação em dois toques: guarda `${uid}:${ação}` aguardando o 2º toque.
  const [confirmPremium, setConfirmPremium] = useState<string | null>(null);
  const [showProfile, setShowProfile] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [showMaster, setShowMaster] = useState(false);
  const [showBlocked, setShowBlocked] = useState(false);
  const [showAccount, setShowAccount] = useState(false);

  useEffect(() => {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      const code = new URLSearchParams(window.location.search).get("convite");
      if (code) setInviteInput(code.toUpperCase());
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [people, links, blocked] = await Promise.all([
        loadPublicProfiles(),
        loadConnections(uid),
        loadBlockedUids(uid).catch(() => [] as string[]),
      ]);
      setProfiles(people);
      setConnections(links);
      setBlockedUids(blocked);
      setReferrals(await loadMyReferrals(uid).catch(() => [] as Referral[]));
      if (master) {
        setReports(await loadReports().catch(() => [] as UserReport[]));
        setBans(await loadAllBans().catch(() => [] as UserBan[]));
        setPremiumGrants(await loadAllPremiumGrants().catch(() => [] as PremiumGrant[]));
        setMasterEmails(await loadMasterEmails().catch(() => ({} as Record<string, string>)));
      }
      const me = people.find((person) => person.uid === uid);
      if (me) {
        setMyName(me.displayName);
        setMyPhoto(me.photoURL ?? "");
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar as pessoas.");
    } finally {
      setLoading(false);
    }
  }, [uid, master]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const refreshMessages = useCallback(
    async (person: PublicProfile) => {
      try {
        setMessages(await loadMessages(pairIdFor(uid, person.uid)));
      } catch {
        setMessages([]);
      }
    },
    [uid]
  );

  useEffect(() => {
    if (chatWith) void refreshMessages(chatWith);
  }, [chatWith, refreshMessages]);

  const run = async (action: () => Promise<void>, success: string) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(success);
      await refresh();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "Não foi possível concluir.");
    } finally {
      setSaving(false);
    }
  };

  const saveMyProfile = () =>
    run(async () => {
      const name = friendlyDisplayName(myName.trim() || displayName, auth.currentUser?.email, uid);
      const photoURL = myPhoto.trim() || null;
      await updatePublicProfile(uid, { displayName: name, photoURL });
      if (auth.currentUser) {
        await updateProfile(auth.currentUser, { displayName: name, photoURL: photoURL ?? undefined }).catch(() => undefined);
      }
    }, "Nome salvo! É assim que você aparece no app.");

  const connectionFor = (otherUid: string) => connections.find((link) => link.pairId === pairIdFor(uid, otherUid));

  const handleSend = async () => {
    if (!chatWith || !draft.trim() || saving) return;
    const text = draft;
    setDraft("");
    try {
      await sendMessage(uid, chatWith.uid, text);
      await refreshMessages(chatWith);
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "Não foi possível enviar a mensagem.");
      setDraft(text);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#22D3EE" />
        <Text style={styles.muted}>Carregando pessoas…</Text>
      </View>
    );
  }

  const others = profiles.filter((person) => person.uid !== uid && !blockedUids.includes(person.uid));
  const blockedPeople = profiles.filter((person) => blockedUids.includes(person.uid));

  const handleDeleteAccount = () =>
    run(async () => {
      const current = auth.currentUser;
      if (!current) throw new Error("Você precisa estar logado.");
      const memberships = await loadMyMemberships(uid).catch(() => []);
      await Promise.all([
        deleteDoc(doc(db, "publicProfiles", uid)).catch(() => undefined),
        deleteDoc(doc(db, "regionalRanking", uid)).catch(() => undefined),
        deleteDoc(doc(db, "users", uid)).catch(() => undefined),
        ...memberships.map((member) =>
          deleteDoc(doc(db, "guildMembers", `${member.guildId}_${uid}`)).catch(() => undefined)
        ),
        ...connections.map((link) => removeConnection(link.pairId).catch(() => undefined)),
      ]);
      try {
        await deleteUser(current);
      } catch {
        throw new Error("Seus dados foram apagados. Para excluir o login, saia, entre de novo e repita a exclusão (o Firebase exige login recente).");
      }
    }, "Conta excluída.");

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <TouchableOpacity style={styles.collapseHead} onPress={() => setShowProfile((v) => !v)}>
          {!!myPhoto.trim() && <Image source={{ uri: myPhoto.trim() }} style={styles.avatarSmall} />}
          <View style={styles.personInfo}>
            <Text style={styles.profileName} numberOfLines={1}>{myName || displayName}{master ? " • MASTER" : ""}</Text>
            <Text style={styles.muted}>📍 {regiao} • Nv. {nivel}</Text>
          </View>
          <Text style={styles.collapseChevron}>{showProfile ? "▾" : "✏️ ▸"}</Text>
        </TouchableOpacity>
        {showProfile && (
        <>
        <Text style={styles.body}>Nome de usuário</Text>
        {myName.includes("@") ? (
          <Text style={styles.muted}>Escolha um nome de caçador para aparecer no ranking, no feed e na guilda.</Text>
        ) : null}
        <TextInput style={styles.input} placeholder="Ex.: Caçador das Sombras" placeholderTextColor="#64748B" value={myName} onChangeText={setMyName} maxLength={40} />
        <TouchableOpacity style={[styles.primaryButton, saving && styles.disabled]} disabled={saving} onPress={() => void saveMyProfile()}>
          <Text style={styles.primaryText}>Salvar nome</Text>
        </TouchableOpacity>
        <Text style={styles.body}>Foto de perfil</Text>
        <TouchableOpacity
          style={[styles.smallButton, saving && styles.disabled]}
          disabled={saving}
          onPress={() =>
            void run(async () => {
              const url = await pickAndUploadPhoto(uid, "profilePhotos");
              if (url) {
                setMyPhoto(url);
                await updatePublicProfile(uid, { displayName: friendlyDisplayName(myName.trim() || displayName, auth.currentUser?.email, uid), photoURL: url });
                if (auth.currentUser) {
                  await updateProfile(auth.currentUser, { photoURL: url }).catch(() => undefined);
                }
              }
            }, "Foto enviada e aplicada!")
          }
        >
          <Text style={styles.smallButtonText}>📷 Enviar foto do aparelho</Text>
        </TouchableOpacity>
        </>
        )}
      </View>

      {master && (
        <TouchableOpacity style={styles.masterHead} onPress={() => setShowMaster((v) => !v)}>
          <Text style={styles.masterHeadText}>🚨 Master • Denúncias ({reports.length})</Text>
          <Text style={styles.collapseChevron}>{showMaster ? "▾" : "▸"}</Text>
        </TouchableOpacity>
      )}
      {master && showMaster && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>🚨 DENÚNCIAS • {reports.length}</Text>
          <Text style={styles.muted}>Só você (master) vê. Verificações de academia/professor: aba Guilda.</Text>
          {reports.length ? (
            reports.map((report) => {
              const reported = profiles.find((person) => person.uid === report.reportedUid);
              const reporter = profiles.find((person) => person.uid === report.uid);
              return (
                <View key={report.id} style={styles.rowBetween}>
                  <View style={styles.personInfo}>
                    <Text style={styles.body}>
                      {reported?.displayName ?? report.reportedUid} denunciado por {reporter?.displayName ?? report.uid}
                    </Text>
                    <Text style={styles.muted}>
                      {new Date(report.createdAt).toLocaleString()} • {report.reason}
                    </Text>
                    {report.photoURL && <Image source={{ uri: report.photoURL }} style={styles.reportPhoto} />}
                    {report.evidenceMessages.length > 0 && (
                      <Text style={styles.muted}>Conversa anexada:{"\n"}{report.evidenceMessages.join("\n")}</Text>
                    )}
                  </View>
                  <TouchableOpacity
                    style={styles.smallButton}
                    disabled={saving}
                    onPress={() => void run(() => deleteReport(report.id), "Denúncia marcada como resolvida.")}
                  >
                    <Text style={styles.smallButtonText}>Resolver</Text>
                  </TouchableOpacity>
                </View>
              );
            })
          ) : (
            <Text style={styles.muted}>Nenhuma denúncia por aqui. 🎉</Text>
          )}
        </View>
      )}

      <View style={styles.card}>
        <TouchableOpacity style={styles.collapseHead} onPress={() => setShowInvite((v) => !v)}>
          <Text style={styles.collapseTitle}>🎁 Convite +100 XP{referrals.some((e) => !e.claimedByInviter) ? ` • 🎉 ${referrals.filter((e) => !e.claimedByInviter).length} para coletar` : ""}</Text>
          <Text style={styles.collapseChevron}>{showInvite ? "▾" : "••• ▸"}</Text>
        </TouchableOpacity>
        {showInvite && (
        <>
        <Text style={styles.muted}>Código: <Text style={styles.body}>{inviteCodeFor(uid)}</Text> • +100 XP para os dois</Text>
        <TouchableOpacity
          style={styles.primaryButton}
          disabled={saving}
          onPress={() =>
            void run(async () => {
              const link = `https://marcelorjrj.github.io/solo-fitness/?convite=${inviteCodeFor(uid)}`;
              const text = `⚔️ Entra no Solo Fitness comigo! Treine, suba de nível e dispute o ranking da nossa cidade. Use meu convite e ganhe +100 XP: ${link}`;
              if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.share) {
                await navigator.share({ title: "Solo Fitness", text, url: link });
              } else if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.clipboard) {
                await navigator.clipboard.writeText(text);
              } else {
                await Share.share({ message: text });
              }
            }, "Convite pronto para compartilhar!")
          }
        >
          <Text style={styles.primaryText}>Compartilhar meu convite</Text>
        </TouchableOpacity>
        {referrals.filter((entry) => !entry.claimedByInviter).map((entry) => (
          <View key={entry.inviteeUid} style={styles.rowBetween}>
            <Text style={styles.body}>🎉 {entry.inviteeName} entrou pelo seu convite!</Text>
            <TouchableOpacity
              style={styles.smallButton}
              disabled={saving}
              onPress={() =>
                void run(async () => {
                  await claimReferralBonus(entry.inviteeUid);
                  onReward(100, 0, "Bônus de convite");
                }, "+100 XP de bônus de convite coletado!")
              }
            >
              <Text style={styles.smallButtonText}>Coletar +100 XP</Text>
            </TouchableOpacity>
          </View>
        ))}
        <Text style={styles.muted}>Código recebido (1 vez por conta):</Text>
        <View style={styles.row}>
          <TextInput
            style={[styles.input, styles.messageInput]}
            placeholder="Código do convite"
            placeholderTextColor="#64748B"
            autoCapitalize="characters"
            value={inviteInput}
            onChangeText={setInviteInput}
          />
          <TouchableOpacity
            style={[styles.smallButton, (saving || !inviteInput.trim()) && styles.disabled]}
            disabled={saving || !inviteInput.trim()}
            onPress={() =>
              void run(async () => {
                const registered = await registerReferral(uid, displayName, inviteInput);
                if (!registered) throw new Error("Você já usou um código de convite nesta conta.");
                setInviteInput("");
                onReward(100, 0, "Bônus de boas-vindas do convite");
              }, "🎁 +100 XP de boas-vindas!")
            }
          >
            <Text style={styles.smallButtonText}>Usar código</Text>
          </TouchableOpacity>
        </View>
        </>
        )}
      </View>

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>👥 PESSOAS • {others.length}</Text>
          <TouchableOpacity style={styles.refreshBtn} onPress={() => void refresh()}>
            <Text style={styles.link}>Atualizar</Text>
          </TouchableOpacity>
        </View>
        {others.length > 0 &&
          !connections.some((link) => link.status === "accepted") && (
            <View style={{ gap: 8 }}>
              <Text style={styles.muted}>Sem amigos ainda: toque em Adicionar ou convide. 🤝</Text>
              <TouchableOpacity
                style={styles.primaryButton}
                disabled={saving}
                onPress={() =>
                  void run(async () => {
                    const link = `https://marcelorjrj.github.io/solo-fitness/?convite=${inviteCodeFor(uid)}`;
                    const text = `⚔️ Entra no Solo Fitness comigo! Treine, suba de nível e dispute o ranking da nossa cidade. Use meu convite e ganhe +100 XP: ${link}`;
                    if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.share) {
                      await navigator.share({ title: "Solo Fitness", text, url: link });
                    } else if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.clipboard) {
                      await navigator.clipboard.writeText(text);
                    } else {
                      await Share.share({ message: text });
                    }
                  }, "Convite pronto para compartilhar!")
                }
              >
                <Text style={styles.primaryText}>Convidar um amigo (+100 XP)</Text>
              </TouchableOpacity>
            </View>
          )}
        {others.length ? (
          others.map((person) => {
            const link = connectionFor(person.uid);
            const receivedRequest = link?.status === "pending" && link.requestedBy !== uid;
            return (
              <View key={person.uid} style={styles.personRow}>
                <TouchableOpacity
                  style={styles.personTap}
                  onPress={() =>
                    setSelectedProfile({
                      uid: person.uid,
                      displayName: person.displayName,
                      photoURL: person.photoURL,
                      nivel: person.nivel,
                      regiao: person.regiao,
                      professorVerificado: person.professorVerificado === true,
                      premium: master && isPremiumActive(premiumGrants.find((entry) => entry.uid === person.uid)),
                      masterEmail: master ? masterEmails[person.uid] ?? null : null,
                      avatar: {
                        sexo: person.avatarSexo,
                        aura: person.avatarAura,
                        equipados: person.avatarEquipados,
                        avatarCosmeticos: person.avatarCosmeticos,
                      },
                    })
                  }
                >
                {person.photoURL ? (
                  <Image source={{ uri: person.photoURL }} style={styles.avatarSmall} />
                ) : (
                  <View style={[styles.avatarSmall, styles.avatarFallback]}>
                    <Text style={styles.avatarLetter}>{person.displayName.slice(0, 1).toUpperCase()}</Text>
                  </View>
                )}
                <View style={styles.personInfo}>
                  <Text style={styles.body} numberOfLines={1}>{person.displayName}</Text>
                  {master && !!masterEmails[person.uid] && (
                    <Text style={styles.muted} numberOfLines={1}>📧 {masterEmails[person.uid]}</Text>
                  )}
                  <Text style={styles.muted}>
                    {person.regiao || "Sem região"} • Nv. {person.nivel}
                    {person.professorVerificado ? " • ✅ Professor verificado" : ""}
                    {link?.status === "accepted" ? " • Amigos" : link ? " • Pedido pendente" : ""}
                    {master && isBanActive(bans.find((entry) => entry.uid === person.uid) ?? null)
                      ? ` • 🚫 Banido${bans.find((entry) => entry.uid === person.uid)?.bannedUntil ? ` até ${new Date(bans.find((entry) => entry.uid === person.uid)!.bannedUntil!).toLocaleString()}` : " (definitivo)"}`
                      : ""}
                    {master && isPremiumActive(premiumGrants.find((entry) => entry.uid === person.uid))
                      ? ` • ⭐ Premium${premiumGrants.find((entry) => entry.uid === person.uid)?.expiresAt ? ` até ${new Date(premiumGrants.find((entry) => entry.uid === person.uid)!.expiresAt!).toLocaleDateString()}` : " (sem prazo)"}`
                      : ""}
                  </Text>
                </View>
                </TouchableOpacity>
                <View style={styles.actions}>
                  {!link && (
                    <TouchableOpacity style={styles.smallButton} disabled={saving} onPress={() => void run(() => requestConnection(uid, person.uid), `Pedido enviado para ${person.displayName}.`)}>
                      <Text style={styles.smallButtonText}>Adicionar</Text>
                    </TouchableOpacity>
                  )}
                  {receivedRequest && link && (
                    <TouchableOpacity style={styles.smallButton} disabled={saving} onPress={() => void run(() => acceptConnection(link.pairId), `Você e ${person.displayName} agora são amigos.`)}>
                      <Text style={styles.smallButtonText}>Aceitar</Text>
                    </TouchableOpacity>
                  )}
                  {link && receivedRequest && (
                    <TouchableOpacity style={styles.ghostButton} disabled={saving} onPress={() => void run(() => removeConnection(link.pairId), "Pedido recusado.")}>
                      <Text style={styles.ghostText}>Recusar</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity style={styles.smallButton} onPress={() => setChatWith(chatWith?.uid === person.uid ? null : person)}>
                    <Text style={styles.smallButtonText}>Mensagem</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.ghostButton}
                    onPress={() => setExpandedPersonUid(expandedPersonUid === person.uid ? null : person.uid)}
                  >
                    <Text style={styles.ghostText}>{expandedPersonUid === person.uid ? "▲" : "•••"}</Text>
                  </TouchableOpacity>
                  {expandedPersonUid === person.uid && (
                    <>
                  {link && !receivedRequest && (
                    <TouchableOpacity style={styles.ghostButton} disabled={saving} onPress={() => void run(() => removeConnection(link.pairId), "Conexão removida.")}>
                      <Text style={styles.ghostText}>{link.status === "accepted" ? "Desfazer amizade" : "Cancelar pedido"}</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={styles.smallButton}
                    disabled={saving}
                    onPress={() =>
                      void run(
                        () =>
                          createDuel(
                            { uid, name: displayName, power: nivel * 12 },
                            { uid: person.uid, name: person.displayName, power: person.nivel * 12 }
                          ),
                        `⚔️ Desafio enviado para ${person.displayName}! Ele aceita na aba Início.`
                      )
                    }
                  >
                    <Text style={styles.smallButtonText}>⚔️ Duelo</Text>
                  </TouchableOpacity>
                  {moedas >= 100 && (
                    <TouchableOpacity
                      style={styles.smallButton}
                      disabled={saving}
                      onPress={() =>
                        void run(async () => {
                          if (!onSpendCoins(100, "Aposta no duelo")) throw new Error("Moedas insuficientes.");
                          await createDuel(
                            { uid, name: displayName, power: nivel * 12 },
                            { uid: person.uid, name: person.displayName, power: person.nivel * 12 },
                            100
                          );
                        }, `🪙 Duelo valendo 100 moedas enviado para ${person.displayName}! Vencedor leva 200.`)
                      }
                    >
                      <Text style={styles.smallButtonText}>🪙 Duelo 100</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={styles.ghostButton}
                    disabled={saving}
                    onPress={() => { setReporting(person); setReportText(""); setReportPhoto(""); }}
                  >
                    <Text style={styles.ghostText}>Denunciar</Text>
                  </TouchableOpacity>
                  {master && (() => {
                    const ban = bans.find((entry) => entry.uid === person.uid);
                    return isBanActive(ban ?? null) ? (
                      <TouchableOpacity
                        style={styles.smallButton}
                        disabled={saving}
                        onPress={() => void run(() => unbanUser(person.uid), `${person.displayName} reativado.`)}
                      >
                        <Text style={styles.smallButtonText}>Reativar</Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        style={styles.ghostButton}
                        disabled={saving}
                        onPress={() => { setBanning(person); setBanReason(""); }}
                      >
                        <Text style={styles.ghostText}>Suspender</Text>
                      </TouchableOpacity>
                    );
                  })()}
                  {master && (() => {
                    const grant = premiumGrants.find((entry) => entry.uid === person.uid);
                    const active = isPremiumActive(grant);
                    const confirmKey = (action: string) => `${person.uid}:${action}`;
                    const twoTaps = (action: string, doIt: () => Promise<void>, success: string) => {
                      if (confirmPremium !== confirmKey(action)) {
                        setConfirmPremium(confirmKey(action));
                        setNotice("Toque de novo no mesmo botão para confirmar.");
                        return;
                      }
                      setConfirmPremium(null);
                      void run(doIt, success);
                    };
                    return (
                      <>
                        <TouchableOpacity
                          style={styles.smallButton}
                          disabled={saving}
                          onPress={() =>
                            twoTaps(
                              "premium30",
                              () => grantPremium(person.uid, 30, uid),
                              `⭐ Premium de 30 dias concedido para ${person.displayName}.`
                            )
                          }
                        >
                          <Text style={styles.smallButtonText}>
                            {confirmPremium === confirmKey("premium30") ? "Confirmar Premium 30 dias?" : "⭐ Dar Premium 30 dias"}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.smallButton}
                          disabled={saving}
                          onPress={() =>
                            twoTaps(
                              "premium365",
                              () => grantPremium(person.uid, 365, uid),
                              `⭐ Premium de 1 ano concedido para ${person.displayName}.`
                            )
                          }
                        >
                          <Text style={styles.smallButtonText}>
                            {confirmPremium === confirmKey("premium365") ? "Confirmar Premium 1 ano?" : "⭐ Dar Premium 1 ano"}
                          </Text>
                        </TouchableOpacity>
                        {active && (
                          <TouchableOpacity
                            style={styles.ghostButton}
                            disabled={saving}
                            onPress={() =>
                              twoTaps(
                                "premiumRemove",
                                () => revokePremium(person.uid),
                                `Premium removido de ${person.displayName}.`
                              )
                            }
                          >
                            <Text style={styles.ghostText}>
                              {confirmPremium === confirmKey("premiumRemove") ? "Confirmar remoção?" : "Remover Premium"}
                            </Text>
                          </TouchableOpacity>
                        )}
                      </>
                    );
                  })()}
                  <TouchableOpacity
                    style={styles.ghostButton}
                    disabled={saving}
                    onPress={() =>
                      void run(async () => {
                        await blockUser(uid, person.uid);
                        if (chatWith?.uid === person.uid) setChatWith(null);
                      }, `${person.displayName} bloqueado. Vocês não se veem mais no app.`)
                    }
                  >
                    <Text style={styles.ghostText}>Bloquear</Text>
                  </TouchableOpacity>
                    </>
                  )}
                </View>
              </View>
            );
          })
        ) : (
          <View style={{ gap: 8 }}>
            <Text style={styles.muted}>Ninguém por aqui ainda. Convide o primeiro amigo: +100 XP para os dois!</Text>
            <TouchableOpacity
              style={styles.primaryButton}
              disabled={saving}
              onPress={() =>
                void run(async () => {
                  const link = `https://marcelorjrj.github.io/solo-fitness/?convite=${inviteCodeFor(uid)}`;
                  const text = `⚔️ Entra no Solo Fitness comigo! Treine, suba de nível e dispute o ranking da nossa cidade. Use meu convite e ganhe +100 XP: ${link}`;
                  if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.share) {
                    await navigator.share({ title: "Solo Fitness", text, url: link });
                  } else if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.clipboard) {
                    await navigator.clipboard.writeText(text);
                  } else {
                    await Share.share({ message: text });
                  }
                }, "Convite pronto para compartilhar!")
              }
            >
              <Text style={styles.primaryText}>Convidar um amigo (+100 XP)</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      <ProfileActivityModal profile={selectedProfile} onClose={() => setSelectedProfile(null)} viewerUid={uid} />

      {chatWith && (
        <Modal visible transparent animationType="slide" onRequestClose={() => setChatWith(null)}>
          <KeyboardAvoidingView style={styles.modalOverlay} behavior={Platform.OS === "ios" ? "padding" : undefined}>
            <View style={styles.chatSheet}>
              <View style={styles.rowBetween}>
                <Text style={[styles.cardTitle, styles.chatTitle]} numberOfLines={1}>💬 {chatWith.displayName}</Text>
                <TouchableOpacity style={styles.closeChatBtn} onPress={() => setChatWith(null)}>
                  <Text style={styles.closeChatText}>✕ Fechar</Text>
                </TouchableOpacity>
              </View>
              <ScrollView
                ref={chatScrollRef}
                style={styles.chatMessages}
                contentContainerStyle={styles.chatMessagesContent}
                onContentSizeChange={() => chatScrollRef.current?.scrollToEnd({ animated: false })}
              >
          {messages.length ? (
            messages.map((message) => (
              <View key={message.id} style={[styles.bubble, message.senderUid === uid ? styles.bubbleMine : styles.bubbleTheirs]}>
                <Text style={styles.body}>{message.text}</Text>
                <Text style={styles.muted}>{new Date(message.createdAt).toLocaleString()}</Text>
              </View>
            ))
          ) : (
            <Text style={styles.muted}>Nenhuma mensagem ainda. Manda a primeira.</Text>
          )}
              </ScrollView>
          <View style={styles.row}>
            <TextInput
              style={[styles.input, styles.messageInput]}
              placeholder="Escreva uma mensagem"
              placeholderTextColor="#64748B"
              value={draft}
              onChangeText={setDraft}
              multiline
            />
            <TouchableOpacity style={[styles.primaryButton, saving && styles.disabled]} disabled={saving} onPress={() => void handleSend()}>
              <Text style={styles.primaryText}>Enviar</Text>
            </TouchableOpacity>
          </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}

      {reporting && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>DENUNCIAR {reporting.displayName.toUpperCase()}</Text>
          <Text style={styles.muted}>
            Conte o que aconteceu. Se vocês conversaram no app, as últimas mensagens vão como anexos.
          </Text>
          <TextInput
            style={[styles.input, styles.messageInput]}
            placeholder="Descreva o problema (obrigatório)"
            placeholderTextColor="#64748B"
            value={reportText}
            onChangeText={setReportText}
            multiline
          />
          <TextInput
            style={styles.input}
            placeholder="Link de uma foto/print para anexar (opcional)"
            placeholderTextColor="#64748B"
            autoCapitalize="none"
            value={reportPhoto}
            onChangeText={setReportPhoto}
          />
          {!!reportPhoto.trim() && <Image source={{ uri: reportPhoto.trim() }} style={styles.reportPhoto} />}
          <TouchableOpacity
            style={[styles.smallButton, saving && styles.disabled]}
            disabled={saving}
            onPress={() =>
              void run(async () => {
                const url = await pickAndUploadPhoto(uid, "reportPhotos");
                if (url) setReportPhoto(url);
              }, "Foto anexada.")
            }
          >
            <Text style={styles.smallButtonText}>📷 Anexar foto/print do aparelho</Text>
          </TouchableOpacity>
          <View style={styles.row}>
            <TouchableOpacity
              style={[styles.primaryButton, (saving || !reportText.trim()) && styles.disabled]}
              disabled={saving || !reportText.trim()}
              onPress={() =>
                void run(async () => {
                  const evidence = await loadMessages(pairIdFor(uid, reporting.uid))
                    .then((list) =>
                      list.slice(-10).map((message) => `${message.senderUid === uid ? "Eu" : reporting.displayName}: ${message.text}`)
                    )
                    .catch(() => [] as string[]);
                  await reportUser(uid, reporting.uid, reportText.trim(), reportPhoto.trim() || null, evidence);
                  setReporting(null);
                }, "Denúncia enviada com os anexos. Obrigado por avisar.")
              }
            >
              <Text style={styles.primaryText}>Enviar denúncia</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.ghostButton} disabled={saving} onPress={() => setReporting(null)}>
              <Text style={styles.ghostText}>Cancelar</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {master && banning && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>SUSPENDER {banning.displayName.toUpperCase()}</Text>
          <TextInput
            style={styles.input}
            placeholder="Motivo da suspensão (a pessoa vê)"
            placeholderTextColor="#64748B"
            value={banReason}
            onChangeText={setBanReason}
          />
          <View style={styles.actions}>
            {[
              { label: "1 hora", hours: 1 },
              { label: "24 horas", hours: 24 },
              { label: "7 dias", hours: 24 * 7 },
              { label: "30 dias", hours: 24 * 30 },
            ].map((option) => (
              <TouchableOpacity
                key={option.label}
                style={styles.smallButton}
                disabled={saving}
                onPress={() =>
                  void run(async () => {
                    await banUser(banning.uid, option.hours, banReason.trim() || "Conta suspensa pelo master.");
                    setBanning(null);
                  }, `${banning.displayName} suspenso por ${option.label}.`)
                }
              >
                <Text style={styles.smallButtonText}>{option.label}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              style={styles.dangerButton}
              disabled={saving}
              onPress={() =>
                void run(async () => {
                  await banUser(banning.uid, null, banReason.trim() || "Conta suspensa pelo master.");
                  setBanning(null);
                }, `${banning.displayName} suspenso.`)
              }
            >
              <Text style={styles.dangerText}>Definitivo</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.ghostButton} disabled={saving} onPress={() => setBanning(null)}>
              <Text style={styles.ghostText}>Cancelar</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {blockedPeople.length > 0 && (
        <View style={styles.card}>
          <TouchableOpacity style={styles.collapseHead} onPress={() => setShowBlocked((v) => !v)}>
            <Text style={styles.collapseTitle}>🚫 Bloqueados • {blockedPeople.length}</Text>
            <Text style={styles.collapseChevron}>{showBlocked ? "▾" : "▸"}</Text>
          </TouchableOpacity>
          {showBlocked && (<>
          {blockedPeople.map((person) => (
            <View key={person.uid} style={styles.rowBetween}>
              <Text style={styles.body} numberOfLines={1}>{person.displayName}</Text>
              <TouchableOpacity
                style={styles.smallButton}
                disabled={saving}
                onPress={() => void run(() => unblockUser(uid, person.uid), `${person.displayName} desbloqueado.`)}
              >
                <Text style={styles.smallButtonText}>Desbloquear</Text>
              </TouchableOpacity>
            </View>
          ))}
          </>)}
        </View>
      )}

      <View style={styles.card}>
        <TouchableOpacity style={styles.collapseHead} onPress={() => setShowAccount((v) => !v)}>
          <Text style={styles.collapseTitle}>••• Conta</Text>
          <Text style={styles.collapseChevron}>{showAccount ? "▾" : "▸"}</Text>
        </TouchableOpacity>
        {showAccount && (<>
        <Text style={styles.cardTitle}>EXCLUIR MINHA CONTA</Text>
        <Text style={styles.muted}>Apaga seu perfil, ranking, vínculos de guilda e seu login. Não tem volta.</Text>
        {confirmDelete ? (
          <View style={styles.row}>
            <TouchableOpacity style={styles.dangerButton} disabled={saving} onPress={() => void handleDeleteAccount()}>
              <Text style={styles.dangerText}>Confirmar exclusão da conta</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.ghostButton} disabled={saving} onPress={() => setConfirmDelete(false)}>
              <Text style={styles.ghostText}>Voltar</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity style={styles.dangerOutline} disabled={saving} onPress={() => setConfirmDelete(true)}>
            <Text style={styles.dangerOutlineText}>Excluir minha conta</Text>
          </TouchableOpacity>
        )}
        </>)}
      </View>

      {notice && <Text style={styles.notice}>{notice}</Text>}
      {error && <Text style={styles.errorText}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12, paddingBottom: 24 },
  center: { padding: 24, alignItems: "center", gap: 12 },
  card: { gap: 10, padding: 14, backgroundColor: "rgba(6,50,36,0.55)", borderWidth: 1, borderColor: "rgba(52,211,153,0.45)", borderRadius: 16 },
  cardTitle: { color: "#22D3EE", fontWeight: "900", letterSpacing: 1, fontSize: 17 },
  collapseHead: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56 },
  collapseTitle: { color: "#F8FAFC", fontWeight: "900", fontSize: 18, flex: 1 },
  collapseChevron: { color: "#67E8F9", fontWeight: "900", fontSize: 18 },
  profileName: { color: "#F8FAFC", fontWeight: "900", fontSize: 20 },
  masterHead: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 64, paddingHorizontal: 14, borderRadius: 16, borderWidth: 2, borderColor: "#F59E0B", backgroundColor: "rgba(245,158,11,0.16)" },
  masterHeadText: { color: "#FDE68A", fontWeight: "900", fontSize: 18, flex: 1 },
  body: { color: "#E2E8F0", fontSize: 17, fontWeight: "700" },
  muted: { color: "#A8B8CC", fontSize: 14, lineHeight: 19 },
  input: { color: "#F8FAFC", fontSize: 16, backgroundColor: "#050B14", borderWidth: 1, borderColor: "rgba(34,211,238,0.25)", borderRadius: 10, padding: 12, minHeight: 56 },
  messageInput: { flex: 1, minHeight: 56 },
  refreshBtn: { minHeight: 56, justifyContent: "center", paddingHorizontal: 10 },
  row: { flexDirection: "row", gap: 8, alignItems: "center" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  primaryButton: { backgroundColor: "#22D3EE", padding: 11, alignItems: "center", justifyContent: "center", borderRadius: 7, minHeight: 56 },
  primaryText: { color: "#06101B", fontSize: 16, fontWeight: "900" },
  smallButton: { borderWidth: 1, borderColor: "#22D3EE", paddingHorizontal: 10, paddingVertical: 7, borderRadius: 7, justifyContent: "center", minHeight: 56 },
  smallButtonText: { color: "#67E8F9", fontWeight: "900", fontSize: 15 },
  ghostButton: { paddingHorizontal: 8, paddingVertical: 7, justifyContent: "center", minHeight: 56 },
  ghostText: { color: "#CBD5E1", fontWeight: "800", fontSize: 15 },
  disabled: { opacity: 0.5 },
  personTap: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1, minWidth: 0, minHeight: 56 },
  avatar: { width: 72, height: 72, borderRadius: 36 },
  avatarSmall: { width: 56, height: 56, borderRadius: 28 },
  avatarFallback: { backgroundColor: "#164E63", alignItems: "center", justifyContent: "center" },
  avatarLetter: { color: "#ECFEFF", fontWeight: "900", fontSize: 16 },
  personRow: { flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 10, minHeight: 76, borderBottomWidth: 1, borderBottomColor: "#1E293B", flexWrap: "wrap" },
  personInfo: { flex: 1, minWidth: 0, gap: 2 },
  actions: { flexDirection: "row", gap: 6, flexWrap: "wrap", width: "100%" },
  bubble: { gap: 2, padding: 10, borderRadius: 8, maxWidth: "92%" },
  bubbleMine: { alignSelf: "flex-end", backgroundColor: "rgba(34,211,238,0.16)" },
  bubbleTheirs: { alignSelf: "flex-start", backgroundColor: "#101D30" },
  link: { color: "#38BDF8", fontWeight: "900", fontSize: 15 },
  notice: { color: "#67E8F9", padding: 10, backgroundColor: "rgba(34,211,238,0.1)", borderRadius: 6 },
  errorText: { color: "#FCA5A5", fontSize: 12 },
  dangerButton: { backgroundColor: "#DC2626", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, minHeight: 56, justifyContent: "center" },
  dangerText: { color: "#FFFFFF", fontWeight: "900", fontSize: 12 },
  dangerOutline: { alignSelf: "flex-start", borderWidth: 1, borderColor: "#DC2626", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, minHeight: 56, justifyContent: "center" },
  dangerOutlineText: { color: "#FCA5A5", fontWeight: "900", fontSize: 12 },
  reportPhoto: { width: 160, height: 160, borderRadius: 10, marginTop: 6 },
  modalOverlay: { flex: 1, backgroundColor: "rgba(2, 6, 17, 0.78)", justifyContent: "flex-end", padding: 10 },
  chatSheet: { backgroundColor: "#0F172A", borderColor: "#22D3EE", borderWidth: 1, borderRadius: 14, padding: 13, gap: 9, maxHeight: "92%", width: "100%", maxWidth: 560, alignSelf: "center" },
  chatTitle: { flex: 1, minWidth: 0 },
  closeChatBtn: { backgroundColor: "#164E63", borderRadius: 8, paddingHorizontal: 11, paddingVertical: 8 },
  closeChatText: { color: "#ECFEFF", fontSize: 13, fontWeight: "900" },
  chatMessages: { flexGrow: 0 },
  chatMessagesContent: { gap: 7, paddingVertical: 2 },
});
