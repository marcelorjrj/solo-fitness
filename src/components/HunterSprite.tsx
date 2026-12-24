import React from "react";
import { Image, StyleSheet, View } from "react-native";
import {
  hunterFemaleDark,
  hunterFemaleLight,
  hunterMaleDark,
  hunterMaleLight,
} from "../assets/hunterArt";
import type { PlayerRPGState } from "../services/rpgSystem";

const HAIR_NAMES: Record<string, string> = {
  preto: "#111827",
  castanho: "#78350F",
  loiro: "#D97706",
  branco: "#E5E7EB",
  roxo: "#7C3AED",
};

function luminance(hex: string): number {
  const value = parseInt(hex.replace("#", ""), 16);
  if (Number.isNaN(value)) return 1;
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/**
 * Caçador ilustrado em arte de jogo (substitui o desenho vetorial).
 * Arte escolhida por sexo × tom de pele (tons escuros → variante Dark).
 * A cor do cabelo vira um brilho sutil ao redor da arte, sem girar o boneco.
 */
export function HunterSprite({ player, size = 190 }: { player: PlayerRPGState; size?: number }) {
  const feminino = player.aparencia.sexo === "feminino";
  const peleEscura = luminance(player.aparencia.corPele || "#E0AC69") < 0.45;
  const art = feminino
    ? peleEscura
      ? hunterFemaleDark
      : hunterFemaleLight
    : peleEscura
      ? hunterMaleDark
      : hunterMaleLight;
  const hair = HAIR_NAMES[player.aparencia.cabelo] ?? player.aparencia.cabelo;
  const hairGlow = hair && hair.toLowerCase() !== "#111827" ? hair : null;
  const height = Math.round(size * 1.42);

  return (
    <View
      style={[
        styles.frame,
        {
          width: size,
          height,
          borderColor: hairGlow ? `${hairGlow}88` : "rgba(56,189,248,0.45)",
          shadowColor: hairGlow ?? "#0EA5E9",
        },
      ]}
    >
      <Image
        source={{ uri: art }}
        style={styles.art}
        resizeMode="cover"
        accessibilityLabel="Caçador"
        accessibilityIgnoresInvertColors
      />
      {hairGlow ? (
        <View pointerEvents="none" style={[styles.hairGlow, { backgroundColor: `${hairGlow}2E` }]} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderRadius: 18,
    borderWidth: 1.5,
    overflow: "hidden",
    backgroundColor: "#071A33",
    shadowOpacity: 0.55,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  art: { width: "100%", height: "100%" },
  hairGlow: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: "34%",
    borderBottomLeftRadius: 60,
    borderBottomRightRadius: 60,
  },
});
