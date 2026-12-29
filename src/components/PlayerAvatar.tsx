import React, { useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import {
  EquipmentSlot,
  getTotalEffectiveStats,
  ItemRarity,
  PlayerRPGState,
  RPGItem,
} from "../services/rpgSystem";
import { HunterSprite } from "./HunterSprite";
import { artForSlot, ItemThumbnail } from "./ItemArt";

interface PlayerAvatarProps {
  player: PlayerRPGState;
  onChangeAppearance?: (nextAparencia: PlayerRPGState["aparencia"]) => void;
  isPremium?: boolean;
  /** Começa com personalizar (sexo/aura) aberto — usado ao tocar no caçador do Início. */
  customInitiallyOpen?: boolean;
  /** Esconde palco/stats duplicados quando o caçador grande já está na tela (Início). */
  hideStage?: boolean;
}

const AURAS = [
  { id: "nenhuma", label: "Sem Aura", cor: "transparent" },
  { id: "azul_sistema", label: "Azul Sistema", cor: "#38BDF8" },
  { id: "sombra_roxa", label: "Sombra Roxa", cor: "#A855F7" },
  { id: "chama_dourada", label: "Ouro Monarca", cor: "#FBBF24" },
  { id: "chama_azul", label: "Chama Azul", cor: "#2563EB" },
  { id: "veneno_verde", label: "Veneno Verde", cor: "#22C55E" },
  { id: "sakura_rosa", label: "Sakura Rosa", cor: "#EC4899" },
  { id: "premium_dourada", label: "⭐ Premium Dourada", cor: "#F59E0B", premiumOnly: true },
];

const RARITY_COLOR: Record<ItemRarity, string> = {
  comum: "#9CA3AF",
  raro: "#38BDF8",
  epico: "#C084FC",
  lendario: "#F59E0B",
};

const SLOTS_ORDEM: Array<{ slot: EquipmentSlot; label: string; icon: string }> = [
  { slot: "cabeca", label: "Cabeça", icon: "⛑️" },
  { slot: "torso", label: "Torso", icon: "🛡️" },
  { slot: "maos", label: "Mãos", icon: "🧤" },
  { slot: "pernas", label: "Pernas", icon: "🥾" },
  { slot: "acessorio", label: "Arma/Acessório", icon: "⚔️" },
];

export function PlayerAvatar({ player, onChangeAppearance, isPremium = false, customInitiallyOpen = false, hideStage = false }: PlayerAvatarProps) {
  const [customOpen, setCustomOpen] = useState(customInitiallyOpen);
  const statsEfetivos = getTotalEffectiveStats(player);

  const itemCabeca = player.equipados.cabeca;
  const itemTorso = player.equipados.torso;
  const itemMaos = player.equipados.maos;
  const itemPernas = player.equipados.pernas;
  const itemAcessorio = player.equipados.acessorio;

  function renderSlotBadge(slot: EquipmentSlot, label: string, icon: string, item?: RPGItem | null) {
    return (
      <View
        key={slot}
        style={[
          styles.slotTag,
          { borderColor: item ? RARITY_COLOR[item.raridade] : "#374151" },
        ]}
      >
        <ItemThumbnail
          art={artForSlot(slot, item)}
          raridade={item?.raridade ?? "comum"}
          size={52}
          dimmed={!item}
        />
        <View style={styles.slotTexts}>
          <Text style={styles.slotLabel}>{icon} {label}</Text>
          <Text
            style={[styles.slotValue, item ? { color: RARITY_COLOR[item.raridade] } : null]}
            numberOfLines={2}
          >
            {item ? item.nome : "Vazio"}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.container,
        player.equippedCosmetics?.moldura ? { borderColor: player.equippedCosmetics.moldura, borderWidth: 2 } : null,
      ]}
    >
      <Text style={styles.title}>
        {hideStage ? "🎨 PERSONALIZAR" : `AVATAR DO CAÇADOR${player.titulo ? ` • ${player.titulo}` : ""}`}
      </Text>

      {!hideStage && (
        <View style={styles.avatarStage}>
          {/* Moldura, aura maior que o boneco e respiração vivem no HunterSprite. */}
          <HunterSprite player={player} size={168} />
        </View>
      )}

      {/* Personalização de Aparência (sexo/aura): no Início abre ao tocar no caçador. */}
      {onChangeAppearance && !hideStage && (
        <TouchableOpacity style={styles.customToggle} onPress={() => setCustomOpen((open) => !open)}>
          <Text style={styles.customToggleText}>
            🎨 Personalizar avatar {customOpen ? "▲ fechar" : "▼ abrir"}
          </Text>
        </TouchableOpacity>
      )}
      {onChangeAppearance && customOpen && (
        <View style={styles.customBox}>
          <Text style={styles.subLabel}>Avatar</Text>
          <View style={styles.auraRow}>
            {([
              { id: "masculino", label: "♂️ Masculino" },
              { id: "feminino", label: "♀️ Feminino" },
            ] as const).map((option) => {
              const ativo = (player.aparencia.sexo ?? "masculino") === option.id;
              return (
                <TouchableOpacity
                  key={option.id}
                  style={[styles.auraBtn, styles.sexoBtn, ativo && styles.auraBtnActive]}
                  onPress={() => onChangeAppearance({ ...player.aparencia, sexo: option.id })}
                >
                  <Text style={styles.auraBtnText}>{option.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.subLabel}>Aura</Text>
          <View style={styles.auraRow}>
            {AURAS.filter(
              (aura) =>
                !("premiumOnly" in aura && aura.premiumOnly) ||
                isPremium ||
                player.aparencia.aura === aura.id
            ).map((aura) => {
              const ativo = player.aparencia.aura === aura.id;
              return (
                <TouchableOpacity
                  key={aura.id}
                  style={[styles.auraBtn, ativo && styles.auraBtnActive]}
                  onPress={() => onChangeAppearance({ ...player.aparencia, aura: aura.id })}
                >
                  <Text style={styles.auraBtnText}>{aura.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      {!hideStage && (
        <View style={styles.statsGrid}>
          <Text style={styles.statChip}>FOR: {statsEfetivos.forca}</Text>
          <Text style={styles.statChip}>AGI: {statsEfetivos.agilidade}</Text>
          <Text style={styles.statChip}>RES: {statsEfetivos.resistencia}</Text>
          <Text style={styles.statChip}>VIT: {statsEfetivos.vitalidade}</Text>
        </View>
      )}

      {/* Slots Equipados */}
      <View style={styles.slotsList}>
        {SLOTS_ORDEM.map(({ slot, label, icon }) =>
          renderSlotBadge(slot, label, icon, player.equipados[slot])
        )}
      </View>
    </View>
  );
}


const styles = StyleSheet.create({
  container: {
    backgroundColor: "rgba(10,35,66,0.62)",
    borderColor: "rgba(56,189,248,0.45)",
    borderWidth: 1,
    borderRadius: 18,
    padding: 12,
    gap: 10,
  },
  title: { color: "#FFFFFF", fontSize: 18, fontWeight: "900", letterSpacing: 0.5 },
  avatarStage: { alignItems: "center", justifyContent: "center", paddingVertical: 6, minHeight: 330 },
  auraRing: {
    width: 128,
    height: 152,
    borderRadius: 64,
    borderWidth: 2,
    borderColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  head: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    overflow: "hidden",
  },
  hairBand: { height: 10, width: "100%" },
  upperBodyRow: { flexDirection: "row", alignItems: "center", gap: 3 },
  arm: { width: 10, height: 34, borderRadius: 5 },
  torso: { width: 36, height: 40, borderRadius: 8 },
  weaponAccent: { width: 5, height: 42, borderRadius: 2, marginLeft: 2 },
  legsRow: { flexDirection: "row", gap: 6 },
  leg: { width: 14, height: 42, borderRadius: 6 },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  statChip: {
    backgroundColor: "#1F2937",
    color: "#38BDF8",
    fontSize: 12,
    fontWeight: "700",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  slotsList: { gap: 6 },
  slotTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "rgba(15,23,42,0.82)",
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 8,
    paddingVertical: 7,
  },
  slotTexts: { flex: 1, minWidth: 0, gap: 2 },
  slotLabel: { color: "#9CA3AF", fontSize: 12, fontWeight: "700" },
  slotValue: { color: "#F9FAFB", fontSize: 15, fontWeight: "800" },
  customToggle: { backgroundColor: "#164E63", borderColor: "#22D3EE", borderWidth: 1, borderRadius: 14, padding: 12, alignItems: "center", justifyContent: "center", minHeight: 58 },
  customToggleText: { color: "#ECFEFF", fontWeight: "900", fontSize: 16 },
  customBox: { gap: 8, marginTop: 4, borderTopColor: "#1F2937", borderTopWidth: 1, paddingTop: 10 },
  customTitle: { color: "#E5E7EB", fontSize: 13, fontWeight: "800" },
  subLabel: { color: "#C7D6F5", fontSize: 15, fontWeight: "800" },
  swatchesRow: { flexDirection: "row", gap: 8 },
  swatch: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: "transparent" },
  swatchActive: { borderColor: "#38BDF8" },
  auraRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  auraBtn: {
    backgroundColor: "#1F2937",
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 56,
    justifyContent: "center",
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#374151",
  },
  auraBtnActive: { borderColor: "#38BDF8", backgroundColor: "#1E3A8A" },
  customNote: { color: "#6B7280", fontSize: 11, fontStyle: "italic" },
  sexoBtn: { paddingHorizontal: 14, paddingVertical: 9 },
  auraBtnText: { color: "#F9FAFB", fontSize: 14, fontWeight: "800" },
});
