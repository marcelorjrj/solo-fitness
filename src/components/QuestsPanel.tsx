import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import {
  completeQuestWithRewards,
  generateInstantQuest,
  getXpForNextLevel,
  PlayerRPGState,
  Quest,
  RPGItem,
} from "../services/rpgSystem";

interface QuestsPanelProps {
  player: PlayerRPGState;
  onUpdatePlayer: (
    nextState: PlayerRPGState,
    feedback: { droppedItem: RPGItem | null; leveledUp: boolean; aviso?: string }
  ) => void;
}

function formatRemaining(expiraEm?: number): string {
  if (!expiraEm) return "";
  const diff = Math.max(0, expiraEm - Date.now());
  const min = Math.floor(diff / 60000);
  const seg = Math.floor((diff % 60000) / 1000);
  return `${String(min).padStart(2, "0")}:${String(seg).padStart(2, "0")}`;
}

export function QuestsPanel({ player, onUpdatePlayer }: QuestsPanelProps) {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!player.desafioInstantaneoAtivo?.expiraEm) return;
    const timer = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(timer);
  }, [player.desafioInstantaneoAtivo?.expiraEm]);

  const xpProximo = getXpForNextLevel(player.nivel);

  function handleConcluirQuest(quest: Quest) {
    const { nextState, droppedItem, leveledUp } = completeQuestWithRewards(player, quest.id);
    onUpdatePlayer(nextState, { droppedItem, leveledUp });
  }

  function handleGerarInstantanea() {
    if (player.desafioInstantaneoAtivo) return;
    const nova = generateInstantQuest(player.nivel);
    const nextState: PlayerRPGState = {
      ...player,
      desafioInstantaneoAtivo: nova,
    };
    onUpdatePlayer(nextState, {
      droppedItem: null,
      leveledUp: false,
      aviso: `[MISSÃO URGENTE] ${nova.titulo} iniciada!`,
    });
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>SISTEMA DE MISSÕES</Text>
        <Text style={styles.levelBadge}>
          NV. {player.nivel} • {player.xp}/{xpProximo} XP • {player.moedas} MOEDAS
        </Text>
      </View>

      {/* Desafio na Hora */}
      <View style={styles.instantBox}>
        <View style={styles.instantTop}>
          <Text style={styles.sectionLabel}>DESAFIO NA HORA</Text>
          {player.desafioInstantaneoAtivo ? (
            <Text style={styles.timerText}>
              Tempo: {formatRemaining(player.desafioInstantaneoAtivo.expiraEm)}
            </Text>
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
            <TouchableOpacity
              style={styles.completeBtn}
              onPress={() => handleConcluirQuest(player.desafioInstantaneoAtivo!)}
            >
              <Text style={styles.completeBtnText}>Concluir Missão Urgente</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <Text style={styles.mutedText}>
            Nenhuma missão urgente ativa. Gere uma para chance maior de drop.
          </Text>
        )}
      </View>

      {/* Desafios Diários */}
      <Text style={styles.sectionLabel}>DESAFIOS DIÁRIOS (FALHA REDUZ STATUS ALEATÓRIO)</Text>
      {player.desafiosDiarios.map((quest) => (
        <View key={quest.id} style={[styles.card, quest.concluida && styles.cardDone]}>
          <View style={styles.cardHeader}>
            <Text style={styles.questTitle}>{quest.titulo}</Text>
            <Text style={styles.rewardText}>
              +{quest.xpRecompensa} XP • +{quest.moedasRecompensa}g
            </Text>
          </View>
          <Text style={styles.questMeta}>{quest.metaTexto}</Text>
          <Text style={styles.questDesc}>{quest.descricao}</Text>

          {quest.concluida ? (
            <Text style={styles.doneLabel}>✓ CONCLUÍDA HOJE</Text>
          ) : (
            <TouchableOpacity
              style={styles.completeBtn}
              onPress={() => handleConcluirQuest(quest)}
            >
              <Text style={styles.completeBtnText}>Marcar como Concluída</Text>
            </TouchableOpacity>
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12, paddingVertical: 8 },
  headerRow: { gap: 4 },
  title: { color: "#FFFFFF", fontSize: 18, fontWeight: "800", letterSpacing: 1 },
  levelBadge: { color: "#38BDF8", fontSize: 13, fontWeight: "700" },
  instantBox: {
    backgroundColor: "#1E1B4B",
    borderColor: "#6366F1",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 8,
  },
  instantTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sectionLabel: { color: "#CBD5E1", fontSize: 12, fontWeight: "700", letterSpacing: 0.6 },
  timerText: { color: "#FBBF24", fontSize: 12, fontWeight: "800" },
  urgentBtn: {
    backgroundColor: "#4F46E5",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  urgentBtnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  card: {
    backgroundColor: "#111827",
    borderColor: "#374151",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 6,
  },
  cardHighlight: {
    backgroundColor: "#1F2937",
    borderColor: "#818CF8",
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    gap: 6,
  },
  cardDone: { opacity: 0.65, borderColor: "#10B981" },
  cardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  questTitle: { color: "#F9FAFB", fontSize: 15, fontWeight: "700" },
  rewardText: { color: "#34D399", fontSize: 12, fontWeight: "700" },
  questMeta: { color: "#93C5FD", fontSize: 13, fontWeight: "600" },
  questDesc: { color: "#9CA3AF", fontSize: 12 },
  mutedText: { color: "#9CA3AF", fontSize: 12 },
  doneLabel: { color: "#34D399", fontSize: 12, fontWeight: "800", marginTop: 4 },
  completeBtn: {
    backgroundColor: "#2563EB",
    paddingVertical: 8,
    borderRadius: 6,
    alignItems: "center",
    marginTop: 4,
  },
  completeBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
});
