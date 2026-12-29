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
 * Faixa compacta do Início: evento da semana, temporada e ofensiva
 * quebrada em ícone + número, sem texto longo. A única descrição curta
 * mantida é a da ofensiva quebrada (consequência + próximo passo).
 * Regras e persistência vivem na SoloRpgScreen; botões >= 56.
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
        <View style={[styles.strip, styles.stripStreak]}>
          <Text style={styles.stripTitle}>
            💔 Ofensiva de {streakBroken.streakDays}{" "}
            {streakBroken.streakDays === 1 ? "dia" : "dias"} em risco
          </Text>
          <Text style={styles.body}>Salve a ofensiva e treine hoje para continuar.</Text>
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
              Congelamento: {streakBroken.freezePrice} moedas na loja (você tem{" "}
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
        <View style={[styles.strip, styles.stripEvent]}>
          <Text style={styles.stripLine}>
            🎉 {weeklyEvent.titulo} · <Text style={styles.bonus}>+{weeklyEvent.bonusPct}% XP</Text>
          </Text>
        </View>
      ) : null}

      {season ? (
        <View style={[styles.strip, styles.stripSeason]}>
          <Text style={styles.stripLine}>
            🏆 {season.titulo} ·{" "}
            {season.diasRestantes <= 0
              ? "último dia"
              : `${season.diasRestantes} ${season.diasRestantes === 1 ? "dia" : "dias"}`}
            {season.selo ? ` · 🎖️ ${season.selo}` : ""}
          </Text>
          {season.canClaimSeal && season.onClaimSeal ? (
            <TouchableOpacity
              style={[styles.btn, styles.btnSeason]}
              onPress={season.onClaimSeal}
              accessibilityRole="button"
              accessibilityLabel="Coletar selo da temporada passada"
            >
              <Text style={styles.btnText}>🎖️ Coletar selo da temporada</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  strip: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 12, gap: 8, minHeight: 56, justifyContent: "center" },
  stripStreak: { backgroundColor: "rgba(80,20,20,0.55)", borderColor: "rgba(248,113,113,0.6)" },
  stripEvent: { backgroundColor: "rgba(76,29,149,0.40)", borderColor: "rgba(192,132,252,0.55)" },
  stripSeason: { backgroundColor: "rgba(120,83,9,0.38)", borderColor: "rgba(251,191,36,0.55)" },
  stripTitle: { color: "#FFFFFF", fontSize: 18, fontWeight: "900", lineHeight: 23 },
  stripLine: { color: "#FFFFFF", fontSize: 16, fontWeight: "800", lineHeight: 21 },
  body: { color: "#E2E8F0", fontSize: 15, lineHeight: 20 },
  bonus: { color: "#FDE68A", fontWeight: "900" },
  btn: {
    borderRadius: 14,
    minHeight: 56,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  btnStreak: { backgroundColor: "#0284C7" },
  btnSeason: { backgroundColor: "#B45309" },
  btnText: { color: "#FFFFFF", fontSize: 16, fontWeight: "900", textAlign: "center" },
  btnGhost: {
    borderRadius: 14,
    minHeight: 56,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "rgba(226,232,240,0.4)",
  },
  btnGhostText: { color: "#E2E8F0", fontSize: 15, fontWeight: "800" },
});
