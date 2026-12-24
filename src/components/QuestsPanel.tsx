import React, { useEffect, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from "react-native";
import {
  completeQuestWithRewards,
  generateDailyQuests,
  getXpForNextLevel,
  PlayerRPGState,
  questMinSeconds,
  Quest,
  RPGItem,
} from "../services/rpgSystem";
import { pickAndUploadPhoto } from "../services/photoUpload";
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

function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function QuestsPanel({ player, isPremium = false, onUpdatePlayer, onShareCompleted }: QuestsPanelProps) {
  const [, setTick] = useState(0);
  const [missionMinimized, setMissionMinimized] = useState(false);
  const [confirmingQuestId, setConfirmingQuestId] = useState<string | null>(null);
  const [resultado, setResultado] = useState("");
  const [proofAttached, setProofAttached] = useState(false);
  const [proofBusy, setProofBusy] = useState(false);
  const [proofError, setProofError] = useState<string | null>(null);
  const xpProximo = getXpForNextLevel(player.nivel);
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
    });
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Missões do dia</Text>
        <Text style={styles.levelBadge}>NV. {player.nivel} • {player.xp}/{xpProximo} XP • {player.moedas} MOEDAS</Text>
      </View>

      {extraMission?.status === "active" && (
        <View style={styles.extraMissionBox}>
          <View style={styles.missionHeader}>
            <Text style={styles.sectionLabel}>⚡ MISSÃO EXTRA</Text>
            <TouchableOpacity onPress={() => setMissionMinimized((value) => !value)}>
              <Text style={styles.minimizeText}>{missionMinimized ? "Expandir" : "Minimizar"}</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.missionTimer}>⏱ Tempo restante: {formatRemaining(extraMission.expiresAt)}</Text>
          {!missionMinimized && (
            <>
              <Text style={styles.questTitle}>{extraMission.titulo}</Text>
              <Text style={styles.questMeta}>{extraMission.metaTexto}</Text>
              <Text style={styles.questDesc}>{extraMission.descricao}</Text>
              <Text style={styles.rewardText}>Recompensa: +{extraMission.xpReward} XP • Falha: -{extraMission.xpPenalty} XP (mínimo 0)</Text>
              {!extraMission.startedAt ? (
                <>
                  <Text style={styles.questDesc}>
                    Aperte Começar, treine de verdade e conclua no fim. (Se já treinou, a espera é de 1 minuto.)
                  </Text>
                  <TouchableOpacity style={styles.completeBtn} onPress={handleStartExtraMission}>
                    <Text style={styles.completeBtnText}>▶ Começar Missão Extra</Text>
                  </TouchableOpacity>
                </>
              ) : Date.now() - extraMission.startedAt < 60_000 ? (
                <>
                  <TouchableOpacity style={[styles.completeBtn, styles.disabledBtn]} disabled>
                    <Text style={styles.completeBtnText}>
                      ⏱️ Treinando... faltam {Math.ceil((60_000 - (Date.now() - extraMission.startedAt)) / 1000)}s para concluir
                    </Text>
                  </TouchableOpacity>
                  <Text style={styles.questDesc}>A gente espera um pouquinho pra confirmar que o treino foi de verdade.</Text>
                </>
              ) : (
                <TouchableOpacity style={styles.completeBtn} onPress={handleCompleteExtraMission}>
                  <Text style={styles.completeBtnText}>Concluir Missão Extra</Text>
                </TouchableOpacity>
              )}
            </>
          )}
        </View>
      )}
      {extraMission?.status === "completed" && (
        <View style={styles.resultBox}>
          <Text style={styles.doneLabel}>✓ Missão Extra concluída hoje</Text>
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
        <View style={styles.resultBox}><Text style={styles.warningText}>Missão Extra expirada. A penalidade já foi resolvida.</Text></View>
      )}

      <Text style={styles.sectionLabel}>DESAFIOS DIÁRIOS</Text>
      {player.desafiosDiarios.map((quest) => {
        const isCoachPrescription = quest.id.startsWith("coach-prescription-");
        return (
          <View key={quest.id} style={[styles.card, quest.concluida && styles.cardDone]}>
            <View style={styles.cardHeader}>
              <Text style={styles.questTitle}>{quest.titulo}</Text>
              <Text style={styles.rewardText}>+{quest.xpRecompensa} XP • +{quest.moedasRecompensa}g</Text>
            </View>
            <Text style={styles.questMeta}>{quest.metaTexto}</Text>
            <Text style={styles.questDesc}>{quest.descricao}</Text>
            {quest.concluida ? (
              <>
                <Text style={styles.doneLabel}>
                  {isCoachPrescription && quest.xpRecompensa === 0
                    ? "✓ ENVIADA — AGUARDANDO AVALIAÇÃO DO PROFESSOR"
                    : `✓ CONCLUÍDA HOJE${quest.verifiedProof ? " • ✅ Treino verificado" : ""}${quest.resultadoInformado ? ` • Você fez: ${quest.resultadoInformado}` : ""}`}
                </Text>
                {onShareCompleted && !(isCoachPrescription && quest.xpRecompensa === 0) && (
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
                )}
              </>
            ) : isCoachPrescription ? (
              <Text style={styles.warningText}>Execute e envie em Guilda → Professor e séries.</Text>
            ) : confirmingQuestId === quest.id ? (
              <View style={styles.confirmBox}>
                <Text style={styles.questDesc}>
                  {quest.categoria === "cardio" ? "Quantos minutos você fez?" : "Quantas repetições você fez no total?"}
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
                  placeholderTextColor="#64748B"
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
                        : "📷 Anexar foto do treino (+20% XP)"}
                  </Text>
                </TouchableOpacity>
                {proofError && <Text style={styles.warningText}>{proofError}</Text>}
                <TouchableOpacity
                  style={[styles.completeBtn, !resultado.trim() && styles.disabledBtn]}
                  disabled={!resultado.trim()}
                  onPress={() => handleConcluirQuest(quest)}
                >
                  <Text style={styles.completeBtnText}>Confirmar conclusão</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => { setConfirmingQuestId(null); setResultado(""); setProofAttached(false); }}>
                  <Text style={styles.cancelText}>Voltar</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                {!quest.startedAt ? (
                  <>
                    <Text style={styles.questDesc}>
                      Aperte Começar, treine de verdade e conclua no fim. (Se já treinou, a espera é curtinha.)
                    </Text>
                    <TouchableOpacity style={styles.completeBtn} onPress={() => handleStartQuest(quest)}>
                      <Text style={styles.completeBtnText}>▶ Começar missão</Text>
                    </TouchableOpacity>
                  </>
                ) : Date.now() - quest.startedAt < questMinSeconds(quest) * 1000 ? (
                  <>
                    <TouchableOpacity style={[styles.completeBtn, styles.disabledBtn]} disabled>
                      <Text style={styles.completeBtnText}>
                        ⏱️ Treinando... faltam{" "}
                        {Math.ceil((questMinSeconds(quest) * 1000 - (Date.now() - quest.startedAt)) / 1000)}s
                        para concluir
                      </Text>
                    </TouchableOpacity>
                    <Text style={styles.questDesc}>A gente espera um pouquinho pra confirmar que o treino foi de verdade.</Text>
                  </>
                ) : (
                  <TouchableOpacity style={styles.completeBtn} onPress={() => setConfirmingQuestId(quest.id)}>
                    <Text style={styles.completeBtnText}>Marcar como Concluída</Text>
                  </TouchableOpacity>
                )}
                {(() => {
                  const premiumGratisHoje =
                    isPremium && player.premiumRerollDateKey !== todayKey();
                  if (!premiumGratisHoje && (player.missionRerolls ?? 0) <= 0) return null;
                  return (
                    <TouchableOpacity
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
                          : `🔄 Trocar esta missão (${player.missionRerolls} restante${(player.missionRerolls ?? 0) > 1 ? "s" : ""})`}
                      </Text>
                    </TouchableOpacity>
                  );
                })()}
              </>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12, paddingVertical: 8 },
  headerRow: { gap: 4 },
  title: { color: "#FFFFFF", fontSize: 18, fontWeight: "800", letterSpacing: 1 },
  levelBadge: { color: "#38BDF8", fontSize: 13, fontWeight: "700" },
  extraMissionBox: { backgroundColor: "#172554", borderColor: "#FBBF24", borderWidth: 2, borderRadius: 10, padding: 13, gap: 7 },
  missionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  missionTimer: { color: "#FBBF24", fontSize: 15, fontWeight: "900" },
  minimizeText: { color: "#BAE6FD", fontSize: 12, fontWeight: "700" },
  resultBox: { backgroundColor: "#111827", borderColor: "#334155", borderWidth: 1, borderRadius: 8, padding: 10 },
  sectionLabel: { color: "#CBD5E1", fontSize: 12, fontWeight: "700", letterSpacing: 0.6 },
  card: { backgroundColor: "#111827", borderColor: "#374151", borderWidth: 1, borderRadius: 10, padding: 12, gap: 6 },
  cardDone: { opacity: 0.65, borderColor: "#10B981" },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  questTitle: { color: "#F9FAFB", fontSize: 15, fontWeight: "700" },
  rewardText: { color: "#34D399", fontSize: 12, fontWeight: "700" },
  questMeta: { color: "#93C5FD", fontSize: 13, fontWeight: "600" },
  questDesc: { color: "#9CA3AF", fontSize: 12 },
  warningText: { color: "#FBBF24", fontSize: 12 },
  doneLabel: { color: "#34D399", fontSize: 12, fontWeight: "800", marginTop: 4 },
  completeBtn: { backgroundColor: "#2563EB", paddingVertical: 13, paddingHorizontal: 10, borderRadius: 8, alignItems: "center", marginTop: 4 },
  completeBtnText: { color: "#FFFFFF", fontSize: 15, fontWeight: "800", textAlign: "center" },
  proofBtn: { borderWidth: 1, borderColor: "#34D399", borderRadius: 8, paddingVertical: 13, paddingHorizontal: 10, alignItems: "center" },
  proofBtnText: { color: "#6EE7B7", fontSize: 14, fontWeight: "800", textAlign: "center" },
  shareBtn: { alignSelf: "flex-start", borderWidth: 1, borderColor: "#22D3EE", paddingHorizontal: 12, paddingVertical: 7, borderRadius: 7, marginTop: 6 },
  shareBtnText: { color: "#67E8F9", fontSize: 12, fontWeight: "800" },
  confirmBox: { gap: 8, marginTop: 4 },
  input: { backgroundColor: "#0F172A", borderWidth: 1, borderColor: "#334155", borderRadius: 7, paddingHorizontal: 11, paddingVertical: 9, color: "#FFFFFF", fontSize: 14 },
  disabledBtn: { opacity: 0.45 },
  cancelText: { color: "#94A3B8", fontSize: 13, fontWeight: "700", textAlign: "center", paddingVertical: 4 },
  chipsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexGrow: 1,
    flexBasis: 52,
    backgroundColor: "#0F172A",
    borderColor: "#334155",
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
  },
  chipActive: { backgroundColor: "#2563EB", borderColor: "#60A5FA" },
  chipText: { color: "#E2E8F0", fontSize: 16, fontWeight: "900" },
  chipTextActive: { color: "#FFFFFF" },
});
