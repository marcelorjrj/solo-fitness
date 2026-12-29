import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from "react-native";
import { PlayerRPGState } from "../services/rpgSystem";
import {
  fetchRegionalRanking,
  getHunterRankTitle,
  RankingEntry,
  syncRegionalRankingEntry,
} from "../services/regionalRanking";
import { detectCurrentRegion } from "../services/geolocation";
import { shareMoment } from "../services/shareMoment";
import {
  acceptConnection,
  Connection,
  loadConnections,
  loadPublicProfiles,
  pairIdFor,
  PublicProfile,
  removeConnection,
  requestConnection,
} from "../services/community";
import { ProfileActivityModal, ProfileSummary } from "./ProfileActivityModal";

interface RegionalRankingPanelProps {
  uid: string;
  nomeUsuario?: string;
  player: PlayerRPGState;
  onRegionDetected: (novaRegiao: string) => void;
}

export function RegionalRankingPanel({
  uid,
  nomeUsuario,
  player,
  onRegionDetected,
}: RegionalRankingPanelProps) {
  const [entries, setEntries] = useState<RankingEntry[]>([]);
  const [isLoadingRanking, setIsLoadingRanking] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [localizando, setLocalizando] = useState(false);
  const [semLocalizacao, setSemLocalizacao] = useState(false);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [friendBusy, setFriendBusy] = useState<string | null>(null);
  const [friendNotice, setFriendNotice] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [selectedProfile, setSelectedProfile] = useState<ProfileSummary | null>(null);
  const requestId = useRef(0);

  const carregarRanking = useCallback(async () => {
    const currentRequestId = ++requestId.current;
    setIsLoadingRanking(true);
    setErro(null);
    setEntries([]);

    try {
      // Uma falha ao publicar a própria entrada não deve esconder os demais
      // jogadores: ainda tentamos carregar a coleção pública autenticada.
      try {
        await syncRegionalRankingEntry(uid, player, nomeUsuario);
      } catch (syncError) {
        console.warn("[RegionalRankingPanel] Não foi possível sincronizar o jogador:", syncError);
      }

      const [lista, links, publicProfiles] = await Promise.all([
        fetchRegionalRanking(player.regiao),
        loadConnections(uid).catch(() => [] as Connection[]),
        loadPublicProfiles().catch(() => [] as PublicProfile[]),
      ]);
      setConnections(links);
      setProfiles(publicProfiles);
      if (currentRequestId !== requestId.current) return;
      setEntries(lista);
    } catch (error: unknown) {
      if (currentRequestId !== requestId.current) return;
      setErro(error instanceof Error ? error.message : "Erro ao carregar ranking regional.");
    } finally {
      if (currentRequestId === requestId.current) {
        setIsLoadingRanking(false);
      }
    }
  }, [uid, nomeUsuario, player]);

  const atualizarLocalizacao = useCallback(async () => {
    setLocalizando(true);
    const detected = await detectCurrentRegion();
    setLocalizando(false);
    if (detected) {
      setSemLocalizacao(false);
      if (detected.regiao !== player.regiao) onRegionDetected(detected.regiao);
    } else {
      setSemLocalizacao(true);
    }
  }, [onRegionDetected, player.regiao]);

  useEffect(() => {
    void atualizarLocalizacao();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void carregarRanking();
    return () => {
      requestId.current += 1;
    };
  }, [carregarRanking]);

  // Amizade não depende de papel na guilda: qualquer pessoa aceita/recusa.
  const friendAction = async (otherUid: string, name: string, action: () => Promise<void>, message: string) => {
    if (friendBusy) return;
    setFriendBusy(otherUid);
    setFriendNotice(null);
    try {
      await action();
      setConnections(await loadConnections(uid).catch(() => connections));
      setFriendNotice(message);
    } catch (friendError) {
      setFriendNotice(friendError instanceof Error ? friendError.message : `Não foi possível concluir com ${name}.`);
    } finally {
      setFriendBusy(null);
    }
  };

  const friendControl = (item: RankingEntry, name: string) => {
    if (item.uid === uid) return null;
    const link = connections.find((entry) => entry.pairId === pairIdFor(uid, item.uid));
    const busy = friendBusy === item.uid;
    if (!link) {
      return (
        <TouchableOpacity
          style={styles.friendBtn}
          disabled={busy}
          onPress={() => void friendAction(item.uid, name, () => requestConnection(uid, item.uid), `Pedido de amizade enviado para ${name}.`)}
        >
          <Text style={styles.friendBtnText}>{busy ? "Enviando…" : "Adicionar"}</Text>
        </TouchableOpacity>
      );
    }
    if (link.status === "accepted") return <Text style={styles.friendState}>✅ Amigos</Text>;
    if (link.requestedBy === uid) {
      return (
        <TouchableOpacity
          style={styles.friendGhost}
          disabled={busy}
          onPress={() => void friendAction(item.uid, name, () => removeConnection(link.pairId), "Pedido cancelado.")}
        >
          <Text style={styles.friendGhostText}>Cancelar pedido</Text>
        </TouchableOpacity>
      );
    }
    return (
      <View style={styles.friendRow}>
        <TouchableOpacity
          style={styles.friendBtn}
          disabled={busy}
          onPress={() => void friendAction(item.uid, name, () => acceptConnection(link.pairId), `Você e ${name} agora são amigos.`)}
        >
          <Text style={styles.friendBtnText}>Aceitar</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.friendGhost}
          disabled={busy}
          onPress={() => void friendAction(item.uid, name, () => removeConnection(link.pairId), "Pedido recusado.")}
        >
          <Text style={styles.friendGhostText}>Recusar</Text>
        </TouchableOpacity>
      </View>
    );
  };

  const openProfile = (item: RankingEntry) => {
    const pub = profiles.find((entry) => entry.uid === item.uid);
    setSelectedProfile({
      uid: item.uid,
      displayName: pub?.displayName || item.nomeExibicao || item.nome,
      photoURL: pub?.photoURL ?? null,
      nivel: item.nivel,
      regiao: item.regiao,
      professorVerificado: pub?.professorVerificado === true,
      avatar: pub
        ? { sexo: pub.avatarSexo, aura: pub.avatarAura, equipados: pub.avatarEquipados, avatarCosmeticos: pub.avatarCosmeticos }
        : null,
    });
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Ranking</Text>
        <TouchableOpacity
          style={[styles.refreshBtn, isLoadingRanking && styles.disabledBtn]}
          onPress={carregarRanking}
          disabled={isLoadingRanking}
        >
          <Text style={styles.refreshText}>{isLoadingRanking ? "Sincronizando..." : "Atualizar"}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.locationRow}>
        <Text style={styles.subLabel}>
          {localizando ? "📍 Localizando…" : `📍 ${player.regiao}${semLocalizacao ? " (última conhecida)" : ""}`}
        </Text>
        <TouchableOpacity style={styles.locationBtn} onPress={() => void atualizarLocalizacao()} disabled={localizando}>
          <Text style={styles.locationBtnText}>{localizando ? "…" : "📍 Localização"}</Text>
        </TouchableOpacity>
      </View>
      {entries.some((entry) => entry.uid === uid) && (
        <View style={styles.myPosition}>
          <Text style={styles.myPositionPos}>#{entries.findIndex((entry) => entry.uid === uid) + 1}</Text>
          <View style={styles.nameBox}>
            <Text style={styles.myPositionName}>Você</Text>
            <Text style={styles.myPositionMeta}>
              {entries.find((entry) => entry.uid === uid)?.xp ?? 0} XP • Nv. {player.nivel} • {player.regiao}
            </Text>
          </View>
          <Text style={styles.myPositionTrophy}>🏆</Text>
        </View>
      )}
      {friendNotice && <Text style={styles.friendNotice}>{friendNotice}</Text>}
      {entries.some((entry) => entry.uid === uid) && (
        <TouchableOpacity
          style={styles.shareBig}
          onPress={() => {
            const pos = entries.findIndex((entry) => entry.uid === uid) + 1;
            void shareMoment({
              kind: "conquista",
              playerName: nomeUsuario || "Caçador",
              rankTitle: getHunterRankTitle(player.nivel),
              nivel: player.nivel,
              regiao: player.regiao,
              title: `Sou o #${pos} de ${player.regiao}!`,
              subtitle: "Ranking dos caçadores da cidade no Solo Fitness. Consegue me passar?",
              stats: [
                { label: "Posição", value: `#${pos}` },
                { label: "Nível", value: String(player.nivel) },
                { label: "Cidade", value: player.regiao },
              ],
              accent: "#FBBF24",
            }).catch(() => undefined);
          }}
        >
          <Text style={styles.shareBigText}>📣 COMPARTILHAR MINHA POSIÇÃO</Text>
        </TouchableOpacity>
      )}

      {isLoadingRanking ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color="#38BDF8" />
          <Text style={styles.mutedText}>Sincronizando classificação regional...</Text>
        </View>
      ) : erro ? (
        <Text style={styles.errorText}>{erro}</Text>
      ) : entries.length === 0 ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.mutedText}>
            Nenhum jogador registrado nesta região ainda. Você é o primeiro! Complete uma missão
            para aparecer no ranking e convide a galera da cidade para disputar com você. 🏆
          </Text>
          <TouchableOpacity
            style={styles.shareBig}
            onPress={() =>
              void shareMoment({
                kind: "conquista",
                playerName: nomeUsuario || "Caçador",
                rankTitle: getHunterRankTitle(player.nivel),
                nivel: player.nivel,
                regiao: player.regiao,
                title: `Sou o primeiro caçador de ${player.regiao}!`,
                subtitle: "Entra no Solo Fitness e disputa o ranking da cidade comigo.",
                stats: [
                  { label: "Cidade", value: player.regiao },
                  { label: "Nível", value: String(player.nivel) },
                ],
                accent: "#FBBF24",
              }).catch(() => undefined)
            }
          >
            <Text style={styles.shareBigText}>📣 CONVIDAR A GALERA</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.shareBig} onPress={carregarRanking}>
            <Text style={styles.shareBigText}>Atualizar</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.listBox}>
          {entries.map((item, idx) => {
            const ehVoce = item.uid === uid;
            const name = item.nomeExibicao || item.nome;
            return (
              <View key={item.uid} style={[styles.rowCard, ehVoce && styles.rowCardMe]}>
                <TouchableOpacity style={styles.rowLeft} onPress={() => openProfile(item)}>
                  <Text style={styles.posText}>{idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`}</Text>
                  <View style={styles.nameBox}>
                    <Text style={styles.nameText} numberOfLines={1}>{name} {ehVoce ? "(Você)" : ""}</Text>
                    <Text style={styles.metaSub}>{item.rankTitle || getHunterRankTitle(item.nivel)} • Poder {item.poderTotal || 0} ›</Text>
                  </View>
                </TouchableOpacity>
                <View style={styles.rowRight}>
                  <Text style={styles.lvlText}>NV. {item.nivel}</Text>
                  <Text style={styles.xpText}>{item.xp} XP</Text>
                  {friendControl(item, name)}
                </View>
              </View>
            );
          })}
        </View>
      )}
      <ProfileActivityModal
        viewerUid={uid}
        profile={selectedProfile}
        onClose={() => setSelectedProfile(null)}
        footer={
          selectedProfile && selectedProfile.uid !== uid ? (
            <View style={styles.modalFooter}>
              {friendControl(
                entries.find((entry) => entry.uid === selectedProfile.uid) ??
                  ({ uid: selectedProfile.uid } as RankingEntry),
                selectedProfile.displayName
              )}
            </View>
          ) : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: "rgba(6,40,28,0.72)", borderColor: "rgba(52,211,153,0.45)", borderWidth: 1, borderRadius: 10, padding: 12, gap: 10 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { color: "#FFFFFF", fontSize: 24, fontWeight: "800", letterSpacing: 0.8 },
  refreshBtn: { backgroundColor: "#1F2937", borderColor: "#4B5563", borderWidth: 1, paddingHorizontal: 14, paddingVertical: 5, borderRadius: 12, minHeight: 56, justifyContent: "center" },
  disabledBtn: { opacity: 0.55 },
  refreshText: { color: "#38BDF8", fontSize: 15, fontWeight: "700" },
  subLabel: { color: "#CBD5E1", fontSize: 16, flex: 1, fontWeight: "600" },
  locateBtn: { alignSelf: "flex-start", backgroundColor: "#164E63", borderColor: "#22D3EE", borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 7, minHeight: 56, justifyContent: "center" },
  locationRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  locationBtn: { minHeight: 56, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: "#34D399", backgroundColor: "rgba(52,211,153,0.15)", justifyContent: "center" },
  locationBtnText: { color: "#A7F3D0", fontSize: 15, fontWeight: "900" },
  myPosition: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 18, borderWidth: 2, borderColor: "#22C55E", backgroundColor: "rgba(34,197,94,0.18)" },
  myPositionPos: { color: "#FBBF24", fontSize: 34, fontWeight: "900" },
  myPositionName: { color: "#FFFFFF", fontSize: 21, fontWeight: "900" },
  myPositionMeta: { color: "#BBF7D0", fontSize: 15, fontWeight: "700" },
  myPositionTrophy: { fontSize: 32 },
  shareBig: { width: "100%", minHeight: 64, borderRadius: 18, backgroundColor: "#059669", alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  shareBigText: { color: "#FFFFFF", fontSize: 18, fontWeight: "900", textAlign: "center" },
  locateText: { color: "#ECFEFF", fontSize: 12, fontWeight: "800" },
  centerBox: { alignItems: "center", gap: 6, paddingVertical: 12 },
  mutedText: { color: "#9CA3AF", fontSize: 12 },
  errorText: { color: "#F87171", fontSize: 12 },
  listBox: { gap: 8, marginTop: 4 },
  rowCard: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8, backgroundColor: "#0F172A", borderColor: "#1F2937", borderWidth: 1, borderRadius: 16, padding: 10, minHeight: 68 },
  rowCardMe: { borderColor: "#22C55E", borderWidth: 2, backgroundColor: "rgba(34,197,94,0.16)" },
  rowLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1, minWidth: 0, minHeight: 56 },
  nameBox: { flex: 1, minWidth: 0 },
  posText: { color: "#FBBF24", fontSize: 20, fontWeight: "900", width: 44, textAlign: "center" },
  nameText: { color: "#F9FAFB", fontSize: 18, fontWeight: "700" },
  metaSub: { color: "#9CA3AF", fontSize: 13 },
  rowRight: { alignItems: "flex-end", flexShrink: 0 },
  lvlText: { color: "#38BDF8", fontSize: 15, fontWeight: "800" },
  xpText: { color: "#34D399", fontSize: 14, fontWeight: "700" },
  friendNotice: { color: "#67E8F9", fontSize: 12 },
  friendRow: { flexDirection: "row", gap: 6, marginTop: 6 },
  friendBtn: { backgroundColor: "#164E63", borderColor: "#22D3EE", borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 7, marginTop: 6, minHeight: 56, justifyContent: "center" },
  friendBtnText: { color: "#ECFEFF", fontSize: 14, fontWeight: "800" },
  friendGhost: { paddingHorizontal: 8, paddingVertical: 6, marginTop: 6, minHeight: 56, justifyContent: "center" },
  friendGhostText: { color: "#94A3B8", fontSize: 14, fontWeight: "700" },
  friendState: { color: "#34D399", fontSize: 11, fontWeight: "800", marginTop: 6 },
  tapHint: { color: "#6EE7B7", fontSize: 11, fontWeight: "700", marginTop: 2 },
  modalFooter: { alignItems: "flex-start" },
});
