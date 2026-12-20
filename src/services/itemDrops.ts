import type { EquipmentSlot, ItemRarity, RPGItem, StatType, WorkoutCategory } from "./rpgSystem";

export const DAILY_PRESCRIBED_DROP_CAP = 3;

export interface RarityMeta {
  label: string;
  color: string;
  background: string;
  weight: number;
  minBonus: number;
  maxBonus: number;
  sellValue: number;
}

export const RARITY_META: Record<ItemRarity, RarityMeta> = {
  comum: {
    label: "Comum",
    color: "#9CA3AF",
    background: "rgba(156, 163, 175, 0.12)",
    weight: 55,
    minBonus: 1,
    maxBonus: 2,
    sellValue: 50,
  },
  raro: {
    label: "Raro",
    color: "#38BDF8",
    background: "rgba(56, 189, 248, 0.14)",
    weight: 28,
    minBonus: 3,
    maxBonus: 5,
    sellValue: 150,
  },
  epico: {
    label: "Épico",
    color: "#C084FC",
    background: "rgba(192, 132, 252, 0.16)",
    weight: 13,
    minBonus: 6,
    maxBonus: 10,
    sellValue: 400,
  },
  lendario: {
    label: "Lendário",
    color: "#F59E0B",
    background: "rgba(245, 158, 11, 0.16)",
    weight: 4,
    minBonus: 12,
    maxBonus: 20,
    sellValue: 1000,
  },
};

const LOOT_POOL: Record<WorkoutCategory, Array<{ nome: string; slot: EquipmentSlot; statPrincipal: StatType; visualId: string }>> = {
  forca: [
    { nome: "Manoplas do Caçador", slot: "maos", statPrincipal: "forca", visualId: "luvas_forca" },
    { nome: "Peitoral de Aço Bruto", slot: "torso", statPrincipal: "forca", visualId: "peitoral_aco" },
    { nome: "Lâmina Espiritual", slot: "acessorio", statPrincipal: "forca", visualId: "arma_sombra" },
    { nome: "Elmo do Guerreiro", slot: "cabeca", statPrincipal: "forca", visualId: "elmo_guerreiro" },
  ],
  cardio: [
    { nome: "Botas do Vento", slot: "pernas", statPrincipal: "agilidade", visualId: "botas_agilidade" },
    { nome: "Manto das Sombras", slot: "torso", statPrincipal: "resistencia", visualId: "manto_sombras" },
    { nome: "Emblema do Fôlego", slot: "acessorio", statPrincipal: "resistencia", visualId: "emblema_cardio" },
    { nome: "Bandana da Corrida", slot: "cabeca", statPrincipal: "agilidade", visualId: "bandana_corrida" },
  ],
  pernas: [
    { nome: "Grevas do Titã", slot: "pernas", statPrincipal: "vitalidade", visualId: "grevas_tita" },
    { nome: "Cinto da Colina", slot: "acessorio", statPrincipal: "vitalidade", visualId: "cinto_vitalidade" },
    { nome: "Elmo do Monarca", slot: "cabeca", statPrincipal: "vitalidade", visualId: "elmo_monarca" },
    { nome: "Luvas de Firmeza", slot: "maos", statPrincipal: "resistencia", visualId: "luvas_firmeza" },
  ],
};

export interface DropEligibilityInput {
  outcome: "approved" | "needs_adjustment";
  exercises: Array<{ completedSets: number[]; repsDone: number; durationDoneSeconds: number }>;
  totalPrescribedSets: number;
  alreadyApprovedForPrescription: boolean;
  dropsTodayCount: number;
  hunterLevel: number;
  replaceDailyQuests: boolean;
  exerciseGroups: string[];
}

export interface DropEligibilityResult {
  eligible: boolean;
  reason: string;
  completionRatio: number;
  rarityBoost: number;
  category: WorkoutCategory;
}

export function getRarityMeta(rarity: ItemRarity): RarityMeta {
  return RARITY_META[rarity] ?? RARITY_META.comum;
}

export function formatItemBonus(item: RPGItem): string {
  const entries = Object.entries(item.bonusStats || {}) as Array<[string, number]>;
  if (entries.length === 0) return "Sem bônus";
  return entries.map(([stat, val]) => `+${val} ${stat.toUpperCase()}`).join(" • ");
}

export function inferDropCategory(exerciseGroups: string[]): WorkoutCategory {
  const scores: Record<WorkoutCategory, number> = { forca: 0, cardio: 0, pernas: 0 };
  for (const group of exerciseGroups) {
    if (group === "pernas" || group === "gluteos") scores.pernas += 1;
    else if (group === "cardio" || group === "mobilidade" || group === "core") scores.cardio += 1;
    else scores.forca += 1;
  }
  if (scores.pernas >= scores.forca && scores.pernas >= scores.cardio && scores.pernas > 0) return "pernas";
  if (scores.cardio >= scores.forca && scores.cardio > 0) return "cardio";
  return "forca";
}

export function rollRarityWithBoost(rarityBoost = 0): ItemRarity {
  const clampedBoost = Math.max(0, Math.min(0.6, Number.isFinite(rarityBoost) ? rarityBoost : 0));
  const weights: Record<ItemRarity, number> = {
    comum: Math.max(20, RARITY_META.comum.weight * (1 - clampedBoost)),
    raro: RARITY_META.raro.weight * (1 + clampedBoost * 0.8),
    epico: RARITY_META.epico.weight * (1 + clampedBoost * 1.15),
    lendario: RARITY_META.lendario.weight * (1 + clampedBoost * 1.5),
  };
  const totalWeight = Object.values(weights).reduce((acc, value) => acc + value, 0);
  let roll = Math.random() * totalWeight;
  for (const rarity of ["comum", "raro", "epico", "lendario"] as const) {
    roll -= weights[rarity];
    if (roll <= 0) return rarity;
  }
  return "comum";
}

export function rollWeightedItemDrop(category: WorkoutCategory, rarityBoost = 0): RPGItem {
  const rarity = rollRarityWithBoost(rarityBoost);
  const meta = getRarityMeta(rarity);
  const pool = LOOT_POOL[category] ?? LOOT_POOL.forca;
  const template = pool[Math.floor(Math.random() * pool.length)];
  const bonus = Math.floor(Math.random() * (meta.maxBonus - meta.minBonus + 1)) + meta.minBonus;
  return {
    id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    nome: `${template.nome} [${rarity.toUpperCase()}]`,
    slot: template.slot,
    raridade: rarity,
    bonusStats: { [template.statPrincipal]: bonus },
    valorVenda: meta.sellValue,
    visualId: template.visualId,
  };
}

export function evaluatePrescribedDropEligibility(input: DropEligibilityInput): DropEligibilityResult {
  const category = inferDropCategory(input.exerciseGroups);
  if (input.outcome !== "approved") {
    return {
      eligible: false,
      reason: "Ajuste solicitado pelo Professor — drop disponível somente na aprovação.",
      completionRatio: 0,
      rarityBoost: 0,
      category,
    };
  }
  if (input.alreadyApprovedForPrescription) {
    return {
      eligible: false,
      reason: "Esta prescrição já concedeu recompensa de aprovação anteriormente.",
      completionRatio: 1,
      rarityBoost: 0,
      category,
    };
  }

  let completedExercises = 0;
  let completedUnits = 0;
  for (const entry of input.exercises) {
    const setsDone = Array.isArray(entry.completedSets) ? entry.completedSets.length : 0;
    const hasVolume = entry.repsDone > 0 || entry.durationDoneSeconds > 0;
    if (setsDone > 0 || hasVolume) {
      completedExercises += 1;
      completedUnits += setsDone > 0 ? setsDone : 1;
    }
  }

  if (completedExercises === 0) {
    return {
      eligible: false,
      reason: "Nenhum exercício executado foi registrado nesta entrega.",
      completionRatio: 0,
      rarityBoost: 0,
      category,
    };
  }

  if (input.dropsTodayCount >= DAILY_PRESCRIBED_DROP_CAP) {
    return {
      eligible: false,
      reason: `Limite diário de drops de treino avaliado atingido (${DAILY_PRESCRIBED_DROP_CAP}/dia).`,
      completionRatio: 1,
      rarityBoost: 0,
      category,
    };
  }

  const denominator = Math.max(1, input.totalPrescribedSets);
  const completionRatio = Math.min(1, completedUnits / denominator);
  const levelBoost = Math.min(0.15, Math.floor(Math.max(1, input.hunterLevel) / 10) * 0.05);
  const rarityBoost = Math.min(
    0.45,
    (completionRatio >= 1 ? 0.15 : 0) + (input.replaceDailyQuests ? 0.1 : 0) + levelBoost
  );

  return {
    eligible: true,
    reason: `Elegível (${Math.round(completionRatio * 100)}% das séries registradas).`,
    completionRatio,
    rarityBoost,
    category,
  };
}

export function rollPrescribedWorkoutDrop(input: DropEligibilityInput): {
  item: RPGItem | null;
  eligibility: DropEligibilityResult;
} {
  const eligibility = evaluatePrescribedDropEligibility(input);
  if (!eligibility.eligible) return { item: null, eligibility };
  return {
    item: rollWeightedItemDrop(eligibility.category, eligibility.rarityBoost),
    eligibility,
  };
}
