import React, { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { APP_LINK, ShareMoment, shareKindLabel, shareMoment } from "../services/shareMoment";

interface ShareMomentCardProps {
  moment: ShareMoment;
  onDismiss: () => void;
}

/** Popup de celebração: pergunta se quer compartilhar (imagem + texto). */
export function ShareMomentCard({ moment, onDismiss }: ShareMomentCardProps) {
  const [sharing, setSharing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const accent = moment.accent || "#22D3EE";

  const handleShare = async () => {
    if (sharing) return;
    setSharing(true);
    setNotice(null);
    try {
      const result = await shareMoment(moment);
      if (result === "downloaded") setNotice("Imagem baixada. É só postar onde quiser!");
      if (result === "shared") onDismiss();
    } catch {
      setNotice("Não foi possível compartilhar agora. Tente de novo.");
    } finally {
      setSharing(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onDismiss}>
      <Pressable style={styles.backdrop} onPress={onDismiss}>
        <Pressable style={styles.sheetWrap} onPress={() => undefined}>
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            <View style={[styles.card, { borderColor: accent }]}>
              <TouchableOpacity style={styles.closeBtn} onPress={onDismiss} accessibilityLabel="Fechar">
                <Text style={styles.closeText}>✕</Text>
              </TouchableOpacity>
      <Text style={[styles.brand, { color: accent }]}>
        ⚔ SOLO FITNESS{moment.premium ? "  ⭐ PREMIUM" : ""}
      </Text>
      <View style={[styles.badge, { backgroundColor: accent }]}>
        <Text style={styles.badgeText}>★ {shareKindLabel(moment.kind)} ★</Text>
      </View>
      <Text style={styles.title}>{moment.title}</Text>
      <Text style={styles.subtitle}>{moment.subtitle}</Text>
      <View style={styles.statsRow}>
        {moment.stats.slice(0, 4).map((stat) => (
          <View key={stat.label} style={[styles.statBox, { borderColor: accent + "88" }]}>
            <Text style={styles.statValue}>{stat.value}</Text>
            <Text style={styles.statLabel}>{stat.label.toUpperCase()}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.player}>
        {moment.playerName} • {moment.rankTitle} • Nível {moment.nivel}
        {moment.regiao ? ` • ${moment.regiao}` : ""}
      </Text>
      <Text style={styles.link}>{APP_LINK.replace("https://", "")}</Text>
      <Text style={styles.question}>Quer compartilhar?</Text>
      {notice && <Text style={styles.notice}>{notice}</Text>}
      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.shareBtn, { backgroundColor: accent }, sharing && styles.disabled]}
          disabled={sharing}
          onPress={() => void handleShare()}
        >
          <Text style={styles.shareText}>{sharing ? "Preparando…" : "📣 Compartilhar"}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.dismissBtn} disabled={sharing} onPress={onDismiss}>
          <Text style={styles.dismissText}>Agora não</Text>
        </TouchableOpacity>
      </View>
            </View>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(2,6,16,0.82)",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 24,
  },
  sheetWrap: { width: "100%", maxWidth: 430, alignSelf: "center", maxHeight: "100%" },
  scrollContent: { flexGrow: 1, justifyContent: "center" },
  closeBtn: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(71,85,105,0.35)",
    zIndex: 2,
  },
  closeText: { color: "#E2E8F0", fontSize: 17, fontWeight: "900" },
  question: { color: "#F8FAFC", fontSize: 19, fontWeight: "900", textAlign: "center", marginTop: 4 },
  card: {
    width: "100%",
    shadowColor: "#000000",
    shadowOpacity: 0.55,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
    backgroundColor: "#0B1728",
    borderWidth: 2,
    borderRadius: 16,
    padding: 18,
    gap: 9,
    alignItems: "center",
  },
  brand: { fontSize: 13, fontWeight: "900", letterSpacing: 3 },
  badge: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 7 },
  badgeText: { color: "#06101B", fontSize: 12, fontWeight: "900", letterSpacing: 1 },
  title: { color: "#F8FAFC", fontSize: 26, fontWeight: "900", textAlign: "center", lineHeight: 32 },
  subtitle: { color: "#CBD5E1", fontSize: 14, textAlign: "center", lineHeight: 20 },
  statsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center", marginTop: 4 },
  statBox: {
    backgroundColor: "rgba(15,23,42,0.9)",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: "center",
    flexGrow: 1,
    flexBasis: "42%",
    minWidth: 0,
  },
  statValue: { color: "#FFFFFF", fontSize: 20, fontWeight: "900" },
  statLabel: { color: "#94A3B8", fontSize: 10, fontWeight: "800", letterSpacing: 1 },
  player: { color: "#E2E8F0", fontSize: 13, fontWeight: "800", textAlign: "center" },
  link: { color: "#64748B", fontSize: 11, fontWeight: "700" },
  notice: { color: "#67E8F9", fontSize: 12, textAlign: "center" },
  actions: { width: "100%", gap: 10, marginTop: 6 },
  shareBtn: { borderRadius: 14, paddingHorizontal: 20, paddingVertical: 16, alignItems: "center", width: "100%" },
  shareText: { color: "#06101B", fontSize: 17, fontWeight: "900" },
  dismissBtn: { borderWidth: 1, borderColor: "#475569", borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, alignItems: "center", width: "100%" },
  dismissText: { color: "#CBD5E1", fontSize: 15, fontWeight: "800" },
  disabled: { opacity: 0.55 },
});
