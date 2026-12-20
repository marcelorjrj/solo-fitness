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

      const lista = await fetchRegionalRanking(player.regiao);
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

      <Text style={styles.subLabel}>
        {localizando
          ? "Detectando sua localização…"
          : semLocalizacao
            ? `Sem acesso à localização. Mostrando sua última região conhecida: ${player.regiao}`
            : `Ranking de onde você está: ${player.regiao}`}
      </Text>
      {semLocalizacao && (
        <TouchableOpacity style={styles.locateBtn} onPress={() => void atualizarLocalizacao()} disabled={localizando}>
          <Text style={styles.locateText}>{localizando ? "Localizando…" : "Usar minha localização"}</Text>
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
        <Text style={styles.mutedText}>Nenhum jogador registrado nesta região ainda. Você é o primeiro!</Text>
      ) : (
        <View style={styles.listBox}>
          {entries.map((item, idx) => {
            const ehVoce = item.uid === uid;
            const name = item.nomeExibicao || item.nome;
            return (
              <View key={item.uid} style={[styles.rowCard, ehVoce && styles.rowCardMe]}>
                <View style={styles.rowLeft}>
                  <Text style={styles.posText}>#{idx + 1}</Text>
                  <View>
                    <Text style={styles.nameText}>{name} {ehVoce ? "(Você)" : ""}</Text>
                    <Text style={styles.metaSub}>{item.rankTitle || getHunterRankTitle(item.nivel)} • Poder {item.poderTotal || 0}</Text>
                  </View>
                </View>
                <View style={styles.rowRight}>
                  <Text style={styles.lvlText}>NV. {item.nivel}</Text>
                  <Text style={styles.xpText}>{item.xp} XP</Text>
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: "#111827", borderColor: "#374151", borderWidth: 1, borderRadius: 10, padding: 12, gap: 10 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { color: "#FFFFFF", fontSize: 16, fontWeight: "800", letterSpacing: 0.8 },
  refreshBtn: { backgroundColor: "#1F2937", borderColor: "#4B5563", borderWidth: 1, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6 },
  disabledBtn: { opacity: 0.55 },
  refreshText: { color: "#38BDF8", fontSize: 12, fontWeight: "700" },
  subLabel: { color: "#CBD5E1", fontSize: 12, fontWeight: "600" },
  locateBtn: { alignSelf: "flex-start", backgroundColor: "#164E63", borderColor: "#22D3EE", borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 7 },
  locateText: { color: "#ECFEFF", fontSize: 12, fontWeight: "800" },
  centerBox: { alignItems: "center", gap: 6, paddingVertical: 12 },
  mutedText: { color: "#9CA3AF", fontSize: 12 },
  errorText: { color: "#F87171", fontSize: 12 },
  listBox: { gap: 8, marginTop: 4 },
  rowCard: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: "#0F172A", borderColor: "#1F2937", borderWidth: 1, borderRadius: 8, padding: 10 },
  rowCardMe: { borderColor: "#38BDF8", backgroundColor: "#172554" },
  rowLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  posText: { color: "#FBBF24", fontSize: 15, fontWeight: "800", width: 28 },
  nameText: { color: "#F9FAFB", fontSize: 14, fontWeight: "700" },
  metaSub: { color: "#9CA3AF", fontSize: 11 },
  rowRight: { alignItems: "flex-end" },
  lvlText: { color: "#38BDF8", fontSize: 13, fontWeight: "800" },
  xpText: { color: "#34D399", fontSize: 11, fontWeight: "700" },
});
