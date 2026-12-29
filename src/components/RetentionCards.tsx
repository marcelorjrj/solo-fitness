import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

export interface WeeklyEventCardData {
  titulo: string;
  descricao: string;
  bonusPct: number;
}

export interface SeasonCardData {
  titulo: string;
  diasRestantes: number;
  /** Selo já coletado (ex.: mês da temporada anterior), se houver. */
  selo?: string | null;
  /** Mês virou e há XP da temporada passada para coletar o selo. */
  canClaimSeal?: boolean;
  onClaimSeal?: () => void;
}

export interface StreakBrokenCardData {
  /** Dias de ofensiva que estão em risco. */
  streakDays: number;
  /** Congelamentos que a pessoa já tem. */
  freezes: number;
  /** Preço do congelamento em moedas (loja). */
  freezePrice: number;
  moedas: number;
  onUseFreeze: () => void;
  onBuyFreeze: () => void;
  onDismiss: () => void;
}

/**
 * Cards de retenção do Início: evento da semana (+XP na categoria),
 * temporada mensal (dias restantes e selo coletável) e aviso de ofensiva
 * quebrada com resgate por congelamento. Só apresentação: as regras e a
 * persistência vivem na SoloRpgScreen. Botões grandes (minHeight 48)
 * para quem tem pouca prática com celular.
 */
export function RetentionCards({
  weeklyEvent,
  season,
  streakBroken,
}: {
  weeklyEvent?: WeeklyEventCardData | null;
  season?: SeasonCardData | null;
  streakBroken?: StreakBrokenCardData | null;
}) {
  if (!weeklyEvent && !season && !streakBroken) return null;
  return (
    <View style={styles.wrap}>
      {streakBroken ? (
        <View style={[styles.card, styles.cardStreak]}>
          <Text style={styles.cardTitle}>💔 Sua ofensiva quebrou</Text>
          <Text style={styles.body}>
            Você ficou dias sem treinar e sua ofensiva de {streakBroken.streakDays}{" "}
            {streakBroken.streakDays === 1 ? "dia" : "dias"} está em risco. Use um congelamento
            para salvar a ofensiva e treine hoje para continuar.
          </Text>
          {streakBroken.freezes > 0 ? (
            <TouchableOpacity
              style={[styles.btn, styles.btnStreak]}
              onPress={streakBroken.onUseFreeze}
              accessibilityRole="button"
              accessibilityLabel="Usar congelamento para salvar a ofensiva"
            >
              <Text style={styles.btnText}>
                🧊 Usar congelamento (você tem {streakBroken.freezes})
              </Text>
            </TouchableOpacity>
          ) : streakBroken.moedas >= streakBroken.freezePrice ? (
            <TouchableOpacity
              style={[styles.btn, styles.btnStreak]}
              onPress={streakBroken.onBuyFreeze}
              accessibilityRole="button"
              accessibilityLabel="Comprar congelamento com moedas e salvar a ofensiva"
            >
              <Text style={styles.btnText}>
                🧊 Salvar por {streakBroken.freezePrice} moedas (você tem {streakBroken.moedas})
              </Text>
            </TouchableOpacity>
          ) : (
            <Text style={styles.body}>
              Um congelamento custa {streakBroken.freezePrice} moedas na loja (você tem{" "}
              {streakBroken.moedas}). Treine hoje e comece uma nova ofensiva!
            </Text>
          )}
          <TouchableOpacity
            style={styles.btnGhost}
            onPress={streakBroken.onDismiss}
            accessibilityRole="button"
            accessibilityLabel="Agora não, fechar aviso da ofensiva"
          >
            <Text style={styles.btnGhostText}>Agora não</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {weeklyEvent ? (
        <View style={[styles.card, styles.cardEvent]}>
          <Text style={styles.cardTitle}>🎉 Evento da semana: {weeklyEvent.titulo}</Text>
          <Text style={styles.body}>{weeklyEvent.descricao}</Text>
          <Text style={styles.bonus}>
            Bônus ativo: +{weeklyEvent.bonusPct}% de XP nas missões e corridas dessa categoria,
            a semana toda.
          </Text>
        </View>
      ) : null}

      {season ? (
        <View style={[styles.card, styles.cardSeason]}>
          <Text style={styles.cardTitle}>🏆 {season.titulo}</Text>
          <Text style={styles.body}>
            {season.diasRestantes <= 0
              ? "Último dia da temporada! Treine hoje para fechar o mês no topo."
              : `Faltam ${season.diasRestantes} ${season.diasRestantes === 1 ? "dia" : "dias"} para a temporada acabar. Quem treina no mês disputa o selo dos melhores da região.`}
          </Text>
          {season.selo ? <Text style={styles.bonus}>🎖️ Seu selo: {season.selo}</Text> : null}
          {season.canClaimSeal && season.onClaimSeal ? (
            <TouchableOpacity
              style={[styles.btn, styles.btnSeason]}
              onPress={season.onClaimSeal}
              accessibilityRole="button"
              accessibilityLabel="Coletar selo da temporada passada"
            >
              <Text style={styles.btnText}>🎖️ Coletar selo da temporada passada</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 8 },
  cardStreak: { backgroundColor: "rgba(80,20,20,0.55)", borderColor: "rgba(248,113,113,0.6)" },
  cardEvent: { backgroundColor: "rgba(76,29,149,0.45)", borderColor: "rgba(192,132,252,0.6)" },
  cardSeason: { backgroundColor: "rgba(120,83,9,0.42)", borderColor: "rgba(251,191,36,0.6)" },
  cardTitle: { color: "#FFFFFF", fontSize: 16, fontWeight: "900", lineHeight: 21 },
  body: { color: "#E2E8F0", fontSize: 14, lineHeight: 19 },
  bonus: { color: "#FDE68A", fontSize: 14, fontWeight: "800", lineHeight: 19 },
  btn: {
    borderRadius: 12,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  btnStreak: { backgroundColor: "#0284C7" },
  btnSeason: { backgroundColor: "#B45309" },
  btnText: { color: "#FFFFFF", fontSize: 15, fontWeight: "900", textAlign: "center" },
  btnGhost: {
    borderRadius: 12,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "rgba(226,232,240,0.4)",
  },
  btnGhostText: { color: "#E2E8F0", fontSize: 14, fontWeight: "800" },
});
