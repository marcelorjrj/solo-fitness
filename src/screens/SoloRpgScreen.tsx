import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { onAuthStateChanged, signOut, User } from "firebase/auth";
import { auth } from "../firebaseConfig";
import {
  getHunterRankTitle,
  PlayerRPGState,
  RPGItem,
} from "../services/rpgSystem";
import {
  createInitialPlayerState,
  loadAndSyncPlayerState,
  savePlayerState,
} from "../services/playerPersistence";
import { syncRegionalRankingEntry } from "../services/regionalRanking";
import { QuestsPanel } from "../components/QuestsPanel";
import { PlayerAvatar } from "../components/PlayerAvatar";
import { InventoryMarketPanel } from "../components/InventoryMarketPanel";
import { RegionalRankingPanel } from "../components/RegionalRankingPanel";

type ActiveTab = "quests" | "avatar" | "inventory" | "ranking";

export function SoloRpgScreen() {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authReady, setAuthReady] = useState(false);
  const [player, setPlayer] = useState<PlayerRPGState | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>("quests");
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);

      if (!currentUser) {
        setPlayer(null);
        return;
      }

      setLoadingData(true);
      setBannerMsg(null);
      try {
        const { state, mensagemSistema } = await loadAndSyncPlayerState(
          currentUser.uid
        );
        setPlayer(state);
        if (mensagemSistema) {
          setBannerMsg(mensagemSistema);
        }
        await syncRegionalRankingEntry(
          currentUser.uid,
          state,
          currentUser.displayName || currentUser.email || undefined
        );
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : "Erro ao carregar dados do jogador no Firestore.";
        setBannerMsg(`[ERRO] ${msg}`);
        setPlayer(createInitialPlayerState());
      } finally {
        setLoadingData(false);
      }
    });

    return () => unsubscribe();
  }, []);

  const persistState = useCallback(
    async (nextState: PlayerRPGState, syncRanking = false) => {
      setPlayer(nextState);
      if (!user) return;

      setSaving(true);
      try {
        await savePlayerState(user.uid, nextState);
        if (syncRanking) {
          await syncRegionalRankingEntry(
            user.uid,
            nextState,
            user.displayName || user.email || undefined
          );
        }
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : "Falha ao salvar no Firestore.";
        setBannerMsg(`[ERRO AO SALVAR] ${msg}`);
      } finally {
        setSaving(false);
      }
    },
    [user]
  );

  const handleQuestUpdate = useCallback(
    async (
      nextState: PlayerRPGState,
      feedback: { droppedItem: RPGItem | null; leveledUp: boolean; aviso?: string }
    ) => {
      const avisos: string[] = [];
      if (feedback.aviso) avisos.push(feedback.aviso);
      if (feedback.leveledUp) {
        avisos.push(
          `[LEVEL UP] Você alcançou o Nível ${nextState.nivel} (${getHunterRankTitle(nextState.nivel)})!`
        );
      }
      if (feedback.droppedItem) {
        avisos.push(
          `[DROP] Você obteve: ${feedback.droppedItem.nome}!`
        );
      }
      if (avisos.length > 0) {
        setBannerMsg(avisos.join(" • "));
      }

      await persistState(nextState, feedback.leveledUp);
    },
    [persistState]
  );

  const handleAppearanceChange = useCallback(
    async (nextAparencia: PlayerRPGState["aparencia"]) => {
      if (!player) return;
      const nextState: PlayerRPGState = {
        ...player,
        aparencia: nextAparencia,
      };
      setBannerMsg("Aparência do avatar atualizada.");
      await persistState(nextState, false);
    },
    [player, persistState]
  );

  const handleInventoryOrMarketUpdate = useCallback(
    async (nextState: PlayerRPGState, aviso?: string) => {
      if (aviso) setBannerMsg(aviso);
      await persistState(nextState, true);
    },
    [persistState]
  );

  const handleRegionChange = useCallback(
    async (novaRegiao: string) => {
      if (!player) return;
      const nextState: PlayerRPGState = {
        ...player,
        regiao: novaRegiao,
      };
      setBannerMsg(`Região alterada para ${novaRegiao}.`);
      await persistState(nextState, true);
    },
    [player, persistState]
  );

  async function handleLogout() {
    await signOut(auth);
  }

  if (!authReady || loadingData) {
    return (
      <SafeAreaView style={styles.centerScreen}>
        <ActivityIndicator size="large" color="#38BDF8" />
        <Text style={styles.loadingText}>Sincronizando com o Sistema...</Text>
      </SafeAreaView>
    );
  }

  if (!user || !player) {
    return (
      <SafeAreaView style={styles.centerScreen}>
        <Text style={styles.title}>SOLO FITNESS RPG</Text>
        <Text style={styles.mutedText}>
          Faça login na sua tela de autenticação para acessar missões, avatar, inventário e ranking.
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Cabeçalho do Jogador */}
        <View style={styles.topBar}>
          <View>
            <Text style={styles.systemTag}>SISTEMA • {getHunterRankTitle(player.nivel)}</Text>
            <Text style={styles.playerName}>
              {user.displayName || user.email || `Caçador #${user.uid.slice(0, 6)}`}
            </Text>
            <Text style={styles.subMeta}>
              Nv. {player.nivel} • {player.moedas} moedas • {player.regiao}
              {saving ? " • Salvando..." : ""}
            </Text>
          </View>

          <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
            <Text style={styles.logoutText}>Sair</Text>
          </TouchableOpacity>
        </View>

        {/* Banner de Avisos / Penalidades / Drops */}
        {bannerMsg && (
          <View style={styles.bannerBox}>
            <Text style={styles.bannerText}>{bannerMsg}</Text>
            <TouchableOpacity onPress={() => setBannerMsg(null)}>
              <Text style={styles.closeBanner}>✕</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Navegação entre Módulos */}
        <View style={styles.tabsRow}>
          <TouchableOpacity
            style={[styles.tabBtn, activeTab === "quests" && styles.tabBtnActive]}
            onPress={() => setActiveTab("quests")}
          >
            <Text style={styles.tabText}>Missões</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabBtn, activeTab === "avatar" && styles.tabBtnActive]}
            onPress={() => setActiveTab("avatar")}
          >
            <Text style={styles.tabText}>Avatar</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabBtn, activeTab === "inventory" && styles.tabBtnActive]}
            onPress={() => setActiveTab("inventory")}
          >
            <Text style={styles.tabText}>Mercado</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabBtn, activeTab === "ranking" && styles.tabBtnActive]}
            onPress={() => setActiveTab("ranking")}
          >
            <Text style={styles.tabText}>Ranking</Text>
          </TouchableOpacity>
        </View>

        {/* Conteúdo da Aba Selecionada */}
        {activeTab === "quests" && (
          <QuestsPanel player={player} onUpdatePlayer={handleQuestUpdate} />
        )}

        {activeTab === "avatar" && (
          <PlayerAvatar
            player={player}
            onChangeAppearance={handleAppearanceChange}
          />
        )}

        {activeTab === "inventory" && (
          <InventoryMarketPanel
            player={player}
            onUpdatePlayer={handleInventoryOrMarketUpdate}
          />
        )}

        {activeTab === "ranking" && (
          <RegionalRankingPanel
            uid={user.uid}
            nomeUsuario={user.displayName || user.email || undefined}
            player={player}
            onChangeRegion={handleRegionChange}
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#030712" },
  scrollContent: { padding: 14, gap: 12, paddingBottom: 32 },
  centerScreen: {
    flex: 1,
    backgroundColor: "#030712",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    gap: 10,
  },
  loadingText: { color: "#CBD5E1", fontSize: 13, fontWeight: "600" },
  title: { color: "#FFFFFF", fontSize: 20, fontWeight: "800" },
  mutedText: { color: "#9CA3AF", fontSize: 13, textAlign: "center" },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#111827",
    borderColor: "#1F2937",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
  },
  systemTag: { color: "#38BDF8", fontSize: 11, fontWeight: "800", letterSpacing: 0.8 },
  playerName: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  subMeta: { color: "#9CA3AF", fontSize: 12, marginTop: 2 },
  logoutBtn: {
    backgroundColor: "#1F2937",
    borderColor: "#374151",
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  logoutText: { color: "#F87171", fontSize: 12, fontWeight: "700" },
  bannerBox: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#1E1B4B",
    borderColor: "#818CF8",
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    gap: 8,
  },
  bannerText: { color: "#E0E7FF", fontSize: 12, fontWeight: "700", flex: 1 },
  closeBanner: { color: "#C7D2FE", fontSize: 14, fontWeight: "800", paddingHorizontal: 4 },
  tabsRow: { flexDirection: "row", gap: 6 },
  tabBtn: {
    flex: 1,
    backgroundColor: "#111827",
    borderColor: "#374151",
    borderWidth: 1,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: "center",
  },
  tabBtnActive: {
    backgroundColor: "#1D4ED8",
    borderColor: "#60A5FA",
  },
  tabText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
});
