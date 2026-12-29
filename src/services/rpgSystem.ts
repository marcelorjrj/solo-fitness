import { rollWeightedItemDrop } from "./itemDrops";

export type ItemRarity = "comum" | "raro" | "epico" | "lendario";
export type EquipmentSlot = "cabeca" | "torso" | "maos" | "pernas" | "acessorio";
export type StatType = "forca" | "agilidade" | "resistencia" | "vitalidade";
export type WorkoutCategory = "forca" | "cardio" | "pernas";

export interface RPGItem {
  id: string;
  nome: string;
  slot: EquipmentSlot;
  raridade: ItemRarity;
  bonusStats: Partial<Record<StatType, number>>;
  valorVenda: number;
  visualId: string;
}

export interface Quest {
  id: string;
  titulo: string;
  descricao: string;
  categoria: WorkoutCategory;
  metaTexto: string;
  xpRecompensa: number;
  moedasRecompensa: number;
  chanceDropBase: number;
  concluida: boolean;
  instantanea?: boolean;
  expiraEm?: number;
  /** Quanto a pessoa informou ter feito ao concluir (repetições/minutos). */
  resultadoInformado?: string;
  /** Quando a pessoa apertou "Começar missão" (tempo mínimo). */
  startedAt?: number;
  /** Concluiu com foto do treino anexada (+20% XP). */
  verifiedProof?: boolean;
}

export interface PlayerAppearance {
  corPele: string;
  cabelo: string;
  aura: string;
  sexo?: "masculino" | "feminino";
}

export interface PlayerRPGState {
  regiao: string;
  nivel: number;
  xp: number;
  moedas: number;
  stats: Record<StatType, number>;
  aparencia: PlayerAppearance;
  equipados: Partial<Record<EquipmentSlot, RPGItem | null>>;
  inventario: RPGItem[];
  ultimoResetDiario: string;
  desafiosDiarios: Quest[];
  desafioInstantaneoAtivo: Quest | null;
  recentExerciseIds?: string[];
  /** Ofensiva: dias seguidos treinando. */
  streakDays?: number;
  streakLastDate?: string;
  bestStreak?: number;
  /** XP ganho na semana atual (desafio semanal das guildas). */
  weeklyXp?: number;
  weeklyXpWeekKey?: string;
  onboardingDone?: boolean;
  /** Nome de usuário escolhido (nunca o e-mail). */
  username?: string;
  /** Já viu o card de escolher nome de usuário. */
  usernamePromptDone?: boolean;
  /** Escolheu o nome de usuário de verdade (derivado do e-mail não conta). */
  usernameChosen?: boolean;
  /** Loja: cosméticos comprados/equipados e consumíveis. */
  ownedCosmetics?: string[];
  equippedCosmetics?: Record<string, string>;
  titulo?: string;
  xpPotionUntil?: number;
  streakFreezes?: number;
  missionRerolls?: number;
  /** Premium: semana (segunda-feira, "AAAA-MM-DD") da última poção semanal coletada. */
  premiumPotionWeekKey?: string;
  premiumCardDismissedWeekKey?: string;
  /** Premium: dia ("AAAA-MM-DD") em que usou a troca de missão grátis. */
  premiumRerollDateKey?: string;
  /** Pessoa já viu/dispensou o card que explica a localização. */
  locationPromptDismissed?: boolean;
  /** Teto diário: XP de treino ganho hoje e o dia. */
  xpEarnedToday?: number;
  xpEarnedDateKey?: string;
  /** Teste Premium gratuito: fim (epoch ms) e se já foi usado. */
  premiumTrialUntil?: number;
  premiumTrialUsed?: boolean;
  /** Hora típica de treino (0-23), aprendida dos treinos concluídos. */
  typicalWorkoutHour?: number;
  /** Última hora de treino observada (amostra p/ atualizar a típica). */
  lastWorkoutHourSample?: number;
  /** Selo da temporada mensal já conquistado (ex.: "2026-12"). */
  seasonSeal?: string;
  /** Mês ("AAAA-MM") da última recompensa de temporada resgatada. */
  seasonRewardClaimedMonth?: string;
  /** Dia ("AAAA-MM-DD") em que o aviso de ofensiva quebrada já foi mostrado. */
  streakBrokenNoticeDate?: string;
}

const ALL_STATS: StatType[] = ["forca", "agilidade", "resistencia", "vitalidade"];

export function getTodayKey(): string {
  return new Date().toISOString().split("T")[0];
}

/** Dia local "AAAA-MM-DD" (o teto de XP zera à meia-noite da pessoa). */
export function getLocalDateKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Teto de XP de treino por dia: depois disso a missão conta, mas sem XP. */
export const DAILY_TRAINING_XP_CAP = 600;

/**
 * Aplica o teto diário a um ganho de XP de treino.
 * Retorna quanto de XP entra de verdade e os campos atualizados do estado.
 */
export function applyDailyXpCap(
  state: PlayerRPGState,
  xpGain: number
): { xpAwarded: number; capped: boolean; xpEarnedToday: number; xpEarnedDateKey: string } {
  const today = getLocalDateKey();
  const earnedSoFar = state.xpEarnedDateKey === today ? state.xpEarnedToday ?? 0 : 0;
  const xpAwarded = Math.max(0, Math.min(xpGain, DAILY_TRAINING_XP_CAP - earnedSoFar));
  return {
    xpAwarded,
    capped: xpAwarded < xpGain,
    xpEarnedToday: earnedSoFar + xpAwarded,
    xpEarnedDateKey: today,
  };
}

/** Tempo mínimo (segundos) entre começar e concluir uma missão. */
export function questMinSeconds(quest: Pick<Quest, "categoria" | "metaTexto">): number {
  if (quest.categoria === "cardio") {
    const match = quest.metaTexto.match(/(\d+(?:[.,]\d+)?)\s*min/i);
    if (match) return Math.max(60, Math.round(Number(match[1].replace(",", ".")) * 30));
  }
  return 60;
}

export function getXpForNextLevel(nivel: number): number {
  return Math.round(100 * Math.pow(1.25, Math.max(0, nivel - 1)));
}

/** Alias curto de getXpForNextLevel (XP necessário p/ sair do nível). */
export const xpForLevel = getXpForNextLevel;

/** Ordem da raridade: comum 0 < raro 1 < épico 2 < lendário 3 (-1 se desconhecida). */
export function rarityRank(raridade: ItemRarity | string): number {
  const ranks: Record<string, number> = { comum: 0, raro: 1, epico: 2, lendario: 3 };
  return ranks[raridade] ?? -1;
}

/** CNPJ com conferência dos dois dígitos verificadores (aceita formatado). */
export function validateCnpjDigits(cnpj: string): boolean {
  const digits = String(cnpj ?? "").replace(/\D/g, "");
  if (digits.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(digits)) return false;
  const checkDigit = (length: number): number => {
    let sum = 0;
    let weight = length - 7;
    for (let i = 0; i < length; i += 1) {
      sum += Number(digits[i]) * weight;
      weight = weight === 2 ? 9 : weight - 1;
    }
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  return checkDigit(12) === Number(digits[12]) && checkDigit(13) === Number(digits[13]);
}

export function getWorkoutMultiplier(nivel: number): number {
  return 1 + Math.floor(Math.max(1, nivel) / 5) * 0.25;
}

/** XP total acumulado na jornada (níveis anteriores + XP atual). */
export function getTotalXp(state: Pick<PlayerRPGState, "nivel" | "xp">): number {
  let total = Math.max(0, state.xp || 0);
  for (let nivel = 1; nivel < Math.max(1, state.nivel || 1); nivel += 1) {
    total += getXpForNextLevel(nivel);
  }
  return total;
}

export function getHunterRankTitle(nivel: number): string {
  if (nivel >= 30) return "Rank S";
  if (nivel >= 20) return "Rank A";
  if (nivel >= 12) return "Rank B";
  if (nivel >= 6) return "Rank C";
  if (nivel >= 3) return "Rank D";
  return "Rank E";
}

export function generateDailyQuests(nivel: number): Quest[] {
  const mult = getWorkoutMultiplier(nivel);
  const seriesBase = nivel >= 5 ? 4 : 3;
  const repsForca = Math.round(12 * mult);
  const repsPernas = Math.round(15 * mult);
  const minCardio = Math.round(15 * mult);
  return [
    {
      id: "daily-forca", titulo: "Condicionamento de Força",
      descricao: "Execute a série base de tronco/braços com boa amplitude.", categoria: "forca",
      metaTexto: `${seriesBase}x${repsForca} Flexões ou Apoio`, xpRecompensa: 60 + nivel * 10,
      moedasRecompensa: 40 + nivel * 5, chanceDropBase: 0.35, concluida: false,
    },
    {
      id: "daily-pernas", titulo: "Base de Ferro",
      descricao: "Complete as séries de pernas sem pressa na descida.", categoria: "pernas",
      metaTexto: `${seriesBase}x${repsPernas} Agachamentos`, xpRecompensa: 60 + nivel * 10,
      moedasRecompensa: 40 + nivel * 5, chanceDropBase: 0.35, concluida: false,
    },
    {
      id: "daily-cardio", titulo: "Resistência do Jogador",
      descricao: "Mantenha ritmo contínuo de corrida, caminhada ou bike.", categoria: "cardio",
      metaTexto: `${minCardio} min de Cardio`, xpRecompensa: 70 + nivel * 10,
      moedasRecompensa: 45 + nivel * 5, chanceDropBase: 0.4, concluida: false,
    },
  ];
}

export function generateInstantQuest(nivel: number): Quest {
  const mult = getWorkoutMultiplier(nivel);
  const categorias: WorkoutCategory[] = ["forca", "pernas", "cardio"];
  const categoria = categorias[Math.floor(Math.random() * categorias.length)];
  const now = Date.now();
  const duracaoMs = 15 * 60 * 1000;
  const metas: Record<WorkoutCategory, { titulo: string; metaTexto: string; descricao: string }> = {
    forca: { titulo: "Missão Urgente: Explosão Superior", metaTexto: `${Math.round(25 * mult)} Flexões + ${Math.round(30 * mult)} Abdominais`, descricao: "Conclua antes do tempo acabar para dobrar a chance de drop." },
    pernas: { titulo: "Missão Urgente: Impulso Inferior", metaTexto: `${Math.round(40 * mult)} Agachamentos ou Afundos`, descricao: "Conclua antes do tempo acabar para dobrar a chance de drop." },
    cardio: { titulo: "Missão Urgente: Ritmo Acelerado", metaTexto: `${Math.round(40 * mult)} Polichinelos + ${Math.max(8, Math.round(8 * mult))} min Cardio`, descricao: "Conclua antes do tempo acabar para dobrar a chance de drop." },
  };
  const escolhida = metas[categoria];
  return {
    id: `instant-${now}`, titulo: escolhida.titulo, descricao: escolhida.descricao, categoria,
    metaTexto: escolhida.metaTexto, xpRecompensa: 45 + nivel * 8,
    moedasRecompensa: 35 + nivel * 5, chanceDropBase: 0.65, concluida: false,
    instantanea: true, expiraEm: now + duracaoMs,
  };
}

export function createInitialPlayerState(): PlayerRPGState {
  return {
    regiao: "RJ - Teresópolis", nivel: 1, xp: 0, moedas: 100,
    stats: { forca: 10, agilidade: 10, resistencia: 10, vitalidade: 10 },
    aparencia: { corPele: "#E0AC69", cabelo: "#111827", aura: "azul_sistema", sexo: "masculino" },
    equipados: { cabeca: null, torso: null, maos: null, pernas: null, acessorio: null },
    inventario: [], ultimoResetDiario: getTodayKey(), desafiosDiarios: generateDailyQuests(1),
    desafioInstantaneoAtivo: null, recentExerciseIds: [],
  };
}

export function applyDailyPenaltyIfNeeded(state: PlayerRPGState): { nextState: PlayerRPGState; mensagemSistema: string | null } {
  const hoje = getTodayKey();
  if (state.ultimoResetDiario === hoje) return { nextState: state, mensagemSistema: null };
  const houvePendencia = state.desafiosDiarios.some((q) => !q.concluida);
  let mensagemSistema: string | null = null;
  const nextStats = { ...state.stats };
  if (houvePendencia) {
    const statAlvo = ALL_STATS[Math.floor(Math.random() * ALL_STATS.length)];
    const reducao = Math.floor(Math.random() * 2) + 1;
    const valorAtual = nextStats[statAlvo] ?? 1;
    const novoValor = Math.max(1, valorAtual - reducao);
    const perdaReal = valorAtual - novoValor;
    nextStats[statAlvo] = novoValor;
    mensagemSistema = `Novo dia, novas missões! ${statAlvo.toUpperCase()} -${perdaReal}. Bora recuperar hoje.`;
  }
  return {
    nextState: { ...state, stats: nextStats, ultimoResetDiario: hoje, desafiosDiarios: generateDailyQuests(state.nivel) },
    mensagemSistema,
  };
}

export function rollItemDrop(categoria: WorkoutCategory, boostChance = 1): RPGItem | null {
  if (boostChance < 0) return null;
  const rarityBoost = Math.max(0, (boostChance - 1) * 0.4);
  return rollWeightedItemDrop(categoria, rarityBoost);
}

export function completeQuestWithRewards(
  state: PlayerRPGState,
  questId: string,
  options?: { proof?: boolean }
): { nextState: PlayerRPGState; droppedItem: RPGItem | null; leveledUp: boolean; xpAwarded: number; xpCapped: boolean } {
  let targetQuest: Quest | undefined;
  let isInstant = false;
  if (state.desafioInstantaneoAtivo?.id === questId) {
    targetQuest = state.desafioInstantaneoAtivo;
    isInstant = true;
  } else {
    targetQuest = state.desafiosDiarios.find((q) => q.id === questId);
  }
  if (!targetQuest || targetQuest.concluida)
    return { nextState: state, droppedItem: null, leveledUp: false, xpAwarded: 0, xpCapped: false };
  const dentroDoPrazo = !isInstant || !targetQuest.expiraEm || Date.now() <= targetQuest.expiraEm;
  const multiplicadorRapido = isInstant && dentroDoPrazo ? 1.5 : 1;
  const chanceFinal = Math.min(0.95, targetQuest.chanceDropBase * multiplicadorRapido);
  const droppedItem = Math.random() <= chanceFinal ? rollItemDrop(targetQuest.categoria, multiplicadorRapido) : null;
  // Foto do treino vale +20% de XP; o teto diário limita o total do dia.
  const proofBonus = options?.proof ? Math.round(targetQuest.xpRecompensa * 0.2) : 0;
  const cap = applyDailyXpCap(state, targetQuest.xpRecompensa + proofBonus);
  let nivel = state.nivel;
  let xp = state.xp + cap.xpAwarded;
  let leveledUp = false;
  while (xp >= getXpForNextLevel(nivel)) {
    xp -= getXpForNextLevel(nivel);
    nivel += 1;
    leveledUp = true;
  }
  const nextState: PlayerRPGState = {
    ...state, nivel, xp, moedas: state.moedas + targetQuest.moedasRecompensa,
    inventario: droppedItem ? [...state.inventario, droppedItem] : state.inventario,
    desafiosDiarios: isInstant ? state.desafiosDiarios : state.desafiosDiarios.map((q) => q.id === questId ? { ...q, concluida: true, verifiedProof: options?.proof ? true : q.verifiedProof } : q),
    desafioInstantaneoAtivo: isInstant ? null : state.desafioInstantaneoAtivo,
    xpEarnedToday: cap.xpEarnedToday,
    xpEarnedDateKey: cap.xpEarnedDateKey,
  };
  return { nextState, droppedItem, leveledUp, xpAwarded: cap.xpAwarded, xpCapped: cap.capped };
}

export function sellInventoryItem(state: PlayerRPGState, itemId: string): PlayerRPGState {
  const item = state.inventario.find((i) => i.id === itemId);
  if (!item) return state;
  const inventarioAtualizado = state.inventario.filter((i) => i.id !== itemId);
  const equipadosAtualizados = { ...state.equipados };
  (Object.keys(equipadosAtualizados) as EquipmentSlot[]).forEach((slot) => {
    if (equipadosAtualizados[slot]?.id === itemId) equipadosAtualizados[slot] = null;
  });
  return { ...state, moedas: state.moedas + item.valorVenda, inventario: inventarioAtualizado, equipados: equipadosAtualizados };
}

export function getTotalEffectiveStats(state: PlayerRPGState): Record<StatType, number> {
  const total: Record<StatType, number> = {
    forca: state.stats.forca, agilidade: state.stats.agilidade,
    resistencia: state.stats.resistencia, vitalidade: state.stats.vitalidade,
  };
  (Object.values(state.equipados) as Array<RPGItem | null | undefined>).forEach((item) => {
    if (!item) return;
    (Object.entries(item.bonusStats) as Array<[StatType, number]>).forEach(([stat, bonus]) => {
      total[stat] = (total[stat] ?? 0) + (bonus ?? 0);
    });
  });
  return total;
}

/** Concede XP/moedas (duelo, convite) tratando subida de nível. */
export function grantXpCoins(state: PlayerRPGState, xpGain: number, coinsGain: number): PlayerRPGState {
  let nivel = state.nivel;
  let xp = state.xp + xpGain;
  while (xp >= getXpForNextLevel(nivel)) {
    xp -= getXpForNextLevel(nivel);
    nivel += 1;
  }
  return { ...state, nivel, xp, moedas: (state.moedas ?? 0) + coinsGain };
}
