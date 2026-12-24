import React, { useEffect, useRef, useState } from "react";
import { Animated, View, Text, StyleSheet, TouchableOpacity } from "react-native";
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
}

const CORES_PELE = ["#F1C27D", "#E0AC69", "#C68642", "#8D5524", "#5C3818"];
const CORES_CABELO = ["#111827", "#78350F", "#D97706", "#E5E7EB", "#7C3AED"];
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

export function PlayerAvatar({ player, onChangeAppearance, isPremium = false }: PlayerAvatarProps) {
  const [customOpen, setCustomOpen] = useState(false);
  const breath = useRef(new Animated.Value(0)).current;
  const auraPulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loops = [
      Animated.loop(Animated.sequence([
        Animated.timing(breath, { toValue: 1, duration: 1400, useNativeDriver: true }),
        Animated.timing(breath, { toValue: 0, duration: 1400, useNativeDriver: true }),
      ])),
      Animated.loop(Animated.sequence([
        Animated.timing(auraPulse, { toValue: 1, duration: 1100, useNativeDriver: true }),
        Animated.timing(auraPulse, { toValue: 0, duration: 1100, useNativeDriver: true }),
      ])),
    ];
    loops.forEach((loop) => loop.start());
    return () => loops.forEach((loop) => loop.stop());
  }, [breath, auraPulse]);
  const breathY = breath.interpolate({ inputRange: [0, 1], outputRange: [0, -4] });
  const auraScale = auraPulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] });
  const auraOpacity = auraPulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] });
  const statsEfetivos = getTotalEffectiveStats(player);
  const auraObj = AURAS.find((a) => a.id === player.aparencia.aura) ?? AURAS[0];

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
      <Text style={styles.title}>AVATAR DO CAÇADOR{player.titulo ? ` • ${player.titulo}` : ""}</Text>

      <View style={styles.avatarStage}>
        <Animated.View
          style={[
            styles.auraGlow,
            {
              backgroundColor: auraObj.id !== "nenhuma" ? `${auraObj.cor}33` : "rgba(56,189,248,0.14)",
              borderColor: auraObj.id !== "nenhuma" ? auraObj.cor : "rgba(56,189,248,0.35)",
              transform: [{ scale: auraScale }],
              opacity: auraOpacity,
            },
          ]}
        />
        <Animated.View style={{ transform: [{ translateY: breathY }] }}>
          <HunterSprite player={player} size={190} />
        </Animated.View>
      </View>

      {/* Status Totais (Base + Equipamentos) */}
      <View style={styles.statsGrid}>
        <Text style={styles.statChip}>FOR: {statsEfetivos.forca}</Text>
        <Text style={styles.statChip}>AGI: {statsEfetivos.agilidade}</Text>
        <Text style={styles.statChip}>RES: {statsEfetivos.resistencia}</Text>
        <Text style={styles.statChip}>VIT: {statsEfetivos.vitalidade}</Text>
      </View>

      {/* Slots Equipados */}
      <View style={styles.slotsList}>
        {SLOTS_ORDEM.map(({ slot, label, icon }) =>
          renderSlotBadge(slot, label, icon, player.equipados[slot])
        )}
      </View>

      {/* Personalização de Aparência */}
      {onChangeAppearance && (
        <TouchableOpacity style={styles.customToggle} onPress={() => setCustomOpen((open) => !open)}>
          <Text style={styles.customToggleText}>
            🎨 Personalizar avatar {customOpen ? "▲ fechar" : "▼ abrir"}
          </Text>
        </TouchableOpacity>
      )}
      {onChangeAppearance && customOpen && (
        <View style={styles.customBox}>
          <Text style={styles.customTitle}>PERSONALIZAR APARÊNCIA</Text>

          <Text style={styles.subLabel}>Sexo do avatar</Text>
          <View style={styles.auraRow}>
            {(
              [
                { id: "masculino", label: "♂ Masculino" },
                { id: "feminino", label: "♀ Feminino" },
              ] as const
            ).map((option) => {
              const ativo = (player.aparencia.sexo ?? "masculino") === option.id;
              return (
                <TouchableOpacity
                  key={option.id}
                  style={[styles.auraBtn, ativo && styles.auraBtnActive]}
                  onPress={() => onChangeAppearance({ ...player.aparencia, sexo: option.id })}
                >
                  <Text style={styles.auraBtnText}>{option.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.subLabel}>Tom de Pele</Text>
          <View style={styles.swatchesRow}>
            {CORES_PELE.map((cor) => (
              <TouchableOpacity
                key={cor}
                style={[
                  styles.swatch,
                  { backgroundColor: cor },
                  player.aparencia.corPele === cor && styles.swatchActive,
                ]}
                onPress={() => onChangeAppearance({ ...player.aparencia, corPele: cor })}
              />
            ))}
          </View>

          <Text style={styles.subLabel}>Brilho do cabelo</Text>
          <View style={styles.swatchesRow}>
            {CORES_CABELO.map((cor) => (
              <TouchableOpacity
                key={cor}
                style={[
                  styles.swatch,
                  { backgroundColor: cor },
                  player.aparencia.cabelo === cor && styles.swatchActive,
                ]}
                onPress={() => onChangeAppearance({ ...player.aparencia, cabelo: cor })}
              />
            ))}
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
  title: { color: "#FFFFFF", fontSize: 16, fontWeight: "800", letterSpacing: 0.8 },
  avatarStage: { alignItems: "center", justifyContent: "center", paddingVertical: 6, minHeight: 292 },
  auraGlow: { position: "absolute", width: 232, height: 232, borderRadius: 116, borderWidth: 2 },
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
  slotValue: { color: "#F9FAFB", fontSize: 13, fontWeight: "800" },
  customToggle: { backgroundColor: "#164E63", borderColor: "#22D3EE", borderWidth: 1, borderRadius: 8, padding: 11, alignItems: "center" },
  customToggleText: { color: "#ECFEFF", fontWeight: "900", fontSize: 13 },
  customBox: { gap: 8, marginTop: 4, borderTopColor: "#1F2937", borderTopWidth: 1, paddingTop: 10 },
  customTitle: { color: "#E5E7EB", fontSize: 13, fontWeight: "800" },
  subLabel: { color: "#9CA3AF", fontSize: 12, fontWeight: "600" },
  swatchesRow: { flexDirection: "row", gap: 8 },
  swatch: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: "transparent" },
  swatchActive: { borderColor: "#38BDF8" },
  auraRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  auraBtn: {
    backgroundColor: "#1F2937",
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#374151",
  },
  auraBtnActive: { borderColor: "#38BDF8", backgroundColor: "#1E3A8A" },
  auraBtnText: { color: "#F9FAFB", fontSize: 11, fontWeight: "700" },
});
