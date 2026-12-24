import React, { useEffect, useId, useRef } from "react";
import { Animated, StyleSheet, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";
import type { ItemRarity, PlayerRPGState, RPGItem } from "../services/rpgSystem";

const HAIR_NAMES: Record<string, string> = {
  preto: "#141824",
  castanho: "#5C2E0E",
  loiro: "#D99A16",
  branco: "#DCE5F2",
  roxo: "#6D28D9",
};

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

const RARITY: Record<ItemRarity, { base: string; light: string; dark: string; accent: string; level: number }> = {
  comum: { base: "#7E8CA0", light: "#CBD5E1", dark: "#39465A", accent: "#E2E8F0", level: 0 },
  raro: { base: "#0369A1", light: "#7DD3FC", dark: "#082F49", accent: "#38BDF8", level: 1 },
  epico: { base: "#7E22CE", light: "#D8B4FE", dark: "#2E1065", accent: "#C084FC", level: 2 },
  lendario: { base: "#B45309", light: "#FDE68A", dark: "#451A03", accent: "#F59E0B", level: 3 },
};

const INK = "#060B16";

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const value = parseInt(clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean, 16);
  if (Number.isNaN(value)) return [56, 189, 248];
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function shade(hex: string, factor: number): string {
  const [r, g, b] = hexToRgb(hex);
  const channel = (v: number) => Math.min(255, Math.max(0, Math.round(v * factor)));
  return `#${[channel(r), channel(g), channel(b)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function mix(a: string, b: string, amount: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return `#${ca.map((v, i) => Math.round(v + (cb[i] - v) * amount).toString(16).padStart(2, "0")).join("")}`;
}

function isAmulet(item?: RPGItem | null): boolean {
  if (!item) return false;
  return /amuleto|emblema|colar|anel|pingente|medalh/.test(`${item.nome} ${item.visualId}`.toLowerCase());
}

/**
 * Caçador anime/mangá adulto desenhado em camadas (SVG).
 *
 * Proporções adultas (cabeça pequena em relação ao corpo, tronco e pernas
 * longos, ombros largos), rosto com maxilar marcado e olhos estreitos
 * afiados, cel-shading com contorno escuro. Cada slot equipado muda o
 * desenho — elmo, armadura/ombreiras, manoplas, joelheiras/botas e
 * espada/amuleto, na cor e com os detalhes da raridade. Sexo, pele,
 * cabelo e aura da personalização também mudam o personagem.
 *
 * A aura é uma elipse de energia MAIOR que o boneco, pulsando atrás dele,
 * sem girar.
 */
export function HunterSprite({ player, size = 190 }: { player: PlayerRPGState; size?: number }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1250, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 1250, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const feminino = player.aparencia.sexo === "feminino";
  const skin = player.aparencia.corPele || "#D99E63";
  const skinLight = mix(skin, "#FFFFFF", 0.24);
  const skinDark = shade(skin, 0.68);
  const skinShadow = shade(skin, 0.82);
  const hair = HAIR_NAMES[player.aparencia.cabelo] ?? player.aparencia.cabelo ?? "#141824";
  const hairLight = mix(hair, "#FFFFFF", 0.38);
  const hairDark = shade(hair, 0.5);
  const auraId = player.aparencia.aura || "azul_sistema";
  const aura = AURA_COLORS[auraId] ?? "#38BDF8";
  const auraVisible = auraId !== "nenhuma";

  const head = player.equipados.cabeca;
  const torsoItem = player.equipados.torso;
  const hands = player.equipados.maos;
  const legs = player.equipados.pernas;
  const accessory = player.equipados.acessorio;
  const armorCosmetic = player.equippedCosmetics?.armadura;
  const swordCosmetic = player.equippedCosmetics?.espada;

  const helmetPal = head ? RARITY[head.raridade] : null;
  const armorPal = torsoItem
    ? RARITY[torsoItem.raridade]
    : armorCosmetic
      ? { base: armorCosmetic, light: mix(armorCosmetic, "#FFFFFF", 0.42), dark: shade(armorCosmetic, 0.42), accent: mix(armorCosmetic, "#FFFFFF", 0.62), level: 2 }
      : null;
  const glovePal = hands ? RARITY[hands.raridade] : null;
  const legPal = legs ? RARITY[legs.raridade] : null;
  const amulet = isAmulet(accessory);
  const showSword = Boolean(swordCosmetic) || Boolean(accessory && !amulet);
  const swordColor = swordCosmetic ?? (accessory ? RARITY[accessory.raridade].accent : "#CBD5E1");
  const swordLevel = accessory ? RARITY[accessory.raridade].level : swordCosmetic ? 2 : 0;
  const amuletPal = accessory && amulet ? RARITY[accessory.raridade] : null;

  // viewBox 260x440: personagem adulto, ~5,5 cabeças de altura.
  const charHeight = size * (440 / 260);
  const stageWidth = size * 1.42;
  const stageHeight = size * 1.86;
  const auraWidth = size * 1.36;
  const auraHeight = size * 1.82;

  const g = (name: string) => `${name}-${uid}`;
  const outline = { stroke: INK, strokeWidth: 2.6, strokeLinejoin: "round" as const };

  return (
    <View style={[styles.stage, { width: stageWidth, height: stageHeight }]}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.aura,
          {
            width: auraWidth,
            height: auraHeight,
            borderRadius: auraHeight / 2,
            borderColor: auraVisible ? aura : "rgba(56,189,248,0.32)",
            backgroundColor: auraVisible ? `${aura}22` : "rgba(56,189,248,0.06)",
            shadowColor: aura,
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1] }),
            transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }) }],
          },
        ]}
      >
        <View
          style={[
            styles.auraInner,
            {
              width: auraWidth * 0.84,
              height: auraHeight * 0.88,
              borderRadius: auraHeight / 2,
              borderColor: auraVisible ? `${aura}80` : "rgba(56,189,248,0.2)",
            },
          ]}
        />
      </Animated.View>

      <Svg width={size} height={charHeight} viewBox="0 0 260 440">
        <Defs>
          <LinearGradient id={g("skin")} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={skinLight} />
            <Stop offset="0.55" stopColor={skin} />
            <Stop offset="1" stopColor={skinDark} />
          </LinearGradient>
          <LinearGradient id={g("hair")} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={hairLight} />
            <Stop offset="0.4" stopColor={hair} />
            <Stop offset="1" stopColor={hairDark} />
          </LinearGradient>
          <LinearGradient id={g("cape")} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#1B3357" />
            <Stop offset="0.55" stopColor="#0A1930" />
            <Stop offset="1" stopColor="#040B18" />
          </LinearGradient>
          <LinearGradient id={g("shirt")} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#4A6288" />
            <Stop offset="0.55" stopColor="#2A3F63" />
            <Stop offset="1" stopColor="#16263F" />
          </LinearGradient>
          <LinearGradient id={g("pants")} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#42587C" />
            <Stop offset="0.55" stopColor="#243656" />
            <Stop offset="1" stopColor="#121F36" />
          </LinearGradient>
          {armorPal ? (
            <LinearGradient id={g("armor")} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={armorPal.light} />
              <Stop offset="0.42" stopColor={armorPal.base} />
              <Stop offset="1" stopColor={armorPal.dark} />
            </LinearGradient>
          ) : null}
          {helmetPal ? (
            <LinearGradient id={g("helmet")} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={helmetPal.light} />
              <Stop offset="0.45" stopColor={helmetPal.base} />
              <Stop offset="1" stopColor={helmetPal.dark} />
            </LinearGradient>
          ) : null}
          {glovePal ? (
            <LinearGradient id={g("glove")} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={glovePal.light} />
              <Stop offset="1" stopColor={glovePal.dark} />
            </LinearGradient>
          ) : null}
          {legPal ? (
            <LinearGradient id={g("legs")} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={legPal.light} />
              <Stop offset="0.45" stopColor={legPal.base} />
              <Stop offset="1" stopColor={legPal.dark} />
            </LinearGradient>
          ) : null}
          <LinearGradient id={g("blade")} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#FFFFFF" />
            <Stop offset="0.45" stopColor={mix(swordColor, "#FFFFFF", 0.5)} />
            <Stop offset="1" stopColor={shade(swordColor, 0.5)} />
          </LinearGradient>
          <RadialGradient id={g("eye")} cx="0.5" cy="0.35" r="0.75">
            <Stop offset="0" stopColor="#BAE6FD" />
            <Stop offset="0.45" stopColor="#0284C7" />
            <Stop offset="1" stopColor="#082F6B" />
          </RadialGradient>
          <RadialGradient id={g("core")} cx="0.5" cy="0.4" r="0.7">
            <Stop offset="0" stopColor="#ECFEFF" />
            <Stop offset="0.45" stopColor="#22D3EE" />
            <Stop offset="1" stopColor="#0369A1" />
          </RadialGradient>
        </Defs>

        {/* sombra no chão */}
        <Ellipse cx="130" cy="428" rx="62" ry="8" fill="#000000" opacity="0.55" />
        <Ellipse cx="130" cy="426" rx="40" ry="5" fill={aura} opacity={auraVisible ? 0.3 : 0.1} />

        {/* capa longa atrás do corpo, com dobras */}
        <Path d="M84 118 C46 160 34 280 42 416 L72 398 L86 420 C78 300 84 200 100 140 Z" fill={`url(#${g("cape")})`} {...outline} />
        <Path d="M176 118 C214 160 226 280 218 416 L188 398 L174 420 C182 300 176 200 160 140 Z" fill={`url(#${g("cape")})`} {...outline} />
        <Path d="M62 190 C54 260 54 340 60 400 M198 190 C206 260 206 340 200 400" stroke="#38BDF8" strokeWidth="2.2" fill="none" opacity="0.3" strokeLinecap="round" />
        <Path d="M78 170 C72 250 74 340 80 404 M182 170 C188 250 186 340 180 404" stroke="#000000" strokeWidth="3" fill="none" opacity="0.35" strokeLinecap="round" />

        {/* cabelo longo feminino atrás do corpo */}
        {feminino && !head ? (
          <G>
            <Path d="M100 44 C84 110 82 196 94 268 L108 238 C102 180 104 118 110 74 Z" fill={`url(#${g("hair")})`} {...outline} />
            <Path d="M160 44 C176 110 178 196 166 268 L152 238 C158 180 156 118 150 74 Z" fill={`url(#${g("hair")})`} {...outline} />
            <Path d="M96 100 C92 160 94 216 100 252 M164 100 C168 160 166 216 160 252" stroke={hairLight} strokeWidth="2.6" fill="none" opacity="0.5" strokeLinecap="round" />
          </G>
        ) : null}

        {/* pernas longas: calça simples ou reforçada pelo item */}
        <Path
          d="M96 238 C92 290 90 348 92 398 L114 398 C118 350 124 306 130 278 C136 306 142 350 146 398 L168 398 C170 348 168 290 164 238 C142 228 118 228 96 238 Z"
          fill={legPal ? `url(#${g("legs")})` : `url(#${g("pants")})`}
          {...outline}
        />
        {/* cel-shading das pernas: luz à esquerda, sombra à direita */}
        <Path d="M98 242 C95 296 92 350 90 396 L106 396 C108 340 112 290 118 252 Z" fill="#FFFFFF" opacity="0.1" />
        <Path d="M162 242 C165 296 168 350 170 396 L152 396 C150 340 146 290 140 252 Z" fill="#000000" opacity="0.28" />
        <Path d="M130 276 C128 318 127 358 126 396 M130 276 C132 318 133 358 134 396" stroke="#000000" strokeWidth="2.2" fill="none" opacity="0.35" />
        {legPal ? (
          <G>
            <Path d="M94 254 C106 247 120 247 126 256 C122 276 112 288 100 290 C92 279 90 265 94 254 Z" fill={legPal.dark} opacity="0.75" />
            <Path d="M166 254 C154 247 140 247 134 256 C138 276 148 288 160 290 C168 279 170 265 166 254 Z" fill={legPal.dark} opacity="0.75" />
            {/* joelheiras */}
            <Path d="M90 318 C100 310 116 310 122 320 C120 338 110 347 100 345 C90 341 86 329 90 318 Z" fill={legPal.light} {...outline} />
            <Path d="M170 318 C160 310 144 310 138 320 C140 338 150 347 160 345 C170 341 174 329 170 318 Z" fill={legPal.light} {...outline} />
            <Circle cx="106" cy="328" r="4.2" fill={legPal.accent} />
            <Circle cx="154" cy="328" r="4.2" fill={legPal.accent} />
            {legPal.level >= 2 ? (
              <G stroke={legPal.accent} strokeWidth="2.2" fill="none" opacity="0.9" strokeLinecap="round">
                <Path d="M94 352 L120 352 M166 352 L140 352" />
                <Path d="M96 372 L118 372 M164 372 L142 372" />
              </G>
            ) : null}
          </G>
        ) : (
          <G stroke="#38BDF8" strokeWidth="2" fill="none" opacity="0.4" strokeLinecap="round">
            <Path d="M96 292 L120 286 M164 292 L140 286" />
          </G>
        )}

        {/* botas do item ou tênis simples */}
        {legPal ? (
          <G>
            <Path d="M84 392 L120 392 L124 418 C124 424 118 426 108 426 L72 426 C67 426 65 421 68 414 C72 405 77 397 84 392 Z" fill={legPal.dark} {...outline} />
            <Path d="M176 392 L140 392 L136 418 C136 424 142 426 152 426 L188 426 C193 426 195 421 192 414 C188 405 183 397 176 392 Z" fill={legPal.dark} {...outline} />
            <Path d="M84 392 L120 392 L121 403 L82 403 Z" fill={legPal.light} />
            <Path d="M176 392 L140 392 L139 403 L178 403 Z" fill={legPal.light} />
            <Rect x="94" y="405" width="17" height="6" rx="2.5" fill={legPal.accent} />
            <Rect x="149" y="405" width="17" height="6" rx="2.5" fill={legPal.accent} />
          </G>
        ) : (
          <G>
            <Path d="M84 396 L120 396 L124 418 C124 424 118 426 108 426 L70 426 C65 426 63 421 67 414 C71 407 77 400 84 396 Z" fill="#1C2739" {...outline} />
            <Path d="M176 396 L140 396 L136 418 C136 424 142 426 152 426 L190 426 C195 426 197 421 193 414 C189 407 183 400 176 396 Z" fill="#1C2739" {...outline} />
            <Path d="M66 420 L124 420 L124 426 L70 426 C66 426 64 424 66 420 Z" fill="#E2E8F0" />
            <Path d="M194 420 L136 420 L136 426 L190 426 C194 426 196 424 194 420 Z" fill="#E2E8F0" />
            <Path d="M90 404 L112 404 M150 404 L172 404" stroke="#38BDF8" strokeWidth="2.6" strokeLinecap="round" />
          </G>
        )}

        {/* braços longos e musculosos */}
        <Path d="M88 128 C60 140 42 190 40 246 C39 266 56 272 66 254 C78 218 88 176 100 148 Z" fill={armorPal ? shade(armorPal.base, 0.7) : `url(#${g("skin")})`} {...outline} />
        <Path d="M172 128 C200 140 218 190 220 246 C221 266 204 272 194 254 C182 218 172 176 160 148 Z" fill={armorPal ? shade(armorPal.base, 0.58) : `url(#${g("skin")})`} {...outline} />
        {/* definição muscular / sombra dos braços */}
        <Path d="M64 170 C56 200 54 232 58 256 M196 170 C204 200 206 232 202 256" stroke="#000000" strokeWidth="2.6" fill="none" opacity="0.3" strokeLinecap="round" />
        <Path d="M76 160 C70 196 68 228 72 254" stroke="#FFFFFF" strokeWidth="2.2" fill="none" opacity="0.16" strokeLinecap="round" />
        {!armorPal ? (
          <G>
            <Path d="M82 130 C64 142 52 166 47 196 L78 204 C84 178 92 156 100 144 Z" fill={`url(#${g("shirt")})`} {...outline} />
            <Path d="M178 130 C196 142 208 166 213 196 L182 204 C176 178 168 156 160 144 Z" fill={`url(#${g("shirt")})`} {...outline} />
          </G>
        ) : (
          <G stroke={armorPal.accent} strokeWidth="2.2" fill="none" opacity="0.85" strokeLinecap="round">
            <Path d="M54 214 C64 221 76 223 84 218" />
            <Path d="M206 214 C196 221 184 223 176 218" />
            <Path d="M52 240 C62 247 74 249 82 244" />
            <Path d="M208 240 C198 247 186 249 178 244" />
          </G>
        )}

        {/* tronco longo: roupa de treino ou armadura */}
        {armorPal ? (
          <G>
            <Path
              d={
                feminino
                  ? "M76 126 C98 110 162 110 184 126 C178 160 166 190 154 212 C164 226 168 242 164 258 C142 268 118 268 96 258 C92 242 96 226 106 212 C94 190 82 160 76 126 Z"
                  : "M72 126 C96 109 164 109 188 126 L176 194 L164 258 C142 269 118 269 96 258 L84 194 Z"
              }
              fill={`url(#${g("armor")})`}
              {...outline}
            />
            {/* placas do peito com cel-shading */}
            <Path d="M86 138 C104 128 122 128 130 140 L130 196 C112 198 96 188 88 168 Z" fill="#FFFFFF" opacity="0.2" />
            <Path d="M174 138 C156 128 138 128 130 140 L130 196 C148 198 164 188 172 168 Z" fill="#000000" opacity="0.22" />
            <Path d="M130 140 L130 238" stroke={armorPal.dark} strokeWidth="2.8" opacity="0.8" />
            <Path d="M94 208 C112 217 148 217 166 208 M98 230 C114 238 146 238 162 230" stroke={armorPal.dark} strokeWidth="2.6" fill="none" opacity="0.7" />
            {/* abdômen segmentado */}
            <Path d="M112 202 L148 202 M110 220 L150 220" stroke="#000000" strokeWidth="2.2" opacity="0.3" strokeLinecap="round" />
            {/* núcleo de energia */}
            <Circle cx="130" cy="172" r={armorPal.level >= 2 ? 15 : 12} fill={armorPal.accent} opacity="0.35" />
            <Circle cx="130" cy="172" r={armorPal.level >= 2 ? 10 : 8} fill={`url(#${g("core")})`} />
            <Circle cx="126" cy="168" r="2.6" fill="#FFFFFF" />
            {armorPal.level >= 1 ? (
              <G stroke={armorPal.accent} strokeWidth="2.6" fill="none" opacity="0.95" strokeLinecap="round">
                <Path d="M98 152 C108 162 118 168 128 170" />
                <Path d="M162 152 C152 162 142 168 132 170" />
              </G>
            ) : null}
            {/* cinto */}
            <Path d="M86 246 L174 246 L176 264 C148 275 112 275 84 264 Z" fill="#0D1424" {...outline} />
            <Rect x="117" y="247" width="26" height="16" rx="4" fill={armorPal.accent} />
            <Rect x="124" y="251" width="12" height="8" rx="2" fill={armorPal.dark} />
            <Rect x="92" y="250" width="14" height="12" rx="3" fill="#1F2937" />
            <Rect x="154" y="250" width="14" height="12" rx="3" fill="#1F2937" />
          </G>
        ) : (
          <G>
            <Path
              d={
                feminino
                  ? "M78 128 C100 112 160 112 182 128 C176 162 164 192 152 214 C162 228 166 244 162 260 C140 269 120 269 98 260 C94 244 98 228 108 214 C96 192 84 162 78 128 Z"
                  : "M74 128 C98 111 162 111 186 128 L174 196 L162 260 C140 270 120 270 98 260 L86 196 Z"
              }
              fill={`url(#${g("shirt")})`}
              {...outline}
            />
            {/* peitoral e abdômen sob a roupa */}
            <Path d="M88 142 C106 132 122 132 130 144 L130 200 C110 200 94 186 88 162 Z" fill="#FFFFFF" opacity="0.1" />
            <Path d="M172 142 C154 132 138 132 130 144 L130 200 C150 200 166 186 172 162 Z" fill="#000000" opacity="0.22" />
            <Path d="M100 130 C112 144 148 144 160 130 C154 150 106 150 100 130 Z" fill="#0A1322" />
            <Path d="M130 158 L130 244" stroke="#38BDF8" strokeWidth="2.4" opacity="0.5" strokeLinecap="round" />
            <Path d="M94 204 C112 213 148 213 166 204 M98 228 C114 236 146 236 162 228" stroke="#000000" strokeWidth="2.4" fill="none" opacity="0.35" />
            <Path d="M86 248 L174 248 L174 262 C147 272 113 272 86 262 Z" fill="#0A1322" />
          </G>
        )}

        {/* ombreiras grandes (só com armadura) */}
        {armorPal ? (
          <G>
            <Path d="M36 148 C36 112 72 92 104 110 C104 138 84 156 58 158 C44 158 35 156 36 148 Z" fill={`url(#${g("armor")})`} {...outline} />
            <Path d="M224 148 C224 112 188 92 156 110 C156 138 176 156 202 158 C216 158 225 156 224 148 Z" fill={`url(#${g("armor")})`} {...outline} />
            <Path d="M44 140 C58 152 84 152 98 140 M216 140 C202 152 176 152 162 140" stroke={armorPal.dark} strokeWidth="3" fill="none" opacity="0.8" />
            <Path d="M56 124 C68 110 88 106 98 114" stroke={armorPal.light} strokeWidth="3.4" fill="none" strokeLinecap="round" />
            <Path d="M204 124 C192 110 172 106 162 114" stroke={armorPal.light} strokeWidth="3.4" fill="none" strokeLinecap="round" />
            {armorPal.level >= 2 ? (
              <G fill={armorPal.accent} {...outline}>
                <Path d="M58 116 L42 92 L74 104 Z" />
                <Path d="M202 116 L218 92 L186 104 Z" />
              </G>
            ) : null}
            {armorPal.level >= 3 ? (
              <G fill={armorPal.accent}>
                <Circle cx="72" cy="130" r="4.4" />
                <Circle cx="188" cy="130" r="4.4" />
              </G>
            ) : null}
          </G>
        ) : null}

        {/* gola alta / gorjal */}
        <Path
          d="M104 104 C118 120 142 120 156 104 L166 134 C146 150 114 150 94 134 Z"
          fill={armorPal ? shade(armorPal.base, 0.5) : "#13233F"}
          {...outline}
        />
        <Path d="M108 116 C120 128 140 128 152 116" stroke={armorPal ? armorPal.accent : "#38BDF8"} strokeWidth="2.6" fill="none" opacity="0.9" strokeLinecap="round" />

        {/* amuleto no peito */}
        {amuletPal ? (
          <G>
            <Path d="M106 128 C116 154 144 154 154 128" stroke={amuletPal.accent} strokeWidth="2.6" fill="none" />
            <Circle cx="130" cy="166" r="13" fill={amuletPal.accent} opacity="0.35" />
            <Path d="M130 150 L142 166 L130 186 L118 166 Z" fill={amuletPal.base} {...outline} />
            <Path d="M130 156 L136 166 L130 180 L124 166 Z" fill={amuletPal.light} />
            <Circle cx="127" cy="162" r="2" fill="#FFFFFF" />
          </G>
        ) : null}

        {/* espada longa na mão direita */}
        {showSword ? (
          <G>
            {swordLevel >= 1 ? <Path d="M204 266 L250 388" stroke={swordColor} strokeWidth="14" strokeLinecap="round" opacity="0.26" /> : null}
            <Path d="M198 270 L212 263 L252 378 L243 389 L206 282 Z" fill={`url(#${g("blade")})`} {...outline} />
            <Path d="M207 276 L240 370" stroke="#FFFFFF" strokeWidth="2.2" opacity="0.8" strokeLinecap="round" />
            <Path d="M184 260 L222 246 L227 257 L190 272 Z" fill={swordLevel >= 3 ? "#F59E0B" : "#2B3A52"} {...outline} />
            <Path d="M196 256 L211 278" stroke="#3B1D05" strokeWidth="9" strokeLinecap="round" />
            <Circle cx="193" cy="251" r="6.5" fill={swordColor} {...outline} />
            <Circle cx="191" cy="249" r="2" fill="#FFFFFF" />
            {swordLevel >= 2 ? (
              <G fill={swordColor} opacity="0.95">
                <Circle cx="232" cy="330" r="3.2" />
                <Circle cx="219" cy="304" r="2.4" />
                <Circle cx="244" cy="358" r="2.6" />
              </G>
            ) : null}
          </G>
        ) : null}

        {/* mãos: pele ou manoplas */}
        {glovePal ? (
          <G>
            <Path d="M44 244 L78 236 L82 260 L50 270 Z" fill={`url(#${g("glove")})`} {...outline} />
            <Path d="M216 244 L182 236 L178 260 L210 270 Z" fill={`url(#${g("glove")})`} {...outline} />
            <Path d="M46 260 C42 282 48 302 60 304 C72 306 80 290 78 268 C76 254 52 250 46 260 Z" fill={`url(#${g("glove")})`} {...outline} />
            <Path d="M214 260 C218 282 212 302 200 304 C188 306 180 290 182 268 C184 254 208 250 214 260 Z" fill={`url(#${g("glove")})`} {...outline} />
            <Path d="M54 274 L76 272 M56 284 L74 283 M206 274 L184 272 M204 284 L186 283" stroke={glovePal.dark} strokeWidth="2.4" strokeLinecap="round" />
            <Circle cx="64" cy="266" r="4.2" fill={glovePal.accent} />
            <Circle cx="196" cy="266" r="4.2" fill={glovePal.accent} />
            {glovePal.level >= 2 ? (
              <G fill={glovePal.accent} {...outline}>
                <Path d="M48 262 L36 248 L54 250 Z" />
                <Path d="M212 262 L224 248 L206 250 Z" />
              </G>
            ) : null}
          </G>
        ) : (
          <G>
            <Path d="M46 258 C42 280 48 300 60 302 C72 304 80 288 78 266 C76 252 52 248 46 258 Z" fill={`url(#${g("skin")})`} {...outline} />
            <Path d="M214 258 C218 280 212 300 200 302 C188 304 180 288 182 266 C184 252 208 248 214 258 Z" fill={`url(#${g("skin")})`} {...outline} />
            <Path d="M52 272 L72 270 M54 286 L70 284 M208 272 L188 270 M206 286 L190 284" stroke={skinDark} strokeWidth="2.2" strokeLinecap="round" opacity="0.75" />
          </G>
        )}

        {/* pescoço grosso e cabeça adulta */}
        <Path d="M116 84 L144 84 L147 116 C139 124 121 124 113 116 Z" fill={skinShadow} {...outline} />
        <Path d="M116 84 L130 84 L130 118 C123 118 117 116 113 112 Z" fill={skin} opacity="0.55" />
        <Ellipse cx="105" cy="66" rx="5.5" ry="9" fill={skin} />
        <Ellipse cx="155" cy="66" rx="5.5" ry="9" fill={skin} />
        {/* rosto adulto: maxilar marcado e queixo definido */}
        <Path
          d={
            feminino
              ? "M107 36 C107 62 112 84 122 96 C127 101 133 101 138 96 C148 84 153 62 153 36 C141 27 119 27 107 36 Z"
              : "M106 36 C106 60 110 80 119 92 L130 99 L141 92 C150 80 154 60 154 36 C142 27 118 27 106 36 Z"
          }
          fill={`url(#${g("skin")})`}
          {...outline}
        />
        {/* cel-shading do rosto */}
        <Path d="M130 30 L154 36 C154 60 150 80 141 92 L130 99 Z" fill="#000000" opacity="0.13" />
        <Path d="M108 52 C109 72 114 86 121 93 C112 88 106 72 106 52 Z" fill="#FFFFFF" opacity="0.18" />
        <Path d="M114 88 L130 97 L146 88" stroke={skinDark} strokeWidth="2" fill="none" opacity="0.55" strokeLinecap="round" />

        {/* sobrancelhas retas e determinadas */}
        <Path d="M108 57 L124 54" stroke={hairDark} strokeWidth="3.6" strokeLinecap="round" />
        <Path d="M152 57 L136 54" stroke={hairDark} strokeWidth="3.6" strokeLinecap="round" />
        {/* olhos estreitos e afiados */}
        <Path d="M109 66 C113 61 121 61 125 65 C121 69 113 69 109 66 Z" fill="#FFFFFF" />
        <Path d="M151 66 C147 61 139 61 135 65 C139 69 147 69 151 66 Z" fill="#FFFFFF" />
        <Ellipse cx="117" cy="65" rx="3.4" ry="4" fill={`url(#${g("eye")})`} />
        <Ellipse cx="143" cy="65" rx="3.4" ry="4" fill={`url(#${g("eye")})`} />
        <Circle cx="117" cy="65.5" r="1.6" fill="#030D21" />
        <Circle cx="143" cy="65.5" r="1.6" fill="#030D21" />
        <Circle cx="115.8" cy="63.4" r="1.1" fill="#FFFFFF" />
        <Circle cx="141.8" cy="63.4" r="1.1" fill="#FFFFFF" />
        <Path d="M108 65 C113 59 122 59 126 64" stroke="#0B1220" strokeWidth="3.4" fill="none" strokeLinecap="round" />
        <Path d="M152 65 C147 59 138 59 134 64" stroke="#0B1220" strokeWidth="3.4" fill="none" strokeLinecap="round" />
        {feminino ? (
          <G stroke="#0B1220" strokeWidth="2.4" strokeLinecap="round">
            <Path d="M109 63 L104 59" />
            <Path d="M151 63 L156 59" />
          </G>
        ) : null}
        {/* nariz e boca discretos */}
        <Path d="M130 68 L127.5 80 C129 82.5 132.5 82.5 134 81" stroke={skinDark} strokeWidth="2.1" fill="none" strokeLinecap="round" />
        {feminino ? (
          <Path d="M121 89 C126 93 134 93 139 89 C135 96 125 96 121 89 Z" fill="#C21847" opacity="0.85" />
        ) : (
          <Path d="M122 90 C127 92.5 133 92.5 138 90" stroke="#7C2D12" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        )}

        {/* cabelo anime adulto (sem elmo) ou elmo equipado */}
        {!head ? (
          feminino ? (
            <G>
              <Path
                d="M100 52 C96 22 112 8 130 9 C148 8 164 22 160 52 C154 36 144 28 134 31 C140 38 142 44 141 50 C134 38 126 38 119 50 C118 44 120 38 126 31 C116 28 106 36 100 52 Z"
                fill={`url(#${g("hair")})`}
                {...outline}
              />
              <Path d="M104 34 C112 20 126 15 138 18" stroke={hairLight} strokeWidth="3.2" fill="none" opacity="0.85" strokeLinecap="round" />
              <Path d="M112 26 L106 46 M130 22 L130 42 M148 26 L154 46" stroke={hairDark} strokeWidth="2.4" opacity="0.65" strokeLinecap="round" />
              <Path d="M100 52 C98 78 100 104 106 122 C110 96 110 70 106 50 Z" fill={`url(#${g("hair")})`} {...outline} />
              <Path d="M160 52 C162 78 160 104 154 122 C150 96 150 70 154 50 Z" fill={`url(#${g("hair")})`} {...outline} />
            </G>
          ) : (
            <G>
              <Path
                d="M100 56 C94 30 106 14 118 18 L112 4 L128 16 L134 1 L142 16 L156 5 L152 20 C164 24 168 38 161 56 C156 42 148 35 141 39 L144 52 L132 39 L127 54 L118 38 L111 52 L109 37 C103 40 100 47 100 56 Z"
                fill={`url(#${g("hair")})`}
                {...outline}
              />
              <Path d="M108 28 C118 18 134 16 146 21" stroke={hairLight} strokeWidth="3.4" fill="none" opacity="0.9" strokeLinecap="round" />
              <Path d="M114 38 L120 24 M134 36 L141 21 M150 40 L156 27" stroke={hairLight} strokeWidth="2.3" opacity="0.55" strokeLinecap="round" />
              <Path d="M100 56 C100 70 102 80 105 87 C107 72 107 59 105 48 Z" fill={hairDark} />
              <Path d="M161 56 C161 70 159 80 156 87 C154 72 154 59 156 48 Z" fill={hairDark} />
            </G>
          )
        ) : helmetPal ? (
          <G>
            {helmetPal.level >= 3 ? (
              <G fill={helmetPal.accent} {...outline}>
                <Path d="M130 0 L140 30 L120 30 Z" />
                <Path d="M104 26 C88 20 78 8 76 -4 C90 2 100 12 106 22 Z" transform="translate(0 12)" />
                <Path d="M156 26 C172 20 182 8 184 -4 C170 2 160 12 154 22 Z" transform="translate(0 12)" />
              </G>
            ) : helmetPal.level >= 2 ? (
              <G fill={helmetPal.accent} {...outline}>
                <Path d="M104 30 C90 25 81 14 79 3 C91 8 100 17 106 26 Z" />
                <Path d="M156 30 C170 25 179 14 181 3 C169 8 160 17 154 26 Z" />
              </G>
            ) : helmetPal.level >= 1 ? (
              <Path d="M130 3 L139 30 L121 30 Z" fill={helmetPal.accent} {...outline} />
            ) : null}
            {/* cúpula ajustada à cabeça adulta */}
            <Path
              d="M100 58 C99 28 113 15 130 15 C147 15 161 28 160 58 C151 45 141 40 130 40 C119 40 109 45 100 58 Z"
              fill={`url(#${g("helmet")})`}
              {...outline}
            />
            <Path d="M107 36 C114 25 124 20 134 21" stroke={helmetPal.light} strokeWidth="3.6" fill="none" opacity="0.95" strokeLinecap="round" />
            <Path d="M99 54 C116 43 144 43 161 54 L159 66 C142 56 118 56 101 66 Z" fill={helmetPal.dark} />
            <Path d="M101 60 C100 78 103 92 109 101 L117 95 C112 83 111 70 112 58 Z" fill={`url(#${g("helmet")})`} {...outline} />
            <Path d="M159 60 C160 78 157 92 151 101 L143 95 C148 83 149 70 148 58 Z" fill={`url(#${g("helmet")})`} {...outline} />
            <Circle cx="130" cy="49" r={helmetPal.level >= 2 ? 9 : 6.5} fill={helmetPal.accent} opacity="0.35" />
            <Path d="M130 39 L137 49 L130 60 L123 49 Z" fill={helmetPal.accent} />
            <Circle cx="127.5" cy="46" r="1.6" fill="#FFFFFF" />
            {helmetPal.level >= 1 ? (
              <Path d="M108 76 L114 76 M152 76 L146 76" stroke={helmetPal.accent} strokeWidth="2.4" strokeLinecap="round" />
            ) : null}
          </G>
        ) : null}

        {/* partículas de energia */}
        {auraVisible ? (
          <G fill={aura}>
            <Circle cx="34" cy="140" r="3" opacity="0.85" />
            <Circle cx="228" cy="118" r="2.4" opacity="0.7" />
            <Circle cx="28" cy="252" r="2.2" opacity="0.6" />
            <Circle cx="234" cy="268" r="3" opacity="0.8" />
            <Circle cx="48" cy="356" r="2" opacity="0.55" />
            <Circle cx="216" cy="376" r="2.2" opacity="0.6" />
          </G>
        ) : null}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    alignItems: "center",
    justifyContent: "center",
  },
  aura: {
    position: "absolute",
    borderWidth: 2.5,
    alignItems: "center",
    justifyContent: "center",
    shadowOpacity: 0.65,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  auraInner: {
    borderWidth: 1.5,
    backgroundColor: "transparent",
  },
});
