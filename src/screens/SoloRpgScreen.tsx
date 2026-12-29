import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Modal, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View, SafeAreaView, StatusBar, ScrollView } from "react-native";
import Svg, { Defs, Ellipse, LinearGradient as SvgLinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";
import { HunterSprite } from "../components/HunterSprite";
import { onAuthStateChanged, signOut, updateProfile, User } from "firebase/auth";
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
import { FeedPanel } from "../components/FeedPanel";
import { ActivityInput, recordActivity } from "../services/activities";
import { DuelPanel } from "../components/DuelPanel";
import { InstallAppButton } from "../components/InstallAppButton";
import { PremiumPanel } from "../components/PremiumPanel";
import { isPremiumActive, PremiumGrant, subscribePremiumGrant } from "../services/premium";
import { avatarFieldsFromPlayer, ensurePublicProfile, ensureSeedGuilds, GuildDoc, isBanActive, isMasterEmail, loadBan, loadGuilds, loadMyMemberships, syncPrivateEmail, updatePublicProfile, UserBan } from "../services/community";
import { friendlyDisplayName, hasChosenUsername, isEmailLike } from "../services/displayName";
import { ProfessionalPanel, ProfessionalWorkspace } from "../components/ProfessionalPanel";
import { ProfessionalProfile, subscribeMyProfessionalProfile } from "../services/professional";
import { DropRewardBanner } from "../components/DropRewardBanner";
import { completeRun, PlayerWithRuns, RunDraft } from "../services/running";
import { formatItemBonus, getRarityMeta } from "../services/itemDrops";
import { ShareMoment, ShareStat } from "../services/shareMoment";
import { ShareMomentCard } from "../components/ShareMomentCard";
import { enableReminders, notifyNow, remindersEnabled } from "../services/reminders";
import { PlayerWithExtraMission } from "../services/extraDailyMission";
import { RetentionCards } from "../components/RetentionCards";
import { PrivacyModal } from "../components/PrivacyModal";
import { isPremiumTrialActive, logLocalEvent, seasonInfo, weeklyEvent } from "../services/events";
import { SHOP_ITEMS } from "../services/shop";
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
/** Tempo restante curto da Missão Extra: "2h14" ou "45 min". */
function formatRemaining(ms: number): string {
  const totalMin = Math.max(1, Math.ceil(ms / 60_000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h}h${String(m).padStart(2, "0")}` : `${m} min`;
}
function weekKey(date = new Date()): string {
  const monday = new Date(date);
  const day = (monday.getDay() + 6) % 7;
  monday.setDate(monday.getDate() - day);
  return localDateKey(monday);
}
/**
 * Campos de retenção do estado (trial Premium, horário típico, selo da
 * temporada, aviso de ofensiva). Tipados aqui para a tela não depender
 * da ordem em que os serviços declaram os campos no PlayerRPGState.
 */
interface RetentionFields {
  premiumTrialUntil?: number | null;
  premiumTrialUsed?: boolean;
  typicalWorkoutHour?: number | null;
  lastWorkoutHourSample?: number | null;
  seasonSeal?: string | null;
  seasonRewardClaimedMonth?: string | null;
  streakBrokenNoticeDate?: string | null;
}
type PlayerWithRetention = PlayerRPGState & RetentionFields;

/** Registro local de evento (login/conclusão/trial); nunca quebra o fluxo. */
function safeLogEvent(nome: string) {
  try {
    const result = logLocalEvent(nome) as unknown;
    if (result && typeof (result as { catch?: unknown }).catch === "function") {
      (result as Promise<unknown>).catch(() => undefined);
    }
  } catch {
    // telemetria local é opcional
  }
}

/** Dias inteiros entre duas chaves "AAAA-MM-DD" (b - a). */
function daysBetweenKeys(a: string, b: string): number {
  const toUtc = (key: string) => {
    const [year, month, day] = key.split("-").map(Number);
    return Date.UTC(year, (month || 1) - 1, day || 1);
  };
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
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
type PeopleMode = "feed" | "pessoas" | "ranking";
type TrainMode = "missoes" | "livre" | "corrida";

interface TabTheme { accent: string; deep: string; glow: string; activeBg: string; border: string }
const TAB_THEMES: Record<ActiveTab, TabTheme> = {
  inicio:     { accent: "#38BDF8", deep: "#071A33", glow: "#0EA5E9", activeBg: "rgba(14,165,233,0.30)", border: "rgba(56,189,248,0.45)" },
  treinar:    { accent: "#FB923C", deep: "#2A1005", glow: "#F97316", activeBg: "rgba(249,115,22,0.30)", border: "rgba(251,146,60,0.45)" },
  guilda:     { accent: "#C084FC", deep: "#1E0A33", glow: "#A855F7", activeBg: "rgba(168,85,247,0.30)", border: "rgba(192,132,252,0.45)" },
  inventario: { accent: "#FBBF24", deep: "#241A02", glow: "#F59E0B", activeBg: "rgba(245,158,11,0.30)", border: "rgba(251,191,36,0.45)" },
  pessoas:    { accent: "#34D399", deep: "#04241A", glow: "#10B981", activeBg: "rgba(16,185,129,0.30)", border: "rgba(52,211,153,0.45)" },
};

/** Fundo em gradiente escuro com brilho no topo, na cor da aba (SVG já instalado, sem pacote novo). */
function TabBackground({ theme }: { theme: TabTheme }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <SvgLinearGradient id="tabBg" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={theme.deep} />
            <Stop offset="0.55" stopColor="#050B14" />
            <Stop offset="1" stopColor="#04070F" />
          </SvgLinearGradient>
          <RadialGradient id="tabGlow" cx="0.5" cy="0" r="0.75">
            <Stop offset="0" stopColor={theme.glow} stopOpacity="0.42" />
            <Stop offset="1" stopColor={theme.glow} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill="url(#tabBg)" />
        <Ellipse cx="50" cy="-12" rx="78" ry="46" fill="url(#tabGlow)" />
      </Svg>
    </View>
  );
}

export function SoloRpgScreen() {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [player, setPlayer] = useState<PlayerRPGState>(() => createInitialPlayerState());
  const [loadingState, setLoadingState] = useState(true);
  const [savingState, setSavingState] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<"saved" | "saving" | "offline">("saved");
  const [activeTab, setActiveTab] = useState<ActiveTab>("inicio");
  const [trainMode, setTrainMode] = useState<TrainMode>("missoes");
  const [peopleMode, setPeopleMode] = useState<PeopleMode>("feed");
  const [showAttributes, setShowAttributes] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  const xpAnim = useRef(new Animated.Value(0)).current;
  const xpShine = useRef(new Animated.Value(0)).current;
  const [systemBanner, setSystemBanner] = useState<string | null>(null);
  const [recentDrop, setRecentDrop] = useState<{ item: RPGItem; sourceLabel: string } | null>(null);
  const [shareMoment, setShareMoment] = useState<ShareMoment | null>(null);
  const [remindersOn, setRemindersOn] = useState(false);
  const [ban, setBan] = useState<UserBan | null>(null);
  const [premiumGrant, setPremiumGrant] = useState<PremiumGrant | null>(null);
  const [locationGranted, setLocationGranted] = useState<boolean | null>(null);
  const [professionalProfile, setProfessionalProfile] = useState<ProfessionalProfile | null>(null);
  const [professionalMode, setProfessionalMode] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [staffGuilds, setStaffGuilds] = useState<GuildDoc[]>([]);
  const [publicName, setPublicName] = useState<string | null>(null);
  const [usernameDraft, setUsernameDraft] = useState("");
  const notifiedRef = useRef<Set<string>>(new Set());
  const playerRef = useRef(player);
  const syncingPrescriptionsRef = useRef(false);
  const lastPrescriptionSyncAtRef = useRef(0);
  useEffect(() => { playerRef.current = player; }, [player]);

  const persistLocallyAndToCloud = useCallback(async (
    nextState: PlayerRPGState,
    currentUser: User | null,
    feedback?: string,
    opts?: { trained?: boolean; eventCategory?: string }
  ) => {
    // Ofensiva + XP semanal: qualquer ganho de XP conta como dia treinado.
    let finalState = nextState;
    let finalFeedback = feedback;
    const gainedXp = getTotalXp(nextState) - getTotalXp(playerRef.current);
    // Missão concluída conta para a ofensiva mesmo se o teto diário zerou o XP.
    const completedBefore = new Set(
      playerRef.current.desafiosDiarios.filter((q) => q.concluida).map((q) => q.id)
    );
    const newlyCompleted = nextState.desafiosDiarios.filter(
      (q) => q.concluida && !completedBefore.has(q.id)
    );
    const extraCompletedNow =
      (nextState as PlayerWithExtraMission).extraDailyMission?.status === "completed" &&
      (playerRef.current as PlayerWithExtraMission).extraDailyMission?.status !== "completed";
    const trainedSignal = newlyCompleted.length > 0 || extraCompletedNow;
    if (trainedSignal || opts?.trained) safeLogEvent("treino_concluido");
    if (gainedXp > 0 || trainedSignal || opts?.trained) {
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
        bonusNote += ` Bônus de ofensiva: +${bonus} XP!`;
      }
      // Bônus do evento da semana: +bonusPct% sobre o XP ganho quando a
      // categoria bate (missão recém-concluída, Missão Extra de cardio/
      // volume ou corrida, que informa a categoria em opts.eventCategory).
      const evento = weeklyEvent(new Date());
      // Categorias do evento: corrida/forca/pernas/guilda. Missão de
      // cardio conta como corrida; treino de guilda aprovado pelo
      // professor informa opts.eventCategory="guilda".
      const categoriasTreinadas = new Set<string>(
        newlyCompleted.map((q) => (q.categoria === "cardio" ? "corrida" : q.categoria))
      );
      if (extraCompletedNow) {
        const kind = (nextState as PlayerWithExtraMission).extraDailyMission?.kind;
        if (kind === "cardio") categoriasTreinadas.add("corrida");
        if (kind === "volume") categoriasTreinadas.add("forca");
      }
      if (opts?.eventCategory) categoriasTreinadas.add(opts.eventCategory);
      if (gainedXp > 0 && categoriasTreinadas.has(String(evento.categoria))) {
        const bonusPct = evento.bonusPct || 20;
        const eventBonus = Math.round((gainedXp * bonusPct) / 100);
        if (eventBonus > 0) {
          weeklyXp += eventBonus;
          xp += eventBonus;
          while (xp >= getXpForNextLevel(nivel)) { xp -= getXpForNextLevel(nivel); nivel += 1; }
          bonusNote += ` 🎉 Evento da semana (${evento.titulo}): +${eventBonus} XP bônus!`;
        }
      }
      // Horário típico de treino (média simples com o anterior), para o
      // lembrete inteligente ao abrir o app.
      const retentionNext = nextState as PlayerWithRetention;
      const horaAgora = new Date().getHours();
      const typicalWorkoutHour =
        trainedSignal || opts?.trained
          ? retentionNext.typicalWorkoutHour == null
            ? horaAgora
            : Math.round((retentionNext.typicalWorkoutHour + horaAgora) / 2)
          : retentionNext.typicalWorkoutHour;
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
        typicalWorkoutHour,
        lastWorkoutHourSample:
          trainedSignal || opts?.trained ? horaAgora : retentionNext.lastWorkoutHourSample,
      } as PlayerWithRetention;
      if (last !== today) {
        finalFeedback = `${feedback ? `${feedback} ` : ""}🔥 Ofensiva: ${streak} ${streak === 1 ? "dia" : "dias"} seguidos!${bonusNote}`;
      } else if (bonusNote) {
        finalFeedback = `${feedback ? `${feedback} ` : ""}${bonusNote.trim()}`;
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
      await syncRegionalRankingEntry(currentUser.uid, finalState, friendlyDisplayName(finalState.username || currentUser.displayName, currentUser.email, currentUser.uid));
      void ensurePublicProfile({
        uid: currentUser.uid,
        displayName: friendlyDisplayName(finalState.username || currentUser.displayName, currentUser.email, currentUser.uid),
        photoURL: currentUser.photoURL ?? null,
        regiao: finalState.regiao,
        nivel: finalState.nivel,
        totalXp: getTotalXp(finalState),
        weeklyXp: finalState.weeklyXpWeekKey === weekKey() ? finalState.weeklyXp ?? 0 : 0,
        weeklyXpWeekKey: weekKey(),
        streakDays: finalState.streakDays ?? 0,
        ...avatarFieldsFromPlayer(finalState),
      }).catch(() => undefined);
    } catch (error) {
      console.error("[SoloRpgScreen] Falha no salvamento:", error);
      setCloudStatus("offline"); setSystemBanner(`Progresso guardado localmente. ${getFirebaseErrorMessage(error)}`);
      throw error;
    } finally { setSavingState(false); }
  }, []);

  const isMaster = isMasterEmail(user?.email);
  const retentionPlayer = player as PlayerWithRetention;
  const trialActive = isPremiumTrialActive(player);
  const isPremium = isMaster || isPremiumActive(premiumGrant) || trialActive;
  const trialAvailable = !isPremium && retentionPlayer.premiumTrialUsed !== true;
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
    playerName: friendlyDisplayName(playerRef.current.username || currentUser?.displayName, currentUser?.email, currentUser?.uid),
    rankTitle: resolveHunterRankTitle(state.nivel),
    nivel: state.nivel,
    regiao: state.regiao,
    premium: isPremium,
    inviteCode: currentUser?.uid.slice(0, 8).toUpperCase(),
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
    await persistLocallyAndToCloud(reconciled.state, currentUser, banner, {
      trained: reconciled.notices.some((notice) => notice.includes("aprovado")),
      eventCategory: "guilda",
    });
    if (reconciled.notices.some((notice) => notice.includes("aprovado"))) {
      recordActivity(currentUser.uid, friendlyDisplayName(playerRef.current.username || currentUser.displayName, currentUser.email, currentUser.uid), {
        tipo: "treino",
        titulo: "Treino aprovado pelo professor",
        detalhe: reconciled.notices.find((notice) => notice.includes("aprovado")) || "",
        verificado: true,
      });
    }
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
        void syncPrivateEmail(currentUser.uid, currentUser.email).catch(() => undefined);
        const currentBan = await loadBan(currentUser.uid).catch(() => null);
        setBan(isBanActive(currentBan) && !isMasterEmail(currentUser.email) ? currentBan : null);
        const cached = await readCachedPlayerState(currentUser.uid);
        if (cached) { playerRef.current = cached; setPlayer(cached); setLoadingState(false); }
        const loaded = await loadAndSyncPlayerState(currentUser.uid);
        safeLogEvent("login");
        playerRef.current = loaded.state;
        setPlayer(loaded.state); setCloudStatus("saved");
        if (loaded.mensagemSistema) setSystemBanner(loaded.mensagemSistema);
        void syncRegionalRankingEntry(currentUser.uid, loaded.state, friendlyDisplayName(loaded.state.username || currentUser.displayName, currentUser.email, currentUser.uid));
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
            displayName: friendlyDisplayName(playerRef.current.username || currentUser.displayName, currentUser.email, currentUser.uid),
            photoURL: currentUser.photoURL ?? null,
            regiao: detected.regiao,
            nivel: nextState.nivel,
            totalXp: getTotalXp(nextState),
            weeklyXp: nextState.weeklyXp ?? 0,
            weeklyXpWeekKey: nextState.weeklyXpWeekKey,
            streakDays: nextState.streakDays ?? 0,
            ...avatarFieldsFromPlayer(nextState),
          }).catch((profileError) => console.warn("[SoloRpgScreen] Perfil público não sincronizado:", profileError));
        }).catch((geoError) => console.warn("[SoloRpgScreen] Geolocalização indisponível:", geoError));
        void ensurePublicProfile({
          uid: currentUser.uid,
          displayName: friendlyDisplayName(loaded.state.username || currentUser.displayName, currentUser.email, currentUser.uid),
          photoURL: currentUser.photoURL ?? null,
          regiao: loaded.state.regiao,
          nivel: loaded.state.nivel,
          totalXp: getTotalXp(loaded.state),
          weeklyXp: loaded.state.weeklyXpWeekKey === weekKey() ? loaded.state.weeklyXp ?? 0 : 0,
          weeklyXpWeekKey: weekKey(),
          streakDays: loaded.state.streakDays ?? 0,
          ...avatarFieldsFromPlayer(loaded.state),
        }).then((profile) => setPublicName(profile.displayName)).catch((profileError) => console.warn("[SoloRpgScreen] Perfil público não sincronizado:", profileError));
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

  // Lembrete inteligente: treinou ontem, ainda não hoje e já passou do
  // horário típico de treino -> avisa uma vez ao abrir (notificação + banner).
  useEffect(() => {
    if (loadingState || !user) return;
    const state = playerRef.current as PlayerWithRetention;
    const typical = state.typicalWorkoutHour;
    if (typical == null) return;
    const today = localDateKey();
    const yesterday = localDateKey(new Date(Date.now() - 86_400_000));
    const key = `smart-reminder-${today}`;
    if (
      state.streakLastDate === yesterday &&
      new Date().getHours() >= typical &&
      !notifiedRef.current.has(key)
    ) {
      notifiedRef.current.add(key);
      void notifyNow(
        "⚔️ Hora do seu treino, caçador!",
        "Você costuma treinar por volta desse horário. Complete uma missão e mantenha a ofensiva 🔥"
      );
      setSystemBanner("⚔️ Hora do seu treino! Você treinou ontem e ainda não treinou hoje — mantenha a ofensiva 🔥");
    }
  }, [loadingState, user, player.streakLastDate, retentionPlayer.typicalWorkoutHour]);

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
      activity?: ActivityInput;
    }
  ) => {
    let message = feedback.aviso || "Missão concluída e progresso atualizado.";
    if (feedback.leveledUp) message += " NÍVEL AUMENTADO!";
    if (feedback.droppedItem) {
      message += ` Item obtido: ${feedback.droppedItem.nome}.`;
      setRecentDrop({ item: feedback.droppedItem, sourceLabel: "Item ganho em missão concluída" });
      const drop = dropMoment(user, nextState, feedback.droppedItem, "Drop de missão concluída");
      setShareMoment(
        feedback.share
          ? {
              ...drop,
              subtitle: `${feedback.share.title} • ${drop.subtitle}`,
              stats: [...feedback.share.stats, ...drop.stats].slice(0, 4),
            }
          : drop
      );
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
    await persistLocallyAndToCloud(nextState, user, message, {
      trained: Boolean(feedback.share || feedback.activity),
    });
    if (user && feedback.activity) {
      recordActivity(user.uid, friendlyDisplayName(playerRef.current.username || user.displayName, user.email, user.uid), feedback.activity);
    }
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
      await persistLocallyAndToCloud(result.state, user, `Corrida salva: ${result.session.distanceKm.toFixed(2)} km • +${result.xpEarned} XP • ${runNames}${result.leveledUp ? " • NÍVEL AUMENTADO!" : ""}`, { trained: true, eventCategory: "corrida" });
      if (user) {
        recordActivity(user.uid, friendlyDisplayName(playerRef.current.username || user.displayName, user.email, user.uid), {
          tipo: "corrida",
          titulo: `Corrida de ${result.session.distanceKm.toFixed(2).replace(".", ",")} km`,
          detalhe: `Ritmo ${paceMinutes}:${String(paceSeconds).padStart(2, "0")}/km • Tempo ${durationMinutes}:${String(durationSeconds).padStart(2, "0")}`,
          xp: result.xpEarned,
        });
      }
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
  /** Teste Premium grátis: 7 dias, uma única vez por conta, sem cartão. */
  const handleStartTrial = () => {
    const current = playerRef.current as PlayerWithRetention;
    if (current.premiumTrialUsed === true || isPremiumTrialActive(current, Date.now())) {
      setSystemBanner("⭐ Você já usou o teste grátis do Premium.");
      return;
    }
    safeLogEvent("premium_trial_iniciado");
    void persistLocallyAndToCloud(
      {
        ...current,
        premiumTrialUsed: true,
        premiumTrialUntil: Date.now() + 7 * 86_400_000,
      } as PlayerWithRetention,
      user,
      "⭐ Teste Premium ativado por 7 dias! Treino Livre e todos os benefícios liberados, sem cartão."
    );
  };

  const freezePrice =
    SHOP_ITEMS.find((item) => item.id === "congelar-ofensiva")?.preco ?? 500;

  /** Salva a ofensiva quebrada: volta o último dia para ontem e treinar hoje continua a sequência. */
  const restoreStreak = (payWithCoins: boolean) => {
    const current = playerRef.current as PlayerWithRetention;
    const yesterday = localDateKey(new Date(Date.now() - 86_400_000));
    void persistLocallyAndToCloud(
      {
        ...current,
        streakLastDate: yesterday,
        streakBrokenNoticeDate: localDateKey(),
        streakFreezes: payWithCoins
          ? current.streakFreezes
          : Math.max(0, (current.streakFreezes ?? 0) - 1),
        moedas: payWithCoins ? (current.moedas ?? 0) - freezePrice : current.moedas,
      } as PlayerWithRetention,
      user,
      `🧊 Ofensiva de ${current.streakDays ?? 0} dias salva! Treine hoje para continuar a sequência.`
    );
  };
  const dismissStreakBroken = () => {
    void persistLocallyAndToCloud(
      { ...(playerRef.current as PlayerWithRetention), streakBrokenNoticeDate: localDateKey() } as PlayerWithRetention,
      user
    );
  };

  /**
   * Selo da temporada (versão cliente, simplificada): se a semana com XP
   * registrada ficou no mês anterior e o selo daquele mês ainda não foi
   * coletado, libera o botão. Limitação: sem servidor, não confere o
   * top 3 real da região — vale o XP semanal registrado no aparelho/conta.
   */
  const claimSeasonSeal = (sourceMonth: string, currentMonth: string) => {
    void persistLocallyAndToCloud(
      {
        ...(playerRef.current as PlayerWithRetention),
        seasonSeal: sourceMonth,
        seasonRewardClaimedMonth: currentMonth,
      } as PlayerWithRetention,
      user,
      "🎖️ Selo da temporada coletado! Parabéns pelo mês de treinos, caçador."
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

  const saveUsername = async (raw: string) => {
    if (!user) return;
    const chosen = raw.trim().slice(0, 40);
    if (chosen.length < 2 || isEmailLike(chosen)) {
      setSystemBanner("Escolha um nome de usuário para continuar.");
      return;
    }
    const name = chosen;
    setPublicName(name);
    setUsernameDraft("");
    await updatePublicProfile(user.uid, { displayName: name }).catch(() => undefined);
    await updateProfile(user, { displayName: name }).catch(() => undefined);
    await persistLocallyAndToCloud(
      { ...playerRef.current, username: name, usernamePromptDone: true, usernameChosen: true },
      user,
      `Nome salvo: ${name}`
    );
  };
  const handleLogout = async () => {
    if (savingState) { setSystemBanner("Aguarde o salvamento terminar antes de sair."); return; }
    try { await signOut(auth); } catch (error: unknown) { setSystemBanner(error instanceof Error ? error.message : "Erro ao sair da conta."); }
  };

  const xpNeeded = getXpForNextLevel(player.nivel);
  useEffect(() => {
    const shineLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(xpShine, { toValue: 1, duration: 1150, useNativeDriver: false }),
        Animated.timing(xpShine, { toValue: 0, duration: 0, useNativeDriver: false }),
      ])
    );
    shineLoop.start();
    return () => shineLoop.stop();
  }, [xpShine]);
  useEffect(() => {
    Animated.timing(xpAnim, {
      toValue: xpNeeded > 0 ? Math.min(1, player.xp / xpNeeded) : 0,
      duration: 700,
      useNativeDriver: false,
    }).start();
  }, [xpAnim, player.xp, xpNeeded]);
  const theme = TAB_THEMES[professionalMode ? "inicio" : activeTab];
  const effectiveStats = getTotalEffectiveStats(player);
  const rankTitle = resolveHunterRankTitle(player.nivel);
  const displayName = friendlyDisplayName(player.username || publicName || user?.displayName, user?.email, user?.uid);
  const showUsernamePrompt = !!user && !loadingState && !hasChosenUsername({
    username: player.username,
    publicName,
    authName: user.displayName,
    email: user.email,
    usernameChosen: player.usernameChosen,
    isGoogle: user.providerData.some((provider) => provider.providerId === "google.com"),
  });
  if (loadingState) return <SafeAreaView style={styles.container}><View style={styles.centerBox}><Text style={styles.alertTitle}>[ CARREGANDO STATUS DO JOGADOR... ]</Text></View></SafeAreaView>;
  if (ban) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centerBox}>
          <Text style={styles.alertTitle}>⏸️ CONTA EM PAUSA</Text>
          <Text style={styles.rankSub}>
            {ban.bannedUntil
              ? `Sua conta volta em ${new Date(ban.bannedUntil).toLocaleString()}.`
              : "Sua conta está suspensa no Solo Fitness."}
          </Text>
          {!!ban.reason && <Text style={styles.rankSub}>Motivo: {ban.reason}</Text>}
          <TouchableOpacity style={styles.logoutBtn} onPress={() => void handleLogout()}>
            <Text style={styles.logoutText}>Sair</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  if (showUsernamePrompt) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centerBox}>
          <Text style={styles.welcomeTitle}>👋 Como quer ser chamado?</Text>
          <Text style={styles.statLine}>
            Escolha seu nome de usuário. Ele aparece no ranking, na guilda e no feed — seu e-mail não aparece para os outros caçadores.
          </Text>
          <TextInput
            style={styles.usernameInput}
            placeholder="Seu nome de usuário"
            placeholderTextColor="#94A3B8"
            value={usernameDraft}
            onChangeText={setUsernameDraft}
            maxLength={40}
            autoCapitalize="words"
            autoFocus
          />
          <Pressable
            style={({ pressed }) => [styles.quickCard, pressed && styles.pressedBtn]}
            accessibilityRole="button"
            onPress={() => void saveUsername(usernameDraft)}
          >
            <Text style={styles.quickTitle}>✓ Salvar nome e continuar</Text>
          </Pressable>
          <TouchableOpacity style={styles.logoutBtn} onPress={() => void handleLogout()}>
            <Text style={styles.logoutText}>Sair</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const eventoSemana = weeklyEvent(new Date());
  const temporada = seasonInfo(new Date());
  const todayKey = localDateKey();
  const streakGapDays = player.streakLastDate
    ? daysBetweenKeys(player.streakLastDate, todayKey)
    : 0;
  const streakBroken =
    streakGapDays >= 2 &&
    (player.streakDays ?? 0) > 1 &&
    retentionPlayer.streakBrokenNoticeDate !== todayKey
      ? {
          streakDays: player.streakDays ?? 0,
          freezes: player.streakFreezes ?? 0,
          freezePrice,
          moedas: player.moedas ?? 0,
          onUseFreeze: () => restoreStreak(false),
          onBuyFreeze: () => restoreStreak(true),
          onDismiss: dismissStreakBroken,
        }
      : null;
  const weeklyXpMonth = player.weeklyXpWeekKey?.slice(0, 7) ?? null;
  const canClaimSeal = Boolean(
    weeklyXpMonth &&
      weeklyXpMonth < temporada.monthKey &&
      (player.weeklyXp ?? 0) > 0 &&
      retentionPlayer.seasonRewardClaimedMonth !== temporada.monthKey &&
      retentionPlayer.seasonSeal !== weeklyXpMonth
  );
  const seasonSealLabel = retentionPlayer.seasonSeal
    ? /^\d{4}-\d{2}$/.test(retentionPlayer.seasonSeal)
      ? `Temporada ${retentionPlayer.seasonSeal.slice(5, 7)}/${retentionPlayer.seasonSeal.slice(0, 4)}`
      : retentionPlayer.seasonSeal
    : null;

  const tabs: Array<{ key: ActiveTab; label: string; icon: string }> = [
    { key: "inicio", label: "Início", icon: "🏠" }, { key: "treinar", label: "Treinar", icon: "⚔️" }, { key: "guilda", label: "Guilda", icon: "🏰" }, { key: "inventario", label: "Itens", icon: "🎒" }, { key: "pessoas", label: "Pessoas", icon: "👥" },
  ];
  const trainModes: Array<{ key: TrainMode; label: string }> = [
    { key: "missoes", label: "⚔️ Missões" },
    { key: "livre", label: isPremium ? "🏋️ Livre" : "🔒 Livre ⭐" },
    { key: "corrida", label: "🏃 Corrida" },
  ];
  const openTrain = (mode: TrainMode) => { setTrainMode(mode); handleTabPress("treinar"); };
  const runState = player as PlayerWithRuns;
  const prescribedState = player as PlayerWithPrescriptions;
  const evaluatedWorkouts = Array.isArray(prescribedState.evaluatedWorkoutReviews) ? prescribedState.evaluatedWorkoutReviews : [];
  const runHistory = Array.isArray(runState.runHistory) ? runState.runHistory : [];
  const extraMission = (player as PlayerWithExtraMission).extraDailyMission;
  const extraActive =
    extraMission?.status === "active" && extraMission.expiresAt > nowMs ? extraMission : null;
  const totalRunKm = Number.isFinite(runState.totalRunKm) ? Number(runState.totalRunKm) : runHistory.reduce((total, run) => total + (Number(run.distanceKm) || 0), 0);

  return <SafeAreaView style={styles.container}>
    <TabBackground theme={theme} />
    <StatusBar barStyle="light-content" />
    <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
      <View style={styles.pageContent}>
        <View style={styles.topBar}>
          <Pressable
            style={styles.playerInfo}
            accessibilityRole="button"
            accessibilityLabel="Ver meus pontos e progresso"
            onPress={() => { handleTabPress("inicio"); setShowAttributes(true); }}
          >
            <Text style={styles.playerName} numberOfLines={1}>{displayName}</Text>
            <Text style={styles.rankSub}>Nível {player.nivel} · {rankTitle}{isPremium ? " · ⭐" : ""}</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.coinsPill, pressed && styles.pressedBtn]}
            accessibilityRole="button"
            accessibilityLabel={`Moedas: ${player.moedas ?? 0}. Abrir itens e loja`}
            onPress={() => handleTabPress("inventario")}
          >
            <Text style={styles.coinsText}>🪙 {(player.moedas ?? 0).toLocaleString("pt-BR")}</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.iconBtn, pressed && styles.pressedBtn]}
            accessibilityRole="button"
            accessibilityLabel="Lembretes e localização"
            onPress={() => setShowMenu(true)}
          >
            <Text style={styles.iconBtnText}>🔔</Text>
            {!remindersOn && <View style={styles.bellDot} />}
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.iconBtn, pressed && styles.pressedBtn]}
            accessibilityRole="button"
            accessibilityLabel="Abrir menu"
            onPress={() => setShowMenu(true)}
          >
            <Text style={styles.iconBtnText}>•••</Text>
          </Pressable>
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
            <View style={styles.welcomeCard}>
              <Text style={styles.welcomeTitle}>👋 Bem-vindo!</Text>
              <Text style={styles.statLine}>Toque em TREINAR HOJE e faça sua primeira missão.</Text>
              <View style={styles.quickRow}>
                <Pressable
                  style={({ pressed }) => [styles.quickCard, pressed && styles.pressedBtn]}
                  accessibilityRole="button"
                  onPress={() => {
                    void persistLocallyAndToCloud({ ...playerRef.current, onboardingDone: true }, user);
                    openTrain("missoes");
                  }}
                >
                  <Text style={styles.quickTitle}>▶ Começar</Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [styles.quickCard, pressed && styles.pressedBtn]}
                  accessibilityRole="button"
                  onPress={() => void persistLocallyAndToCloud({ ...playerRef.current, onboardingDone: true }, user)}
                >
                  <Text style={styles.quickTitle}>Pular</Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* Caçador grande: tocar abre/fecha personalizar (sexo/aura/equipados). */}
          <Pressable
            style={({ pressed }) => [styles.heroWrap, pressed && styles.pressedBtn]}
            accessibilityRole="button"
            accessibilityLabel={showCustomize ? "Fechar personalizar avatar" : "Personalizar avatar"}
            onPress={() => setShowCustomize((value) => !value)}
          >
            <HunterSprite player={player} size={195} />
            {(player.streakDays ?? 0) > 0 && (
              <View style={styles.streakBadge}>
                <Text style={styles.streakBadgeText}>
                  🔥 {player.streakDays} {player.streakDays === 1 ? "dia" : "dias"}
                </Text>
              </View>
            )}
            <View style={styles.customizePill}>
              <Text style={styles.customizePillText}>🎨 Personalizar {showCustomize ? "▲" : "▼"}</Text>
            </View>
          </Pressable>
          {showCustomize && (
            <PlayerAvatar
              player={player}
              isPremium={isPremium}
              hideStage
              customInitiallyOpen
              onChangeAppearance={(aparencia) =>
                void persistLocallyAndToCloud({ ...playerRef.current, aparencia }, user, "Aparência atualizada!")
              }
            />
          )}

          {/* Nível/XP: tocar abre pontos + progresso (dados que saíram dos tiles). */}
          <Pressable
            style={styles.xpCard}
            accessibilityRole="button"
            accessibilityLabel={showAttributes ? "Fechar meus pontos" : "Ver meus pontos e progresso"}
            onPress={() => setShowAttributes((value) => !value)}
          >
            <View style={styles.xpTopRow}>
              <Text style={styles.xpLevelText}>Nível {player.nivel} · {rankTitle}</Text>
              <Text style={styles.xpNumbers}>{player.xp} / {xpNeeded} XP {showAttributes ? "▲" : "▼"}</Text>
            </View>
            <View style={styles.xpBarTrack}>
              <Animated.View style={[styles.xpBarFill, { width: xpAnim.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }) }]}>
                <Svg pointerEvents="none" width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 15" style={styles.xpBarGradient}>
                  <Defs>
                    <SvgLinearGradient id="xpGrad" x1="0" y1="0" x2="1" y2="0">
                      <Stop offset="0" stopColor="#2563EB" />
                      <Stop offset="0.55" stopColor="#06B6D4" />
                      <Stop offset="0.85" stopColor="#67E8F9" />
                      <Stop offset="1" stopColor="#FFFFFF" />
                    </SvgLinearGradient>
                  </Defs>
                  <Rect x={0} y={0} width={100} height={15} fill="url(#xpGrad)" />
                </Svg>
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.xpBarShine,
                    {
                      transform: [
                        { translateX: xpShine.interpolate({ inputRange: [0, 1], outputRange: [-90, 420] }) },
                        { skewX: "-18deg" },
                      ],
                    },
                  ]}
                />
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.xpBarShineThin,
                    {
                      transform: [
                        { translateX: xpShine.interpolate({ inputRange: [0, 1], outputRange: [-160, 350] }) },
                        { skewX: "-18deg" },
                      ],
                    },
                  ]}
                />
                <View pointerEvents="none" style={styles.xpBarTip} />
              </Animated.View>
            </View>
          </Pressable>
          {showAttributes && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>💪 Seus pontos</Text>
              {([
                { key: "forca", label: "💪 Força" },
                { key: "agilidade", label: "⚡ Agilidade" },
                { key: "resistencia", label: "🛡️ Resistência" },
                { key: "vitalidade", label: "❤️ Vitalidade" },
              ] as const).map((attr) => (
                <Text key={attr.key} style={styles.statLine}>{attr.label}: {effectiveStats[attr.key]}</Text>
              ))}
              <Text style={styles.statLine}>
                🔥 Ofensiva: {player.streakDays ?? 0} {(player.streakDays ?? 0) === 1 ? "dia" : "dias"} · recorde {player.bestStreak ?? 0} · {player.weeklyXpWeekKey === weekKey() ? player.weeklyXp ?? 0 : 0} XP na semana
              </Text>
              <Text style={styles.statLine}>🏃 Corrida: {totalRunKm.toFixed(2).replace(".", ",")} km no total</Text>
              <Text style={styles.statLine}>🎒 Itens: {player.inventario.length} · 🪙 {player.moedas ?? 0} moedas</Text>
              <Text style={styles.statLine}>📍 {player.regiao}</Text>
            </View>
          )}

          <Pressable style={({ pressed }) => [styles.bigTrainBtn, pressed && styles.pressedBtn]} onPress={() => openTrain("missoes")}>
            <Text style={styles.bigTrainText}>▶ TREINAR HOJE</Text>
          </Pressable>

          {/* No máximo 3 blocos: Extra (se ativa), Ranking da cidade e Duelo (se relevante). */}
          <View style={styles.tileRow}>
            {extraActive && (
              <Pressable
                style={({ pressed }) => [styles.homeTile, styles.tileExtra, pressed && styles.pressedBtn]}
                accessibilityRole="button"
                accessibilityLabel={`Missão Extra, faltam ${formatRemaining(extraActive.expiresAt - nowMs)}`}
                onPress={() => openTrain("missoes")}
              >
                <Text style={styles.tileIcon}>⏱️</Text>
                <Text style={styles.tileTitle}>Extra</Text>
                <Text style={styles.tileValue}>{formatRemaining(extraActive.expiresAt - nowMs)} · +{extraActive.xpReward} XP</Text>
              </Pressable>
            )}
            <Pressable
              style={({ pressed }) => [styles.homeTile, styles.tileRanking, pressed && styles.pressedBtn]}
              accessibilityRole="button"
              accessibilityLabel={`Ranking de ${player.regiao}`}
              onPress={() => { setPeopleMode("ranking"); handleTabPress("pessoas"); }}
            >
              <Text style={styles.tileIcon}>🏆</Text>
              <Text style={styles.tileTitle}>Ranking</Text>
              <Text style={styles.tileHint} numberOfLines={1}>{player.regiao}</Text>
            </Pressable>
          </View>
          {user && <DuelPanel uid={user.uid} moedas={player.moedas ?? 0} onReward={handleReward} onSpendCoins={handleSpendCoins} />}

          {/* Evento/temporada/ofensiva quebrada: faixa compacta. */}
          <RetentionCards
            weeklyEvent={{
              titulo: eventoSemana.titulo,
              descricao: eventoSemana.descricao,
              bonusPct: eventoSemana.bonusPct || 20,
            }}
            season={{
              titulo: temporada.titulo,
              diasRestantes: temporada.diasRestantes,
              selo: seasonSealLabel,
              canClaimSeal,
              onClaimSeal:
                canClaimSeal && weeklyXpMonth
                  ? () => claimSeasonSeal(weeklyXpMonth, temporada.monthKey)
                  : undefined,
            }}
            streakBroken={streakBroken}
          />
        </View>}
        {activeTab === "treinar" && <View style={styles.sectionGap}>
          <View style={styles.segmentRow}>{trainModes.map((mode) => {
            const selected = trainMode === mode.key;
            return <TouchableOpacity key={mode.key} style={[styles.segmentBtn, selected && { backgroundColor: TAB_THEMES.treinar.activeBg, borderColor: TAB_THEMES.treinar.accent }]} onPress={() => setTrainMode(mode.key)}><Text style={[styles.segmentText, selected && { color: "#FFFFFF" }]}>{mode.label}</Text></TouchableOpacity>;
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
                <Text style={styles.paywallText}>🔒 Treino Livre é Premium.</Text>
                <PremiumPanel isPremium={false} onStartTrial={handleStartTrial} trialAvailable={trialAvailable} />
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
        {activeTab === "inventario" && <InventoryMarketPanel player={player} isPremium={isPremium} onUpdatePlayer={handleInventoryUpdate} onGoToQuests={() => { setActiveTab("treinar"); setTrainMode("missoes"); }} />}
        {activeTab === "pessoas" && user && (
          <View style={styles.sectionGap}>
            <View style={styles.segmentRow}>
              {(
                [
                  { key: "feed", label: "📣 Feed" },
                  { key: "pessoas", label: "👥 Pessoas" },
                  { key: "ranking", label: "🏆 Ranking" },
                ] as const
              ).map((mode) => {
                const selected = peopleMode === mode.key;
                return (
                  <TouchableOpacity key={mode.key} style={[styles.segmentBtn, selected && { backgroundColor: TAB_THEMES.pessoas.activeBg, borderColor: TAB_THEMES.pessoas.accent }]} onPress={() => setPeopleMode(mode.key)}>
                    <Text style={[styles.segmentText, selected && { color: "#FFFFFF" }]}>{mode.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {peopleMode === "feed" ? (
              <FeedPanel uid={user.uid} displayName={displayName} />
            ) : peopleMode === "pessoas" ? (
              <PeoplePanel uid={user.uid} displayName={displayName} regiao={player.regiao} nivel={player.nivel} moedas={player.moedas ?? 0} onReward={handleReward} onSpendCoins={handleSpendCoins} />
            ) : (
              <RegionalRankingPanel uid={user.uid} nomeUsuario={displayName} player={player} onRegionDetected={handleRegionDetected} />
            )}
          </View>
        )}
        </>
        )}
      </View>
    </ScrollView>
    <Modal visible={showMenu} animationType="slide" onRequestClose={() => setShowMenu(false)}>
      <SafeAreaView style={styles.menuContainer}>
        <TabBackground theme={TAB_THEMES.inicio} />
        <ScrollView contentContainerStyle={styles.menuContent} keyboardShouldPersistTaps="handled">
          <View style={styles.menuHeader}>
            <Text style={styles.menuTitle}>Menu</Text>
            <Pressable
              style={({ pressed }) => [styles.iconBtn, pressed && styles.pressedBtn]}
              accessibilityRole="button"
              accessibilityLabel="Fechar menu"
              onPress={() => setShowMenu(false)}
            >
              <Text style={styles.iconBtnText}>✕</Text>
            </Pressable>
          </View>
          <Text style={[styles.saveStatus, cloudStatus === "offline" && styles.saveStatusOffline]}>
            {cloudStatus === "saving" ? "● Salvando na nuvem..." : cloudStatus === "offline" ? "● Apenas local — tente sincronizar" : "● Progresso salvo"}
          </Text>

          <Pressable
            style={({ pressed }) => [styles.menuBtn, pressed && styles.pressedBtn]}
            accessibilityRole="button"
            onPress={() => { setShowMenu(false); handleTabPress("inicio"); setShowAttributes(true); }}
          >
            <Text style={styles.menuBtnText}>💪 Meus pontos e progresso</Text>
          </Pressable>

          {/* Permissão de notificação: descrição curta mantida (a pessoa precisa saber o que vai receber). */}
          {remindersOn ? (
            <View style={styles.menuBtn}>
              <Text style={styles.menuBtnText}>🔔 Lembretes ativados ✓</Text>
            </View>
          ) : (
            <Pressable
              style={({ pressed }) => [styles.menuBtn, pressed && styles.pressedBtn]}
              accessibilityRole="button"
              onPress={() =>
                void enableReminders().then((ok) => {
                  setRemindersOn(ok);
                  setSystemBanner(ok ? "Lembretes ativados: missões às 18h e aviso da Missão Extra." : "Permissão de notificação não concedida.");
                  setShowMenu(false);
                })
              }
            >
              <Text style={styles.menuBtnText}>🔔 Ativar lembretes</Text>
              <Text style={styles.menuDesc}>Avisamos às 18h se faltar missão e quando a Missão Extra estiver acabando.</Text>
            </Pressable>
          )}

          {/* Permissão de localização: descrição curta mantida (uso só no ranking). */}
          <View style={styles.menuSection}>
            <Pressable
              style={({ pressed }) => [styles.menuBtn, pressed && styles.pressedBtn]}
              accessibilityRole="button"
              onPress={() => void handleUseLocation().then(() => setShowMenu(false))}
            >
              <Text style={styles.menuBtnText}>
                📍 {locationGranted ? `Minha cidade: ${player.regiao}` : "Usar minha localização"}
              </Text>
              <Text style={styles.menuDesc}>Usamos só para te colocar no ranking da sua cidade. Nada mais.</Text>
            </Pressable>
            {locationGranted === false && player.locationPromptDismissed !== true && (
              <Pressable
                style={({ pressed }) => [styles.menuBtnGhost, pressed && styles.pressedBtn]}
                accessibilityRole="button"
                onPress={() =>
                  void persistLocallyAndToCloud(
                    { ...playerRef.current, locationPromptDismissed: true },
                    user
                  )
                }
              >
                <Text style={styles.menuBtnGhostText}>Agora não</Text>
              </Pressable>
            )}
          </View>

          <View style={styles.menuSection}>
            <Text style={styles.menuBtnText}>✏️ Meu nome de usuário</Text>
            <TextInput
              style={styles.usernameInput}
              placeholder={displayName}
              placeholderTextColor="#94A3B8"
              value={usernameDraft}
              onChangeText={setUsernameDraft}
              maxLength={40}
              autoCapitalize="words"
            />
            <Pressable
              style={({ pressed }) => [styles.menuBtn, pressed && styles.pressedBtn]}
              accessibilityRole="button"
              onPress={() => void saveUsername(usernameDraft).then(() => setShowMenu(false))}
            >
              <Text style={styles.menuBtnText}>✓ Salvar nome</Text>
              <Text style={styles.menuDesc}>Aparece no ranking, na guilda e no feed. Seu e-mail não aparece.</Text>
            </Pressable>
          </View>

          <PremiumPanel
            isPremium={isPremium}
            isMaster={isMaster}
            expiresAt={premiumGrant?.expiresAt ?? (trialActive ? retentionPlayer.premiumTrialUntil ?? null : null)}
            onStartTrial={handleStartTrial}
            trialAvailable={trialAvailable}
            potionAvailable={player.premiumPotionWeekKey !== weekKey()}
            onCollectPotion={handleCollectPremiumPotion}
            dismissed={player.premiumCardDismissedWeekKey === weekKey()}
            onDismiss={() => void persistLocallyAndToCloud({ ...playerRef.current, premiumCardDismissedWeekKey: weekKey() }, user)}
            onReopen={() => void persistLocallyAndToCloud({ ...playerRef.current, premiumCardDismissedWeekKey: undefined }, user)}
          />

          {user && canOpenProfessional && (
            <ProfessionalPanel
              uid={user.uid}
              displayName={displayName}
              isMaster={isMaster}
              profile={professionalProfile}
              canOpenWorkspace={canOpenProfessional}
              onOpenWorkspace={() => { setShowMenu(false); setProfessionalMode(true); }}
            />
          )}

          {evaluatedWorkouts.length > 0 && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>🏋️ Avaliações do professor</Text>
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

          <InstallAppButton />

          <Pressable
            style={({ pressed }) => [styles.menuBtn, pressed && styles.pressedBtn]}
            accessibilityRole="button"
            accessibilityLabel="Abrir privacidade e termos"
            onPress={() => { setShowMenu(false); setShowPrivacy(true); }}
          >
            <Text style={styles.menuBtnText}>🔒 Privacidade e termos</Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [styles.menuBtn, styles.menuBtnDanger, pressed && styles.pressedBtn]}
            accessibilityRole="button"
            onPress={() => { setShowMenu(false); void handleLogout(); }}
          >
            <Text style={styles.menuBtnText}>🚪 Sair da conta</Text>
            <Text style={styles.menuDesc}>Seu progresso fica salvo na conta.</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </Modal>
    <PrivacyModal visible={showPrivacy} onClose={() => setShowPrivacy(false)} />
    {!professionalMode && (
      <View style={[styles.bottomBar, { borderTopColor: theme.border }]}>
        {tabs.map((tab) => {
          const selected = activeTab === tab.key;
          return (
            <Pressable key={tab.key} style={({ pressed }) => [styles.bottomTab, selected && { backgroundColor: TAB_THEMES[tab.key].activeBg, borderWidth: 1, borderColor: TAB_THEMES[tab.key].border }, pressed && styles.pressedBtn]} onPress={() => handleTabPress(tab.key)}>
              <Text style={styles.bottomTabIcon}>{tab.icon}</Text>
              <Text style={[styles.bottomTabText, selected && { color: TAB_THEMES[tab.key].accent }]} numberOfLines={1}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>
    )}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  container: { flex: 1, width: "100%", minHeight: 0, backgroundColor: "#04070F" },
  scrollView: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 24, width: "100%", maxWidth: "100%", overflow: "hidden" },
  pageContent: { width: "100%", maxWidth: 820, minWidth: 0, alignSelf: "center", gap: 12, overflow: "hidden" },
  centerBox: { flex: 1, justifyContent: "center", alignItems: "center", padding: 20, gap: 12 },
  alertTitle: { color: "#00E5FF", fontSize: 16, fontWeight: "900", textAlign: "center" },
  sectionGap: { gap: 14 },
  pressedBtn: { transform: [{ scale: 0.97 }], opacity: 0.92 },

  // Topo compacto: nome/nível · moedas · sino · menu
  topBar: { flexDirection: "row", alignItems: "center", gap: 8 },
  playerInfo: { flex: 1, minWidth: 0, minHeight: 56, justifyContent: "center", gap: 2 },
  playerName: { color: "#FFFFFF", fontSize: 23, fontWeight: "900" },
  rankSub: { color: "#C7D6F5", fontSize: 14, fontWeight: "700" },
  coinsPill: { minHeight: 56, justifyContent: "center", backgroundColor: "rgba(255,255,255,0.10)", borderWidth: 2, borderColor: "#FFD34D", borderRadius: 999, paddingHorizontal: 14 },
  coinsText: { color: "#FFD34D", fontSize: 17, fontWeight: "900" },
  iconBtn: { width: 56, height: 56, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.10)", alignItems: "center", justifyContent: "center", position: "relative" },
  iconBtnText: { color: "#FFFFFF", fontSize: 20, fontWeight: "900" },
  bellDot: { position: "absolute", top: 8, right: 8, width: 12, height: 12, borderRadius: 999, backgroundColor: "#FF4757" },

  bannerBox: { backgroundColor: "#10263A", borderColor: "#22D3EE", borderWidth: 1, borderRadius: 14, padding: 14, minHeight: 56, justifyContent: "center" },
  bannerText: { color: "#BAE6FD", fontSize: 15, lineHeight: 21, fontWeight: "700" },

  // Boas-vindas: 1 card curto
  usernameInput: { minHeight: 56, borderRadius: 14, borderWidth: 1, borderColor: "rgba(56,189,248,0.55)", backgroundColor: "rgba(2,6,23,0.65)", color: "#FFFFFF", fontSize: 18, fontWeight: "700", paddingHorizontal: 14 },
  welcomeCard: { backgroundColor: "rgba(14,60,100,0.55)", borderColor: "rgba(56,189,248,0.55)", borderWidth: 1, borderRadius: 20, padding: 16, gap: 10 },
  welcomeTitle: { color: "#FFFFFF", fontSize: 22, fontWeight: "900" },
  quickRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  quickCard: { flexGrow: 1, flexBasis: 140, minHeight: 60, justifyContent: "center", alignItems: "center", backgroundColor: "rgba(11,42,58,0.85)", borderColor: "rgba(56,189,248,0.5)", borderWidth: 1, borderRadius: 16, padding: 12 },
  quickTitle: { color: "#ECFEFF", fontSize: 17, fontWeight: "900" },

  // Caçador grande clicável + ofensiva
  heroWrap: { alignItems: "center", justifyContent: "center", position: "relative", minHeight: 56 },
  streakBadge: { position: "absolute", right: 2, top: 22, backgroundColor: "#FF6B35", borderRadius: 999, paddingHorizontal: 14, paddingVertical: 10, shadowColor: "#FF6B35", shadowOpacity: 0.55, shadowRadius: 14, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  streakBadgeText: { color: "#FFFFFF", fontSize: 17, fontWeight: "900" },
  customizePill: { marginTop: -6, backgroundColor: "rgba(255,255,255,0.12)", borderWidth: 1, borderColor: "rgba(56,189,248,0.55)", borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10 },
  customizePillText: { color: "#BAE6FD", fontSize: 15, fontWeight: "900" },

  // XP brilhoso (varredura forte contínua) — tocar abre pontos/progresso
  xpCard: { minHeight: 56, justifyContent: "center", gap: 8, paddingVertical: 4 },
  xpTopRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 },
  xpLevelText: { color: "#FFFFFF", fontSize: 18, fontWeight: "900" },
  xpNumbers: { color: "#BFE9FF", fontSize: 16, fontWeight: "800" },
  xpBarTrack: { height: 22, backgroundColor: "#0B1C3D", borderColor: "#22D3EE", borderWidth: 2, borderRadius: 999, overflow: "hidden", shadowColor: "#22D3EE", shadowOpacity: 0.85, shadowRadius: 12, shadowOffset: { width: 0, height: 0 }, elevation: 6 },
  xpBarFill: { height: "100%", borderRadius: 999, backgroundColor: "#0891B2", overflow: "hidden" },
  xpBarGradient: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 },
  xpBarShine: { position: "absolute", top: -2, bottom: -2, left: 0, width: 72, backgroundColor: "rgba(255,255,255,0.85)", shadowColor: "#FFFFFF", shadowOpacity: 1, shadowRadius: 14, shadowOffset: { width: 0, height: 0 } },
  xpBarShineThin: { position: "absolute", top: -2, bottom: -2, left: 0, width: 30, backgroundColor: "rgba(255,255,255,0.95)", shadowColor: "#FFFFFF", shadowOpacity: 1, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } },
  xpBarTip: { position: "absolute", right: 0, top: 0, bottom: 0, width: 16, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.95)", shadowColor: "#FFFFFF", shadowOpacity: 1, shadowRadius: 12, shadowOffset: { width: 0, height: 0 } },

  card: { backgroundColor: "rgba(15,23,42,0.78)", borderColor: "rgba(56,189,248,0.32)", borderWidth: 1, borderRadius: 18, padding: 16, gap: 8 },
  cardTitle: { color: "#FFFFFF", fontSize: 18, fontWeight: "900" },
  statLine: { color: "#E2E8F0", fontSize: 16, lineHeight: 22 },
  evalItem: { gap: 3, paddingTop: 8, borderTopWidth: 1, borderTopColor: "#1E293B" },
  evalMeta: { color: "#A5B4C9", fontSize: 14, lineHeight: 19 },
  evalDrop: { fontSize: 15, fontWeight: "800" },

  bigTrainBtn: { width: "100%", minHeight: 76, alignSelf: "stretch", justifyContent: "center", backgroundColor: "#EA580C", borderColor: "#FB923C", borderWidth: 1, borderRadius: 22, paddingHorizontal: 14, alignItems: "center", shadowColor: "#EF4444", shadowOpacity: 0.55, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  bigTrainText: { color: "#FFFFFF", fontSize: 25, fontWeight: "900", letterSpacing: 0.5 },

  // Blocos do Início (Extra / Ranking): ícone + nome + número
  tileRow: { flexDirection: "row", gap: 12 },
  homeTile: { flex: 1, minHeight: 108, borderWidth: 2, borderRadius: 20, padding: 12, alignItems: "center", justifyContent: "center", gap: 3 },
  tileExtra: { backgroundColor: "rgba(245,158,11,0.16)", borderColor: "#F59E0B" },
  tileRanking: { backgroundColor: "rgba(255,255,255,0.08)", borderColor: "rgba(255,255,255,0.22)" },
  tileIcon: { fontSize: 34 },
  tileTitle: { color: "#FFFFFF", fontSize: 19, fontWeight: "900" },
  tileValue: { color: "#FFD34D", fontSize: 16, fontWeight: "900" },
  tileHint: { color: "#C7D6F5", fontSize: 14, fontWeight: "700", maxWidth: "100%" },

  // Segmentos Treinar/Pessoas: ícone + palavra
  segmentRow: { flexDirection: "row", gap: 8, backgroundColor: "rgba(0,0,0,0.35)", borderRadius: 18, padding: 5 },
  segmentBtn: { flex: 1, minHeight: 58, justifyContent: "center", paddingHorizontal: 4, borderWidth: 1, borderColor: "transparent", borderRadius: 14, alignItems: "center" },
  segmentText: { color: "#DBE7FF", fontSize: 16, fontWeight: "900", textAlign: "center" },
  paywallText: { color: "#FFFFFF", fontSize: 19, fontWeight: "900", textAlign: "center", paddingVertical: 6 },

  // Menu •••
  menuContainer: { flex: 1, backgroundColor: "#04070F" },
  menuContent: { padding: 16, paddingBottom: 32, gap: 12, width: "100%", maxWidth: 820, alignSelf: "center" },
  menuHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  menuTitle: { color: "#FFFFFF", fontSize: 26, fontWeight: "900" },
  saveStatus: { color: "#34D399", fontSize: 14, fontWeight: "700" },
  saveStatusOffline: { color: "#FBBF24" },
  menuSection: { gap: 8 },
  menuBtn: { minHeight: 64, justifyContent: "center", backgroundColor: "rgba(15,23,42,0.85)", borderColor: "rgba(56,189,248,0.4)", borderWidth: 1, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 12, gap: 4 },
  menuBtnDanger: { borderColor: "rgba(248,113,113,0.5)" },
  menuBtnText: { color: "#FFFFFF", fontSize: 18, fontWeight: "900" },
  menuDesc: { color: "#C7D6F5", fontSize: 15, lineHeight: 20 },
  menuBtnGhost: { minHeight: 56, justifyContent: "center", alignItems: "center", borderWidth: 1, borderColor: "rgba(226,232,240,0.35)", borderRadius: 16, paddingHorizontal: 16 },
  menuBtnGhostText: { color: "#E2E8F0", fontSize: 16, fontWeight: "800" },
  logoutBtn: { minHeight: 60, justifyContent: "center", backgroundColor: "#35151B", borderRadius: 16, paddingHorizontal: 20 },
  logoutText: { color: "#FECACA", fontSize: 17, fontWeight: "900" },

  bottomBar: { flexDirection: "row", backgroundColor: "rgba(4,10,22,0.94)", borderTopWidth: 1, borderTopColor: "#164E63", paddingHorizontal: 4, paddingTop: 4, paddingBottom: 6, width: "100%", maxWidth: 820, alignSelf: "center" },
  bottomTab: { flex: 1, minWidth: 0, minHeight: 58, alignItems: "center", justifyContent: "center", gap: 2, borderRadius: 14, paddingHorizontal: 2 },
  bottomTabIcon: { fontSize: 22 },
  bottomTabText: { color: "#94A3B8", fontSize: 13, fontWeight: "800" },
});
