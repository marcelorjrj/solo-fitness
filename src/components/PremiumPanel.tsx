import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

interface PremiumPanelProps {
  isPremium: boolean;
  /** Master é Premium sempre, sem prazo. */
  isMaster?: boolean;
  /** Vencimento do Premium concedido (null = permanente). */
  expiresAt?: number | null;
  /** Poção semanal ainda disponível para coletar. */
  potionAvailable?: boolean;
  onCollectPotion?: () => void;
  /** Card recolhido pelo usuário nesta semana (após coletar a poção). */
  dismissed?: boolean;
  onDismiss?: () => void;
  onReopen?: () => void;
  /** Teste grátis de 7 dias (a tela principal liga; sem esta prop, sem botão). */
  onStartTrial?: () => void;
  /** false = teste já usado/indisponível, esconde o botão. */
  trialAvailable?: boolean;
}

export const PREMIUM_BENEFITS = [
  "🏋️ Treino Livre: monte seu treino com o catálogo de exercícios",
  "🧪 Poção de XP em dobro toda semana (24 horas)",
  "🔄 Trocar 1 missão por dia de graça",
  "⭐ Cosméticos exclusivos na loja: aura, moldura e título Premium",
  "📣 Cartão de compartilhamento com selo ⭐ PREMIUM",
];

/**
 * Card de planos Grátis x Premium. Sem gateway ainda: o botão de assinar
 * explica que a assinatura abre em breve e, por enquanto, o master ativa.
 * Quem já é Premium vê o estado e coleta a poção da semana aqui.
 */
export function PremiumPanel({
  isPremium,
  isMaster = false,
  expiresAt = null,
  potionAvailable = false,
  onCollectPotion,
  dismissed = false,
  onDismiss,
  onReopen,
  onStartTrial,
  trialAvailable,
}: PremiumPanelProps) {
  if (isPremium && dismissed && !potionAvailable) {
    return (
      <TouchableOpacity style={styles.slimBar} onPress={onReopen}>
        <Text style={styles.slimText}>⭐ Premium ativo • 🧪 Poção da semana coletada</Text>
        <Text style={styles.slimHint}>▼ abrir</Text>
      </TouchableOpacity>
    );
  }
  return (
    <View style={styles.card}>
      <Text style={styles.title}>⭐ SOLO FITNESS PREMIUM</Text>

      {isPremium ? (
        <>
          <Text style={styles.activeText}>
            {isMaster
              ? "Você é o master: Premium ativo sempre, sem pagar."
              : expiresAt
                ? `Seu Premium está ativo até ${new Date(expiresAt).toLocaleDateString()}.`
                : "Seu Premium está ativo (sem prazo)."}
          </Text>
          {PREMIUM_BENEFITS.map((benefit) => (
            <Text key={benefit} style={styles.benefit}>
              {benefit}
            </Text>
          ))}
          {onCollectPotion &&
            (potionAvailable ? (
              <TouchableOpacity style={styles.collectBtn} onPress={onCollectPotion}>
                <Text style={styles.collectBtnText}>🧪 Coletar poção da semana</Text>
              </TouchableOpacity>
            ) : (
              <>
                <Text style={styles.muted}>
                  🧪 Poção desta semana já coletada. A próxima libera na segunda-feira.
                </Text>
                {onDismiss && (
                  <TouchableOpacity style={styles.dismissBtn} onPress={onDismiss}>
                    <Text style={styles.dismissBtnText}>Entendi, fechar</Text>
                  </TouchableOpacity>
                )}
              </>
            ))}
        </>
      ) : (
        <>
          <View style={styles.plansRow}>
            <View style={styles.planBox}>
              <Text style={styles.planName}>Grátis</Text>
              <Text style={styles.planPrice}>R$ 0</Text>
              <Text style={styles.planHint}>
                Missões do dia, corrida, guilda (academia), ranking e duelos.
              </Text>
            </View>
            <View style={[styles.planBox, styles.planBoxPremium]}>
              <Text style={[styles.planName, styles.premiumText]}>⭐ Premium</Text>
              <Text style={styles.planPrice}>R$ 9,90/mês</Text>
              <Text style={styles.planHint}>ou R$ 79,90/ano</Text>
            </View>
          </View>
          <Text style={styles.benefitsTitle}>No Premium você ganha:</Text>
          {PREMIUM_BENEFITS.map((benefit) => (
            <Text key={benefit} style={styles.benefit}>
              {benefit}
            </Text>
          ))}
          <Text style={styles.benefitsTitle}>🏋️ Prévia do Treino Livre (Premium):</Text>
          {[
            { nome: "Peito e tríceps", detalhe: "Supino, flexão e tríceps banco • 45 min" },
            { nome: "Pernas completas", detalhe: "Agachamento, leg press e panturrilha • 50 min" },
            { nome: "Treino em casa sem equipamento", detalhe: "Peso do corpo, no seu ritmo • 30 min" },
          ].map((exemplo) => (
            <View key={exemplo.nome} style={styles.previewRow}>
              <Text style={styles.previewLock}>🔒</Text>
              <View style={styles.previewTexts}>
                <Text style={styles.previewName}>{exemplo.nome}</Text>
                <Text style={styles.planHint}>{exemplo.detalhe}</Text>
              </View>
              <Text style={styles.previewBadge}>PREMIUM</Text>
            </View>
          ))}
          <Text style={styles.muted}>
            No Treino Livre você monta a série do seu jeito, com o catálogo completo de
            exercícios, e ganha XP por ela.
          </Text>
          {onStartTrial && trialAvailable !== false && (
            <TouchableOpacity style={styles.trialBtn} onPress={onStartTrial}>
              <Text style={styles.trialBtnText}>🎁 Testar grátis por 7 dias</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={[styles.subscribeBtn, styles.disabledBtn]} disabled>
            <Text style={styles.subscribeBtnText}>Assinar Premium</Text>
          </TouchableOpacity>
          <Text style={styles.muted}>
            Assinatura abre em breve — por enquanto, ativação pelo master.
          </Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#1C1405",
    borderColor: "#F59E0B",
    borderWidth: 1,
    borderRadius: 10,
    padding: 13,
    gap: 7,
  },
  title: { color: "#FBBF24", fontSize: 15, fontWeight: "900", letterSpacing: 0.5 },
  activeText: { color: "#FDE68A", fontSize: 14, fontWeight: "700", lineHeight: 19 },
  plansRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  planBox: {
    flexGrow: 1,
    flexBasis: 140,
    backgroundColor: "#0F172A",
    borderColor: "#334155",
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    gap: 3,
  },
  planBoxPremium: { borderColor: "#F59E0B" },
  planName: { color: "#E2E8F0", fontSize: 14, fontWeight: "900" },
  premiumText: { color: "#FBBF24" },
  planPrice: { color: "#FFFFFF", fontSize: 17, fontWeight: "900" },
  planHint: { color: "#94A3B8", fontSize: 12, lineHeight: 16 },
  benefitsTitle: { color: "#FDE68A", fontSize: 13, fontWeight: "800", marginTop: 2 },
  benefit: { color: "#E2E8F0", fontSize: 13, lineHeight: 18 },
  subscribeBtn: {
    minHeight: 48,
    justifyContent: "center",
    backgroundColor: "#F59E0B",
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 4,
  },
  subscribeBtnText: { color: "#1C1005", fontSize: 15, fontWeight: "900" },
  disabledBtn: { opacity: 0.55 },
  collectBtn: {
    minHeight: 48,
    justifyContent: "center",
    backgroundColor: "#F59E0B",
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 4,
  },
  collectBtnText: { color: "#1C1005", fontSize: 15, fontWeight: "900" },
  muted: { color: "#94A3B8", fontSize: 12, lineHeight: 16 },
  dismissBtn: { backgroundColor: "#292006", borderColor: "#F59E0B", borderWidth: 1, paddingVertical: 11, borderRadius: 8, alignItems: "center", marginTop: 4 },
  dismissBtnText: { color: "#FDE68A", fontSize: 14, fontWeight: "900" },
  slimBar: { backgroundColor: "#1C1405", borderColor: "#F59E0B", borderWidth: 1, borderRadius: 10, paddingVertical: 11, paddingHorizontal: 13, flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 6 },
  slimText: { color: "#FDE68A", fontSize: 13, fontWeight: "800", flexShrink: 1 },
  slimHint: { color: "#FBBF24", fontSize: 12, fontWeight: "900" },
  previewRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#0F172A",
    borderColor: "rgba(245,158,11,0.45)",
    borderWidth: 1,
    borderRadius: 10,
    padding: 11,
    opacity: 0.85,
  },
  previewLock: { fontSize: 20 },
  previewTexts: { flex: 1, minWidth: 0, gap: 1 },
  previewName: { color: "#E2E8F0", fontSize: 14, fontWeight: "900" },
  previewBadge: { color: "#FBBF24", fontSize: 10, fontWeight: "900", letterSpacing: 0.6 },
  trialBtn: {
    minHeight: 52,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#059669",
    borderRadius: 10,
    paddingVertical: 13,
    paddingHorizontal: 14,
    marginTop: 4,
  },
  trialBtnText: { color: "#FFFFFF", fontSize: 16, fontWeight: "900" },
});
