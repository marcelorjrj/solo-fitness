import React, { useEffect, useRef } from "react";
import { Animated, View, Text, StyleSheet, TouchableOpacity } from "react-native";
import {
  EquipmentSlot,
  getTotalEffectiveStats,
  ItemRarity,
  PlayerRPGState,
  RPGItem,
} from "../services/rpgSystem";

interface PlayerAvatarProps {
  player: PlayerRPGState;
  onChangeAppearance?: (nextAparencia: PlayerRPGState["aparencia"]) => void;
}

const CORES_PELE = ["#F1C27D", "#E0AC69", "#C68642", "#8D5524", "#5C3818"];
const CORES_CABELO = ["#111827", "#78350F", "#D97706", "#E5E7EB", "#7C3AED"];
const AURAS = [
  { id: "nenhuma", label: "Sem Aura", cor: "transparent" },
  { id: "azul_sistema", label: "Azul Sistema", cor: "#38BDF8" },
  { id: "sombra_roxa", label: "Sombra Roxa", cor: "#A855F7" },
  { id: "chama_dourada", label: "Ouro Monarca", cor: "#FBBF24" },
];

const RARITY_COLOR: Record<ItemRarity, string> = {
  comum: "#9CA3AF",
  raro: "#38BDF8",
  epico: "#C084FC",
  lendario: "#F59E0B",
};

const SLOTS_ORDEM: Array<{ slot: EquipmentSlot; label: string }> = [
  { slot: "cabeca", label: "Cabeça" },
  { slot: "torso", label: "Torso" },
  { slot: "maos", label: "Mãos" },
  { slot: "pernas", label: "Pernas" },
  { slot: "acessorio", label: "Acessório" },
];

export function PlayerAvatar({ player, onChangeAppearance }: PlayerAvatarProps) {
  const breath = useRef(new Animated.Value(0)).current;
  const auraPulse = useRef(new Animated.Value(0)).current;
  const swing = useRef(new Animated.Value(0)).current;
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
      Animated.loop(Animated.sequence([
        Animated.timing(swing, { toValue: 1, duration: 900, useNativeDriver: true }),
        Animated.timing(swing, { toValue: 0, duration: 900, useNativeDriver: true }),
      ])),
    ];
    loops.forEach((loop) => loop.start());
    return () => loops.forEach((loop) => loop.stop());
  }, [breath, auraPulse, swing]);
  const breathY = breath.interpolate({ inputRange: [0, 1], outputRange: [0, -4] });
  const auraScale = auraPulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] });
  const auraOpacity = auraPulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] });
  const swingRotate = swing.interpolate({ inputRange: [0, 1], outputRange: ["-14deg", "18deg"] });
  const statsEfetivos = getTotalEffectiveStats(player);
  const auraObj = AURAS.find((a) => a.id === player.aparencia.aura) ?? AURAS[0];

  const itemCabeca = player.equipados.cabeca;
  const itemTorso = player.equipados.torso;
  const itemMaos = player.equipados.maos;
  const itemPernas = player.equipados.pernas;
  const itemAcessorio = player.equipados.acessorio;

  function renderSlotBadge(slot: EquipmentSlot, label: string, item?: RPGItem | null) {
    return (
      <View
        key={slot}
        style={[
          styles.slotTag,
          { borderColor: item ? RARITY_COLOR[item.raridade] : "#374151" },
        ]}
      >
        <Text style={styles.slotLabel}>{label}:</Text>
        <Text style={styles.slotValue} numberOfLines={1}>
          {item ? item.nome : "Vazio"}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>AVATAR DO CAÇADOR</Text>

      <View style={styles.avatarStage}>
        {/* Camada de Aura */}
        <Animated.View
          style={[
            styles.auraRing,
            { transform: [{ scale: auraScale }], opacity: auraOpacity },
            auraObj.id !== "nenhuma" && {
              borderColor: auraObj.cor,
              backgroundColor: `${auraObj.cor}22`,
            },
          ]}
        >
          {/* Cabeça + Cabelo / Elmo */}
          <Animated.View
            style={[
              styles.head,
              { transform: [{ translateY: breathY }] },
              {
                backgroundColor: itemCabeca ? RARITY_COLOR[itemCabeca.raridade] : player.aparencia.corPele,
                borderColor: itemCabeca ? "#FFFFFF" : player.aparencia.cabelo,
              },
            ]}
          >
            <View style={[styles.hairBand, { backgroundColor: player.aparencia.cabelo }]} />
          </Animated.View>

          {/* Tronco + Braços/Luvas */}
          <View style={styles.upperBodyRow}>
            <View
              style={[
                styles.arm,
                {
                  backgroundColor: itemMaos
                    ? RARITY_COLOR[itemMaos.raridade]
                    : player.aparencia.corPele,
                },
              ]}
            />
            <View
              style={[
                styles.torso,
                {
                  backgroundColor: itemTorso ? RARITY_COLOR[itemTorso.raridade] : "#334155",
                },
              ]}
            />
            <View
              style={[
                styles.arm,
                {
                  backgroundColor: itemMaos
                    ? RARITY_COLOR[itemMaos.raridade]
                    : player.aparencia.corPele,
                },
              ]}
            />
            {itemAcessorio && (
              <Animated.View
                style={[
                  styles.weaponAccent,
                  {
                    backgroundColor: RARITY_COLOR[itemAcessorio.raridade],
                    transform: [{ rotate: swingRotate }],
                  },
                ]}
              />
            )}
          </View>

          {/* Pernas */}
          <View style={styles.legsRow}>
            <View
              style={[
                styles.leg,
                {
                  backgroundColor: itemPernas ? RARITY_COLOR[itemPernas.raridade] : "#1E293B",
                },
              ]}
            />
            <View
              style={[
                styles.leg,
                {
                  backgroundColor: itemPernas ? RARITY_COLOR[itemPernas.raridade] : "#1E293B",
                },
              ]}
            />
          </View>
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
        {SLOTS_ORDEM.map(({ slot, label }) =>
          renderSlotBadge(slot, label, player.equipados[slot])
        )}
      </View>

      {/* Personalização de Aparência */}
      {onChangeAppearance && (
        <View style={styles.customBox}>
          <Text style={styles.customTitle}>PERSONALIZAR APARÊNCIA</Text>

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

          <Text style={styles.subLabel}>Cabelo</Text>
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
            {AURAS.map((aura) => {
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
    backgroundColor: "#111827",
    borderColor: "#374151",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 10,
  },
  title: { color: "#FFFFFF", fontSize: 16, fontWeight: "800", letterSpacing: 0.8 },
  avatarStage: { alignItems: "center", paddingVertical: 6 },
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
    justifyContent: "space-between",
    backgroundColor: "#0F172A",
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  slotLabel: { color: "#9CA3AF", fontSize: 12, fontWeight: "700" },
  slotValue: { color: "#F9FAFB", fontSize: 12, fontWeight: "600", maxWidth: "70%" },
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
