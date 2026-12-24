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
  preto: "#151A2E",
  castanho: "#6B3410",
  loiro: "#E8A317",
  branco: "#E8EDF7",
  roxo: "#7C3AED",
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
  comum: { base: "#8B98A8", light: "#D7DEE8", dark: "#465364", accent: "#E5E7EB", level: 0 },
  raro: { base: "#0284C7", light: "#7DD3FC", dark: "#0C3552", accent: "#38BDF8", level: 1 },
  epico: { base: "#9333EA", light: "#D8B4FE", dark: "#3B0764", accent: "#C084FC", level: 2 },
  lendario: { base: "#D97706", light: "#FDE68A", dark: "#713F12", accent: "#F59E0B", level: 3 },
};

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
  return `#${ca
    .map((v, i) => Math.round(v + (cb[i] - v) * amount).toString(16).padStart(2, "0"))
    .join("")}`;
}

function isAmulet(item?: RPGItem | null): boolean {
  if (!item) return false;
  return /amuleto|emblema|colar|anel|pingente|medalh/.test(`${item.nome} ${item.visualId}`.toLowerCase());
}

/**
 * Caçador anime 2D desenhado em camadas (SVG).
 *
 * Diferente de uma foto/ilustração fixa, cada slot equipado muda o desenho:
 * elmo sobre a cabeça, armadura e ombreiras no torso, manoplas nas mãos,
 * joelheiras e botas nas pernas e espada (ou amuleto) no acessório — sempre
 * na cor e com os detalhes da raridade. Sexo, pele, cabelo e aura da
 * personalização também mudam o personagem de verdade.
 *
 * A aura é uma elipse de energia MAIOR que o boneco (altura 1,68× a largura
 * de referência contra 1,38× do personagem), pulsando atrás dele, sem girar.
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
  const skin = player.aparencia.corPele || "#E0AC69";
  const skinLight = mix(skin, "#FFFFFF", 0.28);
  const skinDark = shade(skin, 0.72);
  const hair = HAIR_NAMES[player.aparencia.cabelo] ?? player.aparencia.cabelo ?? "#151A2E";
  const hairLight = mix(hair, "#FFFFFF", 0.34);
  const hairDark = shade(hair, 0.55);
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
      ? { base: armorCosmetic, light: mix(armorCosmetic, "#FFFFFF", 0.45), dark: shade(armorCosmetic, 0.45), accent: mix(armorCosmetic, "#FFFFFF", 0.65), level: 2 }
      : null;
  const glovePal = hands ? RARITY[hands.raridade] : null;
  const legPal = legs ? RARITY[legs.raridade] : null;
  const amulet = isAmulet(accessory);
  const showSword = Boolean(swordCosmetic) || Boolean(accessory && !amulet);
  const swordColor = swordCosmetic ?? (accessory ? RARITY[accessory.raridade].accent : "#CBD5E1");
  const swordLevel = accessory ? RARITY[accessory.raridade].level : swordCosmetic ? 2 : 0;
  const amuletPal = accessory && amulet ? RARITY[accessory.raridade] : null;

  const charHeight = size * (360 / 260);
  const stageWidth = size * 1.5;
  const stageHeight = size * 1.7;
  const auraWidth = size * 1.46;
  const auraHeight = size * 1.66;

  const g = (name: string) => `${name}-${uid}`;

  return (
    <View style={[styles.stage, { width: stageWidth, height: stageHeight }]}>
      {/* Aura: elipse de energia maior que o boneco inteiro, atrás dele. */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.aura,
          {
            width: auraWidth,
            height: auraHeight,
            borderRadius: auraHeight / 2,
            borderColor: auraVisible ? aura : "rgba(56,189,248,0.35)",
            backgroundColor: auraVisible ? `${aura}24` : "rgba(56,189,248,0.07)",
            shadowColor: aura,
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1] }),
            transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.045] }) }],
          },
        ]}
      >
        <View
          style={[
            styles.auraInner,
            {
              width: auraWidth * 0.82,
              height: auraHeight * 0.86,
              borderRadius: auraHeight / 2,
              borderColor: auraVisible ? `${aura}88` : "rgba(56,189,248,0.22)",
            },
          ]}
        />
      </Animated.View>

      <Svg width={size} height={charHeight} viewBox="0 0 260 360">
        <Defs>
          <LinearGradient id={g("skin")} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={skinLight} />
            <Stop offset="0.55" stopColor={skin} />
            <Stop offset="1" stopColor={skinDark} />
          </LinearGradient>
          <LinearGradient id={g("hair")} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={hairLight} />
            <Stop offset="0.45" stopColor={hair} />
            <Stop offset="1" stopColor={hairDark} />
          </LinearGradient>
          <LinearGradient id={g("cape")} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#1E3A5F" />
            <Stop offset="0.6" stopColor="#0B1B33" />
            <Stop offset="1" stopColor="#050D1D" />
          </LinearGradient>
          <LinearGradient id={g("shirt")} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#2B3A55" />
            <Stop offset="1" stopColor="#101A2E" />
          </LinearGradient>
          <LinearGradient id={g("pants")} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#26334D" />
            <Stop offset="1" stopColor="#0D1526" />
          </LinearGradient>
          {armorPal ? (
            <LinearGradient id={g("armor")} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={armorPal.light} />
              <Stop offset="0.38" stopColor={armorPal.base} />
              <Stop offset="1" stopColor={armorPal.dark} />
            </LinearGradient>
          ) : null}
          {helmetPal ? (
            <LinearGradient id={g("helmet")} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={helmetPal.light} />
              <Stop offset="0.45" stopColor={helmetPal.base} />
              <Stop offset="1" stopColor={helmetPal.dark} />
            </LinearGradient>
          ) : null}
          {glovePal ? (
            <LinearGradient id={g("glove")} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={glovePal.light} />
              <Stop offset="1" stopColor={glovePal.dark} />
            </LinearGradient>
          ) : null}
          {legPal ? (
            <LinearGradient id={g("legs")} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={legPal.light} />
              <Stop offset="0.5" stopColor={legPal.base} />
              <Stop offset="1" stopColor={legPal.dark} />
            </LinearGradient>
          ) : null}
          <LinearGradient id={g("blade")} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#FFFFFF" />
            <Stop offset="0.45" stopColor={mix(swordColor, "#FFFFFF", 0.55)} />
            <Stop offset="1" stopColor={shade(swordColor, 0.55)} />
          </LinearGradient>
          <RadialGradient id={g("eye")} cx="0.5" cy="0.38" r="0.72">
            <Stop offset="0" stopColor="#BAE6FD" />
            <Stop offset="0.45" stopColor="#0EA5E9" />
            <Stop offset="1" stopColor="#082F6B" />
          </RadialGradient>
          <RadialGradient id={g("core")} cx="0.5" cy="0.42" r="0.68">
            <Stop offset="0" stopColor="#ECFEFF" />
            <Stop offset="0.45" stopColor="#22D3EE" />
            <Stop offset="1" stopColor="#0369A1" />
          </RadialGradient>
        </Defs>

        {/* sombra no chão */}
        <Ellipse cx="130" cy="348" rx="66" ry="9" fill="#000000" opacity="0.5" />
        <Ellipse cx="130" cy="346" rx="42" ry="5.5" fill={aura} opacity={auraVisible ? 0.28 : 0.1} />

        {/* capa atrás do corpo */}
        <Path d="M86 124 C44 160 30 252 44 340 C62 322 78 324 94 342 C84 258 88 186 104 140 Z" fill={`url(#${g("cape")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round" />
        <Path d="M174 124 C216 160 230 252 216 340 C198 322 182 324 166 342 C176 258 172 186 156 140 Z" fill={`url(#${g("cape")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round" />
        <Path d="M64 176 C56 230 56 282 62 322" stroke="#38BDF8" strokeWidth="2.4" fill="none" opacity="0.35" strokeLinecap="round" />
        <Path d="M196 176 C204 230 204 282 198 322" stroke="#38BDF8" strokeWidth="2.4" fill="none" opacity="0.35" strokeLinecap="round" />

        {/* cabelo longo feminino atrás do corpo */}
        {feminino && !head ? (
          <G>
            <Path d="M82 52 C62 104 60 176 76 232 C86 204 90 172 90 138 L96 76 Z" fill={`url(#${g("hair")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round" />
            <Path d="M178 52 C198 104 200 176 184 232 C174 204 170 172 170 138 L164 76 Z" fill={`url(#${g("hair")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round" />
            <Path d="M78 92 C72 140 74 188 82 220" stroke={hairLight} strokeWidth="3" fill="none" opacity="0.55" strokeLinecap="round" />
            <Path d="M182 92 C188 140 186 188 178 220" stroke={hairLight} strokeWidth="3" fill="none" opacity="0.4" strokeLinecap="round" />
          </G>
        ) : null}

        {/* pernas: calça simples ou reforçada pelo item */}
        <Path
          d="M96 220 C92 258 88 294 86 326 L116 326 C119 294 124 262 130 240 C136 262 141 294 144 326 L174 326 C172 294 168 258 164 220 C142 210 118 210 96 220 Z"
          fill={legPal ? `url(#${g("legs")})` : `url(#${g("pants")})`}
        />
        <Path d="M130 238 C128 268 126 298 125 324" stroke="#000000" strokeWidth="2.4" fill="none" opacity="0.35" />
        <Path d="M130 238 C132 268 134 298 135 324" stroke="#FFFFFF" strokeWidth="1.6" fill="none" opacity="0.14" />
        {legPal ? (
          <G>
            {/* placas nas coxas */}
            <Path d="M94 232 C104 226 118 226 124 234 C120 252 112 262 100 264 C92 254 90 242 94 232 Z" fill={legPal.dark} opacity="0.72" />
            <Path d="M166 232 C156 226 142 226 136 234 C140 252 148 262 160 264 C168 254 170 242 166 232 Z" fill={legPal.dark} opacity="0.72" />
            {/* joelheiras */}
            <Path d="M88 278 C98 270 114 270 120 280 C118 296 108 304 98 302 C88 298 84 288 88 278 Z" fill={legPal.light} />
            <Path d="M172 278 C162 270 146 270 140 280 C142 296 152 304 162 302 C172 298 176 288 172 278 Z" fill={legPal.light} />
            <Circle cx="104" cy="287" r="4.5" fill={legPal.accent} />
            <Circle cx="156" cy="287" r="4.5" fill={legPal.accent} />
            {legPal.level >= 2 ? (
              <G stroke={legPal.accent} strokeWidth="2.2" fill="none" opacity="0.85" strokeLinecap="round">
                <Path d="M92 306 C100 312 112 312 118 306" />
                <Path d="M168 306 C160 312 148 312 142 306" />
              </G>
            ) : null}
          </G>
        ) : null}

        {/* botas do item ou tênis simples */}
        {legPal ? (
          <G>
            <Path d="M82 320 L120 320 L124 340 C124 346 118 348 108 348 L74 348 C70 348 68 344 70 338 C73 330 76 324 82 320 Z" fill={legPal.dark} />
            <Path d="M178 320 L140 320 L136 340 C136 346 142 348 152 348 L186 348 C190 348 192 344 190 338 C187 330 184 324 178 320 Z" fill={legPal.dark} />
            <Path d="M82 320 L120 320 L121 330 L80 330 Z" fill={legPal.light} />
            <Path d="M178 320 L140 320 L139 330 L180 330 Z" fill={legPal.light} />
            <Rect x="92" y="331" width="18" height="6" rx="2.5" fill={legPal.accent} />
            <Rect x="150" y="331" width="18" height="6" rx="2.5" fill={legPal.accent} />
          </G>
        ) : (
          <G>
            <Path d="M82 324 L120 324 L124 342 C124 347 118 349 108 349 L72 349 C67 349 65 344 69 338 C73 332 77 327 82 324 Z" fill="#1F2937" />
            <Path d="M178 324 L140 324 L136 342 C136 347 142 349 152 349 L188 349 C193 349 195 344 191 338 C187 332 183 327 178 324 Z" fill="#1F2937" />
            <Path d="M68 344 L124 344 L124 349 L72 349 C68 349 66 347 68 344 Z" fill="#E5E7EB" />
            <Path d="M192 344 L136 344 L136 349 L188 349 C192 349 194 347 192 344 Z" fill="#E5E7EB" />
            <Path d="M88 330 L112 330 M152 330 L176 330" stroke="#38BDF8" strokeWidth="2.6" strokeLinecap="round" />
          </G>
        )}

        {/* braços (atrás das ombreiras) */}
        <Path d="M90 134 C64 148 48 188 50 230 C52 250 72 254 80 238 C88 208 94 172 102 146 Z" fill={armorPal ? shade(armorPal.base, 0.72) : `url(#${g("skin")})`} />
        <Path d="M170 134 C196 148 212 188 210 230 C208 250 188 254 180 238 C172 208 166 172 158 146 Z" fill={armorPal ? shade(armorPal.base, 0.62) : `url(#${g("skin")})`} />
        {!armorPal ? (
          <G>
            <Path d="M88 136 C72 146 62 166 57 190 L84 198 C88 178 94 158 100 148 Z" fill={`url(#${g("shirt")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round" />
            <Path d="M172 136 C188 146 198 166 203 190 L176 198 C172 178 166 158 160 148 Z" fill={`url(#${g("shirt")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round" />
          </G>
        ) : (
          <G stroke={armorPal.accent} strokeWidth="2.2" fill="none" opacity="0.8" strokeLinecap="round">
            <Path d="M66 184 C74 190 84 192 90 188" />
            <Path d="M194 184 C186 190 176 192 170 188" />
          </G>
        )}

        {/* tronco: roupa de treino ou armadura */}
        {armorPal ? (
          <G>
            <Path
              d={
                feminino
                  ? "M82 130 C100 117 160 117 178 130 C174 164 164 190 156 208 C166 220 169 232 166 242 C143 252 117 252 94 242 C91 232 94 220 104 208 C96 190 86 164 82 130 Z"
                  : "M78 130 C98 116 162 116 182 130 L174 188 L166 242 C142 253 118 253 94 242 L86 188 Z"
              }
              fill={`url(#${g("armor")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round"
            />
            {/* placas do peito */}
            <Path d="M92 140 C108 132 124 132 130 142 C128 162 118 174 102 176 C92 166 88 152 92 140 Z" fill="#FFFFFF" opacity="0.2" />
            <Path d="M168 140 C152 132 136 132 130 142 C132 162 142 174 158 176 C168 166 172 152 168 140 Z" fill="#000000" opacity="0.18" />
            <Path d="M130 142 L130 214" stroke={armorPal.dark} strokeWidth="2.6" opacity="0.75" />
            <Path d="M98 190 C114 198 146 198 162 190 M102 210 C116 217 144 217 158 210" stroke={armorPal.dark} strokeWidth="2.4" fill="none" opacity="0.65" />
            {/* núcleo de energia */}
            <Circle cx="130" cy="164" r={armorPal.level >= 2 ? 13 : 10} fill={armorPal.accent} opacity="0.35" />
            <Circle cx="130" cy="164" r={armorPal.level >= 2 ? 9 : 7} fill={`url(#${g("core")})`} />
            <Circle cx="127" cy="161" r="2.4" fill="#FFFFFF" />
            {armorPal.level >= 1 ? (
              <G stroke={armorPal.accent} strokeWidth="2.4" fill="none" opacity="0.9" strokeLinecap="round">
                <Path d="M104 150 C112 158 120 162 128 164" />
                <Path d="M156 150 C148 158 140 162 132 164" />
              </G>
            ) : null}
            {/* cinto */}
            <Path d="M90 228 L170 228 L172 244 C146 254 114 254 88 244 Z" fill="#111827" />
            <Rect x="118" y="229" width="24" height="15" rx="4" fill={armorPal.accent} />
            <Rect x="124" y="233" width="12" height="7" rx="2" fill={armorPal.dark} />
          </G>
        ) : (
          <G>
            <Path
              d={
                feminino
                  ? "M84 132 C102 119 158 119 176 132 C172 166 162 192 154 210 C164 222 167 234 164 244 C143 253 117 253 96 244 C93 234 96 222 106 210 C98 192 88 166 84 132 Z"
                  : "M80 132 C100 118 160 118 180 132 L172 190 L164 244 C141 254 119 254 96 244 L88 190 Z"
              }
              fill={`url(#${g("shirt")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round"
            />
            <Path d="M104 134 C114 146 146 146 156 134 C150 152 110 152 104 134 Z" fill="#0B1220" />
            <Path d="M130 154 L130 226" stroke="#38BDF8" strokeWidth="2.4" opacity="0.55" strokeLinecap="round" />
            <Path d="M98 188 C114 196 146 196 162 188" stroke="#000000" strokeWidth="2.2" fill="none" opacity="0.35" />
            <Path d="M90 230 L170 230 L170 244 C145 253 115 253 90 244 Z" fill="#0B1220" />
          </G>
        )}

        {/* ombreiras (só com armadura) */}
        {armorPal ? (
          <G>
            <Path d="M50 146 C52 116 84 100 108 116 C106 140 88 154 66 154 C56 154 49 152 50 146 Z" fill={`url(#${g("armor")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round" />
            <Path d="M210 146 C208 116 176 100 152 116 C154 140 172 154 194 154 C204 154 211 152 210 146 Z" fill={`url(#${g("armor")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round" />
            <Path d="M68 132 C78 120 94 117 102 124" stroke={armorPal.light} strokeWidth="3" fill="none" strokeLinecap="round" />
            <Path d="M192 132 C182 120 166 117 158 124" stroke={armorPal.light} strokeWidth="3" fill="none" strokeLinecap="round" />
            {armorPal.level >= 2 ? (
              <G fill={armorPal.accent}>
                <Path d="M66 122 L54 104 L78 112 Z" />
                <Path d="M194 122 L206 104 L182 112 Z" />
              </G>
            ) : null}
            {armorPal.level >= 3 ? (
              <G fill={armorPal.accent}>
                <Circle cx="82" cy="130" r="4" />
                <Circle cx="178" cy="130" r="4" />
              </G>
            ) : null}
          </G>
        ) : null}

        {/* gola da capa / gorjal sobre o pescoço */}
        <Path
          d="M100 116 C114 132 146 132 160 116 L170 144 C150 160 110 160 90 144 Z"
          fill={armorPal ? shade(armorPal.base, 0.55) : "#13233F"}
          stroke="#050B18"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <Path d="M104 126 C118 138 142 138 156 126" stroke={armorPal ? armorPal.accent : "#38BDF8"} strokeWidth="2.6" fill="none" opacity="0.85" strokeLinecap="round" />

        {/* amuleto no peito */}
        {amuletPal ? (
          <G>
            <Path d="M108 136 C118 158 142 158 152 136" stroke={amuletPal.accent} strokeWidth="2.6" fill="none" />
            <Circle cx="130" cy="164" r="12" fill={amuletPal.accent} opacity="0.35" />
            <Path d="M130 150 L141 164 L130 182 L119 164 Z" fill={amuletPal.base} />
            <Path d="M130 155 L136 164 L130 176 L124 164 Z" fill={amuletPal.light} />
            <Circle cx="127" cy="161" r="2" fill="#FFFFFF" />
          </G>
        ) : null}

        {/* espada na mão direita */}
        {showSword ? (
          <G>
            {swordLevel >= 1 ? (
              <Path d="M196 248 L238 338" stroke={swordColor} strokeWidth="13" strokeLinecap="round" opacity="0.28" />
            ) : null}
            <Path d="M190 252 L204 246 L240 330 L232 340 L198 264 Z" fill={`url(#${g("blade")})`} />
            <Path d="M198 258 L228 328" stroke="#FFFFFF" strokeWidth="2" opacity="0.75" strokeLinecap="round" />
            <Path d="M178 242 L214 230 L218 240 L184 254 Z" fill={swordLevel >= 3 ? "#F59E0B" : "#334155"} />
            <Path d="M188 238 L202 258" stroke="#451A03" strokeWidth="8" strokeLinecap="round" />
            <Circle cx="186" cy="234" r="6" fill={swordColor} />
            <Circle cx="184" cy="232" r="2" fill="#FFFFFF" />
            {swordLevel >= 2 ? (
              <G fill={swordColor} opacity="0.9">
                <Circle cx="222" cy="296" r="3" />
                <Circle cx="210" cy="274" r="2.2" />
                <Circle cx="234" cy="318" r="2.4" />
              </G>
            ) : null}
          </G>
        ) : null}

        {/* mãos: pele ou manoplas */}
        {glovePal ? (
          <G>
            <Path d="M54 224 L86 218 L88 238 L58 246 Z" fill={`url(#${g("glove")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round" />
            <Path d="M206 224 L174 218 L172 238 L202 246 Z" fill={`url(#${g("glove")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round" />
            <Path d="M56 240 C52 256 62 268 74 266 C86 264 90 250 84 240 C76 234 62 233 56 240 Z" fill={`url(#${g("glove")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round" />
            <Path d="M204 240 C208 256 198 268 186 266 C174 264 170 250 176 240 C184 234 198 233 204 240 Z" fill={`url(#${g("glove")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round" />
            <Path d="M62 248 L82 246 M64 256 L80 255 M198 248 L178 246 M196 256 L180 255" stroke={glovePal.dark} strokeWidth="2.2" strokeLinecap="round" />
            <Circle cx="72" cy="242" r="4" fill={glovePal.accent} />
            <Circle cx="188" cy="242" r="4" fill={glovePal.accent} />
            {glovePal.level >= 2 ? (
              <G fill={glovePal.accent}>
                <Path d="M56 238 L46 226 L62 228 Z" />
                <Path d="M204 238 L214 226 L198 228 Z" />
              </G>
            ) : null}
          </G>
        ) : (
          <G>
            <Path d="M56 238 C52 254 62 266 74 264 C86 262 90 248 84 238 C76 232 62 231 56 238 Z" fill={`url(#${g("skin")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round" />
            <Path d="M204 238 C208 254 198 266 186 264 C174 262 170 248 176 238 C184 232 198 231 204 238 Z" fill={`url(#${g("skin")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round" />
            <Path d="M64 248 L80 247 M196 248 L180 247" stroke={skinDark} strokeWidth="2" strokeLinecap="round" opacity="0.7" />
          </G>
        )}

        {/* pescoço e cabeça */}
        <Path d="M116 104 L144 104 L146 134 C138 142 122 142 114 134 Z" fill={skinDark} />
        <Ellipse cx="95" cy="74" rx="7" ry="11" fill={skin} />
        <Ellipse cx="165" cy="74" rx="7" ry="11" fill={skin} />
        <Path
          d="M96 44 C96 76 106 104 130 118 C154 104 164 76 164 44 C150 31 110 31 96 44 Z"
          fill={`url(#${g("skin")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round"
        />
        <Path d="M92 58 C94 86 104 106 118 114 C104 110 92 88 92 58 Z" fill="#FFFFFF" opacity="0.16" />
        <Path d="M168 58 C166 86 156 106 142 114 C156 110 168 88 168 58 Z" fill="#000000" opacity="0.1" />

        {/* rosto anime */}
        <Path d="M100 64 C106 59 116 59 121 63" stroke={hairDark} strokeWidth="3.4" fill="none" strokeLinecap="round" />
        <Path d="M160 64 C154 59 144 59 139 63" stroke={hairDark} strokeWidth="3.4" fill="none" strokeLinecap="round" />
        <Path d="M101 78 C105 70 117 69 121 77 C117 85 105 86 101 78 Z" fill="#FFFFFF" />
        <Path d="M159 78 C155 70 143 69 139 77 C143 85 155 86 159 78 Z" fill="#FFFFFF" />
        <Ellipse cx="111" cy="78" rx="5.6" ry="7" fill={`url(#${g("eye")})`} />
        <Ellipse cx="149" cy="78" rx="5.6" ry="7" fill={`url(#${g("eye")})`} />
        <Circle cx="111" cy="79" r="2.5" fill="#04142E" />
        <Circle cx="149" cy="79" r="2.5" fill="#04142E" />
        <Circle cx="109" cy="75" r="1.8" fill="#FFFFFF" />
        <Circle cx="147" cy="75" r="1.8" fill="#FFFFFF" />
        <Circle cx="113.5" cy="81.5" r="1" fill="#BAE6FD" />
        <Circle cx="151.5" cy="81.5" r="1" fill="#BAE6FD" />
        <Path d="M100 77 C105 68 118 67 122 76" stroke="#111827" strokeWidth="3.6" fill="none" strokeLinecap="round" />
        <Path d="M160 77 C155 68 142 67 138 76" stroke="#111827" strokeWidth="3.6" fill="none" strokeLinecap="round" />
        {feminino ? (
          <G stroke="#111827" strokeWidth="2.6" strokeLinecap="round">
            <Path d="M101 74 L95 70" />
            <Path d="M159 74 L165 70" />
          </G>
        ) : null}
        <Path d="M130 82 L127 94 C129 97 133 97 135 95" stroke={skinDark} strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <Path
          d={feminino ? "M119 104 C125 109 135 109 141 104 C136 112 124 112 119 104 Z" : "M120 105 C126 108 134 108 140 105"}
          stroke="#9A3412"
          strokeWidth="2.6"
          fill={feminino ? "#E11D63" : "none"}
          opacity={feminino ? 0.75 : 1}
          strokeLinecap="round"
        />
        {feminino ? (
          <G fill="#FB7185" opacity="0.42">
            <Ellipse cx="104" cy="94" rx="8" ry="4.5" />
            <Ellipse cx="156" cy="94" rx="8" ry="4.5" />
          </G>
        ) : null}

        {/* cabelo (sem elmo) ou elmo equipado */}
        {!head ? (
          feminino ? (
            <G>
              <Path
                d="M84 58 C78 24 104 8 130 10 C156 8 182 24 176 58 C170 40 158 30 144 34 C150 42 152 48 150 54 C140 40 120 40 110 54 C108 48 110 42 116 34 C102 30 90 40 84 58 Z"
                fill={`url(#${g("hair")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round"
              />
              <Path d="M88 52 C92 34 108 24 124 24" stroke={hairLight} strokeWidth="3.4" fill="none" opacity="0.8" strokeLinecap="round" />
              <Path d="M104 30 L96 52 M130 26 L130 48 M156 30 L164 52" stroke={hairDark} strokeWidth="2.6" opacity="0.65" strokeLinecap="round" />
              <Path d="M84 58 C82 84 84 108 90 126 C96 104 96 80 92 60 Z" fill={`url(#${g("hair")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round" />
              <Path d="M176 58 C178 84 176 108 170 126 C164 104 164 80 168 60 Z" fill={`url(#${g("hair")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round" />
            </G>
          ) : (
            <G>
              <Path
                d="M84 62 C76 34 92 16 108 22 L102 8 L122 20 L128 4 L140 20 L158 8 L154 24 C172 28 180 44 176 64 C168 46 156 38 146 44 L150 58 L134 44 L128 60 L116 43 L106 58 L104 42 C94 44 87 52 84 62 Z"
                fill={`url(#${g("hair")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round"
              />
              <Path d="M96 34 C108 24 126 22 140 28" stroke={hairLight} strokeWidth="3.6" fill="none" opacity="0.85" strokeLinecap="round" />
              <Path d="M104 44 L112 30 M132 42 L140 26 M154 46 L162 32" stroke={hairLight} strokeWidth="2.4" opacity="0.55" strokeLinecap="round" />
              <Path d="M84 62 C84 78 86 90 90 98 C92 82 92 68 90 56 Z" fill={hairDark} />
              <Path d="M176 62 C176 78 174 90 170 98 C168 82 168 68 170 56 Z" fill={hairDark} />
            </G>
          )
        ) : helmetPal ? (
          <G>
            {/* crista / chifres por raridade */}
            {helmetPal.level >= 3 ? (
              <G fill={helmetPal.accent}>
                <Path d="M130 2 L142 34 L118 34 Z" />
                <Path d="M88 30 C70 22 58 8 56 -4 C72 4 84 14 92 26 Z" transform="translate(0 14)" />
                <Path d="M172 30 C190 22 202 8 204 -4 C188 4 176 14 168 26 Z" transform="translate(0 14)" />
              </G>
            ) : helmetPal.level >= 2 ? (
              <G fill={helmetPal.accent}>
                <Path d="M88 34 C72 28 62 16 60 4 C74 10 86 20 92 30 Z" />
                <Path d="M172 34 C188 28 198 16 200 4 C186 10 174 20 168 30 Z" />
              </G>
            ) : helmetPal.level >= 1 ? (
              <Path d="M130 6 L140 34 L120 34 Z" fill={helmetPal.accent} />
            ) : null}
            {/* cúpula do elmo */}
            <Path
              d="M84 66 C82 30 104 14 130 14 C156 14 178 30 176 66 C164 50 148 44 130 44 C112 44 96 50 84 66 Z"
              fill={`url(#${g("helmet")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round"
            />
            <Path d="M94 42 C104 28 120 22 134 24" stroke={helmetPal.light} strokeWidth="4" fill="none" opacity="0.9" strokeLinecap="round" />
            {/* faixa e laterais */}
            <Path d="M82 62 C104 48 156 48 178 62 L176 76 C152 64 108 64 84 76 Z" fill={helmetPal.dark} />
            <Path d="M84 68 C82 88 86 104 94 114 L104 108 C98 94 96 80 98 66 Z" fill={`url(#${g("helmet")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round" />
            <Path d="M176 68 C178 88 174 104 166 114 L156 108 C162 94 164 80 162 66 Z" fill={`url(#${g("helmet")})`} stroke="#050B18" strokeWidth="2.4" strokeLinejoin="round" />
            {/* gema central */}
            <Circle cx="130" cy="56" r={helmetPal.level >= 2 ? 10 : 7} fill={helmetPal.accent} opacity="0.35" />
            <Path d="M130 45 L138 56 L130 68 L122 56 Z" fill={helmetPal.accent} />
            <Circle cx="127" cy="53" r="1.8" fill="#FFFFFF" />
            {helmetPal.level >= 1 ? (
              <Path d="M96 84 L104 84 M164 84 L156 84" stroke={helmetPal.accent} strokeWidth="2.6" strokeLinecap="round" />
            ) : null}
          </G>
        ) : null}

        {/* facetas de luz/sombra e detalhes de ilustração */}
        <G pointerEvents="none">
          <Path d="M130 126 L182 132 L174 190 L166 242 L130 248 Z" fill="#000000" opacity="0.16" />
          <Path d="M96 224 L130 218 L130 326 L116 326 C112 292 104 256 96 224 Z" fill="#FFFFFF" opacity="0.07" />
          <Path d="M164 224 L130 218 L130 326 L144 326 C148 292 156 256 164 224 Z" fill="#000000" opacity="0.18" />
          <Path d="M58 196 C66 202 76 204 84 200 M202 196 C194 202 184 204 176 200" stroke="#000000" strokeWidth="2.4" fill="none" opacity="0.3" strokeLinecap="round" />
          {armorPal ? (
            <G>
              <Path d="M92 146 L124 138 L130 158 L104 178 L90 164 Z" fill="#FFFFFF" opacity="0.16" />
              <Path d="M168 146 L136 138 L130 158 L156 178 L170 164 Z" fill="#000000" opacity="0.2" />
              <Path d="M104 196 L126 202 L126 220 L106 216 Z M156 196 L134 202 L134 220 L154 216 Z" fill="#000000" opacity="0.18" />
              <Path d="M88 158 L104 176 M172 158 L156 176" stroke={armorPal.accent} strokeWidth="2.6" opacity="0.85" strokeLinecap="round" />
              <Rect x="96" y="232" width="14" height="12" rx="3" fill="#1F2937" />
              <Rect x="150" y="232" width="14" height="12" rx="3" fill="#1F2937" />
            </G>
          ) : (
            <G stroke="#38BDF8" strokeWidth="2.2" opacity="0.5" fill="none" strokeLinecap="round">
              <Path d="M96 168 C110 176 150 176 164 168" />
              <Path d="M100 206 C114 212 146 212 160 206" />
            </G>
          )}
          {legPal ? (
            <G stroke={legPal.dark} strokeWidth="2.4" fill="none" opacity="0.8" strokeLinecap="round">
              <Path d="M92 252 L120 246 M168 252 L140 246" />
              <Path d="M90 314 L118 314 M170 314 L142 314" />
            </G>
          ) : (
            <G stroke="#38BDF8" strokeWidth="2.2" fill="none" opacity="0.45" strokeLinecap="round">
              <Path d="M94 258 L118 252 M166 258 L142 252" />
            </G>
          )}
        </G>

        {/* partículas de energia ao redor */}
        {auraVisible ? (
          <G fill={aura}>
            <Circle cx="42" cy="120" r="3" opacity="0.85" />
            <Circle cx="220" cy="104" r="2.4" opacity="0.7" />
            <Circle cx="34" cy="214" r="2.2" opacity="0.6" />
            <Circle cx="228" cy="226" r="3" opacity="0.8" />
            <Circle cx="58" cy="300" r="2" opacity="0.55" />
            <Circle cx="206" cy="316" r="2.2" opacity="0.6" />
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
