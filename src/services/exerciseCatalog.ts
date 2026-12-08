export type ExerciseGroup =
  | "peito"
  | "costas"
  | "ombros"
  | "biceps"
  | "triceps"
  | "pernas"
  | "gluteos"
  | "core"
  | "cardio"
  | "mobilidade";
export type MovementPattern =
  | "empurrar"
  | "puxar"
  | "agachar"
  | "dobrar_quadril"
  | "core_estabilizacao"
  | "locomocao_cardio"
  | "mobilidade";
export type ExerciseEquipment =
  | "peso_corporal"
  | "halteres"
  | "barra_anilhas"
  | "elastico"
  | "polia_maquina"
  | "rua_pista";
export type ExerciseRank = "E" | "D" | "C" | "B" | "A" | "S";
export type ExerciseContext =
  | "todos"
  | "superior"
  | "inferior"
  | "cardio"
  | "mobilidade"
  | ExerciseGroup;

export interface Exercise {
  id: string;
  nome: string;
  grupoMuscular: ExerciseGroup;
  padraoMovimento: MovementPattern;
  equipamento: ExerciseEquipment;
  nivelMinimo: number;
  rankMinimo: ExerciseRank;
  descricao: string;
}

export interface ExercisePrescription {
  exercicio: Exercise;
  series: number;
  repeticoes: number;
  duracaoSegundos?: number;
  descansoSegundos: number;
}

export interface GeneratedWorkout {
  exercicios: ExercisePrescription[];
  recentExerciseIds: string[];
  aviso: string | null;
}

export interface WorkoutFilters {
  nivel: number;
  rankTitle?: string;
  contexto?: ExerciseContext;
  equipamento?: ExerciseEquipment | "qualquer";
  recentExerciseIds?: string[];
  quantidade?: number;
}

type ExerciseRow = [
  id: string,
  nome: string,
  grupoMuscular: ExerciseGroup,
  padraoMovimento: MovementPattern,
  equipamento: ExerciseEquipment,
  nivelMinimo: number,
  rankMinimo: ExerciseRank,
  descricao: string,
];

// Catálogo inicial amplo; os requisitos aumentam gradualmente sem retirar opções básicas.
const rows: ExerciseRow[] = [
  ["flexao_inclinada", "Flexão inclinada na parede ou banco", "peito", "empurrar", "peso_corporal", 1, "E", "Mãos elevadas reduzem a carga e facilitam o controle."],
  ["flexao_joelhos", "Flexão com joelhos apoiados", "peito", "empurrar", "peso_corporal", 1, "E", "Mantenha o tronco alinhado dos joelhos à cabeça."],
  ["supino_halteres", "Supino reto com halteres", "peito", "empurrar", "halteres", 3, "D", "Desça os halteres com controle, sem perder a estabilidade."],
  ["flexao_tradicional", "Flexão tradicional", "peito", "empurrar", "peso_corporal", 3, "D", "Use amplitude confortável e mantenha o abdômen ativo."],
  ["supino_barra", "Supino reto com barra", "peito", "empurrar", "barra_anilhas", 6, "C", "Prefira suporte e supervisão apropriados para a carga."],
  ["flexao_decline", "Flexão com pés elevados", "peito", "empurrar", "peso_corporal", 8, "C", "Eleve os pés apenas se conseguir manter boa técnica."],
  ["crucifixo_halteres", "Crucifixo com halteres", "peito", "empurrar", "halteres", 8, "C", "Use carga leve e evite alongamento excessivo do ombro."],
  ["supino_inclinado_barra", "Supino inclinado com barra", "peito", "empurrar", "barra_anilhas", 12, "B", "Ajuste o banco e mantenha a escápula estável."],
  ["flexao_arqueiro", "Flexão arqueiro", "peito", "empurrar", "peso_corporal", 20, "A", "Variação unilateral avançada; reduza amplitude se necessário."],
  ["remada_elastico", "Remada sentada com elástico", "costas", "puxar", "elastico", 1, "E", "Puxe os cotovelos para trás sem encolher os ombros."],
  ["remada_halteres", "Remada unilateral com halter", "costas", "puxar", "halteres", 3, "D", "Apoie uma mão e mantenha a coluna neutra."],
  ["puxada_polia", "Puxada frontal na polia", "costas", "puxar", "polia_maquina", 4, "D", "Traga a barra à frente do peito, sem puxar atrás da nuca."],
  ["remada_barra", "Remada curvada com barra", "costas", "puxar", "barra_anilhas", 7, "C", "Dobre o quadril e mantenha o tronco firme."],
  ["barra_fixa_assistida", "Barra fixa com elástico", "costas", "puxar", "elastico", 8, "C", "Use assistência suficiente para controlar a descida."],
  ["barra_fixa", "Barra fixa pronada", "costas", "puxar", "peso_corporal", 12, "B", "Evite balanço e encerre a série antes de perder a forma."],
  ["remada_cavalinho", "Remada cavalinho", "costas", "puxar", "barra_anilhas", 15, "A", "Mantenha o peito apoiado quando houver suporte disponível."],
  ["barra_fixa_arqueiro", "Barra fixa arqueiro", "costas", "puxar", "peso_corporal", 25, "S", "Progressão avançada; pratique com assistência se preciso."],
  ["elevacao_lateral_elastico", "Elevação lateral com elástico", "ombros", "empurrar", "elastico", 1, "E", "Eleve até uma altura confortável sem impulso."],
  ["desenvolvimento_halteres", "Desenvolvimento sentado com halteres", "ombros", "empurrar", "halteres", 3, "D", "Mantenha costelas e abdômen controlados."],
  ["face_pull", "Face pull na polia", "ombros", "puxar", "polia_maquina", 4, "D", "Puxe em direção ao rosto com cotovelos abertos."],
  ["desenvolvimento_barra", "Desenvolvimento em pé com barra", "ombros", "empurrar", "barra_anilhas", 8, "C", "Use carga compatível e não force a lombar."],
  ["elevacao_lateral_halteres", "Elevação lateral com halteres", "ombros", "empurrar", "halteres", 8, "C", "Prefira movimento controlado a cargas excessivas."],
  ["arnold_press", "Desenvolvimento Arnold", "ombros", "empurrar", "halteres", 14, "B", "Faça a rotação sem desconforto articular."],
  ["handstand_pushup", "Flexão de parada de mãos assistida", "ombros", "empurrar", "peso_corporal", 25, "S", "Somente com progressão, espaço seguro e controle."],
  ["rosca_elastico", "Rosca de bíceps com elástico", "biceps", "puxar", "elastico", 1, "E", "Mantenha os cotovelos próximos ao tronco."],
  ["rosca_halteres", "Rosca alternada com halteres", "biceps", "puxar", "halteres", 3, "D", "Evite balançar o corpo para completar a repetição."],
  ["rosca_barra", "Rosca direta com barra", "biceps", "puxar", "barra_anilhas", 6, "C", "Use amplitude confortável e punhos neutros."],
  ["rosca_martelo", "Rosca martelo", "biceps", "puxar", "halteres", 8, "C", "Segure os halteres com pegada neutra."],
  ["rosca_concentrada", "Rosca concentrada", "biceps", "puxar", "halteres", 12, "B", "Apoie o braço e controle a descida."],
  ["triceps_elastico", "Extensão de tríceps com elástico", "triceps", "empurrar", "elastico", 1, "E", "Mantenha o cotovelo estável durante a extensão."],
  ["triceps_polia", "Tríceps na polia", "triceps", "empurrar", "polia_maquina", 3, "D", "Não deixe os ombros avançarem no final do movimento."],
  ["triceps_testa_halteres", "Tríceps testa com halteres", "triceps", "empurrar", "halteres", 6, "C", "Use carga leve e trajetória estável."],
  ["mergulho_banco", "Mergulho no banco com joelhos flexionados", "triceps", "empurrar", "peso_corporal", 8, "C", "Não desça além da amplitude confortável do ombro."],
  ["mergulho_paralelas", "Mergulho nas paralelas", "triceps", "empurrar", "peso_corporal", 18, "A", "Progressão avançada; use assistência quando necessário."],
  ["sentar_levantar", "Sentar e levantar da cadeira", "pernas", "agachar", "peso_corporal", 1, "E", "Use cadeira firme e controle a descida."],
  ["agachamento_livre", "Agachamento livre", "pernas", "agachar", "peso_corporal", 2, "E", "Mantenha os pés apoiados e joelhos acompanhando os pés."],
  ["agachamento_goblet", "Agachamento goblet com halter", "pernas", "agachar", "halteres", 4, "D", "Segure o halter junto ao peito e mantenha o tronco firme."],
  ["avanco_reverso", "Avanço para trás", "pernas", "agachar", "peso_corporal", 4, "D", "Dê um passo estável e mantenha equilíbrio."],
  ["levantamento_romeno_halteres", "Levantamento romeno com halteres", "pernas", "dobrar_quadril", "halteres", 6, "C", "Leve o quadril para trás sem arredondar a coluna."],
  ["agachamento_barra", "Agachamento com barra", "pernas", "agachar", "barra_anilhas", 10, "B", "Use rack, travas e carga apropriada à experiência."],
  ["leg_press", "Leg press", "pernas", "agachar", "polia_maquina", 10, "B", "Não trave os joelhos e respeite a amplitude individual."],
  ["agachamento_bulgaro", "Agachamento búlgaro", "pernas", "agachar", "halteres", 14, "B", "Comece sem carga e use apoio para equilíbrio."],
  ["pistol_assistido", "Agachamento unilateral assistido", "pernas", "agachar", "peso_corporal", 22, "A", "Use suporte e reduza a amplitude se necessário."],
  ["ponte_gluteos", "Ponte de glúteos", "gluteos", "dobrar_quadril", "peso_corporal", 1, "E", "Contraia os glúteos sem hiperestender a lombar."],
  ["abducao_elastico", "Abdução de quadril com elástico", "gluteos", "agachar", "elastico", 3, "D", "Mantenha a pelve estável durante o movimento."],
  ["hip_thrust", "Elevação pélvica no banco", "gluteos", "dobrar_quadril", "peso_corporal", 5, "C", "Apoie a parte alta das costas e controle o topo."],
  ["hip_thrust_barra", "Hip thrust com barra", "gluteos", "dobrar_quadril", "barra_anilhas", 12, "B", "Proteja o quadril com acolchoamento e use carga gradual."],
  ["levantamento_terra", "Levantamento terra", "gluteos", "dobrar_quadril", "barra_anilhas", 16, "A", "Priorize técnica e progressão supervisionada."],
  ["dead_bug", "Dead bug", "core", "core_estabilizacao", "peso_corporal", 1, "E", "Mantenha a lombar estável ao alternar braços e pernas."],
  ["prancha_joelhos", "Prancha com joelhos apoiados", "core", "core_estabilizacao", "peso_corporal", 1, "E", "Sustente alinhamento sem prender a respiração."],
  ["bird_dog", "Bird-dog", "core", "core_estabilizacao", "peso_corporal", 2, "E", "Estenda membros opostos sem girar o tronco."],
  ["prancha", "Prancha frontal", "core", "core_estabilizacao", "peso_corporal", 4, "D", "Encerre quando não conseguir manter o alinhamento."],
  ["prancha_lateral", "Prancha lateral", "core", "core_estabilizacao", "peso_corporal", 7, "C", "Apoie joelhos para adaptar a dificuldade."],
  ["abdominal_bicicleta", "Abdominal bicicleta controlado", "core", "core_estabilizacao", "peso_corporal", 8, "C", "Gire o tronco sem puxar a cabeça com as mãos."],
  ["elevacao_pernas", "Elevação de pernas suspenso", "core", "core_estabilizacao", "peso_corporal", 18, "A", "Use amplitude controlada e sem balanço."],
  ["caminhada_ritmada", "Caminhada em ritmo confortável", "cardio", "locomocao_cardio", "rua_pista", 1, "E", "Ajuste o ritmo para conseguir manter uma conversa."],
  ["marcha_estacionaria", "Marcha estacionária", "cardio", "locomocao_cardio", "peso_corporal", 1, "E", "Aumente o ritmo gradualmente em espaço livre."],
  ["polichinelo_baixo", "Polichinelo sem salto", "cardio", "locomocao_cardio", "peso_corporal", 2, "E", "Alternativa de baixo impacto ao polichinelo tradicional."],
  ["corrida_leve", "Corrida leve", "cardio", "locomocao_cardio", "rua_pista", 4, "D", "Use ritmo conversável e percurso seguro."],
  ["tiros_corrida", "Intervalos de corrida e caminhada", "cardio", "locomocao_cardio", "rua_pista", 10, "B", "Alterne esforço e recuperação sem sprint máximo."],
  ["corrida_tempo", "Corrida contínua em ritmo moderado", "cardio", "locomocao_cardio", "rua_pista", 18, "A", "Mantenha intensidade sustentável e hidratação adequada."],
  ["mobilidade_tornozelo", "Mobilidade de tornozelo na parede", "mobilidade", "mobilidade", "peso_corporal", 1, "E", "Faça movimentos suaves sem forçar a articulação."],
  ["rotacao_toracica", "Rotação torácica em quatro apoios", "mobilidade", "mobilidade", "peso_corporal", 1, "E", "Gire a parte alta das costas com respiração tranquila."],
  ["mobilidade_quadril", "Mobilidade de quadril em 90/90", "mobilidade", "mobilidade", "peso_corporal", 2, "E", "Adapte a posição para manter conforto."],
  ["alongamento_dinamico", "Alongamento dinâmico de posterior", "mobilidade", "mobilidade", "peso_corporal", 3, "D", "Movimente sem rebotes e sem dor."],
  ["fluxo_mobilidade", "Fluxo de mobilidade de corpo inteiro", "mobilidade", "mobilidade", "peso_corporal", 8, "C", "Combine movimentos lentos com respiração controlada."],
];

export const EXERCISE_CATALOG: Exercise[] = rows.map(
  ([id, nome, grupoMuscular, padraoMovimento, equipamento, nivelMinimo, rankMinimo, descricao]) => ({
    id,
    nome,
    grupoMuscular,
    padraoMovimento,
    equipamento,
    nivelMinimo,
    rankMinimo,
    descricao,
  })
);

const RANK_ORDER: Record<ExerciseRank, number> = { E: 0, D: 1, C: 2, B: 3, A: 4, S: 5 };
const GROUPS_SUPERIORES: ExerciseGroup[] = ["peito", "costas", "ombros", "biceps", "triceps"];
const GROUPS_INFERIORES: ExerciseGroup[] = ["pernas", "gluteos"];

export function rankFromLevel(nivel: number): ExerciseRank {
  if (nivel >= 30) return "S";
  if (nivel >= 20) return "A";
  if (nivel >= 12) return "B";
  if (nivel >= 6) return "C";
  if (nivel >= 3) return "D";
  return "E";
}

function parseRank(rankTitle: string | undefined, nivel: number): ExerciseRank {
  const match = rankTitle?.match(/\b([EDCBAS])\b/i);
  return match ? (match[1].toUpperCase() as ExerciseRank) : rankFromLevel(nivel);
}

function matchesContext(exercise: Exercise, context: ExerciseContext): boolean {
  if (context === "todos") return true;
  if (context === "superior") return GROUPS_SUPERIORES.includes(exercise.grupoMuscular);
  if (context === "inferior") return GROUPS_INFERIORES.includes(exercise.grupoMuscular);
  return exercise.grupoMuscular === context;
}

export function filterExercises(filters: WorkoutFilters): Exercise[] {
  const currentRank = parseRank(filters.rankTitle, filters.nivel);
  const context = filters.contexto ?? "todos";
  return EXERCISE_CATALOG.filter((exercise) =>
    exercise.nivelMinimo <= filters.nivel &&
    RANK_ORDER[exercise.rankMinimo] <= RANK_ORDER[currentRank] &&
    matchesContext(exercise, context) &&
    (!filters.equipamento || filters.equipamento === "qualquer" || exercise.equipamento === filters.equipamento)
  );
}

function shuffled<T>(items: T[]): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

export function updateRecentExerciseIds(
  previousIds: string[] | undefined,
  selectedIds: string[],
  limit = 20
): string[] {
  const cleanPrevious = Array.isArray(previousIds)
    ? previousIds.filter((id): id is string => typeof id === "string" && id.length > 0)
    : [];
  const cleanSelected = selectedIds.filter((id): id is string => typeof id === "string" && id.length > 0);
  return [...new Set([...cleanPrevious, ...cleanSelected])].slice(-Math.max(1, limit));
}

function chooseVariedExercises(pool: Exercise[], count: number, recentIds: string[]): Exercise[] {
  const recent = new Set(recentIds);
  const fresh = pool.filter((exercise) => !recent.has(exercise.id));
  // Evita repetição sempre que existirem alternativas suficientes para o treino.
  const candidates = shuffled(fresh.length >= count ? fresh : pool);
  const chosen: Exercise[] = [];
  const groupCounts = new Map<ExerciseGroup, number>();

  while (chosen.length < count && candidates.length > 0) {
    const lowestCount = Math.min(...candidates.map((item) => groupCounts.get(item.grupoMuscular) ?? 0));
    const eligibleIndexes = candidates
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => (groupCounts.get(item.grupoMuscular) ?? 0) === lowestCount);
    const choice = eligibleIndexes[Math.floor(Math.random() * eligibleIndexes.length)];
    chosen.push(choice.item);
    groupCounts.set(choice.item.grupoMuscular, (groupCounts.get(choice.item.grupoMuscular) ?? 0) + 1);
    candidates.splice(choice.index, 1);
  }
  return chosen;
}

function prescribe(exercicio: Exercise, nivel: number): ExercisePrescription {
  const series = Math.min(5, 2 + Math.floor(Math.max(1, nivel - 1) / 8));
  const descansoSegundos = exercicio.grupoMuscular === "cardio" || exercicio.grupoMuscular === "mobilidade" ? 30 : 60;
  if (exercicio.grupoMuscular === "cardio") {
    return { exercicio, series: 1, repeticoes: 0, duracaoSegundos: Math.min(1800, 480 + Math.max(0, nivel - 1) * 30), descansoSegundos };
  }
  if (exercicio.grupoMuscular === "mobilidade") {
    return { exercicio, series: 2, repeticoes: 0, duracaoSegundos: Math.min(90, 30 + Math.floor(Math.max(0, nivel - 1) / 3) * 5), descansoSegundos };
  }
  return { exercicio, series, repeticoes: Math.min(20, 8 + Math.floor(Math.max(0, nivel - 1) / 4)), descansoSegundos };
}

export function generateWorkout(filters: WorkoutFilters): GeneratedWorkout {
  const count = Math.max(1, Math.min(10, Math.floor(filters.quantidade ?? 6)));
  const recent = Array.isArray(filters.recentExerciseIds) ? filters.recentExerciseIds : [];
  let pool = filterExercises(filters);
  let aviso: string | null = null;

  // Se a combinação de contexto/equipamento for restritiva, afrouxe filtros gradualmente.
  if (pool.length === 0 && filters.equipamento && filters.equipamento !== "qualquer") {
    pool = filterExercises({ ...filters, equipamento: "qualquer" });
    aviso = "Sem opções com esse equipamento; foram mantidos o nível e o contexto escolhidos.";
  }
  if (pool.length === 0 && filters.contexto && filters.contexto !== "todos") {
    pool = filterExercises({ ...filters, contexto: "todos", equipamento: "qualquer" });
    aviso = "Filtro muito restrito; exibindo alternativas liberadas para seu nível e rank.";
  }
  if (pool.length === 0) {
    // Catálogo sempre oferece alternativas básicas; esta última proteção evita travar a interface.
    pool = EXERCISE_CATALOG.filter((exercise) => exercise.nivelMinimo <= Math.max(1, filters.nivel));
    aviso = "Exibindo movimentos básicos disponíveis enquanto os filtros são ajustados.";
  }

  const selected = chooseVariedExercises(pool, Math.min(count, pool.length), recent);
  return {
    exercicios: selected.map((exercise) => prescribe(exercise, filters.nivel)),
    recentExerciseIds: updateRecentExerciseIds(recent, selected.map((exercise) => exercise.id)),
    aviso,
  };
}
