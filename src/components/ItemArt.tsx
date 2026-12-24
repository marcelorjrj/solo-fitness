import React from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import {
  itemAmulet,
  itemArmor,
  itemBoots,
  itemGloves,
  itemHelmet,
  itemSword,
} from "../assets/hunterArt";
import type { EquipmentSlot, ItemRarity, RPGItem } from "../services/rpgSystem";

export const RARITY_COLOR: Record<ItemRarity, string> = {
  comum: "#9CA3AF",
  raro: "#38BDF8",
  epico: "#C084FC",
  lendario: "#F59E0B",
};

export function artForSlot(slot: EquipmentSlot, item?: RPGItem | null): string {
  switch (slot) {
    case "cabeca":
      return itemHelmet;
    case "torso":
      return itemArmor;
    case "maos":
      return itemGloves;
    case "pernas":
      return itemBoots;
    case "acessorio": {
      const nome = `${item?.nome ?? ""} ${item?.visualId ?? ""}`.toLowerCase();
      return /amuleto|emblema|colar|anel|pingente|medalh/.test(nome) ? itemAmulet : itemSword;
    }
  }
}

interface ItemThumbnailProps {
  /** Arte ilustrada (data URI). Sem arte, mostra o ícone. */
  art?: string;
  icon?: string;
  iconColor?: string;
  raridade: ItemRarity;
  size?: number;
  dimmed?: boolean;
}

/** Miniatura desenhada do item, com moldura na cor da raridade. */
export function ItemThumbnail({
  art,
  icon,
  iconColor,
  raridade,
  size = 56,
  dimmed = false,
}: ItemThumbnailProps) {
  const cor = RARITY_COLOR[raridade];
  return (
    <View
      style={[
        styles.thumb,
        {
          width: size,
          height: size,
          borderColor: dimmed ? "#374151" : cor,
          shadowColor: cor,
          shadowOpacity: dimmed ? 0 : raridade === "lendario" ? 0.75 : raridade === "epico" ? 0.55 : 0.3,
        },
      ]}
    >
      {art ? (
        <Image
          source={{ uri: art }}
          style={[styles.thumbImage, dimmed && styles.dimmed]}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        />
      ) : (
        <Text style={[styles.thumbIcon, { color: iconColor ?? cor, fontSize: size * 0.46 }]}>
          {icon ?? "✨"}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  thumb: {
    flexShrink: 0,
    borderRadius: 14,
    borderWidth: 2,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0B1220",
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  thumbImage: { width: "100%", height: "100%" },
  dimmed: { opacity: 0.35 },
  thumbIcon: { fontWeight: "900" },
});
