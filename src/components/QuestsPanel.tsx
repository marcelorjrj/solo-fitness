import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import {
  completeQuestWithRewards,
  generateInstantQuest,
  getHunterRankTitle,
  getXpForNextLevel,
  PlayerRPGState,
  Quest,
  RPGItem,
} from "../services/rpgSystem";
import { ExerciseContext, ExerciseEquipment, GeneratedWorkout, generateWorkout } from "../services/exerciseCatalog";
import {
  completeExtraDailyMission,
  PlayerWithExtraMission,
  reconcileExtraDailyMission,
} from "../services/extraDailyMission";

interface QuestsPanelProps {
  player: PlayerRPGState;
  onUpdatePlayer: (
    nextState: PlayerRPGState,
    feedback: { droppedItem: RPGItem | null; leveledUp: boolean; aviso?: string }
  ) => void;
}

const CONTEXT_OPTIONS: Array<{ value: ExerciseContext; label: string }> = [
  { value: "todos", label: "Completo" },
  { value: "superior", label: "Superior" },
  { value: "inferior", label: "Inferior" },
  { value: "cardio", label: "Cardio" },
  { value: "mobilidade", label: "Mobilidade" },
];
const EQUIPMENT_OPTIONS: Array<{ value: ExerciseEquipment | "qualquer"; label: string }> = [
  { value: "qualquer", label: "Qualquer equipamento" },
  { value: "peso_corporal", label: "Peso corporal" },
  { value: "halteres", label: "Halteres" },
  { value: "barra_anilhas", label: "Barra" },
  { value: "elastico", label: "Elástico" },
  { value: "polia_maquina", label: "Polia/máquina" },
  { value: "rua_pista", label: "Rua/pista" },
];

function formatRemaining(deadline?: number): string {
  if (!deadline || !Number.isFinite(deadline)) return "--:--";
  const remaining = Math.max(0, deadline - Date.now());
  const hours = Math.floor(remaining / 3_600_000);
  const minutes = Math.floor((remaining % 3_600_000) / 60_000);
  const seconds = Math.floor((remaining % 60_000) / 1_000);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function QuestsPanel({ player, onUpdatePlayer }: QuestsPanelProps) {
  const [, setTick] = useState(0);
  const [context, setContext] = useState<ExerciseContext>("todos");
  const [equipment, setEquipment] = useState<ExerciseEquipment | "qualquer">("qualquer");
  const [workout, setWorkout] = useState<GeneratedWorkout | null>(null);
  const [missionMinimized, setMissionMinimized] = useState(false);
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

  function handleConcluirQuest(quest: Quest) {
    const { nextState, droppedItem, leveledUp } = completeQuestWithRewards(player, quest.id);
    onUpdatePlayer(nextState, { droppedItem, leveledUp });
  }

  function handleGerarInstantanea() {
    if (player.desafioInstantaneoAtivo) return;
    const nova = generateInstantQuest(player.nivel);
    onUpdatePlayer({ ...player, desafioInstantaneoAtivo: nova }, {
      droppedItem: null,
      leveledUp: false,
      aviso: `[MISSÃO URGENTE] ${nova.titulo} iniciada!`,
    });
  }

  function handleGenerateWorkout() {
    const generated = generateWorkout({
      nivel: player.nivel,
      rankTitle: getHunterRankTitle(player.nivel),
      contexto: context,
      equipamento: equipment,
      recentExerciseIds: player.recentExerciseIds,
    });
    setWorkout(generated);
    onUpdatePlayer({ ...player, recentExerciseIds: generated.recentExerciseIds }, {
      droppedItem: null,
      leveledUp: false,
      aviso: generated.aviso || `Treino gerado com ${generated.exercicios.length} exercícios variados.`,
    });
  }

  function handleCompleteExtraMission() {
    const result = completeExtraDailyMission(player as PlayerWithExtraMission);
    onUpdatePlayer(result.state as PlayerRPGState, {
      droppedItem: null,
      leveledUp: result.state.nivel > player.nivel,
      aviso: result.message,
    });
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>SISTEMA DE MISSÕES</Text>
        <Text style={styles.levelBadge}>NV. {player.nivel} • {player.xp}/{xpProximo} XP • {player.moedas} MOEDAS</Text>
      </View>

      {extraMission?.status === "active" && (
        <View style={styles.extraMissionBox}>
          <View style={styles.missionHeader}>
            <Text style={styles.sectionLabel}>⚡ MISSÃO EXTRA DO SISTEMA</Text>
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
              <TouchableOpacity style={styles.completeBtn} onPress={handleCompleteExtraMission}>
                <Text style={styles.completeBtnText}>Concluir Missão Extra</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      )}
      {extraMission?.status === "completed" && (
        <View style={styles.resultBox}><Text style={styles.doneLabel}>✓ Missão Extra concluída hoje</Text></View>
      )}
      {extraMission?.status === "expired" && (
        <View style={styles.resultBox}><Text style={styles.warningText}>Missão Extra expirada. A penalidade já foi resolvida.</Text></View>
      )}

      <View style={styles.workoutBox}>
        <Text style={styles.sectionLabel}>CATÁLOGO DE TREINOS • {getHunterRankTitle(player.nivel)}</Text>
        <Text style={styles.mutedText}>Escolha contexto e equipamento. Exercícios recentes são evitados quando há alternativas.</Text>
        <View style={styles.optionsRow}>
          {CONTEXT_OPTIONS.map((option) => (
            <TouchableOpacity key={option.value} style={[styles.filterChip, context === option.value && styles.filterChipActive]} onPress={() => setContext(option.value)}>
              <Text style={[styles.filterText, context === option.value && styles.filterTextActive]}>{option.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.optionsRow}>
          {EQUIPMENT_OPTIONS.map((option) => (
            <TouchableOpacity key={option.value} style={[styles.filterChip, equipment === option.value && styles.filterChipActive]} onPress={() => setEquipment(option.value)}>
              <Text style={[styles.filterText, equipment === option.value && styles.filterTextActive]}>{option.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity style={styles.generateBtn} onPress={handleGenerateWorkout}>
          <Text style={styles.completeBtnText}>Gerar treino variado</Text>
        </TouchableOpacity>
        {workout && (
          <View style={styles.workoutList}>
            {workout.aviso && <Text style={styles.warningText}>{workout.aviso}</Text>}
            {workout.exercicios.map(({ exercicio, series, repeticoes, duracaoSegundos, descansoSegundos }) => (
              <View key={exercicio.id} style={styles.exerciseCard}>
                <Text style={styles.questTitle}>{exercicio.nome}</Text>
                <Text style={styles.questMeta}>{exercicio.grupoMuscular} • {exercicio.equipamento.replace(/_/g, " ")} • Rank {exercicio.rankMinimo}+</Text>
                <Text style={styles.questDesc}>{duracaoSegundos ? `${Math.floor(duracaoSegundos / 60)} min` : `${series} séries × ${repeticoes} repetições`} • descanso {descansoSegundos}s</Text>
                <Text style={styles.questDesc}>{exercicio.descricao}</Text>
              </View>
            ))}
          </View>
        )}
      </View>

      <View style={styles.instantBox}>
        <View style={styles.instantTop}>
          <Text style={styles.sectionLabel}>DESAFIO NA HORA</Text>
          {player.desafioInstantaneoAtivo ? (
            <Text style={styles.timerText}>Tempo: {formatRemaining(player.desafioInstantaneoAtivo.expiraEm)}</Text>
          ) : (
            <TouchableOpacity style={styles.urgentBtn} onPress={handleGerarInstantanea}>
              <Text style={styles.urgentBtnText}>+ Gerar Missão na Hora</Text>
            </TouchableOpacity>
          )}
        </View>
        {player.desafioInstantaneoAtivo ? (
          <View style={styles.cardHighlight}>
            <Text style={styles.questTitle}>{player.desafioInstantaneoAtivo.titulo}</Text>
            <Text style={styles.questMeta}>{player.desafioInstantaneoAtivo.metaTexto}</Text>
            <Text style={styles.questDesc}>{player.desafioInstantaneoAtivo.descricao}</Text>
            <TouchableOpacity style={styles.completeBtn} onPress={() => handleConcluirQuest(player.desafioInstantaneoAtivo!)}>
              <Text style={styles.completeBtnText}>Concluir Missão Urgente</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <Text style={styles.mutedText}>Nenhuma missão urgente ativa. Gere uma para chance maior de drop.</Text>
        )}
      </View>

      <Text style={styles.sectionLabel}>DESAFIOS DIÁRIOS (FALHA REDUZ STATUS ALEATÓRIO)</Text>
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
              <Text style={styles.doneLabel}>
                {isCoachPrescription && quest.xpRecompensa === 0
                  ? "✓ ENVIADA — AGUARDANDO AVALIAÇÃO DO PROFESSOR"
                  : "✓ CONCLUÍDA HOJE"}
              </Text>
            ) : isCoachPrescription ? (
              <Text style={styles.warningText}>Execute e envie na aba Guilda → Professor & séries.</Text>
            ) : (
              <TouchableOpacity style={styles.completeBtn} onPress={() => handleConcluirQuest(quest)}>
                <Text style={styles.completeBtnText}>Marcar como Concluída</Text>
              </TouchableOpacity>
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
  workoutBox: { backgroundColor: "#0F172A", borderColor: "#00E5FF", borderWidth: 1, borderRadius: 10, padding: 12, gap: 9 },
  optionsRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  filterChip: { backgroundColor: "#111827", borderColor: "#334155", borderWidth: 1, paddingHorizontal: 9, paddingVertical: 7, borderRadius: 16 },
  filterChipActive: { backgroundColor: "#164E63", borderColor: "#22D3EE" },
  filterText: { color: "#CBD5E1", fontSize: 11, fontWeight: "600" },
  filterTextActive: { color: "#FFFFFF" },
  generateBtn: { backgroundColor: "#0891B2", paddingVertical: 10, borderRadius: 7, alignItems: "center" },
  workoutList: { gap: 7 },
  exerciseCard: { backgroundColor: "#111827", borderColor: "#334155", borderWidth: 1, borderRadius: 8, padding: 10, gap: 4 },
  instantBox: { backgroundColor: "#1E1B4B", borderColor: "#6366F1", borderWidth: 1, borderRadius: 10, padding: 12, gap: 8 },
  instantTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionLabel: { color: "#CBD5E1", fontSize: 12, fontWeight: "700", letterSpacing: 0.6 },
  timerText: { color: "#FBBF24", fontSize: 12, fontWeight: "800" },
  urgentBtn: { backgroundColor: "#4F46E5", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
  urgentBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  card: { backgroundColor: "#111827", borderColor: "#374151", borderWidth: 1, borderRadius: 10, padding: 12, gap: 6 },
  cardHighlight: { backgroundColor: "#1F2937", borderColor: "#818CF8", borderWidth: 1, borderRadius: 8, padding: 10, gap: 6 },
  cardDone: { opacity: 0.65, borderColor: "#10B981" },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  questTitle: { color: "#F9FAFB", fontSize: 15, fontWeight: "700" },
  rewardText: { color: "#34D399", fontSize: 12, fontWeight: "700" },
  questMeta: { color: "#93C5FD", fontSize: 13, fontWeight: "600" },
  questDesc: { color: "#9CA3AF", fontSize: 12 },
  mutedText: { color: "#9CA3AF", fontSize: 12 },
  warningText: { color: "#FBBF24", fontSize: 12 },
  doneLabel: { color: "#34D399", fontSize: 12, fontWeight: "800", marginTop: 4 },
  completeBtn: { backgroundColor: "#2563EB", paddingVertical: 8, borderRadius: 6, alignItems: "center", marginTop: 4 },
  completeBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
});
