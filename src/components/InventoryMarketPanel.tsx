import React, { useState } from "react";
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
  const [tab, setTab] = useState<"loja" | "meus">("loja");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({ "✨ Cosméticos": true });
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
    if (item.kind === "armadura") return <ItemThumbnail art={itemArmor} raridade={item.raridade} size={64} />;
    if (item.kind === "espada") return <ItemThumbnail art={itemSword} raridade={item.raridade} size={64} />;
    const auraColors: Record<string, string> = {
      chama_azul: "#2563EB", sombra_roxa: "#A855F7", chama_dourada: "#FBBF24",
      veneno_verde: "#22C55E", sakura_rosa: "#EC4899", premium_dourada: "#F59E0B",
    };
    if (item.kind === "aura")
      return <ItemThumbnail icon="✨" iconColor={auraColors[item.valor ?? ""] ?? "#38BDF8"} raridade={item.raridade} size={64} />;
    if (item.kind === "cabelo")
      return <ItemThumbnail icon="💇" iconColor={item.valor} raridade={item.raridade} size={64} />;
    if (item.kind === "moldura")
      return <ItemThumbnail icon="🖼️" iconColor={item.valor} raridade={item.raridade} size={64} />;
    if (item.kind === "titulo")
      return <ItemThumbnail icon="🏷️" raridade={item.raridade} size={64} />;
    const consumivelIcon = item.id === "pocao-xp" ? "🧪" : item.id === "congelar-ofensiva" ? "🧊" : "🔄";
    return <ItemThumbnail icon={consumivelIcon} raridade={item.raridade} size={64} />;
  }

  const sections: Array<{ title: string; kinds: ShopItem["kind"][] }> = [
    { title: "✨ Cosméticos", kinds: ["aura", "cabelo", "armadura", "espada", "moldura"] },
    { title: "🏷️ Títulos", kinds: ["titulo"] },
    { title: "🧪 Consumíveis", kinds: ["consumivel"] },
  ];

  const SLOTS: Array<{ slot: EquipmentSlot; icon: string; label: string }> = [
    { slot: "cabeca", icon: "⛑️", label: "Cabeça" },
    { slot: "torso", icon: "🛡️", label: "Torso" },
    { slot: "maos", icon: "🧤", label: "Mãos" },
    { slot: "pernas", icon: "🥾", label: "Pernas" },
    { slot: "acessorio", icon: "⚔️", label: "Acessório" },
  ];
  const limitedItems = SHOP_ITEMS.filter(isLimitedEdition);
  const activeExtras: string[] = [
    ...(player.streakFreezes ?? 0) > 0 ? [`🧊 Congelar ofensiva: ${player.streakFreezes}`] : [],
    ...(player.missionRerolls ?? 0) > 0 ? [`🔄 Trocar missão: ${player.missionRerolls}`] : [],
    ...(player.xpPotionUntil && player.xpPotionUntil > Date.now()
      ? [`🧪 Poção de XP ativa até ${new Date(player.xpPotionUntil).toLocaleString()}`]
      : []),
  ];

  function openLimited(item: ShopItem) {
    const section = sections.find((entry) => entry.kinds.includes(item.kind));
    setTab("loja");
    if (section) setOpenSections((prev) => ({ ...prev, [section.title]: true }));
    setExpandedId(item.id);
  }

  function renderShopItem(item: ShopItem) {
    const owned = item.kind !== "consumivel" && (player.ownedCosmetics ?? []).includes(item.id);
    const equipped = owned && isCosmeticEquipped(player, item);
    const rarity = getRarityMeta(item.raridade);
    const canAfford = (player.moedas ?? 0) >= item.preco;
    const lockedPremium = !!item.premiumOnly && !isPremium && !owned;
    const limited = isLimitedEdition(item);
    const expanded = expandedId === item.id;
    return (
      <View
        key={item.id}
        style={[
          styles.itemCard,
          expanded && styles.itemCardExpanded,
          { borderColor: limited ? "#FBBF24" : rarity.color },
          limited && styles.limitedCard,
        ]}
      >
        {(item.raridade === "epico" || item.raridade === "lendario") && (
          <RarityShine color={rarity.color} strong={item.raridade === "lendario"} />
        )}
        <TouchableOpacity
          style={styles.itemHead}
          onPress={() => setExpandedId(expanded ? null : item.id)}
          accessibilityRole="button"
          accessibilityLabel={`${item.nome}, ${item.preco} moedas. Toque para ${expanded ? "fechar" : "ver e comprar"}`}
        >
          {shopThumb(item)}
          <Text style={[styles.itemName, { color: rarity.color }]} numberOfLines={2}>{item.nome}</Text>
          <Text style={styles.priceText}>
            {equipped ? "Equipado ✓" : owned ? "Seu ✓ equipar" : `🪙 ${item.preco}`}
          </Text>
          {limited && <Text style={styles.limitedBadge}>⏳ só este mês</Text>}
          {lockedPremium && <Text style={styles.premiumBadge}>⭐ Premium</Text>}
        </TouchableOpacity>
        {expanded && (
          <View style={styles.itemDetail}>
            <Text style={styles.slotText}>{rarity.label.toUpperCase()}</Text>
            <Text style={styles.descText}>{item.descricao}</Text>
            {limited && (
              <Text style={styles.limitedBadge}>
                ⏳ Edição limitada: sai da loja quando o mês virar
                {daysLeftInMonth() > 0 ? ` (faltam ${daysLeftInMonth()} dias).` : " (último dia!)."}
              </Text>
            )}
            {lockedPremium && (
              <Text style={styles.descText}>Item exclusivo de quem é Premium. Assine para poder comprar.</Text>
            )}
            {!owned && !lockedPremium && !canAfford && (
              <Text style={styles.descText}>
                Faltam {item.preco - (player.moedas ?? 0)} moedas. Complete missões para ganhar mais.
              </Text>
            )}
            <TouchableOpacity
              style={[styles.actionBtn, ((lockedPremium || !canAfford) && !owned) && styles.disabledBtn, equipped && styles.unequipBtn]}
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
                  ? "🔒 Só Premium"
                  : equipped
                    ? "Equipado ✓"
                    : owned
                      ? "Equipar"
                      : `Comprar • 🪙 ${item.preco}`}
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  }

  function renderInventoryItem(item: RPGItem) {
    const equipado = isEquipped(item.id, item.slot);
    const rarity = getRarityMeta(item.raridade);
    const limited = isLimitedEdition(item);
    const expanded = expandedId === item.id;
    const slotLabel = SLOTS.find((entry) => entry.slot === item.slot)?.label ?? item.slot;
    return (
      <View
        key={item.id}
        style={[
          styles.itemCard,
          expanded && styles.itemCardExpanded,
          { borderColor: limited ? "#FBBF24" : rarity.color },
          limited && styles.limitedCard,
        ]}
      >
        {(item.raridade === "epico" || item.raridade === "lendario") && (
          <RarityShine color={rarity.color} strong={item.raridade === "lendario"} />
        )}
        <TouchableOpacity
          style={styles.itemHead}
          onPress={() => setExpandedId(expanded ? null : item.id)}
          accessibilityRole="button"
          accessibilityLabel={`${item.nome}. Toque para ${expanded ? "fechar" : "equipar ou vender"}`}
        >
          <ItemThumbnail art={artForSlot(item.slot, item)} raridade={item.raridade} size={64} />
          <Text style={[styles.itemName, { color: rarity.color }]} numberOfLines={2}>{item.nome}</Text>
          <Text style={styles.priceText}>{equipado ? "Equipado ✓" : slotLabel}</Text>
          {limited && <Text style={styles.limitedBadge}>⏳ edição limitada</Text>}
        </TouchableOpacity>
        {expanded && (
          <View style={styles.itemDetail}>
            <Text style={styles.slotText}>{rarity.label.toUpperCase()} • {slotLabel.toUpperCase()}</Text>
            <Text style={styles.bonusText}>{formatItemBonus(item)}</Text>
            <View style={styles.actionsRow}>
              <TouchableOpacity
                style={[styles.actionBtn, styles.actionBtnHalf, equipado && styles.unequipBtn]}
                onPress={() => handleToggleEquip(item)}
              >
                <Text style={styles.btnText}>{equipado ? "Desequipar" : "Equipar"}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionBtn, styles.actionBtnHalf, styles.sellBtn]}
                onPress={() => handleSell(item)}
              >
                <Text style={styles.btnText}>Vender 🪙 {item.valorVenda}</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.descText}>Vender tira o item de você para sempre e dá 🪙 {item.valorVenda}.</Text>
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>🎒 Itens</Text>
        <Text style={styles.coinsBadge}>🪙 {player.moedas}</Text>
      </View>

      <View style={styles.slotsRow}>
        {SLOTS.map(({ slot, icon, label }) => {
          const equippedItem = player.equipados[slot] ?? null;
          return (
            <TouchableOpacity
              key={slot}
              style={styles.slotCell}
              onPress={() => {
                setTab("meus");
                setExpandedId(equippedItem ? equippedItem.id : null);
              }}
              accessibilityRole="button"
              accessibilityLabel={equippedItem ? `${label}: ${equippedItem.nome} equipado` : `${label}: vazio`}
            >
              {equippedItem ? (
                <ItemThumbnail art={artForSlot(slot, equippedItem)} raridade={equippedItem.raridade} size={58} />
              ) : (
                <View style={styles.slotEmpty}>
                  <Text style={styles.slotEmptyIcon}>{icon}</Text>
                </View>
              )}
              <Text style={styles.slotLabel} numberOfLines={1}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={styles.segments}>
        <TouchableOpacity
          style={[styles.segment, tab === "loja" && styles.segmentOn]}
          onPress={() => setTab("loja")}
        >
          <Text style={[styles.segmentText, tab === "loja" && styles.segmentTextOn]}>🛒 Loja</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.segment, tab === "meus" && styles.segmentOn]}
          onPress={() => setTab("meus")}
        >
          <Text style={[styles.segmentText, tab === "meus" && styles.segmentTextOn]}>
            🎒 Meus itens ({player.inventario.length})
          </Text>
        </TouchableOpacity>
      </View>

      {tab === "loja" ? (
        <>
          {limitedItems.map((item) => (
            <TouchableOpacity
              key={`banner-${item.id}`}
              style={styles.limitedBanner}
              onPress={() => openLimited(item)}
              accessibilityRole="button"
              accessibilityLabel={`Item do mês: ${item.nome}, ${item.preco} moedas`}
            >
              <Text style={styles.limitedBannerText}>
                ⏳ Só este mês: {item.nome} • 🪙 {item.preco}
                {daysLeftInMonth() > 0 ? ` • faltam ${daysLeftInMonth()} dias` : " • último dia!"}
              </Text>
            </TouchableOpacity>
          ))}
          {activeExtras.length > 0 && (
            <View style={styles.extrasBox}>
              {activeExtras.map((line) => (
                <Text key={line} style={styles.extrasText}>{line}</Text>
              ))}
            </View>
          )}
          {sections.map((section) => {
            const items = SHOP_ITEMS.filter((item) => section.kinds.includes(item.kind));
            const open = !!openSections[section.title];
            return (
              <View key={section.title} style={styles.sectionBox}>
                <TouchableOpacity
                  style={styles.sectionHead}
                  onPress={() => setOpenSections((prev) => ({ ...prev, [section.title]: !open }))}
                  accessibilityRole="button"
                  accessibilityLabel={`${section.title}, ${items.length} itens. Toque para ${open ? "fechar" : "abrir"}`}
                >
                  <Text style={styles.sectionTitle}>{section.title} ({items.length})</Text>
                  <Text style={styles.chevron}>{open ? "▲" : "▼"}</Text>
                </TouchableOpacity>
                {open && <View style={styles.grid}>{items.map(renderShopItem)}</View>}
              </View>
            );
          })}
        </>
      ) : player.inventario.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>Nenhum item ainda 🎒</Text>
          <Text style={styles.descText}>
            Complete missões para dropar itens e vestir seu caçador.
          </Text>
          {onGoToQuests && (
            <TouchableOpacity style={styles.giantBtn} onPress={onGoToQuests}>
              <Text style={styles.btnText}>⚔️ Ir para as missões</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <View style={styles.grid}>{player.inventario.map(renderInventoryItem)}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: "rgba(60,40,4,0.55)", borderColor: "rgba(251,191,36,0.45)", borderWidth: 2, borderRadius: 20, padding: 14, gap: 12 },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 },
  title: { color: "#FFFFFF", fontSize: 28, fontWeight: "900" },
  coinsBadge: { color: "#FBBF24", fontSize: 26, fontWeight: "900", borderColor: "#FBBF24", borderWidth: 2, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8, overflow: "hidden" },
  slotsRow: { flexDirection: "row", gap: 8 },
  slotCell: { flex: 1, minHeight: 84, alignItems: "center", justifyContent: "center", gap: 4 },
  slotEmpty: { width: 58, height: 58, borderRadius: 14, borderWidth: 2, borderStyle: "dashed", borderColor: "rgba(148,163,184,0.7)", backgroundColor: "rgba(255,255,255,0.06)", alignItems: "center", justifyContent: "center", opacity: 0.65 },
  slotEmptyIcon: { fontSize: 26 },
  slotLabel: { color: "#E2E8F0", fontSize: 12, fontWeight: "800" },
  segments: { flexDirection: "row", backgroundColor: "rgba(0,0,0,0.45)", borderRadius: 18, padding: 5, gap: 5 },
  segment: { flex: 1, minHeight: 60, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  segmentOn: { backgroundColor: "#FFFFFF" },
  segmentText: { color: "#FDE68A", fontSize: 18, fontWeight: "900", textAlign: "center" },
  segmentTextOn: { color: "#111827" },
  limitedBanner: { minHeight: 60, justifyContent: "center", backgroundColor: "rgba(236,72,153,0.16)", borderColor: "#EC4899", borderWidth: 2, borderStyle: "dashed", borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  limitedBannerText: { color: "#FBCFE8", fontSize: 16, fontWeight: "900", textAlign: "center", lineHeight: 21 },
  extrasBox: { gap: 4, backgroundColor: "rgba(15,23,42,0.7)", borderRadius: 14, padding: 12 },
  extrasText: { color: "#A7F3D0", fontSize: 15, fontWeight: "800" },
  sectionBox: { gap: 8 },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 56, paddingHorizontal: 4 },
  sectionTitle: { color: "#FFFFFF", fontSize: 20, fontWeight: "900" },
  chevron: { color: "#FDE68A", fontSize: 16, fontWeight: "900" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  itemCard: { flexBasis: "47%", flexGrow: 1, backgroundColor: "#0F172A", borderWidth: 2, borderRadius: 18, padding: 12, overflow: "hidden" },
  itemCardExpanded: { flexBasis: "100%" },
  limitedCard: { backgroundColor: "#241A03" },
  itemHead: { minHeight: 128, alignItems: "center", justifyContent: "center", gap: 6 },
  itemName: { fontSize: 17, fontWeight: "900", textAlign: "center", lineHeight: 21 },
  priceText: { color: "#FBBF24", fontSize: 17, fontWeight: "900", textAlign: "center" },
  limitedBadge: { color: "#FBBF24", fontSize: 13, fontWeight: "900", textAlign: "center", lineHeight: 17 },
  premiumBadge: { color: "#FDE68A", fontSize: 13, fontWeight: "900" },
  itemDetail: { gap: 8, marginTop: 8, borderTopWidth: 1, borderTopColor: "rgba(148,163,184,0.35)", paddingTop: 10 },
  slotText: { color: "#CBD5E1", fontSize: 13, fontWeight: "900", letterSpacing: 0.6 },
  descText: { color: "#E2E8F0", fontSize: 15, lineHeight: 20 },
  bonusText: { color: "#34D399", fontSize: 16, fontWeight: "900" },
  actionsRow: { flexDirection: "row", gap: 8 },
  actionBtn: { minHeight: 60, justifyContent: "center", alignItems: "center", backgroundColor: "#2563EB", borderRadius: 14, paddingHorizontal: 12 },
  actionBtnHalf: { flex: 1 },
  unequipBtn: { backgroundColor: "#4B5563" },
  sellBtn: { backgroundColor: "#059669" },
  disabledBtn: { opacity: 0.45 },
  btnText: { color: "#FFFFFF", fontSize: 18, fontWeight: "900", textAlign: "center" },
  emptyBox: { gap: 10, paddingVertical: 8 },
  emptyTitle: { color: "#FFFFFF", fontSize: 20, fontWeight: "900" },
  giantBtn: { minHeight: 72, justifyContent: "center", alignItems: "center", backgroundColor: "#059669", borderRadius: 18, paddingHorizontal: 14 },
});
