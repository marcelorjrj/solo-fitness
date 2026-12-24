import React, { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View, SafeAreaView, StatusBar, ScrollView } from "react-native";
import { onAuthStateChanged, signOut, User } from "firebase/auth";
import { auth } from "../firebaseConfig";
import { PlayerRPGState, createInitialPlayerState, getXpForNextLevel, getTotalEffectiveStats, getTotalXp, grantXpCoins, getHunterRankTitle as getRankFromSystem, RPGItem } from "../services/rpgSystem";
import { loadAndSyncPlayerState, readCachedPlayerState, savePlayerState } from "../services/playerPersistence";
import { syncRegionalRankingEntry } from "../services/regionalRanking";
import { detectCurrentRegion, hasLocationPermission } from "../services/geolocation";
import { QuestsPanel } from "../components/QuestsPanel";
import { PlayerAvatar } from "../components/PlayerAvatar";
import { InventoryMarketPanel } from "../components/InventoryMarketPanel";
import { RegionalRankingPanel } from "../components/RegionalRankingPanel";
import { FreeWorkoutPanel } from "../components/FreeWorkoutPanel";
import { RunningPanel } from "../components/RunningPanel";
import { GuildPanel } from "../components/GuildPanel";
import { PeoplePanel } from "../components/PeoplePanel";
import { DuelPanel } from "../components/DuelPanel";
import { InstallAppButton } from "../components/InstallAppButton";
import { PremiumPanel } from "../components/PremiumPanel";
import { isPremiumActive, PremiumGrant, subscribePremiumGrant } from "../services/premium";
import { ensurePublicProfile, ensureSeedGuilds, GuildDoc, isBanActive, isMasterEmail, loadBan, loadGuilds, loadMyMemberships, UserBan } from "../services/community";
import { ProfessionalPanel, ProfessionalWorkspace } from "../components/ProfessionalPanel";
import { ProfessionalProfile, subscribeMyProfessionalProfile } from "../services/professional";
import { DropRewardBanner } from "../components/DropRewardBanner";
import { completeRun, PlayerWithRuns, RunDraft } from "../services/running";
import { formatItemBonus, getRarityMeta } from "../services/itemDrops";
import { ShareMoment, ShareStat } from "../services/shareMoment";
import { ShareMomentCard } from "../components/ShareMomentCard";
import { enableReminders, notifyNow, remindersEnabled } from "../services/reminders";
import { PlayerWithExtraMission } from "../services/extraDailyMission";
import {
  HunterPrescriptionItem,
  loadHunterPrescriptions,
  PlayerWithPrescriptions,
  reconcileHunterPrescribedState,
} from "../services/prescribedWorkout";

function resolveHunterRankTitle(nivel: number): string { return getRankFromSystem(nivel); }
function localDateKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function weekKey(date = new Date()): string {
  const monday = new Date(date);
  const day = (monday.getDay() + 6) % 7;
  monday.setDate(monday.getDate() - day);
  return localDateKey(monday);
}
function getFirebaseErrorMessage(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = String((error as { code?: unknown }).code);
    if (code.includes("permission-denied")) return "Permissão negada pelo Firestore. Verifique as regras e autenticação.";
    if (code.includes("unavailable") || code.includes("network")) return "Falha de rede ao sincronizar. Progresso local mantido.";
  }
  return error instanceof Error ? error.message : "Não foi possível sincronizar com a nuvem.";
}

type ActiveTab = "inicio" | "treinar" | "guilda" | "inventario" | "pessoas";
type PeopleMode = "pessoas" | "ranking";
type TrainMode = "missoes" | "livre" | "corrida";

export function SoloRpgScreen() {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [player, setPlayer] = useState<PlayerRPGState>(() => createInitialPlayerState());
  const [loadingState, setLoadingState] = useState(true);
  const [savingState, setSavingState] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<"saved" | "saving" | "offline">("saved");
  const [activeTab, setActiveTab] = useState<ActiveTab>("inicio");
  const [trainMode, setTrainMode] = useState<TrainMode>("missoes");
  const [peopleMode, setPeopleMode] = useState<PeopleMode>("pessoas");
  const [showAttributes, setShowAttributes] = useState(false);
  const [systemBanner, setSystemBanner] = useState<string | null>(null);
  const [recentDrop, setRecentDrop] = useState<{ item: RPGItem; sourceLabel: string } | null>(null);
  const [shareMoment, setShareMoment] = useState<ShareMoment | null>(null);
  const [onboardingStep, setOnboardingStep] = useState(0);
  const [remindersOn, setRemindersOn] = useState(false);
  const [ban, setBan] = useState<UserBan | null>(null);
  const [premiumGrant, setPremiumGrant] = useState<PremiumGrant | null>(null);
  const [locationGranted, setLocationGranted] = useState<boolean | null>(null);
  const [professionalProfile, setProfessionalProfile] = useState<ProfessionalProfile | null>(null);
  const [professionalMode, setProfessionalMode] = useState(false);
  const [staffGuilds, setStaffGuilds] = useState<GuildDoc[]>([]);
  const notifiedRef = useRef<Set<string>>(new Set());
  const playerRef = useRef(player);
  const syncingPrescriptionsRef = useRef(false);
  const lastPrescriptionSyncAtRef = useRef(0);
  useEffect(() => { playerRef.current = player; }, [player]);

  const persistLocallyAndToCloud = useCallback(async (nextState: PlayerRPGState, currentUser: User | null, feedback?: string) => {
    // Ofensiva + XP semanal: qualquer ganho de XP conta como dia treinado.
    let finalState = nextState;
    let finalFeedback = feedback;
    const gainedXp = getTotalXp(nextState) - getTotalXp(playerRef.current);
    // Missão concluída conta para a ofensiva mesmo se o teto diário zerou o XP.
    const completedBefore = new Set(
      playerRef.current.desafiosDiarios.filter((q) => q.concluida).map((q) => q.id)
    );
    const trainedSignal =
      nextState.desafiosDiarios.some((q) => q.concluida && !completedBefore.has(q.id)) ||
      ((nextState as PlayerWithExtraMission).extraDailyMission?.status === "completed" &&
        (playerRef.current as PlayerWithExtraMission).extraDailyMission?.status !== "completed");
    if (gainedXp > 0 || trainedSignal) {
      const today = localDateKey();
      const yesterday = localDateKey(new Date(Date.now() - 86_400_000));
      const last = nextState.streakLastDate;
      const twoDaysAgo = localDateKey(new Date(Date.now() - 2 * 86_400_000));
      const useFreeze =
        last !== today && last !== yesterday && last === twoDaysAgo && (nextState.streakFreezes ?? 0) > 0;
      const streak =
        last === today
          ? nextState.streakDays ?? 1
          : last === yesterday || useFreeze
            ? (nextState.streakDays ?? 0) + 1
            : 1;
      const currentWeek = weekKey();
      let weeklyXp = (nextState.weeklyXpWeekKey === currentWeek ? nextState.weeklyXp ?? 0 : 0) + gainedXp;
      let nivel = nextState.nivel;
      let xp = nextState.xp;
      let bonusNote = useFreeze ? " 🧊 Congelar ofensiva usado, sua ofensiva foi salva!" : "";
      if (nextState.xpPotionUntil && nextState.xpPotionUntil > Date.now()) {
        weeklyXp += gainedXp;
        xp += gainedXp;
        while (xp >= getXpForNextLevel(nivel)) { xp -= getXpForNextLevel(nivel); nivel += 1; }
        bonusNote += ` 🧪 Poção de XP: +${gainedXp} XP bônus!`;
      }
      if (last !== today && streak > 0 && streak % 7 === 0) {
        const bonus = 100;
        weeklyXp += bonus;
        xp += bonus;
        while (xp >= getXpForNextLevel(nivel)) { xp -= getXpForNextLevel(nivel); nivel += 1; }
        bonusNote = ` Bônus de ofensiva: +${bonus} XP!`;
      }
      finalState = {
        ...nextState,
        nivel,
        xp,
        streakDays: streak,
        streakLastDate: today,
        bestStreak: Math.max(nextState.bestStreak ?? 0, streak),
        weeklyXp,
        weeklyXpWeekKey: currentWeek,
        streakFreezes: useFreeze ? (nextState.streakFreezes ?? 1) - 1 : nextState.streakFreezes,
      };
      if (last !== today) {
        finalFeedback = `${feedback ? `${feedback} ` : ""}🔥 Ofensiva: ${streak} ${streak === 1 ? "dia" : "dias"} seguidos!${bonusNote}`;
      }
    }
    playerRef.current = finalState;
    setPlayer(finalState);
    if (finalFeedback) setSystemBanner(finalFeedback);
    if (!currentUser) return;
    setSavingState(true); setCloudStatus("saving");
    try {
      await savePlayerState(currentUser.uid, finalState);
      setCloudStatus("saved");
      await syncRegionalRankingEntry(currentUser.uid, finalState, currentUser.displayName || currentUser.email || undefined);
      void ensurePublicProfile({
        uid: currentUser.uid,
        displayName: currentUser.displayName || currentUser.email || `Caçador #${currentUser.uid.slice(0, 6)}`,
        photoURL: currentUser.photoURL ?? null,
        regiao: finalState.regiao,
        nivel: finalState.nivel,
        totalXp: getTotalXp(finalState),
        weeklyXp: finalState.weeklyXpWeekKey === weekKey() ? finalState.weeklyXp ?? 0 : 0,
        weeklyXpWeekKey: weekKey(),
        streakDays: finalState.streakDays ?? 0,
      }).catch(() => undefined);
    } catch (error) {
      console.error("[SoloRpgScreen] Falha no salvamento:", error);
      setCloudStatus("offline"); setSystemBanner(`Progresso guardado localmente. ${getFirebaseErrorMessage(error)}`);
      throw error;
    } finally { setSavingState(false); }
  }, []);

  const isMaster = isMasterEmail(user?.email);
  const isPremium = isMaster || isPremiumActive(premiumGrant);
  const canOpenProfessional =
    isMaster ||
    (professionalProfile?.status === "verified" && professionalProfile.tipo === "professor") ||
    staffGuilds.length > 0;

  const buildMoment = useCallback((
    currentUser: User | null,
    state: PlayerRPGState,
    partial: Pick<ShareMoment, "kind" | "title" | "subtitle" | "stats" | "accent">
  ): ShareMoment => ({
    ...partial,
    playerName: currentUser?.displayName || currentUser?.email || "Caçador",
    rankTitle: resolveHunterRankTitle(state.nivel),
    nivel: state.nivel,
    regiao: state.regiao,
    premium: isPremium,
  }), [isPremium]);

  const dropMoment = useCallback((currentUser: User | null, state: PlayerRPGState, item: RPGItem, source: string) => {
    const rarity = getRarityMeta(item.raridade);
    return buildMoment(currentUser, state, {
      kind: "conquista",
      title: item.nome,
      subtitle: `${source} • Item ${rarity.label.toLowerCase()} • ${formatItemBonus(item)}`,
      accent: rarity.color,
      stats: [
        { label: "Raridade", value: rarity.label },
        { label: "Bônus", value: formatItemBonus(item) },
        { label: "Nível", value: String(state.nivel) },
        { label: "Rank", value: resolveHunterRankTitle(state.nivel).replace("Rank ", "") },
      ],
    });
  }, [buildMoment]);

  const applyPrescribedReconciliation = useCallback(async (currentUser: User, items: HunterPrescriptionItem[]) => {
    const reconciled = reconcileHunterPrescribedState(playerRef.current, items);
    if (!reconciled.changed) return;
    const banner = reconciled.notices.length ? reconciled.notices.join(" | ") : undefined;
    await persistLocallyAndToCloud(reconciled.state, currentUser, banner);
    if (reconciled.droppedItems.length > 0) {
      const latestDrop = reconciled.droppedItems[reconciled.droppedItems.length - 1];
      setRecentDrop({ item: latestDrop, sourceLabel: "Item ganho na avaliação aprovada do professor" });
      setShareMoment(dropMoment(currentUser, reconciled.state, latestDrop, "Treino aprovado pelo professor"));
    } else if (reconciled.notices.some((notice) => notice.includes("aprovado por"))) {
      setShareMoment(buildMoment(currentUser, reconciled.state, {
        kind: "treino",
        title: "Treino aprovado pelo professor!",
        subtitle: reconciled.notices.find((notice) => notice.includes("aprovado por")) || "",
        stats: [
          { label: "Nível", value: String(reconciled.state.nivel) },
          { label: "Rank", value: resolveHunterRankTitle(reconciled.state.nivel).replace("Rank ", "") },
        ],
      }));
    } else if (reconciled.leveledUp) {
      setShareMoment(buildMoment(currentUser, reconciled.state, {
        kind: "conquista",
        title: `Nível ${reconciled.state.nivel} alcançado!`,
        subtitle: "Treino avaliado e aprovado pelo professor.",
        accent: "#FBBF24",
        stats: [
          { label: "Nível", value: String(reconciled.state.nivel) },
          { label: "Rank", value: resolveHunterRankTitle(reconciled.state.nivel).replace("Rank ", "") },
        ],
      }));
    }
  }, [persistLocallyAndToCloud, buildMoment, dropMoment]);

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
        const currentBan = await loadBan(currentUser.uid).catch(() => null);
        setBan(isBanActive(currentBan) && !isMasterEmail(currentUser.email) ? currentBan : null);
        const cached = await readCachedPlayerState(currentUser.uid);
        if (cached) { playerRef.current = cached; setPlayer(cached); setLoadingState(false); }
        const loaded = await loadAndSyncPlayerState(currentUser.uid);
        playerRef.current = loaded.state;
        setPlayer(loaded.state); setCloudStatus("saved");
        if (loaded.mensagemSistema) setSystemBanner(loaded.mensagemSistema);
        void syncRegionalRankingEntry(currentUser.uid, loaded.state, currentUser.displayName || currentUser.email || undefined);
        // Região vem da geolocalização (não é selecionável). Só detecta
        // direto se a pessoa já autorizou; senão, o Início explica antes
        // de pedir (card "Usar minha localização").
        void hasLocationPermission().then(setLocationGranted);
        void detectCurrentRegion({ requestPermission: false }).then(async (detected) => {
          if (!detected || detected.regiao === playerRef.current.regiao) return;
          const nextState = { ...playerRef.current, regiao: detected.regiao };
          await persistLocallyAndToCloud(nextState, currentUser, `Região detectada: ${detected.regiao}. Seu ranking agora é o daí.`);
          void ensurePublicProfile({
            uid: currentUser.uid,
            displayName: currentUser.displayName || currentUser.email || `Caçador #${currentUser.uid.slice(0, 6)}`,
            photoURL: currentUser.photoURL ?? null,
            regiao: detected.regiao,
            nivel: nextState.nivel,
            totalXp: getTotalXp(nextState),
            weeklyXp: nextState.weeklyXp ?? 0,
            weeklyXpWeekKey: nextState.weeklyXpWeekKey,
            streakDays: nextState.streakDays ?? 0,
          }).catch((profileError) => console.warn("[SoloRpgScreen] Perfil público não sincronizado:", profileError));
        }).catch((geoError) => console.warn("[SoloRpgScreen] Geolocalização indisponível:", geoError));
        void ensurePublicProfile({
          uid: currentUser.uid,
          displayName: currentUser.displayName || currentUser.email || `Caçador #${currentUser.uid.slice(0, 6)}`,
          photoURL: currentUser.photoURL ?? null,
          regiao: loaded.state.regiao,
          nivel: loaded.state.nivel,
          totalXp: getTotalXp(loaded.state),
          weeklyXp: loaded.state.weeklyXpWeekKey === weekKey() ? loaded.state.weeklyXp ?? 0 : 0,
          weeklyXpWeekKey: weekKey(),
          streakDays: loaded.state.streakDays ?? 0,
        }).catch((profileError) => console.warn("[SoloRpgScreen] Perfil público não sincronizado:", profileError));
        if (isMasterEmail(currentUser.email)) {
          void ensureSeedGuilds().catch((seedError) => console.warn("[SoloRpgScreen] Guildas iniciais não semeadas:", seedError));
        }
        void syncPrescriptions(currentUser, true);
      } catch (error) {
        setCloudStatus("offline"); setSystemBanner(`Erro ao carregar ficha do jogador. ${getFirebaseErrorMessage(error)}`);
      } finally { setLoadingState(false); setSavingState(false); }
    });
    return unsub;
  }, [syncPrescriptions]);

  useEffect(() => {
    if (!user) { setPremiumGrant(null); return; }
    return subscribePremiumGrant(user.uid, setPremiumGrant);
  }, [user]);

  useEffect(() => {
    if (!user) { setProfessionalProfile(null); setProfessionalMode(false); return; }
    return subscribeMyProfessionalProfile(user.uid, setProfessionalProfile);
  }, [user]);

  const refreshStaffGuilds = useCallback(async () => {
    if (!user) { setStaffGuilds([]); return; }
    const [guilds, mine] = await Promise.all([
      loadGuilds().catch(() => [] as GuildDoc[]),
      loadMyMemberships(user.uid).catch(() => []),
    ]);
    const master = isMasterEmail(user.email);
    setStaffGuilds(
      guilds.filter(
        (guild) =>
          guild.kind === "academia" &&
          (master ||
            guild.ownerUid === user.uid ||
            mine.some(
              (member) =>
                member.guildId === guild.guildId &&
                member.status === "active" &&
                (member.role === "owner" || member.role === "professor")
            ))
      )
    );
  }, [user]);

  useEffect(() => {
    void refreshStaffGuilds();
  }, [refreshStaffGuilds, activeTab, professionalMode]);

  useEffect(() => {
    void remindersEnabled().then(setRemindersOn);
    const timer = setInterval(() => {
      const state = playerRef.current as PlayerWithExtraMission;
      const extra = state.extraDailyMission;
      if (extra?.status === "active") {
        const remaining = extra.expiresAt - Date.now();
        const key = `extra-${extra.dateKey}`;
        if (remaining > 0 && remaining < 30 * 60_000 && !notifiedRef.current.has(key)) {
          notifiedRef.current.add(key);
          void notifyNow("⚡ Missão Extra expirando!", "Faltam menos de 30 minutos. Complete antes de perder XP.");
        }
      }
      const now = new Date();
      const dailyKey = `daily-${localDateKey(now)}`;
      if (
        now.getHours() >= 18 &&
        state.desafiosDiarios?.some((quest) => !quest.concluida) &&
        !notifiedRef.current.has(dailyKey)
      ) {
        notifiedRef.current.add(dailyKey);
        void notifyNow("⚔️ Missões do dia esperando", "Complete suas missões e mantenha a ofensiva viva, caçador!");
      }
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  const handleTabPress = (tabKey: ActiveTab) => {
    setActiveTab(tabKey);
    if (user && (tabKey === "inicio" || tabKey === "treinar" || tabKey === "inventario" || tabKey === "guilda")) {
      void syncPrescriptions(user, false);
    }
  };

  const handleUpdatePlayer = useCallback(async (
    nextState: PlayerRPGState,
    feedback: {
      droppedItem: RPGItem | null;
      leveledUp: boolean;
      aviso?: string;
      share?: { title: string; subtitle: string; stats: ShareStat[] };
    }
  ) => {
    let message = feedback.aviso || "Missão concluída e progresso atualizado.";
    if (feedback.leveledUp) message += " NÍVEL AUMENTADO!";
    if (feedback.droppedItem) {
      message += ` Item obtido: ${feedback.droppedItem.nome}.`;
      setRecentDrop({ item: feedback.droppedItem, sourceLabel: "Item ganho em missão concluída" });
      setShareMoment(dropMoment(user, nextState, feedback.droppedItem, "Drop de missão concluída"));
    } else if (feedback.leveledUp) {
      const rankAntes = resolveHunterRankTitle(playerRef.current.nivel);
      const rankDepois = resolveHunterRankTitle(nextState.nivel);
      setShareMoment(buildMoment(user, nextState, {
        kind: "conquista",
        title: rankDepois !== rankAntes ? `Subi para o ${rankDepois}!` : `Nível ${nextState.nivel} alcançado!`,
        subtitle: feedback.share?.subtitle || "Mais um passo na jornada do caçador.",
        accent: "#FBBF24",
        stats: [
          { label: "Nível", value: String(nextState.nivel) },
          { label: "Rank", value: resolveHunterRankTitle(nextState.nivel).replace("Rank ", "") },
          ...(feedback.share?.stats ?? []),
        ].slice(0, 4),
      }));
    } else if (feedback.share) {
      setShareMoment(buildMoment(user, nextState, {
        kind: "treino",
        title: feedback.share.title,
        subtitle: feedback.share.subtitle,
        stats: feedback.share.stats,
      }));
    }
    await persistLocallyAndToCloud(nextState, user, message);
  }, [persistLocallyAndToCloud, user, buildMoment, dropMoment]);
  const handleInventoryUpdate = useCallback(async (nextState: PlayerRPGState, feedback?: string) => {
    await persistLocallyAndToCloud(nextState, user, feedback);
  }, [persistLocallyAndToCloud, user]);
  const handleReward = useCallback(
    (xp: number, coins: number, label: string) => {
      void persistLocallyAndToCloud(
        grantXpCoins(playerRef.current, xp, coins),
        user,
        `🎁 ${label}: +${xp} XP${coins ? ` e +${coins} moedas` : ""}!`
      );
    },
    [persistLocallyAndToCloud, user]
  );
  const handleSpendCoins = useCallback(
    (amount: number, label: string): boolean => {
      if ((playerRef.current.moedas ?? 0) < amount) {
        setSystemBanner(`Moedas insuficientes para ${label}. Você tem ${playerRef.current.moedas ?? 0} moedas.`);
        return false;
      }
      void persistLocallyAndToCloud(
        { ...playerRef.current, moedas: playerRef.current.moedas - amount },
        user,
        `🪙 ${label}: -${amount} moedas.`
      );
      return true;
    },
    [persistLocallyAndToCloud, user]
  );
  const handleRunComplete = useCallback(async (draft: RunDraft) => {
    const result = completeRun(playerRef.current, draft);
    if (!result.duplicate) {
      const runNames = result.missionMessages.length ? result.missionMessages.join("; ") : "sem missão concluída";
      const paceMinutes = Math.floor(result.session.paceMinPerKm);
      const paceSeconds = Math.round((result.session.paceMinPerKm - paceMinutes) * 60);
      const durationMinutes = Math.floor(result.session.durationSeconds / 60);
      const durationSeconds = result.session.durationSeconds % 60;
      setShareMoment(buildMoment(user, result.state, {
        kind: "corrida",
        title: `${result.session.distanceKm.toFixed(2).replace(".", ",")} km`,
        subtitle: result.leveledUp
          ? `Corrida concluída e nível ${result.state.nivel} alcançado!`
          : "Corrida concluída. O caçador não para.",
        accent: "#34D399",
        stats: [
          { label: "Distância", value: `${result.session.distanceKm.toFixed(2).replace(".", ",")} km` },
          { label: "Ritmo", value: `${paceMinutes}:${String(paceSeconds).padStart(2, "0")}/km` },
          { label: "Tempo", value: `${durationMinutes}:${String(durationSeconds).padStart(2, "0")}` },
          { label: "XP ganho", value: `+${result.xpEarned}` },
        ],
      }));
      await persistLocallyAndToCloud(result.state, user, `Corrida salva: ${result.session.distanceKm.toFixed(2)} km • +${result.xpEarned} XP • ${runNames}${result.leveledUp ? " • NÍVEL AUMENTADO!" : ""}`);
    }
    return result;
  }, [persistLocallyAndToCloud, user, buildMoment]);
  const handleRegionDetected = async (novaRegiao: string) => { if (novaRegiao !== playerRef.current.regiao) await persistLocallyAndToCloud({ ...playerRef.current, regiao: novaRegiao }, user, `Região detectada: ${novaRegiao}.`); };
  const handleCollectPremiumPotion = () => {
    const currentWeek = weekKey();
    if (playerRef.current.premiumPotionWeekKey === currentWeek) {
      setSystemBanner("🧪 Você já coletou a poção desta semana. A próxima libera na segunda-feira.");
      return;
    }
    const until = Math.max(Date.now(), playerRef.current.xpPotionUntil ?? 0) + 24 * 3_600_000;
    void persistLocallyAndToCloud(
      { ...playerRef.current, premiumPotionWeekKey: currentWeek, xpPotionUntil: until },
      user,
      "🧪 Poção Premium coletada: XP em dobro por 24 horas!"
    );
  };
  const handleUseLocation = async () => {
    const detected = await detectCurrentRegion();
    setLocationGranted(await hasLocationPermission());
    if (detected) {
      await handleRegionDetected(detected.regiao);
      await persistLocallyAndToCloud(
        { ...playerRef.current, locationPromptDismissed: true },
        user,
        `📍 Região detectada: ${detected.regiao}. Seu ranking agora é o daí.`
      );
    } else {
      setSystemBanner("Não conseguimos usar sua localização. Você pode tentar depois na aba Pessoas → Ranking.");
    }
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
  if (ban) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centerBox}>
          <Text style={styles.alertTitle}>🚫 CONTA SUSPENSA</Text>
          <Text style={styles.rankSub}>
            {ban.bannedUntil
              ? `Você está banido até ${new Date(ban.bannedUntil).toLocaleString()}.`
              : "Você foi banido definitivamente do Solo Fitness."}
          </Text>
          {!!ban.reason && <Text style={styles.rankSub}>Motivo: {ban.reason}</Text>}
          <TouchableOpacity style={styles.logoutBtn} onPress={() => void handleLogout()}>
            <Text style={styles.logoutText}>Sair</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const tabs: Array<{ key: ActiveTab; label: string; icon: string }> = [
    { key: "inicio", label: "Início", icon: "🏠" }, { key: "treinar", label: "Treinar", icon: "⚔️" }, { key: "guilda", label: "Guilda", icon: "🏰" }, { key: "inventario", label: "Itens", icon: "🎒" }, { key: "pessoas", label: "Pessoas", icon: "👥" },
  ];
  const trainModes: Array<{ key: TrainMode; label: string; hint: string }> = [
    { key: "missoes", label: "Missões", hint: "Desafios do dia e treino sugerido" },
    { key: "livre", label: isPremium ? "Livre" : "Livre 🔒", hint: isPremium ? "Monte seu treino com o catálogo" : "⭐ Só para Premium" },
    { key: "corrida", label: "Corrida", hint: "Km, tempo e ritmo" },
  ];
  const openTrain = (mode: TrainMode) => { setTrainMode(mode); handleTabPress("treinar"); };
  const runState = player as PlayerWithRuns;
  const prescribedState = player as PlayerWithPrescriptions;
  const evaluatedWorkouts = Array.isArray(prescribedState.evaluatedWorkoutReviews) ? prescribedState.evaluatedWorkoutReviews : [];
  const runHistory = Array.isArray(runState.runHistory) ? runState.runHistory : [];
  const totalRunKm = Number.isFinite(runState.totalRunKm) ? Number(runState.totalRunKm) : runHistory.reduce((total, run) => total + (Number(run.distanceKm) || 0), 0);

  return <SafeAreaView style={styles.container}>
    <StatusBar barStyle="light-content" />
    <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
      <View style={styles.pageContent}>
        <View style={styles.topBar}>
          <View style={styles.playerInfo}>
            <Text style={styles.systemTag}>[ SISTEMA DE CAÇADOR ]{isPremium ? "  ⭐ PREMIUM" : ""}</Text><Text style={styles.playerName} numberOfLines={1}>{displayName}</Text>
            <Text style={styles.rankSub}>{rankTitle} • Nível {player.nivel} • {player.regiao}{(player.streakDays ?? 0) > 0 ? ` • 🔥 ${player.streakDays} ${player.streakDays === 1 ? "dia" : "dias"}` : ""}</Text>
            <Text style={[styles.saveStatus, cloudStatus === "offline" && styles.saveStatusOffline]}>{cloudStatus === "saving" ? "● Salvando na nuvem..." : cloudStatus === "offline" ? "● Apenas local — tente sincronizar" : "● Progresso salvo"}</Text>
          </View>
          <TouchableOpacity style={styles.logoutLink} onPress={handleLogout}><Text style={styles.logoutLinkText}>Sair</Text></TouchableOpacity>
        </View>
        {systemBanner && <TouchableOpacity style={styles.bannerBox} onPress={() => setSystemBanner(null)}><Text style={styles.bannerText}>[SISTEMA] {systemBanner} {savingState ? "(Salvando...)" : ""}</Text></TouchableOpacity>}
        {shareMoment && (
          <ShareMomentCard moment={shareMoment} onDismiss={() => { setShareMoment(null); setRecentDrop(null); }} />
        )}
        {recentDrop && !shareMoment && (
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
        {professionalMode && user ? (
          <ProfessionalWorkspace
            uid={user.uid}
            displayName={displayName}
            guilds={staffGuilds}
            onBack={() => setProfessionalMode(false)}
            onSyncPrescriptions={(items) => applyPrescribedReconciliation(user, items)}
            onViewInventory={() => { setProfessionalMode(false); setActiveTab("inventario"); }}
          />
        ) : (
        <>
        {activeTab === "inicio" && <View style={styles.sectionGap}>
          {user && player.onboardingDone !== true && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>BEM-VINDO AO SOLO FITNESS • {onboardingStep + 1}/3</Text>
              <Text style={styles.statLine}>
                {onboardingStep === 0
                  ? "⚔️ Treine e ganhe XP. XP faz você subir de nível."
                  : onboardingStep === 1
                    ? "🎯 Todo dia tem missões novas. Faça as missões e mantenha a ofensiva 🔥 (dias seguidos treinando)."
                    : "🏰 Na guilda (academia), um professor pode montar seu treino. Vamos começar?"}
              </Text>
              <View style={styles.quickRow}>
                {onboardingStep < 2 ? (
                  <TouchableOpacity style={styles.quickCard} onPress={() => setOnboardingStep(onboardingStep + 1)}>
                    <Text style={styles.quickTitle}>Continuar</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={styles.quickCard}
                    onPress={() => {
                      void persistLocallyAndToCloud({ ...playerRef.current, onboardingDone: true }, user);
                      openTrain("missoes");
                    }}
                  >
                    <Text style={styles.quickTitle}>Começar a treinar</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={styles.quickCard}
                  onPress={() => void persistLocallyAndToCloud({ ...playerRef.current, onboardingDone: true }, user)}
                >
                  <Text style={styles.quickTitle}>Pular</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
          <TouchableOpacity style={styles.bigTrainBtn} onPress={() => openTrain("missoes")}>
            <Text style={styles.bigTrainText}>▶ TREINAR HOJE</Text>
            <Text style={styles.bigTrainHint}>Missões do dia para ganhar XP</Text>
          </TouchableOpacity>
          {locationGranted === false && player.locationPromptDismissed !== true && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>📍 RANKING DA SUA CIDADE</Text>
              <Text style={styles.statLine}>
                Usamos sua localização só para te colocar no ranking da sua cidade. Nada mais.
              </Text>
              <View style={styles.quickRow}>
                <TouchableOpacity style={styles.quickCard} onPress={() => void handleUseLocation()}>
                  <Text style={styles.quickTitle}>Usar minha localização</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.quickCard}
                  onPress={() =>
                    void persistLocallyAndToCloud(
                      { ...playerRef.current, locationPromptDismissed: true },
                      user
                    )
                  }
                >
                  <Text style={styles.quickTitle}>Agora não</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
          {user && <DuelPanel uid={user.uid} moedas={player.moedas ?? 0} onReward={handleReward} onSpendCoins={handleSpendCoins} />}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>🔥 OFENSIVA (dias seguidos treinando) • {player.streakDays ?? 0} {(player.streakDays ?? 0) === 1 ? "DIA" : "DIAS"}</Text>
            <Text style={styles.statLine}>
              Recorde: {player.bestStreak ?? 0} dias • XP da semana: {player.weeklyXpWeekKey === weekKey() ? player.weeklyXp ?? 0 : 0}
            </Text>
            {!remindersOn && (
              <TouchableOpacity
                style={styles.quickCard}
                onPress={() =>
                  void enableReminders().then((ok) => {
                    setRemindersOn(ok);
                    setSystemBanner(ok ? "Lembretes ativados: missões às 18h e aviso da Missão Extra." : "Permissão de notificação não concedida.");
                  })
                }
              >
                <Text style={styles.quickTitle}>🔔 Ativar lembretes</Text>
                <Text style={styles.quickHint}>Missões do dia e Missão Extra expirando</Text>
              </TouchableOpacity>
            )}
          </View>
          <View style={styles.quickRow}>
            <TouchableOpacity style={styles.quickCard} onPress={() => openTrain("corrida")}><Text style={styles.quickTitle}>Corrida</Text><Text style={styles.quickHint}>Registrar km e ritmo</Text></TouchableOpacity>
            <TouchableOpacity style={styles.quickCard} onPress={() => handleTabPress("guilda")}><Text style={styles.quickTitle}>Guilda (academia)</Text><Text style={styles.quickHint}>Professor, séries e avaliações</Text></TouchableOpacity>
          </View>
          <PlayerAvatar
            player={player}
            isPremium={isPremium}
            onChangeAppearance={(aparencia) =>
              void persistLocallyAndToCloud({ ...playerRef.current, aparencia }, user, "Aparência atualizada!")
            }
          />
          <View style={styles.card}>
            <Text style={styles.cardTitle}>SEU PROGRESSO</Text>
            <Text style={styles.statLine}>Nível: {player.nivel} • XP: {player.xp} de {xpNeeded} para o próximo nível</Text>
            <Text style={styles.statLine}>Moedas: {player.moedas ?? 0} 🪙</Text>
            <Text style={styles.statLine}>Corrida: {totalRunKm.toFixed(2).replace(".", ",")} km no total</Text>
            <Text style={styles.statLine}>Itens que você tem: {player.inventario.length}</Text>
          </View>
          <PremiumPanel
            isPremium={isPremium}
            isMaster={isMaster}
            expiresAt={premiumGrant?.expiresAt ?? null}
            potionAvailable={player.premiumPotionWeekKey !== weekKey()}
            onCollectPotion={handleCollectPremiumPotion}
            dismissed={player.premiumCardDismissedWeekKey === weekKey()}
            onDismiss={() => void persistLocallyAndToCloud({ ...playerRef.current, premiumCardDismissedWeekKey: weekKey() }, user)}
            onReopen={() => void persistLocallyAndToCloud({ ...playerRef.current, premiumCardDismissedWeekKey: undefined }, user)}
          />
          {user && (
            <ProfessionalPanel
              uid={user.uid}
              displayName={displayName}
              isMaster={isMaster}
              profile={professionalProfile}
              canOpenWorkspace={canOpenProfessional}
              onOpenWorkspace={() => setProfessionalMode(true)}
            />
          )}
          <InstallAppButton />
          <View style={styles.card}>
            <TouchableOpacity onPress={() => setShowAttributes((value) => !value)}>
              <Text style={styles.cardTitle}>💪 Seus pontos de força {showAttributes ? "▲ fechar" : "▼ abrir"}</Text>
            </TouchableOpacity>
            {showAttributes && ([{ key: "forca", label: "Força" }, { key: "agilidade", label: "Agilidade" }, { key: "resistencia", label: "Resistência" }, { key: "vitalidade", label: "Vitalidade" }] as const).map((attr) => <Text key={attr.key} style={styles.statLine}>{attr.label}: {effectiveStats[attr.key]}</Text>)}
          </View>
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
                      {entry.outcome === "approved" ? ` • +${entry.xpAwarded} XP • +${entry.coinsAwarded} moedas` : ""}
                    </Text>
                    {entry.feedbackNote ? <Text style={styles.evalMeta}>Comentário do professor: {entry.feedbackNote}</Text> : null}
                    {entry.droppedItemName && dropRarity ? (
                      <Text style={[styles.evalDrop, { color: dropRarity.color }]}>★ Item ganho: {entry.droppedItemName}</Text>
                    ) : null}
                  </View>
                );
              })}
            </View>
          )}
        </View>}
        {activeTab === "treinar" && <View style={styles.sectionGap}>
          <View style={styles.segmentRow}>{trainModes.map((mode) => {
            const selected = trainMode === mode.key;
            return <TouchableOpacity key={mode.key} style={[styles.segmentBtn, selected && styles.segmentBtnActive]} onPress={() => setTrainMode(mode.key)}><Text style={[styles.segmentText, selected && styles.segmentTextActive]}>{mode.label}</Text><Text style={styles.segmentHint}>{mode.hint}</Text></TouchableOpacity>;
          })}</View>
          {trainMode === "missoes" && (
            <QuestsPanel
              player={player}
              isPremium={isPremium}
              onUpdatePlayer={handleUpdatePlayer}
              onShareCompleted={(share) =>
                setShareMoment(buildMoment(user, playerRef.current, { kind: "treino", ...share }))
              }
            />
          )}
          {trainMode === "livre" &&
            (isPremium ? (
              <FreeWorkoutPanel player={player} onUpdatePlayer={handleUpdatePlayer} />
            ) : (
              <View style={styles.sectionGap}>
                <Text style={styles.statLine}>
                  🔒 O Treino Livre é um benefício Premium: monte seu treino com o catálogo de exercícios.
                </Text>
                <PremiumPanel isPremium={false} />
              </View>
            ))}
          {trainMode === "corrida" && <RunningPanel history={runHistory} totalRunKm={totalRunKm} saving={savingState} onComplete={handleRunComplete} />}
        </View>}
        {activeTab === "guilda" && user && (
          <GuildPanel
            uid={user.uid}
            moedas={player.moedas ?? 0}
            onSpendCoins={handleSpendCoins}
            regiao={player.regiao}
            saving={savingState}
            onSyncPrescriptions={(items) => applyPrescribedReconciliation(user, items)}
            onViewInventory={() => setActiveTab("inventario")}
          />
        )}
        {activeTab === "inventario" && <InventoryMarketPanel player={player} isPremium={isPremium} onUpdatePlayer={handleInventoryUpdate} />}
        {activeTab === "pessoas" && user && (
          <View style={styles.sectionGap}>
            <View style={styles.segmentRow}>
              {(
                [
                  { key: "pessoas", label: "Pessoas", hint: "Amigos e mensagens" },
                  { key: "ranking", label: "Ranking", hint: "Caçadores da região" },
                ] as const
              ).map((mode) => {
                const selected = peopleMode === mode.key;
                return (
                  <TouchableOpacity key={mode.key} style={[styles.segmentBtn, selected && styles.segmentBtnActive]} onPress={() => setPeopleMode(mode.key)}>
                    <Text style={[styles.segmentText, selected && styles.segmentTextActive]}>{mode.label}</Text>
                    <Text style={styles.segmentHint}>{mode.hint}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {peopleMode === "pessoas" ? (
              <PeoplePanel uid={user.uid} displayName={displayName} regiao={player.regiao} nivel={player.nivel} moedas={player.moedas ?? 0} onReward={handleReward} onSpendCoins={handleSpendCoins} />
            ) : (
              <RegionalRankingPanel uid={user.uid} nomeUsuario={user.displayName || user.email || undefined} player={player} onRegionDetected={handleRegionDetected} />
            )}
          </View>
        )}
        </>
        )}
      </View>
    </ScrollView>
    {!professionalMode && (
      <View style={styles.bottomBar}>
        {tabs.map((tab) => {
          const selected = activeTab === tab.key;
          return (
            <TouchableOpacity key={tab.key} style={[styles.bottomTab, selected && styles.bottomTabActive]} onPress={() => handleTabPress(tab.key)}>
              <Text style={styles.bottomTabIcon}>{tab.icon}</Text>
              <Text style={[styles.bottomTabText, selected && styles.bottomTabTextActive]} numberOfLines={1}>{tab.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    )}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  container: { flex: 1, width: "100%", minHeight: 0, backgroundColor: "#050B14" }, scrollView: { flex: 1 }, scrollContent: { padding: 12, paddingBottom: 24 }, pageContent: { width: "100%", maxWidth: 820, alignSelf: "center", gap: 12 }, centerBox: { flex: 1, justifyContent: "center", alignItems: "center", padding: 20 }, alertTitle: { color: "#00E5FF", fontSize: 13, fontWeight: "900", textAlign: "center" }, topBar: { backgroundColor: "#0A192F", borderWidth: 1, borderColor: "#164E63", borderRadius: 10, padding: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }, playerInfo: { flex: 1, gap: 3 }, systemTag: { color: "#22D3EE", fontSize: 10, letterSpacing: 1, fontWeight: "900" }, playerName: { color: "#FFFFFF", fontSize: 18, fontWeight: "900" }, rankSub: { color: "#CBD5E1", fontSize: 13, lineHeight: 17 }, saveStatus: { color: "#34D399", fontSize: 12, fontWeight: "700" }, saveStatusOffline: { color: "#FBBF24" }, topActions: { flexDirection: "row", gap: 6 }, saveBtn: { backgroundColor: "#164E63", paddingHorizontal: 11, paddingVertical: 9, borderRadius: 7 }, saveText: { color: "#CFFAFE", fontSize: 11, fontWeight: "900" }, logoutBtn: { backgroundColor: "#35151B", paddingHorizontal: 11, paddingVertical: 9, borderRadius: 7 }, logoutText: { color: "#FECACA", fontSize: 11, fontWeight: "900" }, disabledBtn: { opacity: 0.5 }, bannerBox: { backgroundColor: "#10263A", borderColor: "#22D3EE", borderWidth: 1, borderRadius: 8, padding: 10 }, bannerText: { color: "#BAE6FD", fontSize: 12, lineHeight: 17 }, tabsRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 }, tabBtn: { flexGrow: 1, paddingHorizontal: 11, paddingVertical: 10, borderWidth: 1, borderColor: "#334155", borderRadius: 8, backgroundColor: "#0F172A", alignItems: "center" }, tabBtnActive: { backgroundColor: "#164E63", borderColor: "#22D3EE" }, tabText: { color: "#CBD5E1", fontSize: 13, fontWeight: "800" }, tabTextActive: { color: "#ECFEFF" }, sectionGap: { gap: 12 }, quickRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 }, quickCard: { flexGrow: 1, flexBasis: 150, backgroundColor: "#0B2A3A", borderColor: "#164E63", borderWidth: 1, borderRadius: 10, padding: 12, gap: 3 }, quickTitle: { color: "#ECFEFF", fontSize: 14, fontWeight: "900" }, quickHint: { color: "#A5F3FC", fontSize: 12, lineHeight: 16 }, segmentRow: { flexDirection: "row", gap: 6 }, segmentBtn: { flex: 1, paddingHorizontal: 8, paddingVertical: 9, borderWidth: 1, borderColor: "#334155", borderRadius: 8, backgroundColor: "#0F172A", alignItems: "center", gap: 2 }, segmentBtnActive: { backgroundColor: "#164E63", borderColor: "#22D3EE" }, segmentText: { color: "#CBD5E1", fontSize: 12, fontWeight: "900" }, segmentTextActive: { color: "#ECFEFF" }, segmentHint: { color: "#94A3B8", fontSize: 11, textAlign: "center", lineHeight: 14 }, card: { backgroundColor: "#0F172A", borderColor: "#334155", borderWidth: 1, borderRadius: 10, padding: 13, gap: 7 }, cardTitle: { color: "#67E8F9", fontSize: 13, fontWeight: "900", letterSpacing: 0.7 }, statLine: { color: "#E2E8F0", fontSize: 14, lineHeight: 19 }, evalItem: { gap: 2, paddingTop: 6, borderTopWidth: 1, borderTopColor: "#1E293B" }, evalMeta: { color: "#94A3B8", fontSize: 11 }, evalDrop: { fontSize: 12, fontWeight: "800" },
  logoutLink: { paddingHorizontal: 6, paddingVertical: 6 },
  logoutLinkText: { color: "#94A3B8", fontSize: 13, fontWeight: "700", textDecorationLine: "underline" },
  bigTrainBtn: { backgroundColor: "#2563EB", borderColor: "#60A5FA", borderWidth: 1, borderRadius: 12, paddingVertical: 18, paddingHorizontal: 14, alignItems: "center", gap: 3 },
  bigTrainText: { color: "#FFFFFF", fontSize: 22, fontWeight: "900", letterSpacing: 0.5 },
  bigTrainHint: { color: "#BFDBFE", fontSize: 13, fontWeight: "700" },
  bottomBar: { flexDirection: "row", backgroundColor: "#0A192F", borderTopWidth: 1, borderTopColor: "#164E63", paddingHorizontal: 4, paddingTop: 4, paddingBottom: 6, width: "100%", maxWidth: 820, alignSelf: "center" },
  bottomTab: { flex: 1, minWidth: 0, minHeight: 56, alignItems: "center", justifyContent: "center", gap: 1, borderRadius: 10, paddingHorizontal: 2 },
  bottomTabActive: { backgroundColor: "#164E63" },
  bottomTabIcon: { fontSize: 20 },
  bottomTabText: { color: "#94A3B8", fontSize: 12, fontWeight: "800" },
  bottomTabTextActive: { color: "#ECFEFF" },
});
