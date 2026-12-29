import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { formatItemBonus, getRarityMeta } from "../services/itemDrops";
import { RarityShine } from "./RarityShine";
import { artForSlot, ItemThumbnail } from "./ItemArt";
import { itemArmor, itemSword } from "../assets/hunterArt";
import { buyShopItem, equipShopItem, isEquipped as isCosmeticEquipped, SHOP_ITEMS, ShopItem } from "../services/shop";
import {
  EquipmentSlot,
  PlayerRPGState,
  RPGItem,
  sellInventoryItem,
} from "../services/rpgSystem";

interface InventoryMarketPanelProps {
  player: PlayerRPGState;
  isPremium?: boolean;
  onUpdatePlayer: (nextState: PlayerRPGState, aviso?: string) => void;
  /** Ação do inventário vazio (ex.: ir para as missões); a tela principal liga. */
  onGoToQuests?: () => void;
}

/** Item de edição limitada: selo no nome ou id começando com "limitado-". */
export function isLimitedEdition(item: { id: string; nome: string }): boolean {
  return item.id.startsWith("limitado-") || item.nome.toLowerCase().includes("edição limitada");
}

/** Dias que faltam para o mês virar (a edição limitada sai da loja). */
function daysLeftInMonth(now = new Date()): number {
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return Math.max(0, lastDay - now.getDate());
}

export function InventoryMarketPanel({ player, isPremium = false, onUpdatePlayer, onGoToQuests }: InventoryMarketPanelProps) {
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

  function shopThumb(item: ShopItem) {
    if (item.kind === "armadura") return <ItemThumbnail art={itemArmor} raridade={item.raridade} size={60} />;
    if (item.kind === "espada") return <ItemThumbnail art={itemSword} raridade={item.raridade} size={60} />;
    const auraColors: Record<string, string> = {
      chama_azul: "#2563EB", sombra_roxa: "#A855F7", chama_dourada: "#FBBF24",
      veneno_verde: "#22C55E", sakura_rosa: "#EC4899", premium_dourada: "#F59E0B",
    };
    if (item.kind === "aura")
      return <ItemThumbnail icon="✨" iconColor={auraColors[item.valor ?? ""] ?? "#38BDF8"} raridade={item.raridade} size={60} />;
    if (item.kind === "cabelo")
      return <ItemThumbnail icon="💇" iconColor={item.valor} raridade={item.raridade} size={60} />;
    if (item.kind === "moldura")
      return <ItemThumbnail icon="🖼️" iconColor={item.valor} raridade={item.raridade} size={60} />;
    if (item.kind === "titulo")
      return <ItemThumbnail icon="🏷️" raridade={item.raridade} size={60} />;
    const consumivelIcon = item.id === "pocao-xp" ? "🧪" : item.id === "congelar-ofensiva" ? "🧊" : "🔄";
    return <ItemThumbnail icon={consumivelIcon} raridade={item.raridade} size={60} />;
  }

  const sections: Array<{ title: string; kinds: ShopItem["kind"][] }> = [
    { title: "✨ Cosméticos do caçador", kinds: ["aura", "cabelo", "armadura", "espada", "moldura"] },
    { title: "🏷️ Títulos", kinds: ["titulo"] },
    { title: "🧪 Consumíveis", kinds: ["consumivel"] },
  ];

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Itens e loja</Text>
        <Text style={styles.coinsBadge}>Saldo: {player.moedas} moedas</Text>
      </View>

      <Text style={styles.shopTitle}>🛒 LOJA</Text>
      <Text style={styles.emptyText}>
        Gaste suas moedas com cosméticos, títulos e consumíveis.
        {(player.streakFreezes ?? 0) > 0 ? ` Congelar ofensiva: ${player.streakFreezes}.` : ""}
        {(player.missionRerolls ?? 0) > 0 ? ` Trocar missão: ${player.missionRerolls}.` : ""}
        {player.xpPotionUntil && player.xpPotionUntil > Date.now()
          ? ` Poção de XP ativa até ${new Date(player.xpPotionUntil).toLocaleString()}.`
          : ""}
      </Text>
      {sections.map((section) => (
        <View key={section.title} style={{ gap: 8 }}>
          <Text style={styles.sectionTitle}>{section.title}</Text>
          {SHOP_ITEMS.filter((item) => section.kinds.includes(item.kind)).map((item) => {
            const owned = item.kind !== "consumivel" && (player.ownedCosmetics ?? []).includes(item.id);
            const equipped = owned && isCosmeticEquipped(player, item);
            const rarity = getRarityMeta(item.raridade);
            const canAfford = (player.moedas ?? 0) >= item.preco;
            const lockedPremium = !!item.premiumOnly && !isPremium && !owned;
            const limited = isLimitedEdition(item);
            return (
              <View
                key={item.id}
                style={[
                  styles.itemCard,
                  { borderColor: limited ? "#FBBF24" : rarity.color },
                  limited && styles.limitedCard,
                ]}
              >
                {limited && (
                  <Text style={styles.limitedBadge}>
                    ⏳ EDIÇÃO LIMITADA • só este mês
                    {daysLeftInMonth() > 0 ? ` (faltam ${daysLeftInMonth()} dias)` : " (último dia!)"}
                  </Text>
                )}
                {(item.raridade === "epico" || item.raridade === "lendario") && (
                  <RarityShine color={rarity.color} strong={item.raridade === "lendario"} />
                )}
                <View style={styles.itemRow}>
                  {shopThumb(item)}
                  <View style={styles.itemTexts}>
                    <View style={styles.itemTop}>
                      <Text style={[styles.itemName, { color: rarity.color }]} numberOfLines={2}>{item.nome}</Text>
                      <Text style={styles.slotText}>{rarity.label.toUpperCase()}</Text>
                    </View>
                    <Text style={styles.sellValueText}>{item.descricao}</Text>
                  </View>
                </View>
                <TouchableOpacity
                  style={[styles.equipBtn, ((lockedPremium || !canAfford) && !owned) && styles.disabledBtn, equipped && styles.unequipBtn]}
                  disabled={equipped || lockedPremium || (!canAfford && !owned)}
                  onPress={() => {
                    if (owned) {
                      onUpdatePlayer(equipShopItem(player, item), `${item.nome} equipado!`);
                    } else {
                      const result = buyShopItem(player, item, isPremium);
                      onUpdatePlayer(result.nextState, result.erro ?? `${item.nome} comprado por ${item.preco} moedas!`);
                    }
                  }}
                >
                  <Text style={styles.btnText}>
                    {lockedPremium
                      ? "🔒 Premium"
                      : equipped
                        ? "Equipado ✓"
                        : owned
                          ? "Equipar"
                          : `Comprar • ${item.preco} moedas`}
                  </Text>
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
      ))}

      <Text style={styles.shopTitle}>🎒 MEU INVENTÁRIO</Text>
      {player.inventario.length === 0 ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.emptyText}>
            Seu inventário está vazio. Conclua missões diárias, Missão Extra ou treinos avaliados
            pelo Professor para dropar itens e vestir seu caçador! ⚔️
          </Text>
          {onGoToQuests && (
            <TouchableOpacity style={styles.questBtn} onPress={onGoToQuests}>
              <Text style={styles.btnText}>⚔️ Ir para as missões de hoje</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        player.inventario.map((item) => {
          const equipado = isEquipped(item.id, item.slot);
          const rarity = getRarityMeta(item.raridade);
          const limited = isLimitedEdition(item);

          return (
            <View
              key={item.id}
              style={[
                styles.itemCard,
                { borderColor: limited ? "#FBBF24" : rarity.color },
                limited && styles.limitedCard,
              ]}
            >
              {limited && (
                <Text style={styles.limitedBadge}>⏳ EDIÇÃO LIMITADA • item raro deste mês</Text>
              )}
              {(item.raridade === "epico" || item.raridade === "lendario") && (
                <RarityShine color={rarity.color} strong={item.raridade === "lendario"} />
              )}
              <View style={styles.itemRow}>
                <ItemThumbnail art={artForSlot(item.slot, item)} raridade={item.raridade} size={60} />
                <View style={styles.itemTexts}>
                  <View style={styles.itemTop}>
                    <Text style={[styles.itemName, { color: rarity.color }]} numberOfLines={2}>{item.nome}</Text>
                    <Text style={styles.slotText}>{rarity.label.toUpperCase()} • {item.slot.toUpperCase()}</Text>
                  </View>
                  <Text style={styles.bonusText}>{formatItemBonus(item)}</Text>
                  <Text style={styles.sellValueText}>Valor no mercado: {item.valorVenda} moedas</Text>
                </View>
              </View>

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
    backgroundColor: "rgba(60,40,4,0.55)",
    borderColor: "rgba(251,191,36,0.45)",
    borderWidth: 1,
    borderRadius: 16,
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
    borderRadius: 14,
    padding: 10,
    gap: 4,
    overflow: "hidden",
  },
  itemRow: { flexDirection: "row", alignItems: "center", gap: 11 },
  itemTexts: { flex: 1, minWidth: 0, gap: 3 },
  itemTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
  itemName: { fontSize: 14, fontWeight: "800", flex: 1, minWidth: 0 },
  slotText: { color: "#9CA3AF", fontSize: 11, fontWeight: "700" },
  bonusText: { color: "#34D399", fontSize: 12, fontWeight: "700" },
  sellValueText: { color: "#CBD5E1", fontSize: 12 },
  actionsRow: { flexDirection: "row", gap: 8, marginTop: 6 },
  equipBtn: {
    minHeight: 48,
    justifyContent: "center",
    flex: 1,
    backgroundColor: "#2563EB",
    paddingVertical: 7,
    borderRadius: 6,
    alignItems: "center",
  },
  unequipBtn: { backgroundColor: "#4B5563" },
  sellBtn: {
    minHeight: 48,
    justifyContent: "center",
    flex: 1,
    backgroundColor: "#059669",
    paddingVertical: 7,
    borderRadius: 6,
    alignItems: "center",
  },
  btnText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  shopTitle: { color: "#FBBF24", fontSize: 15, fontWeight: "900", letterSpacing: 0.8, marginTop: 6 },
  sectionTitle: { color: "#E5E7EB", fontSize: 13, fontWeight: "800" },
  disabledBtn: { opacity: 0.45 },
  limitedCard: { backgroundColor: "#241A03", borderWidth: 2 },
  limitedBadge: { color: "#FBBF24", fontSize: 11, fontWeight: "900", letterSpacing: 0.5 },
  questBtn: {
    minHeight: 48,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#059669",
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    alignSelf: "flex-start",
  },
});
