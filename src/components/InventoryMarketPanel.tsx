import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import {
  EquipmentSlot,
  ItemRarity,
  PlayerRPGState,
  RPGItem,
  sellInventoryItem,
} from "../services/rpgSystem";

interface InventoryMarketPanelProps {
  player: PlayerRPGState;
  onUpdatePlayer: (nextState: PlayerRPGState, aviso?: string) => void;
}

const RARITY_COLOR: Record<ItemRarity, string> = {
  comum: "#9CA3AF",
  raro: "#38BDF8",
  epico: "#C084FC",
  lendario: "#F59E0B",
};

function formatBonus(item: RPGItem): string {
  const entries = Object.entries(item.bonusStats) as Array<[string, number]>;
  if (entries.length === 0) return "Sem bônus";
  return entries.map(([stat, val]) => `+${val} ${stat.toUpperCase()}`).join(" • ");
}

export function InventoryMarketPanel({ player, onUpdatePlayer }: InventoryMarketPanelProps) {
  function isEquipped(itemId: string, slot: EquipmentSlot): boolean {
    return player.equipados[slot]?.id === itemId;
  }

  function handleToggleEquip(item: RPGItem) {
    const jaEquipado = isEquipped(item.id, item.slot);
    const nextEquipados = {
      ...player.equipados,
      [item.slot]: jaEquipado ? null : item,
    };

    onUpdatePlayer(
      { ...player, equipados: nextEquipados },
      jaEquipado ? `${item.nome} desequipado.` : `${item.nome} equipado em ${item.slot}.`
    );
  }

  function handleSell(item: RPGItem) {
    const nextState = sellInventoryItem(player, item.id);
    onUpdatePlayer(nextState, `Vendeu ${item.nome} por +${item.valorVenda} moedas.`);
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>INVENTÁRIO & MERCADO</Text>
        <Text style={styles.coinsBadge}>Saldo: {player.moedas} moedas</Text>
      </View>

      {player.inventario.length === 0 ? (
        <Text style={styles.emptyText}>
          Seu inventário está vazio. Conclua missões diárias ou na hora para dropar itens.
        </Text>
      ) : (
        player.inventario.map((item) => {
          const equipado = isEquipped(item.id, item.slot);
          const corRaridade = RARITY_COLOR[item.raridade];

          return (
            <View
              key={item.id}
              style={[styles.itemCard, { borderColor: corRaridade }]}
            >
              <View style={styles.itemTop}>
                <Text style={[styles.itemName, { color: corRaridade }]}>{item.nome}</Text>
                <Text style={styles.slotText}>{item.slot.toUpperCase()}</Text>
              </View>

              <Text style={styles.bonusText}>{formatBonus(item)}</Text>
              <Text style={styles.sellValueText}>Valor no mercado: {item.valorVenda} moedas</Text>

              <View style={styles.actionsRow}>
                <TouchableOpacity
                  style={[styles.equipBtn, equipado && styles.unequipBtn]}
                  onPress={() => handleToggleEquip(item)}
                >
                  <Text style={styles.btnText}>{equipado ? "Desequipar" : "Equipar"}</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.sellBtn} onPress={() => handleSell(item)}>
                  <Text style={styles.btnText}>Vender (+{item.valorVenda})</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: "#111827",
    borderColor: "#374151",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 10,
  },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { color: "#FFFFFF", fontSize: 16, fontWeight: "800", letterSpacing: 0.8 },
  coinsBadge: { color: "#FBBF24", fontSize: 13, fontWeight: "800" },
  emptyText: { color: "#9CA3AF", fontSize: 12 },
  itemCard: {
    backgroundColor: "#0F172A",
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    gap: 4,
  },
  itemTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  itemName: { fontSize: 14, fontWeight: "800" },
  slotText: { color: "#9CA3AF", fontSize: 11, fontWeight: "700" },
  bonusText: { color: "#34D399", fontSize: 12, fontWeight: "700" },
  sellValueText: { color: "#CBD5E1", fontSize: 12 },
  actionsRow: { flexDirection: "row", gap: 8, marginTop: 6 },
  equipBtn: {
    flex: 1,
    backgroundColor: "#2563EB",
    paddingVertical: 7,
    borderRadius: 6,
    alignItems: "center",
  },
  unequipBtn: { backgroundColor: "#4B5563" },
  sellBtn: {
    flex: 1,
    backgroundColor: "#059669",
    paddingVertical: 7,
    borderRadius: 6,
    alignItems: "center",
  },
  btnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
});
