import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { formatItemBonus, getRarityMeta } from "../services/itemDrops";
import type { RPGItem } from "../services/rpgSystem";
import { artForSlot, ItemThumbnail } from "./ItemArt";

interface DropRewardBannerProps {
  item: RPGItem;
  sourceLabel?: string;
  onViewInventory?: () => void;
  onDismiss?: () => void;
}

export function DropRewardBanner({
  item,
  sourceLabel = "Item obtido!",
  onViewInventory,
  onDismiss,
}: DropRewardBannerProps) {
  const rarity = getRarityMeta(item.raridade);

  return (
    <View style={[styles.container, { borderColor: rarity.color, backgroundColor: rarity.background }]}>
      <View style={styles.topRow}>
        <Text style={[styles.kicker, { color: rarity.color }]}>★ DROP DE ITEM • {rarity.label.toUpperCase()}</Text>
        <Text style={styles.slotBadge}>{item.slot.toUpperCase()}</Text>
      </View>
      <View style={styles.itemRow}>
        <ItemThumbnail art={artForSlot(item.slot, item)} raridade={item.raridade} size={64} />
        <View style={styles.itemTexts}>
          <Text style={styles.sourceText}>{sourceLabel}</Text>
          <Text style={[styles.itemName, { color: rarity.color }]} numberOfLines={2}>{item.nome}</Text>
          <Text style={styles.bonusText}>{formatItemBonus(item)} • Valor: {item.valorVenda} moedas</Text>
        </View>
      </View>
      {(onViewInventory || onDismiss) && (
        <View style={styles.actions}>
          {onViewInventory && (
            <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: rarity.color }]} onPress={onViewInventory}>
              <Text style={styles.primaryBtnText}>Ver no Inventário</Text>
            </TouchableOpacity>
          )}
          {onDismiss && (
            <TouchableOpacity style={styles.dismissBtn} onPress={onDismiss}>
              <Text style={styles.dismissText}>Fechar</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 1.5,
    borderRadius: 10,
    padding: 12,
    gap: 5,
  },
  itemRow: { flexDirection: "row", alignItems: "center", gap: 11 },
  itemTexts: { flex: 1, minWidth: 0, gap: 3 },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  kicker: {
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
  },
  slotBadge: {
    color: "#E2E8F0",
    fontSize: 10,
    fontWeight: "800",
    backgroundColor: "rgba(15, 23, 42, 0.7)",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 5,
  },
  sourceText: {
    color: "#CBD5E1",
    fontSize: 11,
  },
  itemName: {
    fontSize: 15,
    fontWeight: "900",
  },
  bonusText: {
    color: "#34D399",
    fontSize: 12,
    fontWeight: "700",
  },
  actions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 6,
  },
  primaryBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 6,
  },
  primaryBtnText: {
    color: "#06101B",
    fontSize: 12,
    fontWeight: "900",
  },
  dismissBtn: {
    borderWidth: 1,
    borderColor: "#475569",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 6,
  },
  dismissText: {
    color: "#CBD5E1",
    fontSize: 12,
    fontWeight: "700",
  },
});
