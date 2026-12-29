import React, { useEffect, useRef } from "react";
import { Animated, Image, StyleSheet, View } from "react-native";
import type { EquipmentSlot, ItemRarity, PlayerRPGState } from "../services/rpgSystem";
import { rarityRank } from "../services/rpgSystem";
import { hunterFrame, hunterSets } from "../assets/hunterSets";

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

const SLOTS: EquipmentSlot[] = ["cabeca", "torso", "maos", "pernas", "acessorio"];

/** Aparência pública do avatar (perfil de outra pessoa). */
export interface PublicAvatarLook {
  sexo?: "masculino" | "feminino" | null;
  aura?: string | null;
  /** Raridade equipada em cada slot (null = vazio). */
  equipados?: Partial<Record<EquipmentSlot, ItemRarity | null>> | null;
  /** Cosméticos equipados (kind -> cor/valor), ex.: { armadura: "#3B0764" }. */
  avatarCosmeticos?: Record<string, string> | null;
}

/**
 * Raridade dominante dos itens equipados: maioria dos slots; empate
 * vence a maior raridade. Sem nenhum item, null (roupa base).
 */
export function dominantRarity(
  equipados: Partial<Record<EquipmentSlot, ItemRarity | null>> | null | undefined
): ItemRarity | null {
  const counts = new Map<ItemRarity, number>();
  for (const slot of SLOTS) {
    const raridade = equipados?.[slot];
    if (raridade) counts.set(raridade, (counts.get(raridade) ?? 0) + 1);
  }
  let best: ItemRarity | null = null;
  for (const [raridade, count] of counts) {
    if (
      !best ||
      count > (counts.get(best) ?? 0) ||
      (count === counts.get(best) && rarityRank(raridade) > rarityRank(best))
    ) {
      best = raridade;
    }
  }
  return best;
}

/**
 * Caçador em conjunto completo pela raridade dominante (artes enviadas
 * por Marcelo; comum feminino e raro M/F gerados no mesmo estilo).
 * A arte troca inteira — base, comum, raro, épico, lendário — sempre
 * encaixada, porque é ilustração única; os slots individuais continuam
 * visíveis como ícones no card/inventário. Respira de leve sem girar,
 * aura pulsando maior que o personagem, moldura dourada atrás.
 * Cosmético de armadura tinge a arte de leve com a cor dele.
 */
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

  const equipados: Partial<Record<EquipmentSlot, ItemRarity | null>> = {};
  for (const slot of SLOTS) {
    equipados[slot] = player?.equipados[slot]?.raridade ?? look?.equipados?.[slot] ?? null;
  }
  const armorCosmeticRaw = player?.equippedCosmetics?.armadura ?? look?.avatarCosmeticos?.armadura;
  const armorCosmetic =
    armorCosmeticRaw && /^#[0-9a-fA-F]{6}$/.test(armorCosmeticRaw) ? armorCosmeticRaw : null;

  const dominante = dominantRarity(equipados) ?? (armorCosmetic ? "epico" : null);
  const sets = feminino ? hunterSets.feminino : hunterSets.masculino;
  const art = dominante ? sets[dominante] : sets.base;

  const stageW = size * 1.55;
  const stageH = stageW * (554 / 512);
  const charH = stageH * 0.96;
  const charW = stageW * 0.82;

  return (
    <View style={[styles.stage, { width: stageW, height: stageH }]}>
      <Image
        source={{ uri: hunterFrame }}
        resizeMode="contain"
        style={[styles.layer, { left: 0, top: 0, width: stageW, height: stageH }]}
      />

      {/* Aura maior que o personagem, pulsando, sem girar */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.aura,
          {
            width: stageW * 0.8,
            height: stageH * 0.97,
            left: stageW * 0.1,
            top: stageH * 0.015,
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

      {/* Conjunto completo respirando de leve, pés ancorados, sem girar */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.fill,
          {
            transform: [
              { translateY: breath.interpolate({ inputRange: [0, 1], outputRange: [0, -stageH * 0.008] }) },
              { scaleY: breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.012] }) },
              { scaleX: breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.006] }) },
            ],
          },
        ]}
      >
        <Image
          source={{ uri: art }}
          resizeMode="contain"
          style={{
            position: "absolute",
            left: (stageW - charW) / 2,
            top: stageH - charH,
            width: charW,
            height: charH,
          }}
        />
        {armorCosmetic ? (
          <Image
            source={{ uri: art }}
            resizeMode="contain"
            style={{
              position: "absolute",
              left: (stageW - charW) / 2,
              top: stageH - charH,
              width: charW,
              height: charH,
              tintColor: armorCosmetic,
              opacity: 0.18,
            }}
          />
        ) : null}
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
