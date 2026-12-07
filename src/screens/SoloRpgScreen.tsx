import React, { useState, useEffect, useCallback } from "react";
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  StatusBar,
  Platform,
} from "react-native";
import { onAuthStateChanged, signOut, User } from "firebase/auth";
import { auth } from "../firebaseConfig";
import {
  PlayerRPGState,
  createInitialPlayerState,
  getXpForNextLevel,
  getTotalEffectiveStats,
  getHunterRankTitle as getRankFromSystem,
  RPGItem,
} from "../services/rpgSystem";
import {
  loadAndSyncPlayerState,
  readCachedPlayerState,
  savePlayerState,
} from "../services/playerPersistence";
import { syncRegionalRankingEntry } from "../services/regionalRanking";
import { QuestsPanel } from "../components/QuestsPanel";
import { PlayerAvatar } from "../components/PlayerAvatar";
import { InventoryMarketPanel } from "../components/InventoryMarketPanel";
import { RegionalRankingPanel } from "../components/RegionalRankingPanel";

function resolveHunterRankTitle(nivel: number): string {
  return getRankFromSystem(nivel);
}

function getFirebaseErrorMessage(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = String((error as { code?: unknown }).code);
    if (code.includes("permission-denied")) return "Permissão negada pelo Firestore. Verifique as regras e autenticação.";
    if (code.includes("unavailable") || code.includes("network")) return "Falha de rede ao sincronizar. Progresso local mantido.";
  }
  return error instanceof Error ? error.message : "Não foi possível sincronizar com a nuvem.";
}

 type ActiveTab = "status" | "missoes" | "inventario" | "ranking";

export function SoloRpgScreen() {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [player, setPlayer] = useState<PlayerRPGState>(() => createInitialPlayerState());
  const [loadingState, setLoadingState] = useState(true);
  const [savingState, setSavingState] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<"saved" | "saving" | "offline">("saved");
  const [activeTab, setActiveTab] = useState<ActiveTab>("status");
  const [systemBanner, setSystemBanner] = useState<string | null>(null);

  const persistLocallyAndToCloud = useCallback(async (
    nextState: PlayerRPGState,
    currentUser: User | null,
    feedback?: string
  ) => {
    setPlayer(nextState);
    if (feedback) setSystemBanner(feedback);
    if (!currentUser) return;

    setSavingState(true);
    setCloudStatus("saving");
    try {
      await savePlayerState(currentUser.uid, nextState);
      setCloudStatus("saved");
      void syncRegionalRankingEntry(
        currentUser.uid,
        nextState,
        currentUser.displayName || currentUser.email || undefined
      );
    } catch (error) {
      console.error("[SoloRpgScreen] Falha no salvamento:", error);
      setCloudStatus("offline");
      setSystemBanner(`Progresso guardado localmente. ${getFirebaseErrorMessage(error)}`);
    } finally {
      setSavingState(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setPlayer(createInitialPlayerState());
        setLoadingState(false);
        setSavingState(false);
        return;
      }

      setLoadingState(true);

      try {
        const cached = await readCachedPlayerState(currentUser.uid);
        if (cached) {
          setPlayer(cached);
          setLoadingState(false);
        }

        const loaded = await loadAndSyncPlayerState(currentUser.uid);
        setPlayer(loaded.state);
        setCloudStatus("saved");
        if (loaded.mensagemSistema) setSystemBanner(loaded.mensagemSistema);

        void syncRegionalRankingEntry(
          currentUser.uid,
          loaded.state,
          currentUser.displayName || currentUser.email || undefined
        );
      } catch (error) {
        setCloudStatus("offline");
        setSystemBanner(`Erro ao carregar ficha do jogador. ${getFirebaseErrorMessage(error)}`);
      } finally {
        setLoadingState(false);
        setSavingState(false);
      }
    });

    return unsub;
  }, []);

  const handleUpdatePlayer = useCallback(async (
    nextState: PlayerRPGState,
    feedback: { droppedItem: RPGItem | null; leveledUp: boolean; aviso?: string }
  ) => {
    let message = feedback.aviso || "Missão concluída e progresso atualizado.";
    if (feedback.leveledUp) message += " NÍVEL AUMENTADO!";
    if (feedback.droppedItem) message += ` Item obtido: ${feedback.droppedItem.nome}.`;
    await persistLocallyAndToCloud(nextState, user, message);
  }, [persistLocallyAndToCloud, user]);

  const handleInventoryUpdate = useCallback(async (
    nextState: PlayerRPGState,
    feedback?: string
  ) => {
    await persistLocallyAndToCloud(nextState, user, feedback);
  }, [persistLocallyAndToCloud, user]);

  const handleChangeRegion = async (novaRegiao: string) => {
    const updated = { ...player, regiao: novaRegiao };
    await persistLocallyAndToCloud(updated, user, `Região alterada para ${novaRegiao}.`);
  };

  const handleManualSave = async () => {
    await persistLocallyAndToCloud(player, user, "Progresso enviado para o sistema.");
  };

  const handleLogout = async () => {
    if (savingState) {
      setSystemBanner("Aguarde o salvamento terminar antes de sair.");
      return;
    }
    try {
      await signOut(auth);
    } catch (error: unknown) {
      setSystemBanner(error instanceof Error ? error.message : "Erro ao sair da conta.");
    }
  };

  const xpNeeded = getXpForNextLevel(player.nivel);
  const effectiveStats = getTotalEffectiveStats(player);
  const rankTitle = resolveHunterRankTitle(player.nivel);
  const displayName = user?.displayName || user?.email || (user?.uid ? `Caçador #${user.uid.slice(0, 6)}` : "Jogador");

  if (loadingState) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centerBox}><Text style={styles.alertTitle}>[ CARREGANDO STATUS DO JOGADOR... ]</Text></View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#050B14" />
      <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
        <View style={styles.pageContent}>
          <View style={styles.topBar}>
            <View style={styles.playerInfo}>
              <Text style={styles.systemTag}>[ SISTEMA DE CAÇADOR ]</Text>
              <Text style={styles.playerName}>{displayName}</Text>
              <Text style={styles.rankSub}>{rankTitle} • Nível {player.nivel} • {player.regiao}</Text>
              <Text style={[styles.saveStatus, cloudStatus === "offline" && styles.saveStatusOffline]}>
                {cloudStatus === "saving" ? "● Salvando na nuvem..." : cloudStatus === "offline" ? "● Apenas local — tente sincronizar" : "● Progresso salvo"}
              </Text>
            </View>
            <View style={styles.topActions}>
              <TouchableOpacity style={[styles.saveBtn, savingState && styles.disabledBtn]} onPress={handleManualSave} disabled={savingState || !user}>
                <Text style={styles.saveText}>{savingState ? "Salvando" : "Salvar"}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
                <Text style={styles.logoutText}>Sair</Text>
              </TouchableOpacity>
            </View>
          </View>

          {systemBanner && (
            <TouchableOpacity style={styles.bannerBox} onPress={() => setSystemBanner(null)}>
              <Text style={styles.bannerText}>[SISTEMA] {systemBanner} {savingState ? "(Salvando...)" : ""}</Text>
            </TouchableOpacity>
          )}

          <View style={styles.tabsRow}>
            {([{ key: "status", label: "Status" }, { key: "missoes", label: "Missões" }, { key: "inventario", label: "Loja & Itens" }, { key: "ranking", label: "Ranking" }] as const).map((tab) => {
              const selected = activeTab === tab.key;
              return (
                <TouchableOpacity key={tab.key} style={[styles.tabBtn, selected && styles.tabBtnActive]} onPress={() => setActiveTab(tab.key)}>
                  <Text style={[styles.tabText, selected && styles.tabTextActive]}>{tab.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {activeTab === "status" && (
            <View style={styles.sectionGap}>
              <PlayerAvatar player={player} />
              <View style={styles.card}>
                <Text style={styles.cardTitle}>PROGRESSO E RECURSOS</Text>
                <Text style={styles.statLine}>XP: {player.xp} / {xpNeeded}</Text>
                <Text style={styles.statLine}>Ouro: {player.moedas ?? 0} G</Text>
                <Text style={styles.statLine}>Nível: {player.nivel}</Text>
              </View>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>ATRIBUTOS EFETIVOS</Text>
                {([{ key: "forca", label: "Força" }, { key: "agilidade", label: "Agilidade" }, { key: "resistencia", label: "Resistência" }, { key: "vitalidade", label: "Vitalidade" }] as const).map((attr) => (
                  <View key={attr.key} style={styles.attrRow}><Text style={styles.attrText}>{attr.label}: {effectiveStats[attr.key]}</Text></View>
                ))}
              </View>
            </View>
          )}

          {activeTab === "missoes" && <QuestsPanel player={player} onUpdatePlayer={handleUpdatePlayer} />}
          {activeTab === "inventario" && <InventoryMarketPanel player={player} onUpdatePlayer={handleInventoryUpdate} />}
          {activeTab === "ranking" && user && <RegionalRankingPanel uid={user.uid} nomeUsuario={user.displayName || user.email || undefined} player={player} onChangeRegion={handleChangeRegion} />}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, width: "100%", minHeight: 0, backgroundColor: "#050B14" },
  centerBox: { flex: 1, justifyContent: "center", alignItems: "center", padding: 20 },
  alertTitle: { color: "#00E5FF", fontSize: 13, fontWeight: "800", letterSpacing: 1.5 },
  scrollView: { flex: 1, width: "100%", minHeight: 0 },
  scrollContent: { flexGrow: 1, alignItems: "center", padding: Platform.OS === "web" ? 24 : 16, paddingBottom: Platform.OS === "web" ? 48 : 32 },
  pageContent: { width: "100%", maxWidth: 680, gap: 14 },
  topBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: "#0F172A", borderColor: "#1E293B", borderWidth: 1, borderRadius: 10, padding: 12 },
  playerInfo: { flex: 1, paddingRight: 8 },
  systemTag: { color: "#00E5FF", fontSize: 11, fontWeight: "800", letterSpacing: 1.2 },
  playerName: { color: "#F8FAFC", fontSize: 16, fontWeight: "800", marginTop: 2 },
  rankSub: { color: "#94A3B8", fontSize: 12, marginTop: 2 },
  saveStatus: { color: "#22C55E", fontSize: 11, marginTop: 4, fontWeight: "700" },
  saveStatusOffline: { color: "#F59E0B" },
  topActions: { gap: 6 },
  saveBtn: { backgroundColor: "#00E5FF", paddingHorizontal: 10, paddingVertical: 7, borderRadius: 6, alignItems: "center" },
  saveText: { color: "#050B14", fontSize: 12, fontWeight: "800" },
  disabledBtn: { opacity: 0.55 },
  logoutBtn: { backgroundColor: "#1E293B", borderColor: "#334155", borderWidth: 1, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 6 },
  logoutText: { color: "#E2E8F0", fontSize: 12, fontWeight: "700", textAlign: "center" },
  bannerBox: { backgroundColor: "rgba(0, 229, 255, 0.14)", borderColor: "#00E5FF", borderWidth: 1, borderRadius: 8, padding: 10 },
  bannerText: { color: "#00E5FF", fontSize: 12, fontWeight: "700" },
  tabsRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tabBtn: { flexGrow: 1, flexBasis: Platform.OS === "web" ? 120 : 100, backgroundColor: "#0F172A", borderColor: "#1E293B", borderWidth: 1, paddingVertical: 9, borderRadius: 8, alignItems: "center" },
  tabBtnActive: { backgroundColor: "#172554", borderColor: "#38BDF8" },
  tabText: { color: "#94A3B8", fontSize: 12, fontWeight: "700" },
  tabTextActive: { color: "#FFFFFF" },
  sectionGap: { gap: 12 },
  card: { backgroundColor: "#111827", borderColor: "#1F2937", borderWidth: 1, borderRadius: 10, padding: 14, gap: 8 },
  cardTitle: { color: "#38BDF8", fontSize: 13, fontWeight: "800", letterSpacing: 0.8 },
  statLine: { color: "#E2E8F0", fontSize: 14, fontWeight: "600" },
  attrRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 4 },
  attrText: { color: "#F8FAFC", fontSize: 14, fontWeight: "700" },
});
