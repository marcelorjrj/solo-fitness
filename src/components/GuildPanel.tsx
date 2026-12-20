import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { auth } from "../firebaseConfig";
import { CoachPanel } from "./CoachPanel";
import { createGuildMembership, Guild, GuildMembership, loadGuildMembership, readCachedGuildMembership, saveGuildMembership, SEED_GUILDS } from "../services/guildService";
import { HunterPrescriptionItem } from "../services/prescribedWorkout";

interface GuildPanelProps {
  uid: string;
  regiao: string;
  saving: boolean;
  onSyncPrescriptions?: (items: HunterPrescriptionItem[]) => Promise<void> | void;
  onViewInventory?: () => void;
}
export function GuildPanel({ uid, regiao, saving, onSyncPrescriptions, onViewInventory }: GuildPanelProps) {
  const [membership, setMembership] = useState<GuildMembership | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [showGuidance, setShowGuidance] = useState(false);
  const guilds = useMemo(() => { const active = SEED_GUILDS.filter((guild) => guild.ativa); const region = active.filter((guild) => guild.regiao === regiao); return showAll ? active : region.length ? region : active; }, [regiao, showAll]);
  const refresh = useCallback(async () => { setLoading(true); setError(null); try { const cached = await readCachedGuildMembership(uid); if (cached) setMembership(cached); setMembership(await loadGuildMembership(uid)); } catch (loadError) { setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar o vínculo da guilda."); } finally { setLoading(false); } }, [uid]);
  useEffect(() => { void refresh(); }, [refresh]);
  const updateMembership = async (next: GuildMembership | null, message: string) => {
    if (updating || saving) return;
    setUpdating(true); setError(null); setNotice(null); setMembership(next);
    try { await saveGuildMembership(uid, next); setNotice(message); }
    catch (saveError) { setError(saveError instanceof Error ? saveError.message : "Falha ao salvar a guilda."); }
    finally { setUpdating(false); }
  };
  const joinGuild = (guild: Guild) => { if (membership?.guildId !== guild.guildId) void updateMembership(createGuildMembership(guild), membership ? `Vínculo alterado para ${guild.nome}.` : `Você entrou na guilda ${guild.nome}.`); };
  const displayName = auth.currentUser?.displayName || auth.currentUser?.email || `Professor #${uid.slice(0, 6)}`;
  return <View style={styles.container}>
    <View style={styles.header}><View><Text style={styles.kicker}>ETAPA 5 • COMUNIDADE</Text><Text style={styles.title}>Guildas</Text></View><TouchableOpacity onPress={() => void refresh()} disabled={loading || updating} style={styles.refresh}><Text style={styles.link}>{loading ? "Carregando…" : "Atualizar"}</Text></TouchableOpacity></View>
    <Text style={styles.subtitle}>Escolha uma academia para representar seu Caçador. As guildas são um catálogo local; seu vínculo é salvo no seu próprio perfil.</Text>
    <View style={styles.currentCard}><Text style={styles.currentLabel}>SUA GUILDA</Text>{loading && !membership ? <View style={styles.loading}><ActivityIndicator color="#22D3EE"/><Text style={styles.muted}>Carregando vínculo…</Text></View> : membership ? <><Text style={styles.currentName}>{membership.guildNome}</Text><Text style={styles.meta}>{membership.guildRegiao} • Desde {membership.guildJoinedAt ? new Date(membership.guildJoinedAt).toLocaleDateString() : "—"}</Text><TouchableOpacity style={styles.leaveButton} disabled={updating || saving} onPress={() => void updateMembership(null, "Você saiu da guilda. Seu perfil continua no ranking regional.")}><Text style={styles.leaveText}>{updating ? "Salvando…" : "Sair da guilda"}</Text></TouchableOpacity></> : <Text style={styles.muted}>Sem guilda — escolha uma abaixo para se vincular.</Text>}</View>
    <View style={styles.memberCard}><Text style={styles.memberTitle}>CAÇADORES DA GUILDA</Text><Text style={styles.muted}>Os perfis de outros Caçadores são privados pelas regras atuais do Firestore. A visão de Professor lista somente informações publicadas voluntariamente no regionalRanking.</Text></View>
    <View style={styles.listHeader}><Text style={styles.sectionTitle}>{showAll ? "GUILDAS DISPONÍVEIS" : `GUILDAS • ${regiao}`}</Text><TouchableOpacity onPress={() => setShowAll((value) => !value)}><Text style={styles.link}>{showAll ? "Minha região" : "Todas as regiões"}</Text></TouchableOpacity></View>
    {guilds.map((guild) => { const current = membership?.guildId === guild.guildId; return <View key={guild.guildId} style={[styles.guildCard, current && styles.guildCurrent]}><View style={styles.guildHeader}><Text style={styles.guildName}>{guild.nome}</Text><Text style={styles.badge}>{guild.categoria}</Text></View><Text style={styles.meta}>{guild.regiao}</Text><Text style={styles.description}>{guild.descricao}</Text><TouchableOpacity style={[styles.joinButton, (updating || saving || current) && styles.disabled]} disabled={updating || saving || current} onPress={() => joinGuild(guild)}><Text style={styles.joinText}>{current ? "Guilda atual" : updating ? "Salvando…" : membership ? "Trocar para esta guilda" : "Entrar na guilda"}</Text></TouchableOpacity></View>; })}
    {notice && <Text style={styles.notice}>{notice}</Text>}{error && <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text><TouchableOpacity onPress={() => void refresh()}><Text style={styles.link}>Recarregar</Text></TouchableOpacity></View>}
    <View style={styles.guidanceHeader}><View><Text style={styles.kicker}>ETAPA 6 • ORIENTAÇÃO</Text><Text style={styles.title}>Professor e séries</Text></View><TouchableOpacity style={styles.guidanceToggle} onPress={() => setShowGuidance((value) => !value)}><Text style={styles.guidanceToggleText}>{showGuidance ? "Fechar visão" : "Abrir visão"}</Text></TouchableOpacity></View>
    <Text style={styles.muted}>Ative o papel de Professor na sua guilda para prescrever treinos. A mesma área permite voltar à visão do Caçador e executar séries prescritas.</Text>
    {showGuidance && <CoachPanel uid={uid} displayName={displayName} onSyncPrescriptions={onSyncPrescriptions} onViewInventory={onViewInventory} />}
  </View>;
}
const styles = StyleSheet.create({ container: { gap: 12, paddingVertical: 8 }, header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, kicker: { color: "#22D3EE", fontSize: 10, fontWeight: "900", letterSpacing: 1.4 }, title: { color: "#F8FAFC", fontSize: 20, fontWeight: "900" }, subtitle: { color: "#94A3B8", fontSize: 13, lineHeight: 19 }, currentCard: { gap: 7, padding: 14, borderRadius: 8, backgroundColor: "#0B1728", borderWidth: 1, borderColor: "rgba(34,211,238,0.3)" }, currentLabel: { color: "#22D3EE", fontWeight: "900", fontSize: 11 }, currentName: { color: "#F8FAFC", fontWeight: "900", fontSize: 17 }, meta: { color: "#94A3B8", fontSize: 12 }, muted: { color: "#94A3B8", fontSize: 12, lineHeight: 18 }, loading: { flexDirection: "row", gap: 8, alignItems: "center" }, memberCard: { gap: 6, padding: 12, borderWidth: 1, borderColor: "#26364A", borderRadius: 8, backgroundColor: "#0B1728" }, memberTitle: { color: "#E2E8F0", fontSize: 12, fontWeight: "900" }, listHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 }, sectionTitle: { color: "#E2E8F0", fontWeight: "900", fontSize: 12 }, link: { color: "#38BDF8", fontWeight: "800", fontSize: 12 }, guildCard: { gap: 7, padding: 13, borderRadius: 8, borderWidth: 1, borderColor: "#26364A", backgroundColor: "#0B1728" }, guildCurrent: { borderColor: "#22D3EE" }, guildHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }, guildName: { color: "#F8FAFC", fontWeight: "900", flexShrink: 1 }, badge: { color: "#67E8F9", fontSize: 10, fontWeight: "800" }, description: { color: "#CBD5E1", fontSize: 12, lineHeight: 18 }, joinButton: { backgroundColor: "#22D3EE", padding: 10, borderRadius: 6, alignItems: "center" }, joinText: { color: "#06101B", fontWeight: "900", fontSize: 12 }, leaveButton: { alignSelf: "flex-start", borderWidth: 1, borderColor: "#64748B", padding: 8, borderRadius: 6 }, leaveText: { color: "#E2E8F0", fontWeight: "800", fontSize: 12 }, disabled: { opacity: 0.5 }, notice: { color: "#67E8F9", padding: 9, backgroundColor: "rgba(34,211,238,0.1)", borderRadius: 6 }, errorBox: { gap: 6, padding: 10, backgroundColor: "rgba(248,113,113,0.12)", borderWidth: 1, borderColor: "#F87171", borderRadius: 6 }, errorText: { color: "#FCA5A5", fontSize: 12 }, refresh: { padding: 8 }, guidanceHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12, paddingTop: 14, borderTopWidth: 1, borderTopColor: "#26364A" }, guidanceToggle: { borderWidth: 1, borderColor: "#22D3EE", paddingHorizontal: 12, paddingVertical: 9, borderRadius: 7 }, guidanceToggleText: { color: "#67E8F9", fontWeight: "900", fontSize: 12 } });
