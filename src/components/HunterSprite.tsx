import React, { useEffect, useRef } from "react";
import { Animated, Image, StyleSheet, View } from "react-native";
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

const RARITY_GLOW: Record<ItemRarity, { color: string; opacity: number; radius: number }> = {
  comum: { color: "#9CA3AF", opacity: 0.25, radius: 4 },
  raro: { color: "#38BDF8", opacity: 0.55, radius: 8 },
  epico: { color: "#C084FC", opacity: 0.75, radius: 11 },
  lendario: { color: "#F59E0B", opacity: 0.95, radius: 15 },
};

/**
 * Caçador em sprite ilustrado em camadas (padrão enviado por Marcelo):
 * moldura dourada oval atrás, aura colorida pulsando maior que o boneco,
 * capa atrás do corpo e peças equipadas vestindo a base — elmo, armadura,
 * calça/joelheiras/botas, brilho nas mãos e gema no peito, com brilho da
 * cor da raridade. Sem item no slot, a camada some e aparece a roupa base.
 *
 * O sprite inteiro respira: sobe poucos px e expande de leve num ciclo
 * suave de ~2,4s, pés ancorados, sem girar e sem balançar pros lados.
 * A capa acompanha com movimento leve defasado.
 *
 * Posições conferidas por composição fora do app sobre palco 512×554:
 * base estreita ao centro, elmo recortado no topo (a sombra interna da
 * arte não cobre os olhos), armadura nos ombros/cintura, pernas da
 * cintura aos pés e capa saindo atrás dos ombros.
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

  // Palco na proporção da moldura (512×554).
  const stageW = size * 1.55;
  const stageH = stageW * (554 / 512);
  const x = (fraction: number) => stageW * fraction;
  const y = (fraction: number) => stageH * fraction;

  const glow = (raridade: ItemRarity) => {
    const g = RARITY_GLOW[raridade];
    return {
      shadowColor: g.color,
      shadowOpacity: g.opacity,
      shadowRadius: (g.radius / 512) * stageW,
      shadowOffset: { width: 0, height: 0 },
    };
  };

  // Respiração: sobe poucos px e expande de leve, pés ancorados.
  const breathY = breath.interpolate({ inputRange: [0, 1], outputRange: [0, -stageH * 0.008] });
  const breathScaleY = breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.012] });
  const breathScaleX = breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.006] });
  // Capa defasada: desce de leve enquanto o corpo sobe.
  const capeY = breath.interpolate({ inputRange: [0, 1], outputRange: [0, stageH * 0.006] });
  const capeScaleY = breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.008] });

  const layer = (
    source: string,
    left: number,
    top: number,
    width: number,
    aspect: number,
    extra?: object
  ) => (
    <Image
      source={{ uri: source }}
      resizeMode="contain"
      style={[
        styles.layer,
        { left: x(left), top: y(top), width: x(width), height: x(width) * aspect },
        extra,
      ]}
    />
  );

  return (
    <View style={[styles.stage, { width: stageW, height: stageH }]}>
      {/* Moldura dourada oval atrás de tudo */}
      <Image
        source={{ uri: spriteFrame }}
        resizeMode="contain"
        style={[styles.layer, { left: 0, top: 0, width: stageW, height: stageH }]}
      />

      {/* Aura colorida maior que o boneco, pulsando, sem girar */}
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

      {/* Capa atrás do corpo, movimento leve defasado da respiração */}
      {showArmor ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.fill,
            { transform: [{ translateY: capeY }, { scaleY: capeScaleY }] },
          ]}
        >
          {layer(spriteCape, 91 / 512, 140 / 554, 330 / 512, 640 / 501, glow(armorRarity))}
        </Animated.View>
      ) : null}

      {/* Corpo + peças equipadas, respirando junto */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.fill,
          {
            transform: [
              { translateY: breathY },
              { scaleY: breathScaleY },
              { scaleX: breathScaleX },
            ],
          },
        ]}
      >
        {layer(spriteBase, 161 / 512, 55 / 554, 190 / 512, 640 / 253)}
        {legs ? layer(spriteLegs, 161 / 512, 300 / 554, 190 / 512, 640 / 409, glow(legs.raridade)) : null}
        {showArmor
          ? layer(spriteArmor, 131 / 512, 150 / 554, 250 / 512, 640 / 566, glow(armorRarity))
          : null}

        {/* Brilho da raridade nos punhos (slot mãos) */}
        {hands
          ? [0.352, 0.648].map((cx) => (
              <View
                key={cx}
                style={[
                  styles.fistGlow,
                  {
                    width: x(0.085),
                    height: x(0.085),
                    borderRadius: x(0.085) / 2,
                    left: x(cx - 0.0425),
                    top: y(0.648),
                    borderColor: RARITY_GLOW[hands.raridade].color,
                    backgroundColor: `${RARITY_GLOW[hands.raridade].color}33`,
                    shadowColor: RARITY_GLOW[hands.raridade].color,
                    shadowOpacity: RARITY_GLOW[hands.raridade].opacity,
                    shadowRadius: x(0.03),
                  },
                ]}
              />
            ))
          : null}

        {/* Gema do acessório no peito */}
        {accessory ? (
          <View
            style={[
              styles.gem,
              {
                width: x(0.045),
                height: x(0.045),
                left: x(0.5 - 0.0225),
                top: y(showArmor ? 0.415 : 0.4),
                backgroundColor: RARITY_GLOW[accessory.raridade].color,
                shadowColor: RARITY_GLOW[accessory.raridade].color,
                shadowOpacity: RARITY_GLOW[accessory.raridade].opacity,
                shadowRadius: x(0.035),
              },
            ]}
          />
        ) : null}

        {/* Elmo recortado no topo: a sombra interna da arte não cobre os olhos */}
        {head ? (
          <View
            style={[
              styles.helmetCrop,
              {
                left: x(195 / 512),
                top: y(14 / 554),
                width: x(122 / 512),
                height: x(122 / 512) * (640 / 447) * 0.52,
              },
            ]}
          >
            <Image
              source={{ uri: spriteHelmet }}
              resizeMode="contain"
              style={[
                { width: x(122 / 512), height: x(122 / 512) * (640 / 447) },
                glow(head.raridade),
              ]}
            />
          </View>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    position: "relative",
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
  helmetCrop: {
    position: "absolute",
    overflow: "hidden",
  },
  fistGlow: {
    position: "absolute",
    borderWidth: 2,
    shadowOffset: { width: 0, height: 0 },
  },
  gem: {
    position: "absolute",
    transform: [{ rotate: "45deg" }],
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.85)",
    shadowOffset: { width: 0, height: 0 },
  },
});
