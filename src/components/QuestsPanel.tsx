import React, { useEffect, useState } from "react";
import { Pressable, View, Text, TextInput, TouchableOpacity, StyleSheet } from "react-native";
import {
  completeQuestWithRewards,
  generateDailyQuests,
  PlayerRPGState,
  questMinSeconds,
  Quest,
  RPGItem,
} from "../services/rpgSystem";
import { pickAndUploadPhoto } from "../services/photoUpload";
import { ActivityInput } from "../services/activities";
import {
  completeExtraDailyMission,
  PlayerWithExtraMission,
  reconcileExtraDailyMission,
} from "../services/extraDailyMission";

interface QuestsPanelProps {
  player: PlayerRPGState;
  isPremium?: boolean;
  onUpdatePlayer: (
    nextState: PlayerRPGState,
    feedback: {
      droppedItem: RPGItem | null;
      leveledUp: boolean;
      aviso?: string;
      share?: { title: string; subtitle: string; stats: Array<{ label: string; value: string }> };
      activity?: ActivityInput;
    }
  ) => void;
  onShareCompleted?: (share: {
    title: string;
    subtitle: string;
    stats: Array<{ label: string; value: string }>;
  }) => void;
}


function formatRemaining(deadline?: number): string {
  if (!deadline || !Number.isFinite(deadline)) return "--:--";
  const remaining = Math.max(0, deadline - Date.now());
  const hours = Math.floor(remaining / 3_600_000);
  const minutes = Math.floor((remaining % 3_600_000) / 60_000);
  const seconds = Math.floor((remaining % 60_000) / 1_000);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

const RESULTADO_OPCOES = [5, 10, 15, 20, 30, 50];

const CATEGORIA_VISUAL: Record<string, { icon: string; bg: string; border: string }> = {
  forca: { icon: "💪", bg: "rgba(234,88,12,0.85)", border: "rgba(251,146,60,0.8)" },
  cardio: { icon: "🏃", bg: "rgba(3,105,161,0.9)", border: "rgba(56,189,248,0.8)" },
  pernas: { icon: "🦵", bg: "rgba(21,128,61,0.9)", border: "rgba(74,222,128,0.8)" },
};

function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function QuestsPanel({ player, isPremium = false, onUpdatePlayer, onShareCompleted }: QuestsPanelProps) {
  const [, setTick] = useState(0);
  // Missão Extra começa como faixa compacta (só timer); toque expande.
  const [missionMinimized, setMissionMinimized] = useState(true);
  const [expandedQuestId, setExpandedQuestId] = useState<string | null>(null);
  const [confirmingQuestId, setConfirmingQuestId] = useState<string | null>(null);
  const [resultado, setResultado] = useState("");
  const [proofAttached, setProofAttached] = useState(false);
  const [proofBusy, setProofBusy] = useState(false);
  const [proofError, setProofError] = useState<string | null>(null);
  const extraMission = (player as PlayerWithExtraMission).extraDailyMission;

  useEffect(() => {
    const timer = setInterval(() => setTick((tick) => tick + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!extraMission || extraMission.status !== "active") return;
    const isExpired = Date.now() >= extraMission.expiresAt;
    const isNewLocalDate = extraMission.dateKey !== (() => {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    })();
    if (!isExpired && !isNewLocalDate) return;
    const result = reconcileExtraDailyMission(player as PlayerWithExtraMission);
    if (result.changed) {
      onUpdatePlayer(result.state as PlayerRPGState, {
        droppedItem: null,
        leveledUp: false,
        aviso: result.message || "Missão Extra atualizada.",
      });
    }
  }, [extraMission?.status, extraMission?.expiresAt, extraMission?.dateKey, player, onUpdatePlayer]);

  function handleStartQuest(quest: Quest) {
    onUpdatePlayer(
      {
        ...player,
        desafiosDiarios: player.desafiosDiarios.map((entry) =>
          entry.id === quest.id ? { ...entry, startedAt: Date.now() } : entry
        ),
      },
      {
        droppedItem: null,
        leveledUp: false,
        aviso: "▶ Missão começada! Treine de verdade e conclua no fim.",
      }
    );
  }

  function handleStartExtraMission() {
    if (!extraMission) return;
    onUpdatePlayer(
      {
        ...player,
        extraDailyMission: { ...extraMission, startedAt: Date.now() },
      } as PlayerRPGState,
      {
        droppedItem: null,
        leveledUp: false,
        aviso: "▶ Missão Extra começada! Treine de verdade e conclua no fim.",
      }
    );
  }

  async function handleAttachProof() {
    setProofBusy(true);
    setProofError(null);
    try {
      // A foto não fica guardada no estado: só vale como prova (+20% XP).
      const url = await pickAndUploadPhoto("", "reportPhotos");
      if (url) setProofAttached(true);
    } catch (photoError) {
      setProofError(
        photoError instanceof Error ? photoError.message : "Não consegui abrir a foto."
      );
    } finally {
      setProofBusy(false);
    }
  }

  function handleConcluirQuest(quest: Quest) {
    const informado = resultado.trim();
    const proof = proofAttached;
    const { nextState: completedState, droppedItem, leveledUp, xpAwarded, xpCapped } =
      completeQuestWithRewards(player, quest.id, { proof });
    const nextState: PlayerRPGState = {
      ...completedState,
      desafiosDiarios: completedState.desafiosDiarios.map((entry) =>
        entry.id === quest.id ? { ...entry, resultadoInformado: informado } : entry
      ),
    };
    setConfirmingQuestId(null);
    setResultado("");
    setProofAttached(false);
    onUpdatePlayer(nextState, {
      droppedItem,
      leveledUp,
      aviso: xpCapped
        ? "Você atingiu o limite de XP de treino de hoje. A missão contou para a ofensiva. Amanhã tem mais!"
        : proof
          ? "✅ Treino verificado com foto: +20% de XP!"
          : undefined,
      share: {
        title: quest.titulo,
        subtitle: `${proof ? "✅ Treino verificado • " : ""}${informado ? `${quest.metaTexto} • Você fez: ${informado}` : quest.metaTexto}`,
        stats: [
          { label: "XP ganho", value: `+${xpAwarded}` },
          { label: "Moedas", value: `+${quest.moedasRecompensa} moedas` },
          ...(proof ? [{ label: "Prova", value: "✅ Verificado" }] : []),
          { label: "Nível", value: String(nextState.nivel) },
        ],
      },
      activity: {
        tipo: "missao",
        titulo: quest.titulo,
        detalhe: informado ? `${quest.metaTexto} • Fez: ${informado}` : quest.metaTexto,
        xp: xpAwarded,
        verificado: proof,
      },
    });
  }

  function handleCompleteExtraMission() {
    const result = completeExtraDailyMission(player as PlayerWithExtraMission);
    onUpdatePlayer(result.state as PlayerRPGState, {
      droppedItem: null,
      leveledUp: result.state.nivel > player.nivel,
      aviso: result.message,
      share: extraMission
        ? {
            title: extraMission.titulo,
            subtitle: "Missão Extra concluída antes do tempo acabar.",
            stats: [
              { label: "XP ganho", value: `+${extraMission.xpReward}` },
              { label: "Nível", value: String(result.state.nivel) },
            ],
          }
        : undefined,
      activity: extraMission
        ? {
            tipo: "missao_extra",
            titulo: extraMission.titulo,
            detalhe: extraMission.metaTexto,
            xp: extraMission.xpReward,
          }
        : undefined,
    });
  }

  const totalQuests = player.desafiosDiarios.length;
  const doneQuests = player.desafiosDiarios.filter((quest) => quest.concluida).length;
  // Missão atual = primeira pendente que a pessoa mesma conclui (não a do professor).
  const currentQuestId = player.desafiosDiarios.find(
    (quest) => !quest.concluida && !quest.id.startsWith("coach-prescription-")
  )?.id;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>⚔️ Missões</Text>
      <View style={styles.progressRow}>
        <Text style={styles.progressText}>{doneQuests} de {totalQuests} hoje</Text>
        <View style={styles.dots}>
          {player.desafiosDiarios.map((quest) => (
            <View key={quest.id} style={[styles.dot, quest.concluida && styles.dotDone]} />
          ))}
        </View>
      </View>
      <View style={styles.progressBar}>
        <View
          style={[
            styles.progressFill,
            { width: `${totalQuests ? Math.round((doneQuests / totalQuests) * 100) : 0}%` },
          ]}
        />
      </View>

      {player.desafiosDiarios.map((quest) => {
        const isCoachPrescription = quest.id.startsWith("coach-prescription-");
        const isCurrent = quest.id === currentQuestId;
        const expanded = expandedQuestId === quest.id || confirmingQuestId === quest.id;
        const showActions = expanded || isCurrent;
        const visual = CATEGORIA_VISUAL[quest.categoria];
        return (
          <View
            key={quest.id}
            style={[styles.card, isCurrent && styles.cardCurrent, quest.concluida && styles.cardDone]}
          >
            <Pressable
              style={({ pressed }) => [styles.missionTopRow, pressed && styles.pressedBtn]}
              onPress={() => setExpandedQuestId(expanded ? null : quest.id)}
              accessibilityRole="button"
              accessibilityLabel={`${quest.titulo}. Toque para ${expanded ? "fechar" : "ver detalhes"}`}
            >
              <View
                style={[
                  styles.missionIcon,
                  {
                    backgroundColor: quest.concluida ? "rgba(21,128,61,0.9)" : (visual?.bg ?? "rgba(234,88,12,0.85)"),
                    borderColor: quest.concluida ? "rgba(74,222,128,0.85)" : (visual?.border ?? "rgba(251,146,60,0.8)"),
                  },
                ]}
              >
                <Text style={styles.missionIconText}>{quest.concluida ? "✅" : (visual?.icon ?? "⚔️")}</Text>
              </View>
              <View style={styles.missionTexts}>
                <Text style={styles.questTitle}>{quest.titulo}</Text>
                <Text style={styles.questMeta}>
                  {quest.concluida
                    ? isCoachPrescription && quest.xpRecompensa === 0
                      ? "Enviada ✓ aguardando o professor"
                      : `Feito ✓${quest.verifiedProof ? " • foto verificada" : ""}${quest.resultadoInformado ? ` • você fez ${quest.resultadoInformado}` : ""}`
                    : quest.metaTexto}
                </Text>
              </View>
              <View style={styles.rewardBox}>
                <Text style={styles.rewardXp}>+{quest.xpRecompensa} XP</Text>
                <Text style={styles.rewardCoins}>🪙 {quest.moedasRecompensa}</Text>
                <Text style={styles.chevron}>{expanded ? "▲" : "▼"}</Text>
              </View>
            </Pressable>

            {expanded && <Text style={styles.questDesc}>{quest.descricao}</Text>}

            {quest.concluida ? (
              expanded &&
              onShareCompleted &&
              !(isCoachPrescription && quest.xpRecompensa === 0) && (
                <TouchableOpacity
                  style={styles.shareBtn}
                  onPress={() =>
                    onShareCompleted({
                      title: quest.titulo,
                      subtitle: `${quest.verifiedProof ? "✅ Treino verificado • " : ""}${quest.metaTexto}`,
                      stats: [
                        { label: "XP ganho", value: `+${quest.xpRecompensa}` },
                        { label: "Moedas", value: `+${quest.moedasRecompensa} moedas` },
                        { label: "Nível", value: String(player.nivel) },
                      ],
                    })
                  }
                >
                  <Text style={styles.shareBtnText}>📣 Compartilhar</Text>
                </TouchableOpacity>
              )
            ) : isCoachPrescription ? (
              expanded && <Text style={styles.warningText}>Execute e envie em Guilda → Professor e séries.</Text>
            ) : !showActions ? null : confirmingQuestId === quest.id ? (
              <View style={styles.confirmBox}>
                <Text style={styles.confirmQuestion}>
                  {quest.categoria === "cardio" ? "Quantos minutos você fez?" : "Quantas repetições você fez?"}
                </Text>
                <View style={styles.chipsRow}>
                  {RESULTADO_OPCOES.map((opcao) => {
                    const valor = quest.categoria === "cardio" ? `${opcao} min` : `${opcao} repetições`;
                    const ativo = resultado === valor;
                    return (
                      <TouchableOpacity
                        key={opcao}
                        style={[styles.chip, ativo && styles.chipActive]}
                        onPress={() => setResultado(valor)}
                      >
                        <Text style={[styles.chipText, ativo && styles.chipTextActive]}>{opcao}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <TextInput
                  style={styles.input}
                  placeholder={quest.categoria === "cardio" ? "Outro número (ex.: 25 min)" : "Outro número (ex.: 48 repetições)"}
                  placeholderTextColor="#94A3B8"
                  value={resultado}
                  onChangeText={setResultado}
                />
                <TouchableOpacity
                  style={styles.proofBtn}
                  disabled={proofBusy}
                  onPress={() => void handleAttachProof()}
                >
                  <Text style={styles.proofBtnText}>
                    {proofAttached
                      ? "✅ Foto anexada: +20% de XP e selo verificado"
                      : proofBusy
                        ? "Abrindo fotos…"
                        : "📷 Foto do treino (+20% XP)"}
                  </Text>
                </TouchableOpacity>
                {proofError && <Text style={styles.warningText}>{proofError}</Text>}
                <TouchableOpacity
                  style={[styles.giantBtn, !resultado.trim() && styles.disabledBtn]}
                  disabled={!resultado.trim()}
                  onPress={() => handleConcluirQuest(quest)}
                >
                  <Text style={styles.giantBtnText}>✓ Confirmar</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.textBtn}
                  onPress={() => { setConfirmingQuestId(null); setResultado(""); setProofAttached(false); }}
                >
                  <Text style={styles.cancelText}>Voltar</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                {!quest.startedAt ? (
                  <>
                    <Pressable
                      style={({ pressed }) => [
                        isCurrent ? styles.giantBtn : styles.completeBtn,
                        pressed && styles.pressedBtn,
                      ]}
                      onPress={() => handleStartQuest(quest)}
                    >
                      <Text style={isCurrent ? styles.giantBtnText : styles.completeBtnText}>▶ COMEÇAR</Text>
                    </Pressable>
                    {isCurrent && (
                      <Text style={styles.hintText}>
                        Treine de verdade e conclua no fim. Se já treinou, a espera para concluir é curtinha.
                      </Text>
                    )}
                  </>
                ) : Date.now() - quest.startedAt < questMinSeconds(quest) * 1000 ? (
                  <>
                    <TouchableOpacity style={[styles.giantBtn, styles.disabledBtn]} disabled>
                      <Text style={styles.giantBtnText}>
                        ⏱️ Treinando… faltam{" "}
                        {Math.ceil((questMinSeconds(quest) * 1000 - (Date.now() - quest.startedAt)) / 1000)}s
                      </Text>
                    </TouchableOpacity>
                    <Text style={styles.hintText}>Tempo mínimo para confirmar que o treino foi de verdade.</Text>
                  </>
                ) : (
                  <Pressable
                    style={({ pressed }) => [
                      isCurrent ? styles.giantBtn : styles.completeBtn,
                      pressed && styles.pressedBtn,
                    ]}
                    onPress={() => setConfirmingQuestId(quest.id)}
                  >
                    <Text style={isCurrent ? styles.giantBtnText : styles.completeBtnText}>✓ Concluir</Text>
                  </Pressable>
                )}
                {expanded &&
                  (() => {
                    const premiumGratisHoje =
                      isPremium && player.premiumRerollDateKey !== todayKey();
                    if (!premiumGratisHoje && (player.missionRerolls ?? 0) <= 0) return null;
                    return (
                      <TouchableOpacity
                        style={styles.textBtn}
                        onPress={() => {
                          const replacement = generateDailyQuests(player.nivel).find(
                            (candidate) => !player.desafiosDiarios.some((entry) => entry.id === candidate.id)
                          ) ?? generateDailyQuests(player.nivel)[0];
                          onUpdatePlayer(
                            {
                              ...player,
                              ...(premiumGratisHoje
                                ? { premiumRerollDateKey: todayKey() }
                                : { missionRerolls: (player.missionRerolls ?? 1) - 1 }),
                              desafiosDiarios: player.desafiosDiarios.map((entry) =>
                                entry.id === quest.id ? { ...replacement, id: `${replacement.id}-troca-${Date.now()}` } : entry
                              ),
                            },
                            { droppedItem: null, leveledUp: false, aviso: `🔄 Missão trocada por: ${replacement.titulo}` }
                          );
                        }}
                      >
                        <Text style={styles.cancelText}>
                          {premiumGratisHoje
                            ? "🔄 Trocar missão (Premium grátis hoje)"
                            : `🔄 Trocar missão (${player.missionRerolls} restante${(player.missionRerolls ?? 0) > 1 ? "s" : ""})`}
                        </Text>
                      </TouchableOpacity>
                    );
                  })()}
              </>
            )}
          </View>
        );
      })}

      {extraMission?.status === "active" && (
        <View style={styles.extraMissionBox}>
          <Pressable
            style={({ pressed }) => [styles.extraStrip, pressed && styles.pressedBtn]}
            onPress={() => setMissionMinimized((value) => !value)}
            accessibilityRole="button"
            accessibilityLabel={`Missão Extra, faltam ${formatRemaining(extraMission.expiresAt)}. Toque para ${missionMinimized ? "abrir" : "fechar"}`}
          >
            <Text style={styles.extraStripText}>⭐ Missão Extra</Text>
            <Text style={styles.missionTimer}>⏱ {formatRemaining(extraMission.expiresAt)}</Text>
            <Text style={styles.rewardXp}>+{extraMission.xpReward} XP</Text>
            <Text style={styles.chevron}>{missionMinimized ? "▼" : "▲"}</Text>
          </Pressable>
          {!missionMinimized && (
            <>
              <View style={styles.missionTopRow}>
                <View style={[styles.missionIcon, styles.missionIconExtra]}>
                  <Text style={styles.missionIconText}>⚡</Text>
                </View>
                <View style={styles.missionTexts}>
                  <Text style={styles.questTitle}>{extraMission.titulo}</Text>
                  <Text style={styles.questMeta}>{extraMission.metaTexto}</Text>
                </View>
              </View>
              <Text style={styles.questDesc}>{extraMission.descricao}</Text>
              <Text style={styles.hintText}>
                +{extraMission.xpReward} XP se concluir • −{extraMission.xpPenalty} XP se o tempo acabar (mínimo 0).
              </Text>
              {!extraMission.startedAt ? (
                <>
                  <Pressable
                    style={({ pressed }) => [styles.giantBtn, pressed && styles.pressedBtn]}
                    onPress={handleStartExtraMission}
                  >
                    <Text style={styles.giantBtnText}>▶ COMEÇAR</Text>
                  </Pressable>
                  <Text style={styles.hintText}>Treine de verdade e conclua no fim. Se já treinou, a espera é de 1 minuto.</Text>
                </>
              ) : Date.now() - extraMission.startedAt < 60_000 ? (
                <>
                  <TouchableOpacity style={[styles.giantBtn, styles.disabledBtn]} disabled>
                    <Text style={styles.giantBtnText}>
                      ⏱️ Treinando… faltam {Math.ceil((60_000 - (Date.now() - extraMission.startedAt)) / 1000)}s
                    </Text>
                  </TouchableOpacity>
                  <Text style={styles.hintText}>Tempo mínimo para confirmar que o treino foi de verdade.</Text>
                </>
              ) : (
                <Pressable
                  style={({ pressed }) => [styles.giantBtn, pressed && styles.pressedBtn]}
                  onPress={handleCompleteExtraMission}
                >
                  <Text style={styles.giantBtnText}>✓ Concluir Extra</Text>
                </Pressable>
              )}
            </>
          )}
        </View>
      )}
      {extraMission?.status === "completed" && (
        <View style={styles.resultBox}>
          <Text style={styles.doneLabel}>⭐ Missão Extra feita ✓</Text>
          {onShareCompleted && (
            <TouchableOpacity
              style={styles.shareBtn}
              onPress={() =>
                onShareCompleted({
                  title: extraMission.titulo,
                  subtitle: "Missão Extra concluída antes do tempo acabar.",
                  stats: [
                    { label: "XP ganho", value: `+${extraMission.xpReward}` },
                    { label: "Nível", value: String(player.nivel) },
                  ],
                })
              }
            >
              <Text style={styles.shareBtnText}>📣 Compartilhar</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
      {extraMission?.status === "expired" && (
        <View style={styles.resultBox}>
          <Text style={styles.warningText}>⭐ Missão Extra expirada. A penalidade já foi resolvida.</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12, paddingVertical: 8 },
  title: { color: "#FFFFFF", fontSize: 28, fontWeight: "900" },
  progressRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  progressText: { color: "#FED7AA", fontSize: 19, fontWeight: "900" },
  dots: { flexDirection: "row", gap: 8 },
  dot: { width: 16, height: 16, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.25)" },
  dotDone: { backgroundColor: "#22C55E" },
  progressBar: { height: 14, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.15)", overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 999, backgroundColor: "#22C55E" },
  card: { backgroundColor: "rgba(30,16,8,0.72)", borderColor: "rgba(251,146,60,0.45)", borderWidth: 2, borderRadius: 20, padding: 14, gap: 10 },
  cardCurrent: { borderColor: "#FB923C", backgroundColor: "rgba(251,146,60,0.16)" },
  cardDone: { opacity: 0.75, borderColor: "rgba(52,211,153,0.75)", backgroundColor: "rgba(6,40,28,0.62)" },
  missionTopRow: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 64 },
  missionIcon: { width: 62, height: 62, flexShrink: 0, borderRadius: 16, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  missionIconExtra: { backgroundColor: "rgba(217,119,6,0.9)", borderColor: "rgba(253,224,71,0.85)" },
  missionIconText: { fontSize: 32 },
  missionTexts: { flex: 1, minWidth: 0, gap: 2 },
  questTitle: { color: "#FFFFFF", fontSize: 20, fontWeight: "900", lineHeight: 24 },
  questMeta: { color: "#FED7AA", fontSize: 15, fontWeight: "700", lineHeight: 19 },
  rewardBox: { flexShrink: 0, alignItems: "flex-end", gap: 1 },
  rewardXp: { color: "#FBBF24", fontSize: 18, fontWeight: "900" },
  rewardCoins: { color: "#E2E8F0", fontSize: 14, fontWeight: "800" },
  chevron: { color: "#CBD5E1", fontSize: 14, fontWeight: "900" },
  questDesc: { color: "#E2E8F0", fontSize: 16, lineHeight: 22 },
  hintText: { color: "#FED7AA", fontSize: 14, fontWeight: "700", lineHeight: 19, textAlign: "center" },
  warningText: { color: "#FBBF24", fontSize: 15, fontWeight: "700", lineHeight: 20 },
  doneLabel: { color: "#34D399", fontSize: 17, fontWeight: "900" },
  giantBtn: { minHeight: 76, backgroundColor: "#EA580C", borderColor: "#FB923C", borderWidth: 2, borderRadius: 20, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, shadowColor: "#EF4444", shadowOpacity: 0.45, shadowRadius: 12, shadowOffset: { width: 0, height: 5 }, elevation: 5 },
  giantBtnText: { color: "#FFFFFF", fontSize: 23, fontWeight: "900", textAlign: "center" },
  completeBtn: { minHeight: 60, backgroundColor: "#EA580C", borderColor: "#FB923C", borderWidth: 2, borderRadius: 16, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  completeBtnText: { color: "#FFFFFF", fontSize: 18, fontWeight: "900", textAlign: "center" },
  disabledBtn: { opacity: 0.5 },
  pressedBtn: { transform: [{ scale: 0.98 }], opacity: 0.92 },
  confirmBox: { gap: 10 },
  confirmQuestion: { color: "#FFFFFF", fontSize: 18, fontWeight: "900" },
  chipsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { flexGrow: 1, flexBasis: 52, minHeight: 56, backgroundColor: "#0F172A", borderColor: "#475569", borderWidth: 2, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  chipActive: { backgroundColor: "#EA580C", borderColor: "#FB923C" },
  chipText: { color: "#E2E8F0", fontSize: 19, fontWeight: "900" },
  chipTextActive: { color: "#FFFFFF" },
  input: { minHeight: 56, backgroundColor: "#0F172A", borderWidth: 2, borderColor: "#475569", borderRadius: 14, paddingHorizontal: 14, color: "#FFFFFF", fontSize: 17 },
  proofBtn: { minHeight: 60, borderWidth: 2, borderColor: "#34D399", borderRadius: 14, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  proofBtnText: { color: "#6EE7B7", fontSize: 16, fontWeight: "900", textAlign: "center" },
  shareBtn: { minHeight: 56, alignSelf: "stretch", borderWidth: 2, borderColor: "#22D3EE", borderRadius: 14, paddingHorizontal: 14, alignItems: "center", justifyContent: "center" },
  shareBtnText: { color: "#67E8F9", fontSize: 17, fontWeight: "900" },
  textBtn: { minHeight: 56, alignItems: "center", justifyContent: "center" },
  cancelText: { color: "#CBD5E1", fontSize: 16, fontWeight: "800", textAlign: "center" },
  extraMissionBox: { backgroundColor: "rgba(245,158,11,0.14)", borderColor: "#F59E0B", borderWidth: 2, borderStyle: "dashed", borderRadius: 18, padding: 12, gap: 10 },
  extraStrip: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56 },
  extraStripText: { flex: 1, color: "#FDE68A", fontSize: 18, fontWeight: "900" },
  missionTimer: { color: "#FDE68A", fontSize: 18, fontWeight: "900", fontVariant: ["tabular-nums"] },
  resultBox: { backgroundColor: "rgba(15,23,42,0.78)", borderColor: "rgba(52,211,153,0.5)", borderWidth: 2, borderRadius: 16, padding: 12, gap: 10 },
});
