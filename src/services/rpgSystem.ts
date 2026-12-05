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
  chanceDropBase: number; // 0 a 1 (ex: 0.35 = 35%)
  concluida: boolean;
  instantanea?: boolean;
  expiraEm?: number; // timestamp em ms para missões na hora
}

export interface PlayerAppearance {
  corPele: string;
  cabelo: string;
  aura: string;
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
  ultimoResetDiario: string; // YYYY-MM-DD
  desafiosDiarios: Quest[];
  desafioInstantaneoAtivo: Quest | null;
}

const ALL_STATS: StatType[] = ["forca", "agilidade", "resistencia", "vitalidade"];

const RARITY_CONFIG: Record<
  ItemRarity,
  { peso: number; minBonus: number; maxBonus: number; valorVenda: number }
> = {
  comum: { peso: 60, minBonus: 1, maxBonus: 2, valorVenda: 50 },
  raro: { peso: 25, minBonus: 3, maxBonus: 5, valorVenda: 150 },
  epico: { peso: 12, minBonus: 6, maxBonus: 10, valorVenda: 400 },
  lendario: { peso: 3, minBonus: 12, maxBonus: 20, valorVenda: 1000 },
};

const LOOT_POOL: Record<
  WorkoutCategory,
  Array<{ nome: string; slot: EquipmentSlot; statPrincipal: StatType; visualId: string }>
> = {
  forca: [
    { nome: "Manoplas do Caçador", slot: "maos", statPrincipal: "forca", visualId: "luvas_forca" },
    { nome: "Peitoral de Aço Bruto", slot: "torso", statPrincipal: "forca", visualId: "peitoral_aco" },
    { nome: "Lâmina Espiritual", slot: "acessorio", statPrincipal: "forca", visualId: "arma_sombra" },
  ],
  cardio: [
    { nome: "Botas do Vento", slot: "pernas", statPrincipal: "agilidade", visualId: "botas_agilidade" },
    { nome: "Manto das Sombras", slot: "torso", statPrincipal: "resistencia", visualId: "manto_sombras" },
    { nome: "Emblema do Fôlego", slot: "acessorio", statPrincipal: "resistencia", visualId: "emblema_cardio" },
  ],
  pernas: [
    { nome: "Grevas do Titã", slot: "pernas", statPrincipal: "vitalidade", visualId: "grevas_tita" },
    { nome: "Cinto da Colina", slot: "acessorio", statPrincipal: "vitalidade", visualId: "cinto_vitalidade" },
    { nome: "Elmo do Monarca", slot: "cabeca", statPrincipal: "vitalidade", visualId: "elmo_monarca" },
  ],
};

export function getTodayKey(): string {
  return new Date().toISOString().split("T")[0];
}

export function getXpForNextLevel(nivel: number): number {
  return Math.round(100 * Math.pow(1.25, Math.max(0, nivel - 1)));
}

export function getWorkoutMultiplier(nivel: number): number {
  return 1 + Math.floor(Math.max(1, nivel) / 5) * 0.25;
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
  const seriesBase = nivel >= 10 ? 4 : nivel >= 5 ? 4 : 3;
  const repsForca = Math.round(12 * mult);
  const repsPernas = Math.round(15 * mult);
  const minCardio = Math.round(15 * mult);

  return [
    {
      id: "daily-forca",
      titulo: "Condicionamento de Força",
      descricao: "Execute a série base de tronco/braços com boa amplitude.",
      categoria: "forca",
      metaTexto: `${seriesBase}x${repsForca} Flexões ou Apoio`,
      xpRecompensa: 60 + nivel * 10,
      moedasRecompensa: 40 + nivel * 5,
      chanceDropBase: 0.35,
      concluida: false,
    },
    {
      id: "daily-pernas",
      titulo: "Base de Ferro",
      descricao: "Complete as séries de pernas sem pressa na descida.",
      categoria: "pernas",
      metaTexto: `${seriesBase}x${repsPernas} Agachamentos`,
      xpRecompensa: 60 + nivel * 10,
      moedasRecompensa: 40 + nivel * 5,
      chanceDropBase: 0.35,
      concluida: false,
    },
    {
      id: "daily-cardio",
      titulo: "Resistência do Jogador",
      descricao: "Mantenha ritmo contínuo de corrida, caminhada ou bike.",
      categoria: "cardio",
      metaTexto: `${minCardio} min de Cardio`,
      xpRecompensa: 70 + nivel * 10,
      moedasRecompensa: 45 + nivel * 5,
      chanceDropBase: 0.4,
      concluida: false,
    },
  ];
}

export function generateInstantQuest(nivel: number): Quest {
  const mult = getWorkoutMultiplier(nivel);
  const categorias: WorkoutCategory[] = ["forca", "pernas", "cardio"];
  const categoria = categorias[Math.floor(Math.random() * categorias.length)];
  const now = Date.now();
  const duracaoMs = 15 * 60 * 1000; // 15 minutos

  const metas: Record<WorkoutCategory, { titulo: string; metaTexto: string; descricao: string }> = {
    forca: {
      titulo: "Missão Urgente: Explosão Superior",
      metaTexto: `${Math.round(25 * mult)} Flexões + ${Math.round(30 * mult)} Abdominais`,
      descricao: "Conclua antes do tempo acabar para dobrar a chance de drop.",
    },
    pernas: {
      titulo: "Missão Urgente: Impulso Inferior",
      metaTexto: `${Math.round(40 * mult)} Agachamentos ou Afundos`,
      descricao: "Conclua antes do tempo acabar para dobrar a chance de drop.",
    },
    cardio: {
      titulo: "Missão Urgente: Ritmo Acelerado",
      metaTexto: `${Math.round(40 * mult)} Polichinelos + ${Math.max(8, Math.round(8 * mult))} min Cardio`,
      descricao: "Conclua antes do tempo acabar para dobrar a chance de drop.",
    },
  };

  const escolhida = metas[categoria];

  return {
    id: `instant-${now}`,
    titulo: escolhida.titulo,
    descricao: escolhida.descricao,
    categoria,
    metaTexto: escolhida.metaTexto,
    xpRecompensa: 45 + nivel * 8,
    moedasRecompensa: 35 + nivel * 5,
    chanceDropBase: 0.65,
    concluida: false,
    instantanea: true,
    expiraEm: now + duracaoMs,
  };
}

export function createInitialPlayerState(): PlayerRPGState {
  return {
    regiao: "RJ - Teresópolis",
    nivel: 1,
    xp: 0,
    moedas: 100,
    stats: {
      forca: 10,
      agilidade: 10,
      resistencia: 10,
      vitalidade: 10,
    },
    aparencia: {
      corPele: "#E0AC69",
      cabelo: "preto",
      aura: "azul_sistema",
    },
    equipados: {
      cabeca: null,
      torso: null,
      maos: null,
      pernas: null,
      acessorio: null,
    },
    inventario: [],
    ultimoResetDiario: getTodayKey(),
    desafiosDiarios: generateDailyQuests(1),
    desafioInstantaneoAtivo: null,
  };
}

export function applyDailyPenaltyIfNeeded(state: PlayerRPGState): {
  nextState: PlayerRPGState;
  mensagemSistema: string | null;
} {
  const hoje = getTodayKey();
  if (state.ultimoResetDiario === hoje) {
    return { nextState: state, mensagemSistema: null };
  }

  const houvePendencia = state.desafiosDiarios.some((q) => !q.concluida);
  let mensagemSistema: string | null = null;
  const nextStats = { ...state.stats };

  if (houvePendencia) {
    const statAlvo = ALL_STATS[Math.floor(Math.random() * ALL_STATS.length)];
    const reducao = Math.floor(Math.random() * 2) + 1; // -1 ou -2
    const valorAtual = nextStats[statAlvo] ?? 1;
    const novoValor = Math.max(1, valorAtual - reducao);
    const perdaReal = valorAtual - novoValor;

    nextStats[statAlvo] = novoValor;
    mensagemSistema = `[AVISO DO SISTEMA] Desafio diário não concluído. Penalidade: -${perdaReal} em ${statAlvo.toUpperCase()}.`;
  }

  return {
    nextState: {
      ...state,
      stats: nextStats,
      ultimoResetDiario: hoje,
      desafiosDiarios: generateDailyQuests(state.nivel),
    },
    mensagemSistema,
  };
}

function rollRarity(): ItemRarity {
  const totalPeso = Object.values(RARITY_CONFIG).reduce((acc, item) => acc + item.peso, 0);
  let sorteio = Math.random() * totalPeso;

  for (const [raridade, cfg] of Object.entries(RARITY_CONFIG) as Array<
    [ItemRarity, (typeof RARITY_CONFIG)[ItemRarity]]
  >) {
    sorteio -= cfg.peso;
    if (sorteio <= 0) {
      return raridade;
    }
  }
  return "comum";
}

export function rollItemDrop(categoria: WorkoutCategory, boostChance = 1): RPGItem | null {
  const raridade = rollRarity();
  const cfg = RARITY_CONFIG[raridade];
  const pool = LOOT_POOL[categoria];
  const baseItem = pool[Math.floor(Math.random() * pool.length)];

  const bonus =
    Math.floor(Math.random() * (cfg.maxBonus - cfg.minBonus + 1)) + cfg.minBonus;

  if (boostChance < 0) return null;

  return {
    id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    nome: `${baseItem.nome} [${raridade.toUpperCase()}]`,
    slot: baseItem.slot,
    raridade,
    bonusStats: { [baseItem.statPrincipal]: bonus },
    valorVenda: cfg.valorVenda,
    visualId: baseItem.visualId,
  };
}

export function completeQuestWithRewards(
  state: PlayerRPGState,
  questId: string
): {
  nextState: PlayerRPGState;
  droppedItem: RPGItem | null;
  leveledUp: boolean;
} {
  let targetQuest: Quest | undefined;
  let isInstant = false;

  if (state.desafioInstantaneoAtivo?.id === questId) {
    targetQuest = state.desafioInstantaneoAtivo;
    isInstant = true;
  } else {
    targetQuest = state.desafiosDiarios.find((q) => q.id === questId);
  }

  if (!targetQuest || targetQuest.concluida) {
    return { nextState: state, droppedItem: null, leveledUp: false };
  }

  const dentroDoPrazo = !isInstant || !targetQuest.expiraEm || Date.now() <= targetQuest.expiraEm;
  const multiplicadorRapido = isInstant && dentroDoPrazo ? 1.5 : 1;
  const chanceFinal = Math.min(0.95, targetQuest.chanceDropBase * multiplicadorRapido);

  const droppedItem =
    Math.random() <= chanceFinal
      ? rollItemDrop(targetQuest.categoria, multiplicadorRapido)
      : null;

  let nivel = state.nivel;
  let xp = state.xp + targetQuest.xpRecompensa;
  let leveledUp = false;

  while (xp >= getXpForNextLevel(nivel)) {
    xp -= getXpForNextLevel(nivel);
    nivel += 1;
    leveledUp = true;
  }

  const nextState: PlayerRPGState = {
    ...state,
    nivel,
    xp,
    moedas: state.moedas + targetQuest.moedasRecompensa,
    inventario: droppedItem ? [...state.inventario, droppedItem] : state.inventario,
    desafiosDiarios: isInstant
      ? state.desafiosDiarios
      : state.desafiosDiarios.map((q) =>
          q.id === questId ? { ...q, concluida: true } : q
        ),
    desafioInstantaneoAtivo: isInstant ? null : state.desafioInstantaneoAtivo,
  };

  return { nextState, droppedItem, leveledUp };
}

export function sellInventoryItem(state: PlayerRPGState, itemId: string): PlayerRPGState {
  const item = state.inventario.find((i) => i.id === itemId);
  if (!item) return state;

  const inventarioAtualizado = state.inventario.filter((i) => i.id !== itemId);
  const equipadosAtualizados = { ...state.equipados };

  (Object.keys(equipadosAtualizados) as EquipmentSlot[]).forEach((slot) => {
    if (equipadosAtualizados[slot]?.id === itemId) {
      equipadosAtualizados[slot] = null;
    }
  });

  return {
    ...state,
    moedas: state.moedas + item.valorVenda,
    inventario: inventarioAtualizado,
    equipados: equipadosAtualizados,
  };
}

export function getTotalEffectiveStats(state: PlayerRPGState): Record<StatType, number> {
  const total: Record<StatType, number> = {
    forca: state.stats.forca,
    agilidade: state.stats.agilidade,
    resistencia: state.stats.resistencia,
    vitalidade: state.stats.vitalidade,
  };

  (Object.values(state.equipados) as Array<RPGItem | null | undefined>).forEach((item) => {
    if (!item) return;
    (Object.entries(item.bonusStats) as Array<[StatType, number]>).forEach(([stat, bonus]) => {
      total[stat] = (total[stat] ?? 0) + (bonus ?? 0);
    });
  });

  return total;
}
