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
  StatKey,
  SHOP_ITEMS,
  createInitialPlayerState,
  getXpForNextLevel,
  getTotalEffectiveStats,
  toggleQuestCompletion,
  buyShopItem,
  toggleEquipItem,
  allocateStatPoint,
  getHunterRankTitle as getRankFromSystem,
} from "../services/rpgSystem";
import {
  loadPlayerState,
  savePlayerState,
} from "../services/playerPersistence";
import { syncRegionalRankingEntry } from "../services/regionalRanking";
import { QuestsPanel } from "../components/QuestsPanel";
import { PlayerAvatar } from "../components/PlayerAvatar";
import { InventoryMarketPanel } from "../components/InventoryMarketPanel";
import { RegionalRankingPanel } from "../components/RegionalRankingPanel";

function resolveHunterRankTitle(nivel: number): string {
  if (typeof getRankFromSystem === "function") {
    return getRankFromSystem(nivel);
  }
  if (nivel >= 30) return "Rank S";
  if (nivel >= 20) return "Rank A";
  if (nivel >= 12) return "Rank B";
  if (nivel >= 6) return "Rank C";
  if (nivel >= 3) return "Rank D";
  return "Rank E";
}

type ActiveTab = "status" | "missoes" | "inventario" | "ranking";

export function SoloRpgScreen() {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [player, setPlayer] = useState<PlayerRPGState>(() =>
    createInitialPlayerState()
  );
  const [loadingState, setLoadingState] = useState<boolean>(true);
  const [savingState, setSavingState] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>("status");
  const [systemBanner, setSystemBanner] = useState<string | null>(null);

  const persistAndSync = useCallback(
    async (nextState: PlayerRPGState, currentUser: User | null, feedback?: string) => {
      setPlayer(nextState);
      if (feedback) {
        setSystemBanner(feedback);
      }

      if (!currentUser) return;

      setSavingState(true);
      try {
        await savePlayerState(currentUser.uid, nextState);
        await syncRegionalRankingEntry(
          currentUser.uid,
          nextState,
          currentUser.displayName || currentUser.email || undefined
        );
      } catch (e: unknown) {
        const msg =
          e instanceof Error ? e.message : "Erro ao salvar progresso no Sistema.";
        setSystemBanner(msg);
      } finally {
        setSavingState(false);
      }
    },
    []
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setPlayer(createInitialPlayerState());
        setLoadingState(false);
        return;
      }

      setLoadingState(true);
      try {
        const loaded = await loadPlayerState(currentUser.uid);
        setPlayer(loaded);
        await syncRegionalRankingEntry(
          currentUser.uid,
          loaded,
          currentUser.displayName || currentUser.email || undefined
        );
      } catch (e: unknown) {
        const msg =
          e instanceof Error ? e.message : "Erro ao carregar ficha do jogador.";
        setSystemBanner(msg);
      } finally {
        setLoadingState(false);
      }
    });

    return unsub;
  }, []);

  const handleToggleQuest = async (questId: string) => {
    const updated = toggleQuestCompletion(player, questId);
    await persistAndSync(
      updated,
      user,
      "Missão atualizada e XP sincronizado com o Sistema."
    );
  };

  const handleBuyItem = async (itemId: string) => {
    const result = buyShopItem(player, itemId);
    if (!result.ok) {
      setSystemBanner(result.message || "Não foi possível adquirir o item.");
      return;
    }
    await persistAndSync(
      result.state,
      user,
      result.message || "Item adicionado ao inventário."
    );
  };

  const handleToggleEquip = async (itemId: string) => {
    const updated = toggleEquipItem(player, itemId);
    await persistAndSync(updated, user, "Equipamento atualizado.");
  };

  const handleAllocateStat = async (stat: StatKey) => {
    const updated = allocateStatPoint(player, stat);
    if (updated === player) {
      setSystemBanner("Sem pontos de atributo disponíveis.");
      return;
    }
    await persistAndSync(updated, user, "Ponto de atributo distribuído.");
  };

  const handleChangeRegion = async (novaRegiao: string) => {
    const updated: PlayerRPGState = {
      ...player,
      regiao: novaRegiao,
    };
    await persistAndSync(updated, user, `Região alterada para ${novaRegiao}.`);
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Erro ao sair da conta.";
      setSystemBanner(msg);
    }
  };

  const xpNeeded = getXpForNextLevel(player.nivel);
  const effectiveStats = getTotalEffectiveStats(player);
  const rankTitle = resolveHunterRankTitle(player.nivel);
  const displayName =
    user?.displayName ||
    user?.email ||
    (user?.uid ? `Caçador #${user.uid.slice(0, 6)}` : "Jogador");

  if (loadingState) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centerBox}>
          <Text style={styles.alertTitle}>[ CARREGANDO STATUS DO JOGADOR... ]</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#050B14" />
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.topBar}>
          <View>
            <Text style={styles.systemTag}>[ SISTEMA DE CAÇADOR ]</Text>
            <Text style={styles.playerName}>{displayName}</Text>
            <Text style={styles.rankSub}>
              {rankTitle} • Nível {player.nivel} • {player.regiao}
            </Text>
          </View>
          <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
            <Text style={styles.logoutText}>Sair</Text>
          </TouchableOpacity>
        </View>

        {systemBanner && (
          <TouchableOpacity
            style={styles.bannerBox}
            onPress={() => setSystemBanner(null)}
          >
            <Text style={styles.bannerText}>
              [SISTEMA] {systemBanner} {savingState ? "(Salvando...)" : ""}
            </Text>
          </TouchableOpacity>
        )}

        <View style={styles.tabsRow}>
          {(
            [
              { key: "status", label: "Status" },
              { key: "missoes", label: "Missões" },
              { key: "inventario", label: "Loja & Itens" },
              { key: "ranking", label: "Ranking" },
            ] as const
          ).map((tab) => {
            const selected = activeTab === tab.key;
            return (
              <TouchableOpacity
                key={tab.key}
                style={[styles.tabBtn, selected && styles.tabBtnActive]}
                onPress={() => setActiveTab(tab.key)}
              >
                <Text style={[styles.tabText, selected && styles.tabTextActive]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {activeTab === "status" && (
          <View style={styles.sectionGap}>
            <PlayerAvatar
              nivel={player.nivel}
              rankTitle={rankTitle}
              equippedIds={player.equippedIds || []}
            />

            <View style={styles.card}>
              <Text style={styles.cardTitle}>PROGRESSO E RECURSOS</Text>
              <Text style={styles.statLine}>
                XP: {player.xp} / {xpNeeded}
              </Text>
              <Text style={styles.statLine}>Ouro: {player.ouro ?? 0} G</Text>
              <Text style={styles.statLine}>
                Pontos disponíveis: {player.pontosDisponiveis ?? 0}
              </Text>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>ATRIBUTOS EFETIVOS</Text>
              {(
                [
                  { key: "forca", label: "Força" },
                  { key: "agilidade", label: "Agilidade" },
                  { key: "resistencia", label: "Resistência" },
                  { key: "vitalidade", label: "Vitalidade" },
                ] as const
              ).map((attr) => (
                <View key={attr.key} style={styles.attrRow}>
                  <Text style={styles.attrText}>
                    {attr.label}: {effectiveStats[attr.key]}
                  </Text>
                  {(player.pontosDisponiveis ?? 0) > 0 && (
                    <TouchableOpacity
                      style={styles.plusBtn}
                      onPress={() => handleAllocateStat(attr.key)}
                    >
                      <Text style={styles.plusText}>+1</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ))}
            </View>
          </View>
        )}

        {activeTab === "missoes" && (
          <QuestsPanel
            quests={player.quests || []}
            onToggleQuest={handleToggleQuest}
          />
        )}

        {activeTab === "inventario" && (
          <InventoryMarketPanel
            shopItems={SHOP_ITEMS}
            ouro={player.ouro ?? 0}
            inventoryIds={player.inventoryIds || []}
            equippedIds={player.equippedIds || []}
            onBuyItem={handleBuyItem}
            onToggleEquip={handleToggleEquip}
          />
        )}

        {activeTab === "ranking" && user && (
          <RegionalRankingPanel
            uid={user.uid}
            nomeUsuario={user.displayName || user.email || undefined}
            player={player}
            onChangeRegion={handleChangeRegion}
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#050B14",
    maxWidth: Platform.OS === "web" ? 680 : "100%",
    width: "100%",
    alignSelf: "center",
  },
  centerBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  alertTitle: {
    color: "#00E5FF",
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 1.5,
  },
  scrollContent: {
    padding: 16,
    gap: 14,
  },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#0F172A",
    borderColor: "#1E293B",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
  },
  systemTag: {
    color: "#00E5FF",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
  playerName: {
    color: "#F8FAFC",
    fontSize: 16,
    fontWeight: "800",
    marginTop: 2,
  },
  rankSub: {
    color: "#94A3B8",
    fontSize: 12,
    marginTop: 2,
  },
  logoutBtn: {
    backgroundColor: "#1E293B",
    borderColor: "#334155",
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 6,
  },
  logoutText: {
    color: "#E2E8F0",
    fontSize: 12,
    fontWeight: "700",
  },
  bannerBox: {
    backgroundColor: "rgba(0, 229, 255, 0.14)",
    borderColor: "#00E5FF",
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
  },
  bannerText: {
    color: "#00E5FF",
    fontSize: 12,
    fontWeight: "700",
  },
  tabsRow: {
    flexDirection: "row",
    gap: 6,
  },
  tabBtn: {
    flex: 1,
    backgroundColor: "#0F172A",
    borderColor: "#1E293B",
    borderWidth: 1,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: "center",
  },
  tabBtnActive: {
    backgroundColor: "#172554",
    borderColor: "#38BDF8",
  },
  tabText: {
    color: "#94A3B8",
    fontSize: 12,
    fontWeight: "700",
  },
  tabTextActive: {
    color: "#FFFFFF",
  },
  sectionGap: {
    gap: 12,
  },
  card: {
    backgroundColor: "#111827",
    borderColor: "#1F2937",
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
    gap: 8,
  },
  cardTitle: {
    color: "#38BDF8",
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  statLine: {
    color: "#E2E8F0",
    fontSize: 14,
    fontWeight: "600",
  },
  attrRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 4,
  },
  attrText: {
    color: "#F8FAFC",
    fontSize: 14,
    fontWeight: "700",
  },
  plusBtn: {
    backgroundColor: "#00E5FF",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  plusText: {
    color: "#050B14",
    fontSize: 12,
    fontWeight: "900",
  },
});
