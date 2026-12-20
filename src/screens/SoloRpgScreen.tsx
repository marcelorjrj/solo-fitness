import React, { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View, SafeAreaView, StatusBar, ScrollView } from "react-native";
import { onAuthStateChanged, signOut, User } from "firebase/auth";
import { auth } from "../firebaseConfig";
import { PlayerRPGState, createInitialPlayerState, getXpForNextLevel, getTotalEffectiveStats, getHunterRankTitle as getRankFromSystem, RPGItem } from "../services/rpgSystem";
import { loadAndSyncPlayerState, readCachedPlayerState, savePlayerState } from "../services/playerPersistence";
import { syncRegionalRankingEntry } from "../services/regionalRanking";
import { QuestsPanel } from "../components/QuestsPanel";
import { PlayerAvatar } from "../components/PlayerAvatar";
import { InventoryMarketPanel } from "../components/InventoryMarketPanel";
import { RegionalRankingPanel } from "../components/RegionalRankingPanel";
import { FreeWorkoutPanel } from "../components/FreeWorkoutPanel";
import { RunningPanel } from "../components/RunningPanel";
import { GuildPanel } from "../components/GuildPanel";
import { DropRewardBanner } from "../components/DropRewardBanner";
import { completeRun, PlayerWithRuns, RunDraft } from "../services/running";
import { getRarityMeta } from "../services/itemDrops";
import {
  HunterPrescriptionItem,
  loadHunterPrescriptions,
  PlayerWithPrescriptions,
  reconcileHunterPrescribedState,
} from "../services/prescribedWorkout";

function resolveHunterRankTitle(nivel: number): string { return getRankFromSystem(nivel); }
function getFirebaseErrorMessage(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = String((error as { code?: unknown }).code);
    if (code.includes("permission-denied")) return "Permissão negada pelo Firestore. Verifique as regras e autenticação.";
    if (code.includes("unavailable") || code.includes("network")) return "Falha de rede ao sincronizar. Progresso local mantido.";
  }
  return error instanceof Error ? error.message : "Não foi possível sincronizar com a nuvem.";
}

type ActiveTab = "status" | "missoes" | "treinoLivre" | "corrida" | "guilda" | "inventario" | "ranking";

export function SoloRpgScreen() {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [player, setPlayer] = useState<PlayerRPGState>(() => createInitialPlayerState());
  const [loadingState, setLoadingState] = useState(true);
  const [savingState, setSavingState] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<"saved" | "saving" | "offline">("saved");
  const [activeTab, setActiveTab] = useState<ActiveTab>("status");
  const [systemBanner, setSystemBanner] = useState<string | null>(null);
  const [recentDrop, setRecentDrop] = useState<{ item: RPGItem; sourceLabel: string } | null>(null);
  const playerRef = useRef(player);
  const syncingPrescriptionsRef = useRef(false);
  const lastPrescriptionSyncAtRef = useRef(0);
  useEffect(() => { playerRef.current = player; }, [player]);

  const persistLocallyAndToCloud = useCallback(async (nextState: PlayerRPGState, currentUser: User | null, feedback?: string) => {
    playerRef.current = nextState;
    setPlayer(nextState);
    if (feedback) setSystemBanner(feedback);
    if (!currentUser) return;
    setSavingState(true); setCloudStatus("saving");
    try {
      await savePlayerState(currentUser.uid, nextState);
      setCloudStatus("saved");
      await syncRegionalRankingEntry(currentUser.uid, nextState, currentUser.displayName || currentUser.email || undefined);
    } catch (error) {
      console.error("[SoloRpgScreen] Falha no salvamento:", error);
      setCloudStatus("offline"); setSystemBanner(`Progresso guardado localmente. ${getFirebaseErrorMessage(error)}`);
      throw error;
    } finally { setSavingState(false); }
  }, []);

  const applyPrescribedReconciliation = useCallback(async (currentUser: User, items: HunterPrescriptionItem[]) => {
    const reconciled = reconcileHunterPrescribedState(playerRef.current, items);
    if (!reconciled.changed) return;
    const banner = reconciled.notices.length ? reconciled.notices.join(" | ") : undefined;
    await persistLocallyAndToCloud(reconciled.state, currentUser, banner);
    if (reconciled.droppedItems.length > 0) {
      const latestDrop = reconciled.droppedItems[reconciled.droppedItems.length - 1];
      setRecentDrop({ item: latestDrop, sourceLabel: "Drop obtido na avaliação aprovada do Professor" });
    }
  }, [persistLocallyAndToCloud]);

  const syncPrescriptions = useCallback(async (currentUser: User, force = false) => {
    const now = Date.now();
    if (syncingPrescriptionsRef.current) return;
    if (!force && now - lastPrescriptionSyncAtRef.current < 15_000) return;
    syncingPrescriptionsRef.current = true;
    try {
      const items = await loadHunterPrescriptions(currentUser.uid);
      lastPrescriptionSyncAtRef.current = Date.now();
      await applyPrescribedReconciliation(currentUser, items);
    } catch (error) {
      console.warn("[SoloRpgScreen] Não foi possível sincronizar avaliações do Professor:", error);
    } finally {
      syncingPrescriptionsRef.current = false;
    }
  }, [applyPrescribedReconciliation]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (!currentUser) { const initial = createInitialPlayerState(); playerRef.current = initial; setPlayer(initial); setLoadingState(false); setSavingState(false); return; }
      setLoadingState(true);
      try {
        const cached = await readCachedPlayerState(currentUser.uid);
        if (cached) { playerRef.current = cached; setPlayer(cached); setLoadingState(false); }
        const loaded = await loadAndSyncPlayerState(currentUser.uid);
        playerRef.current = loaded.state;
        setPlayer(loaded.state); setCloudStatus("saved");
        if (loaded.mensagemSistema) setSystemBanner(loaded.mensagemSistema);
        void syncRegionalRankingEntry(currentUser.uid, loaded.state, currentUser.displayName || currentUser.email || undefined);
        void syncPrescriptions(currentUser, true);
      } catch (error) {
        setCloudStatus("offline"); setSystemBanner(`Erro ao carregar ficha do jogador. ${getFirebaseErrorMessage(error)}`);
      } finally { setLoadingState(false); setSavingState(false); }
    });
    return unsub;
  }, [syncPrescriptions]);

  const handleTabPress = (tabKey: ActiveTab) => {
    setActiveTab(tabKey);
    if (user && (tabKey === "status" || tabKey === "missoes" || tabKey === "inventario" || tabKey === "guilda")) {
      void syncPrescriptions(user, false);
    }
  };

  const handleUpdatePlayer = useCallback(async (nextState: PlayerRPGState, feedback: { droppedItem: RPGItem | null; leveledUp: boolean; aviso?: string }) => {
    let message = feedback.aviso || "Missão concluída e progresso atualizado.";
    if (feedback.leveledUp) message += " NÍVEL AUMENTADO!";
    if (feedback.droppedItem) {
      message += ` Item obtido: ${feedback.droppedItem.nome}.`;
      setRecentDrop({ item: feedback.droppedItem, sourceLabel: "Drop obtido em missão concluída" });
    }
    await persistLocallyAndToCloud(nextState, user, message);
  }, [persistLocallyAndToCloud, user]);
  const handleInventoryUpdate = useCallback(async (nextState: PlayerRPGState, feedback?: string) => {
    await persistLocallyAndToCloud(nextState, user, feedback);
  }, [persistLocallyAndToCloud, user]);
  const handleRunComplete = useCallback(async (draft: RunDraft) => {
    const result = completeRun(playerRef.current, draft);
    if (!result.duplicate) {
      const runNames = result.missionMessages.length ? result.missionMessages.join("; ") : "sem missão concluída";
      await persistLocallyAndToCloud(result.state, user, `Corrida salva: ${result.session.distanceKm.toFixed(2)} km • +${result.xpEarned} XP • ${runNames}${result.leveledUp ? " • NÍVEL AUMENTADO!" : ""}`);
    }
    return result;
  }, [persistLocallyAndToCloud, user]);
  const handleChangeRegion = async (novaRegiao: string) => await persistLocallyAndToCloud({ ...playerRef.current, regiao: novaRegiao }, user, `Região alterada para ${novaRegiao}.`);
  const handleManualSave = async () => {
    try { await persistLocallyAndToCloud(playerRef.current, user, "Progresso enviado para o sistema."); }
    catch (error) { setSystemBanner(getFirebaseErrorMessage(error)); }
  };
  const handleLogout = async () => {
    if (savingState) { setSystemBanner("Aguarde o salvamento terminar antes de sair."); return; }
    try { await signOut(auth); } catch (error: unknown) { setSystemBanner(error instanceof Error ? error.message : "Erro ao sair da conta."); }
  };

  const xpNeeded = getXpForNextLevel(player.nivel);
  const effectiveStats = getTotalEffectiveStats(player);
  const rankTitle = resolveHunterRankTitle(player.nivel);
  const displayName = user?.displayName || user?.email || (user?.uid ? `Caçador #${user.uid.slice(0, 6)}` : "Jogador");
  if (loadingState) return <SafeAreaView style={styles.container}><View style={styles.centerBox}><Text style={styles.alertTitle}>[ CARREGANDO STATUS DO JOGADOR... ]</Text></View></SafeAreaView>;

  const tabs: Array<{ key: ActiveTab; label: string }> = [
    { key: "status", label: "Status" }, { key: "missoes", label: "Missões" }, { key: "treinoLivre", label: "Treino Livre" }, { key: "corrida", label: "Corrida" }, { key: "guilda", label: "Guilda" }, { key: "inventario", label: "Loja & Itens" }, { key: "ranking", label: "Ranking" },
  ];
  const runState = player as PlayerWithRuns;
  const prescribedState = player as PlayerWithPrescriptions;
  const evaluatedWorkouts = Array.isArray(prescribedState.evaluatedWorkoutReviews) ? prescribedState.evaluatedWorkoutReviews : [];
  const runHistory = Array.isArray(runState.runHistory) ? runState.runHistory : [];
  const totalRunKm = Number.isFinite(runState.totalRunKm) ? Number(runState.totalRunKm) : runHistory.reduce((total, run) => total + (Number(run.distanceKm) || 0), 0);

  return <SafeAreaView style={styles.container}>
    <StatusBar barStyle="light-content" backgroundColor="#050B14" />
    <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
      <View style={styles.pageContent}>
        <View style={styles.topBar}>
          <View style={styles.playerInfo}>
            <Text style={styles.systemTag}>[ SISTEMA DE CAÇADOR ]</Text><Text style={styles.playerName}>{displayName}</Text>
            <Text style={styles.rankSub}>{rankTitle} • Nível {player.nivel} • {player.regiao}</Text>
            <Text style={[styles.saveStatus, cloudStatus === "offline" && styles.saveStatusOffline]}>{cloudStatus === "saving" ? "● Salvando na nuvem..." : cloudStatus === "offline" ? "● Apenas local — tente sincronizar" : "● Progresso salvo"}</Text>
          </View>
          <View style={styles.topActions}>
            <TouchableOpacity style={[styles.saveBtn, savingState && styles.disabledBtn]} onPress={handleManualSave} disabled={savingState || !user}><Text style={styles.saveText}>{savingState ? "Salvando" : "Salvar"}</Text></TouchableOpacity>
            <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}><Text style={styles.logoutText}>Sair</Text></TouchableOpacity>
          </View>
        </View>
        {systemBanner && <TouchableOpacity style={styles.bannerBox} onPress={() => setSystemBanner(null)}><Text style={styles.bannerText}>[SISTEMA] {systemBanner} {savingState ? "(Salvando...)" : ""}</Text></TouchableOpacity>}
        {recentDrop && (
          <DropRewardBanner
            item={recentDrop.item}
            sourceLabel={recentDrop.sourceLabel}
            onViewInventory={() => {
              setRecentDrop(null);
              setActiveTab("inventario");
            }}
            onDismiss={() => setRecentDrop(null)}
          />
        )}
        <View style={styles.tabsRow}>{tabs.map((tab) => {
          const selected = activeTab === tab.key;
          return <TouchableOpacity key={tab.key} style={[styles.tabBtn, selected && styles.tabBtnActive]} onPress={() => handleTabPress(tab.key)}><Text style={[styles.tabText, selected && styles.tabTextActive]}>{tab.label}</Text></TouchableOpacity>;
        })}</View>
        {activeTab === "status" && <View style={styles.sectionGap}>
          <PlayerAvatar player={player} />
          <View style={styles.card}><Text style={styles.cardTitle}>PROGRESSO E RECURSOS</Text><Text style={styles.statLine}>XP: {player.xp} / {xpNeeded}</Text><Text style={styles.statLine}>Ouro: {player.moedas ?? 0} G</Text><Text style={styles.statLine}>Nível: {player.nivel}</Text><Text style={styles.statLine}>Corridas: {totalRunKm.toFixed(2)} km acumulados</Text><Text style={styles.statLine}>Itens no inventário: {player.inventario.length}</Text></View>
          <View style={styles.card}><Text style={styles.cardTitle}>ATRIBUTOS EFETIVOS</Text>{([{ key: "forca", label: "Força" }, { key: "agilidade", label: "Agilidade" }, { key: "resistencia", label: "Resistência" }, { key: "vitalidade", label: "Vitalidade" }] as const).map((attr) => <Text key={attr.key} style={styles.statLine}>{attr.label}: {effectiveStats[attr.key]}</Text>)}</View>
          {evaluatedWorkouts.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>AVALIAÇÕES DO PROFESSOR</Text>
              {evaluatedWorkouts.slice(0, 3).map((entry) => {
                const dropRarity = entry.droppedItemRarity ? getRarityMeta(entry.droppedItemRarity) : null;
                return (
                  <View key={entry.reviewId} style={styles.evalItem}>
                    <Text style={styles.statLine}>
                      {entry.prescriptionTitle} • {entry.outcome === "approved" ? "Aprovado" : "Ajuste solicitado"}
                    </Text>
                    <Text style={styles.evalMeta}>
                      Prof. {entry.coachName} • {new Date(entry.evaluatedAt).toLocaleDateString()}
                      {entry.outcome === "approved" ? ` • +${entry.xpAwarded} XP • +${entry.coinsAwarded} G` : ""}
                    </Text>
                    {entry.feedbackNote ? <Text style={styles.evalMeta}>Parecer: {entry.feedbackNote}</Text> : null}
                    {entry.droppedItemName && dropRarity ? (
                      <Text style={[styles.evalDrop, { color: dropRarity.color }]}>★ Drop: {entry.droppedItemName}</Text>
                    ) : null}
                  </View>
                );
              })}
            </View>
          )}
        </View>}
        {activeTab === "missoes" && <QuestsPanel player={player} onUpdatePlayer={handleUpdatePlayer} />}
        {activeTab === "treinoLivre" && <FreeWorkoutPanel player={player} onUpdatePlayer={handleUpdatePlayer} />}
        {activeTab === "corrida" && <RunningPanel history={runHistory} totalRunKm={totalRunKm} saving={savingState} onComplete={handleRunComplete} />}
        {activeTab === "guilda" && user && (
          <GuildPanel
            uid={user.uid}
            regiao={player.regiao}
            saving={savingState}
            onSyncPrescriptions={(items) => applyPrescribedReconciliation(user, items)}
            onViewInventory={() => setActiveTab("inventario")}
          />
        )}
        {activeTab === "inventario" && <InventoryMarketPanel player={player} onUpdatePlayer={handleInventoryUpdate} />}
        {activeTab === "ranking" && user && <RegionalRankingPanel uid={user.uid} nomeUsuario={user.displayName || user.email || undefined} player={player} onChangeRegion={handleChangeRegion} />}
      </View>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  container: { flex: 1, width: "100%", minHeight: 0, backgroundColor: "#050B14" }, scrollView: { flex: 1 }, scrollContent: { padding: 12, paddingBottom: 36 }, pageContent: { width: "100%", maxWidth: 820, alignSelf: "center", gap: 12 }, centerBox: { flex: 1, justifyContent: "center", alignItems: "center", padding: 20 }, alertTitle: { color: "#00E5FF", fontSize: 13, fontWeight: "900", textAlign: "center" }, topBar: { backgroundColor: "#0A192F", borderWidth: 1, borderColor: "#164E63", borderRadius: 10, padding: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }, playerInfo: { flex: 1, gap: 3 }, systemTag: { color: "#22D3EE", fontSize: 10, letterSpacing: 1, fontWeight: "900" }, playerName: { color: "#FFFFFF", fontSize: 18, fontWeight: "900" }, rankSub: { color: "#CBD5E1", fontSize: 11 }, saveStatus: { color: "#34D399", fontSize: 10, fontWeight: "700" }, saveStatusOffline: { color: "#FBBF24" }, topActions: { flexDirection: "row", gap: 6 }, saveBtn: { backgroundColor: "#164E63", paddingHorizontal: 11, paddingVertical: 9, borderRadius: 7 }, saveText: { color: "#CFFAFE", fontSize: 11, fontWeight: "900" }, logoutBtn: { backgroundColor: "#35151B", paddingHorizontal: 11, paddingVertical: 9, borderRadius: 7 }, logoutText: { color: "#FECACA", fontSize: 11, fontWeight: "900" }, disabledBtn: { opacity: 0.5 }, bannerBox: { backgroundColor: "#10263A", borderColor: "#22D3EE", borderWidth: 1, borderRadius: 8, padding: 10 }, bannerText: { color: "#BAE6FD", fontSize: 12, lineHeight: 17 }, tabsRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 }, tabBtn: { flexGrow: 1, paddingHorizontal: 11, paddingVertical: 10, borderWidth: 1, borderColor: "#334155", borderRadius: 8, backgroundColor: "#0F172A", alignItems: "center" }, tabBtnActive: { backgroundColor: "#164E63", borderColor: "#22D3EE" }, tabText: { color: "#CBD5E1", fontSize: 11, fontWeight: "800" }, tabTextActive: { color: "#ECFEFF" }, sectionGap: { gap: 12 }, card: { backgroundColor: "#0F172A", borderColor: "#334155", borderWidth: 1, borderRadius: 10, padding: 13, gap: 7 }, cardTitle: { color: "#67E8F9", fontSize: 13, fontWeight: "900", letterSpacing: 0.7 }, statLine: { color: "#E2E8F0", fontSize: 13 }, evalItem: { gap: 2, paddingTop: 6, borderTopWidth: 1, borderTopColor: "#1E293B" }, evalMeta: { color: "#94A3B8", fontSize: 11 }, evalDrop: { fontSize: 12, fontWeight: "800" },
});
