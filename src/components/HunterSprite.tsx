import React, { useEffect, useRef } from "react";
import { Animated, Image, StyleSheet, View } from "react-native";
import Svg, { Line, Polygon } from "react-native-svg";
import type { ItemRarity, PlayerRPGState } from "../services/rpgSystem";
import {
  spriteArmor,
  spriteBase,
  spriteCape,
  spriteFrame,
  spriteHelmet,
  spriteLegs,
} from "../assets/spriteArt";

const AURA_COLORS: Record<string, string> = {
  nenhuma: "#38BDF8",
  azul_sistema: "#38BDF8",
  sombra_roxa: "#A855F7",
  chama_dourada: "#FBBF24",
  chama_azul: "#2563EB",
  veneno_verde: "#22C55E",
  sakura_rosa: "#EC4899",
  premium_dourada: "#F59E0B",
};

/**
 * Cor da peça por raridade: uma cópia da camada tingida (tintColor) por
 * cima da arte original, com opacidade da raridade — a peça muda de cor
 * sem perder o desenho. Comum quase nada, raro azul, épico roxo,
 * lendário dourado, com brilho (shadow) crescente.
 */
const RARITY_TINT: Record<ItemRarity, { color: string; opacity: number; glow: number }> = {
  comum: { color: "#9CA3AF", opacity: 0.12, glow: 0.2 },
  raro: { color: "#38BDF8", opacity: 0.26, glow: 0.5 },
  epico: { color: "#A855F7", opacity: 0.32, glow: 0.7 },
  lendario: { color: "#F59E0B", opacity: 0.3, glow: 0.9 },
};

/**
 * Caçador vestível em camadas (componentes enviados por Marcelo, recorte
 * limpo sem fundo): moldura dourada atrás, aura pulsando maior que o
 * boneco, capa atrás do corpo e peças equipadas vestindo a base — elmo,
 * armadura, calça/joelheiras/botas — cada uma na cor da raridade do item.
 * Desequipar some com a peça e aparece a roupa base. Mãos acendem brilho
 * nos punhos e acessório vira amuleto no peito, na cor da raridade.
 *
 * Respira de leve (sobe poucos px e expande, pés ancorados, sem girar);
 * capa acompanha defasada. Posições/tints conferidos por composição
 * visual fora do app (nada equipado, elmo lendário + calça épica, tudo
 * equipado) sobre o palco 512×554.
 */
export function HunterSprite({ player, size = 190 }: { player: PlayerRPGState; size?: number }) {
  const breath = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const breathLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(breath, { toValue: 1, duration: 1200, useNativeDriver: true }),
        Animated.timing(breath, { toValue: 0, duration: 1200, useNativeDriver: true }),
      ])
    );
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1400, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1400, useNativeDriver: true }),
      ])
    );
    breathLoop.start();
    pulseLoop.start();
    return () => {
      breathLoop.stop();
      pulseLoop.stop();
    };
  }, [breath, pulse]);

  const auraId = player.aparencia.aura || "azul_sistema";
  const aura = AURA_COLORS[auraId] ?? "#38BDF8";
  const auraVisible = auraId !== "nenhuma";

  const head = player.equipados.cabeca;
  const torso = player.equipados.torso;
  const hands = player.equipados.maos;
  const legs = player.equipados.pernas;
  const accessory = player.equipados.acessorio;
  const showArmor = Boolean(torso) || Boolean(player.equippedCosmetics?.armadura);
  const armorRarity: ItemRarity = torso?.raridade ?? "epico";

  const stageW = size * 1.55;
  const stageH = stageW * (554 / 512);
  const x = (fraction: number) => stageW * fraction;
  const y = (fraction: number) => stageH * fraction;

  const breathY = breath.interpolate({ inputRange: [0, 1], outputRange: [0, -stageH * 0.008] });
  const breathScaleY = breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.012] });
  const breathScaleX = breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.006] });
  const capeY = breath.interpolate({ inputRange: [0, 1], outputRange: [0, stageH * 0.006] });
  const capeScaleY = breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.008] });

  /** Camada vestível + cópia tingida na cor da raridade por cima. */
  const piece = (
    source: string,
    left: number,
    top: number,
    width: number,
    aspect: number,
    raridade?: ItemRarity,
    tintScale = 1
  ) => {
    const box = {
      left: x(left / 512),
      top: y(top / 554),
      width: x(width / 512),
      height: x(width / 512) * aspect,
    };
    const tint = raridade ? RARITY_TINT[raridade] : null;
    return (
      <React.Fragment key={`${left}-${top}-${width}`}>
        <Image
          source={{ uri: source }}
          resizeMode="contain"
          style={[
            styles.layer,
            box,
            tint
              ? {
                  shadowColor: tint.color,
                  shadowOpacity: tint.glow,
                  shadowRadius: x(0.022),
                  shadowOffset: { width: 0, height: 0 },
                }
              : null,
          ]}
        />
        {tint ? (
          <Image
            source={{ uri: source }}
            resizeMode="contain"
            style={[
              styles.layer,
              box,
              { tintColor: tint.color, opacity: tint.opacity * tintScale },
            ]}
          />
        ) : null}
      </React.Fragment>
    );
  };

  return (
    <View style={[styles.stage, { width: stageW, height: stageH }]}>
      <Image
        source={{ uri: spriteFrame }}
        resizeMode="contain"
        style={[styles.layer, { left: 0, top: 0, width: stageW, height: stageH }]}
      />

      {/* Aura maior que o boneco, pulsando, sem girar */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.aura,
          {
            width: x(0.72),
            height: y(0.92),
            left: x(0.14),
            top: y(0.04),
            borderRadius: stageH / 2,
            borderColor: auraVisible ? aura : "rgba(56,189,248,0.25)",
            backgroundColor: auraVisible ? `${aura}1F` : "rgba(56,189,248,0.05)",
            shadowColor: aura,
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }),
            transform: [
              { scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.035] }) },
            ],
          },
        ]}
      />

      {/* Capa atrás do corpo (com o torso), defasada da respiração */}
      {showArmor ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.fill, { transform: [{ translateY: capeY }, { scaleY: capeScaleY }] }]}
        >
          {piece(spriteCape, 100, 138, 312, 640 / 503, armorRarity, 0.5)}
        </Animated.View>
      ) : null}

      {/* Corpo + peças equipadas respirando junto */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.fill,
          { transform: [{ translateY: breathY }, { scaleY: breathScaleY }, { scaleX: breathScaleX }] },
        ]}
      >
        {piece(spriteBase, 161, 55, 190, 640 / 254)}
        {legs ? piece(spriteLegs, 171, 278, 170, 640 / 406, legs.raridade) : null}
        {showArmor ? piece(spriteArmor, 161, 145, 190, 640 / 566, armorRarity) : null}

        {hands
          ? [0.352, 0.648].map((cx) => (
              <View
                key={cx}
                style={[
                  styles.fistGlow,
                  {
                    width: x(0.06),
                    height: x(0.06),
                    borderRadius: x(0.06) / 2,
                    left: x(cx - 0.03),
                    top: y(0.628),
                    borderColor: RARITY_TINT[hands.raridade].color,
                    backgroundColor: `${RARITY_TINT[hands.raridade].color}33`,
                    shadowColor: RARITY_TINT[hands.raridade].color,
                    shadowOpacity: RARITY_TINT[hands.raridade].glow,
                    shadowRadius: x(0.03),
                  },
                ]}
              />
            ))
          : null}

        {accessory ? (
          <Svg
            pointerEvents="none"
            viewBox="0 0 512 554"
            style={[styles.layer, { left: 0, top: 0, width: stageW, height: stageH }]}
          >
            <Line x1={238} y1={168} x2={256} y2={196} stroke="#FBBF24" strokeWidth={3} strokeLinecap="round" />
            <Line x1={274} y1={168} x2={256} y2={196} stroke="#FBBF24" strokeWidth={3} strokeLinecap="round" />
            <Polygon
              points="256,195 266,208 256,223 246,208"
              fill={RARITY_TINT[accessory.raridade].color}
              stroke="rgba(255,255,255,0.9)"
              strokeWidth={2}
            />
            <Polygon points="256,195 266,208 256,208" fill="rgba(255,255,255,0.55)" />
          </Svg>
        ) : null}

        {head ? piece(spriteHelmet, 200, 18, 112, 640 / 446, head.raridade) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    position: "relative",
    maxWidth: "100%",
    overflow: "hidden",
    alignSelf: "center",
  },
  fill: {
    position: "absolute",
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
  },
  layer: {
    position: "absolute",
  },
  aura: {
    position: "absolute",
    borderWidth: 2.5,
    shadowOpacity: 0.65,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 0 },
  },
  fistGlow: {
    position: "absolute",
    borderWidth: 2,
    shadowOffset: { width: 0, height: 0 },
  },
});
