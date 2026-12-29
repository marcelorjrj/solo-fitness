import React, { useEffect, useRef } from "react";
import { Animated, Image, StyleSheet, View } from "react-native";
import Svg, { Circle, Line, Polygon } from "react-native-svg";
import type { EquipmentSlot, ItemRarity, PlayerRPGState } from "../services/rpgSystem";
import {
  spriteArmor,
  spriteBase,
  spriteBaseFemale,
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

/** Aparência pública do avatar (perfil de outra pessoa). */
export interface PublicAvatarLook {
  sexo?: "masculino" | "feminino" | null;
  aura?: string | null;
  /** Raridade equipada em cada slot (null = vazio). */
  equipados?: Partial<Record<EquipmentSlot, ItemRarity | null>> | null;
  /** Cosméticos equipados (kind -> cor/valor), ex.: { armadura: "#3B0764", espada: "#F97316" }. */
  avatarCosmeticos?: Record<string, string> | null;
}

/**
 * Caçador vestível em camadas (componentes enviados por Marcelo, recorte
 * limpo sem fundo): moldura dourada atrás, aura pulsando maior que o
 * boneco, capa atrás do corpo e peças equipadas vestindo a base — elmo,
 * armadura, calça/joelheiras/botas — cada uma na cor da raridade do item.
 * Desequipar some com a peça e aparece a roupa base. Mãos vestem manopla
 * desenhada (SVG) e acessório vira espada na mão direita + amuleto no
 * peito, na cor da raridade; cosmético de espada tinge a lâmina e
 * cosmético de armadura (próprio ou do look público) tinge armadura/capa
 * com a cor do cosmético.
 *
 * Respira de leve (sobe poucos px e expande, pés ancorados, sem girar);
 * capa acompanha defasada. Posições/tints conferidos por composição
 * visual fora do app (nada equipado, elmo lendário + calça épica, tudo
 * equipado) sobre o palco 512×554.
 */
/**
 * Manopla desenhada (SVG) vestindo a mão, na cor da raridade: punho,
 * punho fechado com placas nos dedos, polegar para dentro e gema.
 * Coordenadas no palco 512×554; mãos em x≈180 e x≈332, y≈342.
 * Base escura + cor da raridade por cima para não destoar da arte.
 */
function gauntlet(cx: number, thumbDir: 1 | -1, raridade: ItemRarity) {
  const { color, glow } = RARITY_TINT[raridade];
  const cy = 342;
  const pts = (list: [number, number][]) =>
    list.map(([dx, dy]) => `${cx + dx * 0.95},${cy + dy * 0.95}`).join(" ");
  return (
    <React.Fragment key={`gauntlet-${cx}`}>
      <Circle cx={cx} cy={cy} r={28} fill={color} opacity={0.1 + glow * 0.1} />
      {/* Punho da manopla (antebraço) */}
      <Polygon
        points={pts([[-21, -36], [21, -36], [16, -12], [-16, -12]])}
        fill={color}
        opacity={0.75}
        stroke="rgba(2,6,16,0.55)"
        strokeWidth={2}
      />
      <Line x1={cx - 15} y1={cy - 20} x2={cx + 15} y2={cy - 20} stroke="rgba(255,255,255,0.4)" strokeWidth={2.5} />
      {/* Punho fechado: base escura de metal + cor da raridade */}
      <Polygon
        points={pts([[-17, -12], [17, -12], [19, 8], [12, 23], [-12, 23], [-19, 8]])}
        fill="#1E293B"
        stroke="rgba(2,6,16,0.65)"
        strokeWidth={2}
      />
      <Polygon
        points={pts([[-17, -12], [17, -12], [19, 8], [12, 23], [-12, 23], [-19, 8]])}
        fill={color}
        opacity={0.68}
      />
      {/* Placa dos nós dos dedos + divisões dos dedos */}
      <Polygon
        points={pts([[-17, -12], [17, -12], [18, -1], [-18, -1]])}
        fill="rgba(255,255,255,0.18)"
      />
      {[-9, 0, 9].map((dx) => (
        <Line
          key={dx}
          x1={cx + dx * 0.95}
          y1={cy + 2}
          x2={cx + dx * 0.95}
          y2={cy + 16}
          stroke="rgba(2,6,16,0.45)"
          strokeWidth={2}
        />
      ))}
      {/* Polegar para o lado de dentro do corpo */}
      <Polygon
        points={pts([
          [thumbDir * 13, -5],
          [thumbDir * 25, 1],
          [thumbDir * 21, 15],
          [thumbDir * 12, 11],
        ])}
        fill={color}
        opacity={0.75}
        stroke="rgba(2,6,16,0.6)"
        strokeWidth={2}
      />
      <Circle cx={cx} cy={cy + 6} r={4} fill="#FFFFFF" opacity={0.9} stroke={color} strokeWidth={1.5} />
    </React.Fragment>
  );
}

/**
 * Espada desenhada (SVG) na mão direita, lâmina para baixo e para fora,
 * na cor da raridade do acessório ou do cosmético de espada. O cabo
 * passa por cima da manopla, como se estivesse segurando.
 */
function sword(bladeColor: string, glow: number) {
  return (
    <React.Fragment key="sword">
      {/* Brilho da lâmina */}
      <Line x1={340} y1={356} x2={404} y2={478} stroke={bladeColor} strokeWidth={18} strokeLinecap="round" opacity={0.1 + glow * 0.14} />
      {/* Lâmina de aço tingida pela raridade, fio brilhante */}
      <Polygon
        points="330,362 350,350 404,478"
        fill="#CBD5E1"
        stroke="rgba(2,6,16,0.65)"
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <Polygon points="330,362 350,350 404,478" fill={bladeColor} opacity={0.42} />
      <Polygon points="340,356 347,352 404,478" fill="rgba(255,255,255,0.5)" />
      <Line x1={330} y1={362} x2={404} y2={478} stroke={bladeColor} strokeWidth={3} strokeLinecap="round" />
      <Line x1={340} y1={356} x2={400} y2={470} stroke="rgba(2,6,16,0.35)" strokeWidth={2} />
      {/* Guarda dourada */}
      <Line x1={319} y1={368} x2={361} y2={344} stroke="#F59E0B" strokeWidth={9} strokeLinecap="round" />
      <Line x1={319} y1={368} x2={361} y2={344} stroke="rgba(255,255,255,0.45)" strokeWidth={3} strokeLinecap="round" />
      {/* Cabo + pomo */}
      <Line x1={340} y1={356} x2={322} y2={326} stroke="#451A03" strokeWidth={11} strokeLinecap="round" />
      <Line x1={334} y1={346} x2={327} y2={334} stroke="rgba(255,255,255,0.35)" strokeWidth={3} strokeLinecap="round" />
      <Circle cx={320} cy={322} r={8} fill="#F59E0B" stroke="rgba(2,6,16,0.55)" strokeWidth={2} />
      <Circle cx={340} cy={356} r={5} fill={bladeColor} stroke="#FFFFFF" strokeWidth={1.5} />
    </React.Fragment>
  );
}

export function HunterSprite({
  player,
  look,
  size = 190,
}: {
  player?: PlayerRPGState;
  /** Aparência pública de outra pessoa (popup de perfil). */
  look?: PublicAvatarLook | null;
  size?: number;
}) {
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

  const auraId = player?.aparencia.aura || look?.aura || "azul_sistema";
  const feminino = (player?.aparencia.sexo ?? look?.sexo) === "feminino";
  const aura = AURA_COLORS[auraId] ?? "#38BDF8";
  const auraVisible = auraId !== "nenhuma";

  const rarityOf = (slot: EquipmentSlot): ItemRarity | null =>
    player?.equipados[slot]?.raridade ?? look?.equipados?.[slot] ?? null;
  const head = rarityOf("cabeca");
  const torso = rarityOf("torso");
  const hands = rarityOf("maos");
  const legs = rarityOf("pernas");
  const accessory = rarityOf("acessorio");
  const cosmeticColor = (kind: string): string | null => {
    const value = player?.equippedCosmetics?.[kind] ?? look?.avatarCosmeticos?.[kind];
    return value && /^#[0-9a-fA-F]{6}$/.test(value) ? value : null;
  };
  const armorCosmetic = cosmeticColor("armadura");
  const swordCosmetic = cosmeticColor("espada");
  const showArmor = Boolean(torso) || Boolean(armorCosmetic);
  const armorRarity: ItemRarity = torso ?? "epico";
  // Cosmético de armadura tinge com a cor dele (próprio ou público);
  // sem cosmético, vale a cor da raridade do item de torso.
  const armorTint = armorCosmetic
    ? { color: armorCosmetic, opacity: 0.42, glow: 0.65 }
    : RARITY_TINT[armorRarity];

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
    tintScale = 1,
    customTint?: { color: string; opacity: number; glow: number }
  ) => {
    const box = {
      left: x(left / 512),
      top: y(top / 554),
      width: x(width / 512),
      height: x(width / 512) * aspect,
    };
    const tint = customTint ?? (raridade ? RARITY_TINT[raridade] : null);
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
          {piece(spriteCape, 100, 138, 312, 640 / 503, armorRarity, 0.5, armorTint)}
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
        {feminino
          ? piece(spriteBaseFemale, 161, 55, 190, 640 / 255)
          : piece(spriteBase, 161, 55, 190, 640 / 254)}
        {legs ? piece(spriteLegs, 171, 278, 170, 640 / 406, legs) : null}
        {showArmor ? piece(spriteArmor, 161, 145, 190, 640 / 566, armorRarity, 1, armorTint) : null}

        {/* Manoplas, espada e amuleto desenhados (SVG) sobre o sprite,
            dentro do mesmo grupo que respira — sem girar. */}
        {hands || accessory || swordCosmetic ? (
          <Svg
            pointerEvents="none"
            viewBox="0 0 512 554"
            style={[styles.layer, { left: 0, top: 0, width: stageW, height: stageH }]}
          >
            {hands ? gauntlet(180, 1, hands) : null}
            {hands ? gauntlet(332, -1, hands) : null}
            {accessory || swordCosmetic
              ? sword(
                  swordCosmetic ?? RARITY_TINT[accessory as ItemRarity].color,
                  accessory ? RARITY_TINT[accessory].glow : 0.7
                )
              : null}
            {accessory ? (
              <React.Fragment>
                <Line x1={238} y1={168} x2={256} y2={196} stroke="#FBBF24" strokeWidth={3} strokeLinecap="round" />
                <Line x1={274} y1={168} x2={256} y2={196} stroke="#FBBF24" strokeWidth={3} strokeLinecap="round" />
                <Polygon
                  points="256,195 266,208 256,223 246,208"
                  fill={RARITY_TINT[accessory].color}
                  stroke="rgba(255,255,255,0.9)"
                  strokeWidth={2}
                />
                <Polygon points="256,195 266,208 256,208" fill="rgba(255,255,255,0.55)" />
              </React.Fragment>
            ) : null}
          </Svg>
        ) : null}

        {head ? piece(spriteHelmet, 200, 18, 112, 640 / 446, head) : null}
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
});
