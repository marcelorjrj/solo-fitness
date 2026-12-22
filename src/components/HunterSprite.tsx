import React from "react";
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import { ItemRarity, PlayerRPGState } from "../services/rpgSystem";

const RARITY_COLOR: Record<ItemRarity, string> = {
  comum: "#9CA3AF",
  raro: "#38BDF8",
  epico: "#C084FC",
  lendario: "#F59E0B",
};

function shade(hex: string, factor: number): string {
  const value = parseInt(hex.replace("#", ""), 16);
  const r = Math.min(255, Math.max(0, Math.round(((value >> 16) & 255) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(((value >> 8) & 255) * factor)));
  const b = Math.min(255, Math.max(0, Math.round((value & 255) * factor)));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

/**
 * Caçador 2D desenhado em vetor: rosto, cabelo, armadura e espada.
 * Cada peça equipada muda a cor da parte do corpo, pela raridade.
 */
export function HunterSprite({ player, size = 190 }: { player: PlayerRPGState; size?: number }) {
  const skin = player.aparencia.corPele;
  const hairNames: Record<string, string> = { preto: "#111827", castanho: "#78350F", loiro: "#D97706", branco: "#E5E7EB", roxo: "#7C3AED" };
  const hair = hairNames[player.aparencia.cabelo] ?? player.aparencia.cabelo;
  const feminino = player.aparencia.sexo === "feminino";
  const head = player.equipados.cabeca;
  const torsoItem = player.equipados.torso;
  const hands = player.equipados.maos;
  const legs = player.equipados.pernas;
  const accessory = player.equipados.acessorio;

  const helmet = head ? RARITY_COLOR[head.raridade] : null;
  const armor = player.equippedCosmetics?.armadura ?? (torsoItem ? RARITY_COLOR[torsoItem.raridade] : "#1E3A5F");
  const glove = hands ? RARITY_COLOR[hands.raridade] : skin;
  const pants = legs ? shade(RARITY_COLOR[legs.raridade], 0.55) : "#1F2937";
  const boot = legs ? RARITY_COLOR[legs.raridade] : "#111827";
  const blade = player.equippedCosmetics?.espada ?? (accessory ? RARITY_COLOR[accessory.raridade] : "#CBD5E1");

  return (
    <Svg width={size} height={size * 1.18} viewBox="0 0 200 236">
      <Defs>
        <LinearGradient id="armorGrad" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={shade(armor, 1.35)} />
          <Stop offset="1" stopColor={shade(armor, 0.6)} />
        </LinearGradient>
        <LinearGradient id="bladeGrad" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#F8FAFC" />
          <Stop offset="0.5" stopColor={blade} />
          <Stop offset="1" stopColor={shade(blade, 0.6)} />
        </LinearGradient>
      </Defs>

      {/* sombra no chão */}
      <Ellipse cx="100" cy="226" rx="52" ry="8" fill="#000000" opacity="0.45" />

      {/* capa */}
      <Path d="M72 78 Q46 130 54 196 L78 196 Q70 140 80 92 Z" fill="#0B1220" opacity="0.9" />
      <Path d="M128 78 Q154 130 146 196 L122 196 Q130 140 120 92 Z" fill="#0B1220" opacity="0.9" />

      {feminino && !helmet && (
        <>
          <Path d="M76 30 Q62 90 68 150 L84 150 Q78 92 84 44 Z" fill={hair} />
          <Path d="M124 30 Q138 90 132 150 L116 150 Q122 92 116 44 Z" fill={shade(hair, 0.85)} />
        </>
      )}

      {/* pernas + botas */}
      <Path d="M84 148 L80 204 L96 204 L98 152 Z" fill={pants} />
      <Path d="M116 148 L120 204 L104 204 L102 152 Z" fill={shade(pants, 0.8)} />
      <Path d="M78 202 L98 202 L100 216 L72 216 Q72 206 78 202 Z" fill={boot} />
      <Path d="M102 202 L122 202 Q128 206 128 216 L100 216 Z" fill={shade(boot, 0.8)} />
      <Rect x="80" y="196" width="17" height="8" rx="3" fill={shade(boot, 1.3)} />
      <Rect x="103" y="196" width="17" height="8" rx="3" fill={boot} />

      <Ellipse cx="89" cy="176" rx="8" ry="10" fill={shade(boot, 1.15)} />
      <Ellipse cx="111" cy="176" rx="8" ry="10" fill={boot} />

      {/* braço esquerdo */}
      <Path d="M70 88 Q52 104 54 134 L68 138 Q70 114 78 100 Z" fill={shade(armor, 0.75)} />
      <Circle cx="60" cy="142" r="9" fill={glove} />
      <Path d="M52 138 Q60 132 68 138 L68 146 Q60 150 52 146 Z" fill={shade(glove, 0.75)} />

      {/* torso / armadura */}
      <Path d="M72 76 Q100 64 128 76 L124 150 Q100 160 76 150 Z" fill="url(#armorGrad)" />
      <Path d="M72 76 Q100 64 128 76 L126 104 Q100 94 74 104 Z" fill={shade(armor, 1.25)} opacity="0.85" />
      <Path d="M100 84 L112 104 L100 132 L88 104 Z" fill={shade(armor, 0.55)} opacity="0.8" />
      <Circle cx="100" cy="106" r="7" fill={blade} />
      <Circle cx="100" cy="106" r="3.5" fill="#FFFFFF" />
      {feminino && <Path d="M76 118 Q100 128 124 118 L126 146 Q100 154 74 146 Z" fill={shade(armor, 0.8)} opacity="0.9" />}
      <Rect x="76" y="142" width="48" height="9" rx="4" fill="#0B1220" />
      <Rect x="94" y="143.5" width="12" height="6" rx="2" fill="#FBBF24" />
      <Path d="M84 92 Q92 118 88 140" stroke={shade(armor, 1.5)} strokeWidth="3" fill="none" opacity="0.5" strokeLinecap="round" />
      <Path d="M116 92 Q108 118 112 140" stroke={shade(armor, 0.45)} strokeWidth="3" fill="none" opacity="0.6" strokeLinecap="round" />
      {/* ombreiras */}
      <Path d="M58 84 Q72 66 88 74 L84 94 Q68 98 58 84 Z" fill={shade(armor, 1.15)} />
      <Path d="M142 84 Q128 66 112 74 L116 94 Q132 98 142 84 Z" fill={shade(armor, 1.15)} />

      {/* braço direito segurando a espada */}
      <Path d="M130 88 Q148 100 150 126 L136 132 Q132 110 122 100 Z" fill={shade(armor, 0.75)} />
      <Circle cx="144" cy="132" r="9" fill={glove} />

      {/* espada */}
      <Path d="M148 128 L186 58 L194 52 L162 124 Z" fill="url(#bladeGrad)" />
      <Path d="M186 58 L194 52 L190 68 Z" fill="#FFFFFF" />
      <Rect x="138" y="124" width="26" height="7" rx="3" transform="rotate(-52 151 127)" fill="#FBBF24" />
      <Rect x="140" y="130" width="7" height="18" rx="3" transform="rotate(-52 143 139)" fill="#78350F" />
      <Circle cx="136" cy="146" r="4.5" fill={blade} />

      <Path d="M176 44 L178 52 L186 54 L178 56 L176 64 L174 56 L166 54 L174 52 Z" fill="#FDE68A" />
      <Path d="M38 70 L39.5 76 L45 77.5 L39.5 79 L38 85 L36.5 79 L31 77.5 L36.5 76 Z" fill="#A5F3FC" opacity="0.9" />

      {/* pescoço + rosto */}
      <Rect x="92" y="58" width="16" height="16" rx="5" fill={shade(skin, 0.85)} />
      <Ellipse cx="100" cy="40" rx="24" ry="27" fill={skin} />
      <Ellipse cx="76" cy="42" rx="4" ry="7" fill={shade(skin, 0.9)} />
      <Ellipse cx="124" cy="42" rx="4" ry="7" fill={shade(skin, 0.9)} />
      {/* olhos determinados */}
      <Path d="M84 40 Q90 36 96 40 Q90 45 84 40 Z" fill="#FFFFFF" />
      <Path d="M104 40 Q110 36 116 40 Q110 45 104 40 Z" fill="#FFFFFF" />
      <Circle cx="90" cy="40.5" r="3" fill="#1E293B" />
      <Circle cx="110" cy="40.5" r="3" fill="#1E293B" />
      <Circle cx="91" cy="39.5" r="1" fill="#FFFFFF" />
      <Circle cx="111" cy="39.5" r="1" fill="#FFFFFF" />
      <Path d="M83 34 L97 37" stroke={hair} strokeWidth="3" strokeLinecap="round" />
      <Path d="M117 34 L103 37" stroke={hair} strokeWidth="3" strokeLinecap="round" />
      <Path d="M100 44 L98 50 Q100 52 102 50" stroke={shade(skin, 0.7)} strokeWidth="2" fill="none" strokeLinecap="round" />
      <Path d="M92 57 Q100 60 108 57" stroke={feminino ? "#BE123C" : "#7C2D12"} strokeWidth={feminino ? 3.5 : 2.5} fill="none" strokeLinecap="round" />
      {feminino && (
        <>
          <Path d="M83 38 L79 35 M117 38 L121 35" stroke="#111827" strokeWidth="2" strokeLinecap="round" />
          <Ellipse cx="83" cy="51" rx="5" ry="3" fill="#F9A8D4" opacity="0.55" />
          <Ellipse cx="117" cy="51" rx="5" ry="3" fill="#F9A8D4" opacity="0.55" />
        </>
      )}

      {/* cabelo espetado ou elmo */}
      {helmet ? (
        <>
          <Path d="M74 38 Q74 8 100 8 Q126 8 126 38 L122 30 Q100 20 78 30 Z" fill={helmet} />
          <Path d="M100 8 L106 24 L94 24 Z" fill={shade(helmet, 1.3)} />
          <Path d="M74 38 L78 58 L86 52 L82 34 Z" fill={shade(helmet, 0.8)} />
          <Path d="M126 38 L122 58 L114 52 L118 34 Z" fill={shade(helmet, 0.8)} />
          <Circle cx="100" cy="20" r="4" fill="#FFFFFF" opacity="0.9" />
        </>
      ) : (
        feminino ? (
          <Path
            d="M74 40 Q70 8 100 8 Q130 8 126 40 Q122 24 110 22 Q100 28 90 22 Q78 24 74 40 Z"
            fill={hair}
          />
        ) : (
          <Path
            d="M75 36 Q70 10 92 12 L88 4 L100 12 L106 2 L110 13 Q128 14 125 36 Q118 22 108 24 Q112 16 104 18 Q96 24 88 20 Q78 24 75 36 Z"
            fill={hair}
          />
        )
      )}
    </Svg>
  );
}
