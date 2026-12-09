import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { createGuildMembership, Guild, GuildMembership, loadGuildMembership, readCachedGuildMembership, saveGuildMembership, SEED_GUILDS } from "../services/guildService";

interface GuildPanelProps {
  uid: string;
  regiao: string;
  saving: boolean;
}

export function GuildPanel({ uid, regiao, saving }: GuildPanelProps) {
  const [membership, setMembership] = useState<GuildMembership | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const guilds = useMemo(() => {
    const local = SEED_GUILDS.filter((guild) => guild.ativa);
    const sameRegion = local.filter((guild) => guild.regiao === regiao);
    const available = sameRegion.length ? sameRegion : local;
    return showAll ? local : available;
  }, [regiao, showAll]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const cached = await readCachedGuildMembership(uid);
      if (cached) setMembership(cached);
      const loaded = await loadGuildMembership(uid);
      setMembership(loaded);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar o vínculo da guilda.");
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => { void refresh(); }, [refresh]);

  const updateMembership = async (next: GuildMembership | null, message: string) => {
    if (updating || saving) return;
    setUpdating(true);
    setError(null);
    setNotice(null);
    // Immediate local feedback; Firestore remains the source of cross-device persistence.
    setMembership(next);
    try {
      await saveGuildMembership(uid, next);
      setNotice(message);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Falha ao salvar a guilda.");
      // Cache is intentionally retained for an offline-friendly UI; reload can retry Firestore.
    } finally {
      setUpdating(false);
    }
  };

  const joinGuild = (guild: Guild) => {
    if (membership?.guildId === guild.guildId) return;
    const next = createGuildMembership(guild);
    void updateMembership(next, membership ? `Vínculo alterado para ${guild.nome}.` : `Você entrou na guilda ${guild.nome}.`);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View><Text style={styles.kicker}>ETAPA 5 • COMUNIDADE</Text><Text style={styles.title}>Guildas</Text></View>
        <TouchableOpacity onPress={() => void refresh()} disabled={loading || updating} style={styles.refresh}><Text style={styles.refreshText}>{loading ? "..." : "Atualizar"}</Text></TouchableOpacity>
      </View>
      <Text style={styles.subtitle}>Escolha uma academia para representar seu Caçador. As guildas iniciais são um catálogo local; o vínculo individual é salvo no seu perfil.</Text>

      <View style={styles.currentCard}>
        <Text style={styles.currentLabel}>SUA GUILDA</Text>
        {loading && !membership ? <View style={styles.loading}><ActivityIndicator color="#22D3EE" /><Text style={styles.muted}>Carregando vínculo…</Text></View> : membership ? (
          <>
            <Text style={styles.currentName}>{membership.guildNome}</Text>
            <Text style={styles.meta}>{membership.guildRegiao} • Desde {membership.guildJoinedAt ? new Date(membership.guildJoinedAt).toLocaleDateString() : "—"}</Text>
            <TouchableOpacity style={styles.leaveButton} disabled={updating || saving} onPress={() => void updateMembership(null, "Você saiu da guilda. Seu perfil continua no ranking regional.")}><Text style={styles.leaveText}>{updating ? "Salvando…" : "Sair da guilda"}</Text></TouchableOpacity>
          </>
        ) : <Text style={styles.noGuild}>Sem guilda — escolha uma abaixo para se vincular.</Text>}
      </View>

      <View style={styles.memberCard}>
        <Text style={styles.memberTitle}>CAÇADORES DA GUILDA</Text>
        <Text style={styles.muted}>A lista/contagem de outros membros não está disponível: as regras atuais protegem os perfis e permitem ler somente o próprio documento. Nenhuma consulta ampla é feita.</Text>
      </View>

      <View style={styles.listHeader}>
        <Text style={styles.sectionTitle}>{showAll ? "GUILDAS DISPONÍVEIS" : `GUILDAS • ${regiao}`}</Text>
        <TouchableOpacity onPress={() => setShowAll((value) => !value)}><Text style={styles.link}>{showAll ? "Minha região" : "Todas as regiões"}</Text></TouchableOpacity>
      </View>
      {guilds.map((guild) => {
        const current = membership?.guildId === guild.guildId;
        return <View key={guild.guildId} style={[styles.guildCard, current && styles.guildCurrent]}>
          <View style={styles.guildHeader}><View style={styles.guildTitleWrap}><Text style={styles.guildName}>{guild.nome}</Text><Text style={styles.badge}>{guild.categoria}</Text></View><Text style={styles.active}>{guild.ativa ? "ATIVA" : "INATIVA"}</Text></View>
          <Text style={styles.meta}>{guild.regiao}</Text>
          <Text style={styles.description}>{guild.descricao}</Text>
          <TouchableOpacity style={[styles.joinButton, current && styles.currentButton, (updating || saving || current) && styles.disabled]} disabled={updating || saving || current} onPress={() => joinGuild(guild)}>
            <Text style={[styles.joinText, current && styles.currentButtonText]}>{current ? "Guilda atual" : updating ? "Salvando…" : membership ? "Trocar para esta guilda" : "Entrar na guilda"}</Text>
          </TouchableOpacity>
        </View>;
      })}
      {notice && <Text style={styles.notice}>{notice}</Text>}
      {error && <View style={styles.errorBox}><Text style={styles.errorText}>{error}</Text><TouchableOpacity onPress={() => void refresh()}><Text style={styles.link}>Recarregar vínculo</Text></TouchableOpacity></View>}
      {updating && <Text style={styles.muted}>Atualizando vínculo…</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12, paddingVertical: 8 }, header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, kicker: { color: "#22D3EE", fontSize: 10, fontWeight: "900", letterSpacing: 1.2 }, title: { color: "#F8FAFC", fontSize: 24, fontWeight: "900" }, refresh: { paddingHorizontal: 10, paddingVertical: 8, backgroundColor: "#10263A", borderRadius: 7 }, refreshText: { color: "#67E8F9", fontWeight: "800", fontSize: 12 }, subtitle: { color: "#94A3B8", fontSize: 13, lineHeight: 19 }, currentCard: { backgroundColor: "#10251F", borderWidth: 1, borderColor: "#34D399", borderRadius: 11, padding: 14, gap: 6 }, currentLabel: { color: "#6EE7B7", fontSize: 10, fontWeight: "900", letterSpacing: 1 }, currentName: { color: "#FFFFFF", fontSize: 20, fontWeight: "900" }, meta: { color: "#94A3B8", fontSize: 11 }, noGuild: { color: "#CBD5E1", fontSize: 13 }, leaveButton: { alignSelf: "flex-start", marginTop: 6, padding: 9, backgroundColor: "#35151B", borderColor: "#7F1D1D", borderWidth: 1, borderRadius: 7 }, leaveText: { color: "#FECACA", fontSize: 12, fontWeight: "800" }, memberCard: { backgroundColor: "#111827", borderColor: "#334155", borderWidth: 1, borderRadius: 9, padding: 12, gap: 5 }, memberTitle: { color: "#CBD5E1", fontSize: 11, fontWeight: "900" }, muted: { color: "#94A3B8", fontSize: 11, lineHeight: 16 }, loading: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 5 }, listHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 }, sectionTitle: { color: "#CBD5E1", fontSize: 11, fontWeight: "900", letterSpacing: 0.6 }, link: { color: "#38BDF8", fontSize: 11, fontWeight: "800" }, guildCard: { backgroundColor: "#0B1725", borderColor: "#263447", borderWidth: 1, borderRadius: 10, padding: 12, gap: 7 }, guildCurrent: { borderColor: "#34D399" }, guildHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }, guildTitleWrap: { flexDirection: "row", alignItems: "center", gap: 7, flexWrap: "wrap", flex: 1 }, guildName: { color: "#F8FAFC", fontSize: 15, fontWeight: "900" }, badge: { color: "#BAE6FD", backgroundColor: "#164E63", fontSize: 9, fontWeight: "800", paddingHorizontal: 6, paddingVertical: 3, borderRadius: 5 }, active: { color: "#6EE7B7", fontSize: 9, fontWeight: "900" }, description: { color: "#CBD5E1", fontSize: 12, lineHeight: 17 }, joinButton: { backgroundColor: "#0E7490", borderRadius: 7, padding: 10, alignItems: "center" }, currentButton: { backgroundColor: "#10251F", borderWidth: 1, borderColor: "#34D399" }, disabled: { opacity: 0.65 }, joinText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" }, currentButtonText: { color: "#A7F3D0" }, notice: { color: "#A7F3D0", backgroundColor: "#10251F", padding: 10, borderRadius: 7, fontSize: 12 }, errorBox: { backgroundColor: "#35151B", padding: 10, borderRadius: 7, gap: 6 }, errorText: { color: "#FECACA", fontSize: 12 },
});
