import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import {
  acceptDuel,
  claimDuelReward,
  declineDuel,
  Duel,
  loadMyDuels,
} from "../services/community";

interface DuelPanelProps {
  uid: string;
  moedas: number;
  onReward: (xp: number, coins: number, label: string) => void;
  onSpendCoins: (amount: number, label: string) => boolean;
}

export function DuelPanel({ uid, moedas, onReward, onSpendCoins }: DuelPanelProps) {
  const [duels, setDuels] = useState<Duel[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setDuels(await loadMyDuels(uid).catch(() => [] as Duel[]));
  }, [uid]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function run(action: () => Promise<void>, ok?: string) {
    setBusy(true);
    setNotice(null);
    try {
      await action();
      await refresh();
      if (ok) setNotice(ok);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Não consegui concluir. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  const relevant = duels.filter(
    (duel) =>
      duel.status === "pending" ||
      (duel.status === "resolved" && !duel.claimedBy.includes(uid)) ||
      (duel.status === "declined" && duel.wager > 0 && duel.challengerUid === uid && !duel.claimedBy.includes(uid))
  );
  if (!relevant.length) return null;

  return (
    <View style={styles.card}>
      <View style={styles.rowBetween}>
        <Text style={styles.cardTitle}>⚔️ DUELOS • {relevant.length}</Text>
        <TouchableOpacity onPress={() => void refresh()}>
          <Text style={styles.link}>Atualizar</Text>
        </TouchableOpacity>
      </View>
      {notice && <Text style={styles.notice}>{notice}</Text>}
      {relevant.map((duel) => {
        const incoming = duel.opponentUid === uid;
        const otherName = incoming ? duel.challengerName : duel.opponentName;
        if (duel.status === "pending") {
          return (
            <View key={duel.id} style={styles.duelBox}>
              <Text style={styles.body}>
                {incoming
                  ? `⚔️ ${otherName} desafiou você para um duelo!${duel.wager ? ` Valendo ${duel.wager} moedas de cada um (vencedor leva ${duel.wager * 2}).` : ""}`
                  : `⏳ Você desafiou ${otherName}. Aguardando ele aceitar…${duel.wager ? ` (${duel.wager} moedas apostadas)` : ""}`}
              </Text>
              {incoming && (
                <View style={styles.row}>
                  <TouchableOpacity
                    style={[styles.primaryButton, busy && styles.disabled]}
                    disabled={busy}
                    onPress={() =>
                      void run(async () => {
                        if (duel.wager > 0 && moedas < duel.wager)
                          throw new Error(`Você precisa de ${duel.wager} moedas para aceitar esse duelo.`);
                        if (duel.wager > 0 && !onSpendCoins(duel.wager, "Aposta no duelo"))
                          throw new Error("Moedas insuficientes.");
                        const resolved = await acceptDuel(duel);
                        setNotice(resolved.log.join("\n"));
                      })
                    }
                  >
                    <Text style={styles.primaryText}>Aceitar e lutar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.ghostButton}
                    disabled={busy}
                    onPress={() => void run(() => declineDuel(duel.id), "Duelo recusado.")}
                  >
                    <Text style={styles.ghostText}>Recusar</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          );
        }
        if (duel.status === "declined") {
          return (
            <View key={duel.id} style={styles.duelBox}>
              <Text style={styles.body}>🚫 {otherName} recusou o duelo.</Text>
              <TouchableOpacity
                style={[styles.primaryButton, busy && styles.disabled]}
                disabled={busy}
                onPress={() =>
                  void run(async () => {
                    await claimDuelReward(duel, uid);
                    onReward(0, duel.wager, "Aposta devolvida");
                  })
                }
              >
                <Text style={styles.primaryText}>Receber de volta {duel.wager} moedas</Text>
              </TouchableOpacity>
            </View>
          );
        }
        const won = duel.winnerUid === uid;
        return (
          <View key={duel.id} style={styles.duelBox}>
            <Text style={styles.body}>
              {won ? `🏆 Você venceu ${otherName} no duelo!` : `💀 ${otherName} venceu você no duelo.`}
            </Text>
            {!!duel.log.length && <Text style={styles.muted}>{duel.log.slice(-4).join("\n")}</Text>}
            <TouchableOpacity
              style={[styles.primaryButton, busy && styles.disabled]}
              disabled={busy}
              onPress={() =>
                void run(async () => {
                  await claimDuelReward(duel, uid);
                  onReward(won ? 40 : 10, (won ? 25 : 5) + (won ? duel.wager * 2 : 0), won ? "Vitória no duelo" : "Duelo disputado");
                })
              }
            >
              <Text style={styles.primaryText}>
                Coletar {won ? `+40 XP e ${25 + duel.wager * 2} moedas` : "+10 XP e 5 moedas"}
              </Text>
            </TouchableOpacity>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10, padding: 14, backgroundColor: "#0B1728", borderWidth: 1, borderColor: "rgba(251,191,36,0.4)", borderRadius: 10 },
  cardTitle: { color: "#FBBF24", fontWeight: "900", letterSpacing: 1 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  link: { color: "#38BDF8", fontWeight: "800", fontSize: 12 },
  duelBox: { gap: 8, padding: 10, backgroundColor: "#101D30", borderRadius: 8 },
  body: { color: "#E2E8F0", fontSize: 14, fontWeight: "700" },
  muted: { color: "#94A3B8", fontSize: 12, lineHeight: 18 },
  row: { flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" },
  primaryButton: { backgroundColor: "#FBBF24", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 7, alignSelf: "flex-start" },
  primaryText: { color: "#1A1205", fontSize: 12, fontWeight: "900" },
  ghostButton: { paddingHorizontal: 8, paddingVertical: 7 },
  ghostText: { color: "#94A3B8", fontWeight: "700", fontSize: 12 },
  disabled: { opacity: 0.5 },
  notice: { color: "#FDE68A", fontSize: 12, lineHeight: 18 },
});
