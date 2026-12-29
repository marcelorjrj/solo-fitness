import React, { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { EXERCISE_CATALOG, Exercise, ExerciseEquipment, ExerciseGroup, MovementPattern } from "../services/exerciseCatalog";
import { getHunterRankTitle, PlayerRPGState, RPGItem } from "../services/rpgSystem";
import {
  completeFreeWorkout,
  createWorkoutSet,
  FreeWorkoutProgress,
  FreeWorkoutSession,
  FreeWorkoutTemplate,
  FREE_WORKOUT_DAILY_XP_CAP,
  localDateKey,
  PlayerWithFreeWorkouts,
  saveFreeWorkoutTemplate,
  WorkoutDraft,
} from "../services/freeWorkout";
import { ActivityInput } from "../services/activities";

interface Props {
  player: PlayerRPGState;
  onUpdatePlayer: (
    state: PlayerRPGState,
    feedback: {
      droppedItem: RPGItem | null;
      leveledUp: boolean;
      aviso?: string;
      share?: { title: string; subtitle: string; stats: Array<{ label: string; value: string }> };
      activity?: ActivityInput;
    }
  ) => Promise<void> | void;
}

type ViewMode = "montagem" | "sessao" | "historico";
const GROUPS: Array<ExerciseGroup | "todos"> = ["todos", "peito", "costas", "ombros", "biceps", "triceps", "pernas", "gluteos", "core", "cardio", "mobilidade"];
const EQUIPMENT: Array<ExerciseEquipment | "todos"> = ["todos", "peso_corporal", "halteres", "barra_anilhas", "elastico", "polia_maquina", "rua_pista"];
const PATTERNS: Array<MovementPattern | "todos"> = ["todos", "empurrar", "puxar", "agachar", "dobrar_quadril", "core_estabilizacao", "locomocao_cardio", "mobilidade"];
const RANKS = ["todos", "E", "D", "C", "B", "A", "S"] as const;
const rankValue: Record<string, number> = { E: 0, D: 1, C: 2, B: 3, A: 4, S: 5 };
const display = (value: string) => value.replace(/_/g, " ");

export function FreeWorkoutPanel({ player, onUpdatePlayer }: Props) {
  const extended = player as PlayerWithFreeWorkouts;
  const [mode, setMode] = useState<ViewMode>("montagem");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [draft, setDraft] = useState<WorkoutDraft | null>(null);
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState<ExerciseGroup | "todos">("todos");
  const [equipment, setEquipment] = useState<ExerciseEquipment | "todos">("todos");
  const [pattern, setPattern] = useState<MovementPattern | "todos">("todos");
  const [rank, setRank] = useState<(typeof RANKS)[number]>("todos");
  const [templateName, setTemplateName] = useState("");
  const [workoutName, setWorkoutName] = useState("Treino Livre");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [modelsOpen, setModelsOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const available = useMemo(() => EXERCISE_CATALOG.filter((exercise) =>
    exercise.nivelMinimo <= player.nivel && rankValue[exercise.rankMinimo] <= rankValue[getHunterRankTitle(player.nivel).replace("Rank ", "")] &&
    (group === "todos" || exercise.grupoMuscular === group) &&
    (equipment === "todos" || exercise.equipamento === equipment) &&
    (pattern === "todos" || exercise.padraoMovimento === pattern) &&
    (rank === "todos" || exercise.rankMinimo === rank) &&
    (!search || exercise.nome.toLocaleLowerCase().includes(search.toLocaleLowerCase()))
  ), [player.nivel, group, equipment, pattern, rank, search]);

  const startWorkout = () => {
    if (!selectedIds.length) { setMessage("Selecione ao menos um exercício."); return; }
    const exercises = selectedIds.map((id) => EXERCISE_CATALOG.find((exercise) => exercise.id === id)).filter((item): item is Exercise => Boolean(item));
    setDraft({
      id: `free-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      name: workoutName.trim() || "Treino Livre",
      startedAt: Date.now(),
      exercises: exercises.map((exercise) => ({ exercise, sets: Array.from({ length: 3 }, (_, index) => createWorkoutSet(index, exercise)) })),
    });
    setMode("sessao"); setMessage(null);
  };

  const updateSet = (exerciseIndex: number, setId: string, key: "repetitions" | "loadKg" | "durationSeconds" | "distanceKm" | "completed", value: number | boolean) => {
    setDraft((current) => current ? ({
      ...current,
      exercises: current.exercises.map((item, index) => index !== exerciseIndex ? item : ({
        ...item,
        sets: item.sets.map((set) => set.id === setId ? { ...set, [key]: value } : set),
      })),
    }) : current);
  };

  const finishWorkout = async () => {
    if (!draft || saving) return;
    setSaving(true); setMessage(null);
    try {
      const result = completeFreeWorkout(player, draft);
      if (result.duplicate) { setMessage("Esta sessão já foi contabilizada; nenhuma recompensa duplicada foi aplicada."); return; }
      await onUpdatePlayer(result.state, {
        droppedItem: null,
        leveledUp: result.state.nivel > player.nivel,
        aviso: `Treino salvo no histórico. +${result.xpEarned} XP${result.xpEarned === 0 ? " (limite diário atingido)" : ""}.`,
        share: {
          title: result.session.name || "Treino concluído",
          subtitle: "Treino livre finalizado. Disciplina de caçador.",
          stats: [
            { label: "Exercícios", value: String(result.session.exercises.length) },
            {
              label: "Séries",
              value: String(
                result.session.exercises.reduce(
                  (total, exercise) => total + exercise.sets.filter((set) => set.completed).length,
                  0
                )
              ),
            },
            { label: "XP ganho", value: `+${result.xpEarned}` },
            { label: "Nível", value: String(result.state.nivel) },
          ],
        },
        activity: {
          tipo: "treino",
          titulo: result.session.name || "Treino livre",
          detalhe: `${result.session.exercises.length} exercícios • ${result.session.exercises.reduce((total, exercise) => total + exercise.sets.filter((set) => set.completed).length, 0)} séries`,
          xp: result.xpEarned,
        },
      });
      setDraft(null); setSelectedIds([]); setMode("historico");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível finalizar o treino. Tente novamente.");
    } finally { setSaving(false); }
  };

  const saveTemplate = () => {
    const templates = saveFreeWorkoutTemplate(extended.freeWorkoutTemplates, templateName, selectedIds);
    if (templates === extended.freeWorkoutTemplates || !templateName.trim() || !selectedIds.length) {
      setMessage("Informe um nome e selecione exercícios para salvar o modelo."); return;
    }
    const nextState: PlayerWithFreeWorkouts = { ...extended, freeWorkoutTemplates: templates };
    void Promise.resolve(onUpdatePlayer(nextState, { droppedItem: null, leveledUp: false, aviso: `Modelo “${templateName.trim()}” salvo.` })).catch((error) => setMessage(error instanceof Error ? error.message : "Erro ao salvar modelo."));
    setTemplateName(""); setMessage("Modelo salvo nos seus modelos.");
  };

  const useTemplate = (template: FreeWorkoutTemplate) => {
    const ids = template.exerciseIds.filter((id) => EXERCISE_CATALOG.some((exercise) => exercise.id === id && exercise.nivelMinimo <= player.nivel));
    setSelectedIds((previous) => [...new Set([...previous, ...ids])].slice(0, 20));
    setMode("montagem"); setMessage(`${ids.length} exercícios de “${template.name}” adicionados.`);
  };

  const history = Array.isArray(extended.freeWorkoutHistory) ? extended.freeWorkoutHistory : [];
  const progress: FreeWorkoutProgress | undefined = extended.freeWorkoutProgress?.dateKey === localDateKey() ? extended.freeWorkoutProgress : undefined;
  const xpLeft = Math.max(0, FREE_WORKOUT_DAILY_XP_CAP - (progress?.xpEarned || 0));

  const templates = extended.freeWorkoutTemplates || [];

  return (
    <View style={styles.container}>
      <Text style={styles.title}>🏋️ Treino livre</Text>
      <View style={styles.xpBox}>
        <Text style={styles.xpText}>
          ⭐ {progress?.xpEarned || 0} de {FREE_WORKOUT_DAILY_XP_CAP} XP hoje
          {xpLeft > 0 ? ` • faltam ${xpLeft}` : " • limite de hoje atingido"}
        </Text>
        <View style={styles.progressBar}>
          <View
            style={[
              styles.progressFill,
              { width: `${Math.min(100, Math.round(((progress?.xpEarned || 0) / FREE_WORKOUT_DAILY_XP_CAP) * 100))}%` },
            ]}
          />
        </View>
        <Text style={styles.muted}>Até 20 XP por treino. Sem drops de itens aqui.</Text>
      </View>

      <View style={styles.segments}>
        {([
          ["montagem", "🏋️ Montar"],
          ["sessao", draft ? "▶ Sessão ●" : "▶ Sessão"],
          ["historico", "🕘 Histórico"],
        ] as Array<[ViewMode, string]>).map(([key, label]) => (
          <TouchableOpacity
            key={key}
            style={[styles.segment, mode === key && styles.segmentOn]}
            onPress={() => setMode(key)}
          >
            <Text style={[styles.segmentText, mode === key && styles.segmentTextOn]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {message && <Text style={styles.message}>{message}</Text>}

      {mode === "montagem" && (
        <>
          <View style={styles.card}>
            <TextInput
              style={styles.input}
              value={workoutName}
              onChangeText={setWorkoutName}
              placeholder="Nome do treino"
              placeholderTextColor="#94A3B8"
            />
            <TouchableOpacity
              style={[styles.giantBtn, selectedIds.length === 0 && styles.disabled]}
              onPress={startWorkout}
            >
              <Text style={styles.giantBtnText}>
                ▶ COMEÇAR{selectedIds.length ? ` (${selectedIds.length} exercícios)` : ""}
              </Text>
            </TouchableOpacity>
            {selectedIds.length === 0 && (
              <Text style={styles.muted}>Escolha os exercícios abaixo e toque em COMEÇAR.</Text>
            )}
          </View>

          <View style={styles.card}>
            <TouchableOpacity
              style={styles.collapseHead}
              onPress={() => setModelsOpen((value) => !value)}
              accessibilityRole="button"
              accessibilityLabel={`Meus modelos, ${templates.length}. Toque para ${modelsOpen ? "fechar" : "abrir"}`}
            >
              <Text style={styles.section}>📋 Meus modelos ({templates.length})</Text>
              <Text style={styles.chevron}>{modelsOpen ? "▲" : "▼"}</Text>
            </TouchableOpacity>
            {modelsOpen &&
              (templates.length === 0 ? (
                <Text style={styles.muted}>Nenhum modelo ainda. Monte um treino e salve como modelo no fim da lista.</Text>
              ) : (
                templates.map((template) => (
                  <View key={template.id} style={styles.templateRow}>
                    <Text style={styles.text}>{template.name} ({template.exerciseIds.length})</Text>
                    <TouchableOpacity style={styles.smallButton} onPress={() => useTemplate(template)}>
                      <Text style={styles.buttonText}>Usar</Text>
                    </TouchableOpacity>
                  </View>
                ))
              ))}
          </View>

          <View style={styles.card}>
            <TouchableOpacity
              style={styles.collapseHead}
              onPress={() => setFiltersOpen((value) => !value)}
              accessibilityRole="button"
              accessibilityLabel={`Buscar e filtrar exercícios. Toque para ${filtersOpen ? "fechar" : "abrir"}`}
            >
              <Text style={styles.section}>🔎 Buscar e filtrar</Text>
              <Text style={styles.chevron}>{filtersOpen ? "▲" : "▼"}</Text>
            </TouchableOpacity>
            {filtersOpen && (
              <>
                <TextInput
                  style={styles.input}
                  placeholder="Buscar exercício"
                  placeholderTextColor="#94A3B8"
                  value={search}
                  onChangeText={setSearch}
                />
                <Text style={styles.filterLabel}>Grupo muscular • {getHunterRankTitle(player.nivel)}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  {GROUPS.map((item) => (
                    <TouchableOpacity
                      key={item}
                      style={[styles.chip, group === item && styles.chipActive]}
                      onPress={() => setGroup(item)}
                    >
                      <Text style={styles.chipText}>{display(item)}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                <Text style={styles.filterLabel}>Equipamento</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  {EQUIPMENT.map((item) => (
                    <TouchableOpacity
                      key={item}
                      style={[styles.chip, equipment === item && styles.chipActive]}
                      onPress={() => setEquipment(item)}
                    >
                      <Text style={styles.chipText}>{display(item)}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                <Text style={styles.filterLabel}>Movimento</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  {PATTERNS.map((item) => (
                    <TouchableOpacity
                      key={item}
                      style={[styles.chip, pattern === item && styles.chipActive]}
                      onPress={() => setPattern(item)}
                    >
                      <Text style={styles.chipText}>{display(item)}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                <Text style={styles.filterLabel}>Rank</Text>
                <View style={styles.chipsWrap}>
                  {RANKS.map((item) => (
                    <TouchableOpacity
                      key={item}
                      style={[styles.chip, rank === item && styles.chipActive]}
                      onPress={() => setRank(item)}
                    >
                      <Text style={styles.chipText}>{item === "todos" ? "Todos" : `Rank ${item}+`}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}
          </View>

          <Text style={styles.section}>
            Exercícios ({available.length}) • escolhidos: {selectedIds.length}
          </Text>
          {available.length === 0 && (
            <Text style={styles.muted}>Nenhum exercício com esse filtro. Abra “Buscar e filtrar” e escolha “todos”.</Text>
          )}
          {available.map((exercise) => {
            const selected = selectedIds.includes(exercise.id);
            return (
              <TouchableOpacity
                key={exercise.id}
                style={[styles.exercise, selected && styles.exerciseSelected]}
                onPress={() =>
                  setSelectedIds((prev) =>
                    selected ? prev.filter((id) => id !== exercise.id) : [...prev, exercise.id].slice(0, 20)
                  )
                }
                accessibilityRole="button"
                accessibilityLabel={`${exercise.nome}. Toque para ${selected ? "tirar do treino" : "adicionar ao treino"}`}
              >
                <Text style={styles.exerciseName}>{selected ? "✅ " : "＋ "}{exercise.nome}</Text>
                <Text style={styles.muted}>
                  {display(exercise.grupoMuscular)} • {display(exercise.equipamento)} • Rank {exercise.rankMinimo}+
                </Text>
                {selected && <Text style={styles.descText}>{exercise.descricao}</Text>}
              </TouchableOpacity>
            );
          })}

          <View style={styles.card}>
            <TextInput
              style={styles.input}
              value={templateName}
              onChangeText={setTemplateName}
              placeholder="Nome do modelo (ex.: Treino de perna)"
              placeholderTextColor="#94A3B8"
            />
            <TouchableOpacity style={styles.button} onPress={saveTemplate}>
              <Text style={styles.buttonText}>📋 Salvar como modelo</Text>
            </TouchableOpacity>
            <Text style={styles.muted}>Salva os exercícios escolhidos para repetir depois com um toque.</Text>
          </View>
        </>
      )}

      {mode === "sessao" && (
        <View style={styles.card}>
          {!draft ? (
            <>
              <Text style={styles.muted}>Nenhuma sessão ativa.</Text>
              <TouchableOpacity style={styles.giantBtn} onPress={() => setMode("montagem")}>
                <Text style={styles.giantBtnText}>🏋️ Montar treino</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={styles.section}>
                {draft.name} • começou {new Date(draft.startedAt).toLocaleTimeString()}
              </Text>
              {draft.exercises.map((item, exerciseIndex) => (
                <View key={item.exercise.id} style={styles.exercise}>
                  <Text style={styles.exerciseName}>{item.exercise.nome}</Text>
                  <Text style={styles.muted}>
                    {display(item.exercise.grupoMuscular)} •{" "}
                    {item.exercise.grupoMuscular === "cardio" ? "tempo / distância" : "repetições / carga"}
                  </Text>
                  {item.sets.map((set, index) => (
                    <View key={set.id} style={styles.setRow}>
                      <Text style={styles.text}>Série {index + 1}</Text>
                      {item.exercise.grupoMuscular === "cardio" || item.exercise.grupoMuscular === "mobilidade" ? (
                        <>
                          <TextInput
                            style={styles.setInput}
                            keyboardType="numeric"
                            value={String(set.durationSeconds)}
                            placeholder="seg"
                            placeholderTextColor="#94A3B8"
                            accessibilityLabel="Duração em segundos"
                            onChangeText={(value) => updateSet(exerciseIndex, set.id, "durationSeconds", Number(value) || 0)}
                          />
                          <Text style={styles.muted}>seg</Text>
                          <TextInput
                            style={styles.setInput}
                            keyboardType="decimal-pad"
                            value={String(set.distanceKm)}
                            placeholder="km"
                            placeholderTextColor="#94A3B8"
                            accessibilityLabel="Distância em quilômetros"
                            onChangeText={(value) => updateSet(exerciseIndex, set.id, "distanceKm", Number(value.replace(",", ".")) || 0)}
                          />
                          <Text style={styles.muted}>km</Text>
                        </>
                      ) : (
                        <>
                          <TextInput
                            style={styles.setInput}
                            keyboardType="numeric"
                            value={String(set.repetitions)}
                            placeholder="reps"
                            placeholderTextColor="#94A3B8"
                            accessibilityLabel="Repetições"
                            onChangeText={(value) => updateSet(exerciseIndex, set.id, "repetitions", Number(value) || 0)}
                          />
                          <Text style={styles.muted}>reps</Text>
                          <TextInput
                            style={styles.setInput}
                            keyboardType="decimal-pad"
                            value={String(set.loadKg)}
                            placeholder="kg"
                            placeholderTextColor="#94A3B8"
                            accessibilityLabel="Carga em quilos"
                            onChangeText={(value) => updateSet(exerciseIndex, set.id, "loadKg", Number(value.replace(",", ".")) || 0)}
                          />
                          <Text style={styles.muted}>kg</Text>
                        </>
                      )}
                      <TouchableOpacity
                        style={[styles.smallButton, set.completed && styles.doneButton]}
                        onPress={() => updateSet(exerciseIndex, set.id, "completed", !set.completed)}
                      >
                        <Text style={styles.buttonText}>{set.completed ? "Feita ✓" : "Concluir"}</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                  <View style={styles.setActions}>
                    <TouchableOpacity
                      style={styles.smallButton}
                      onPress={() =>
                        setDraft((current) =>
                          current
                            ? {
                                ...current,
                                exercises: current.exercises.map((entry, index) =>
                                  index !== exerciseIndex
                                    ? entry
                                    : { ...entry, sets: [...entry.sets, createWorkoutSet(entry.sets.length, entry.exercise)] }
                                ),
                              }
                            : current
                        )
                      }
                    >
                      <Text style={styles.buttonText}>＋ Série</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.smallButton}
                      onPress={() =>
                        setDraft((current) =>
                          current
                            ? {
                                ...current,
                                exercises: current.exercises.map((entry, index) =>
                                  index !== exerciseIndex
                                    ? entry
                                    : { ...entry, sets: entry.sets.map((set) => ({ ...set, completed: true })) }
                                ),
                              }
                            : current
                        )
                      }
                    >
                      <Text style={styles.buttonText}>✓ Marcar tudo feito</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
              <TouchableOpacity
                style={[styles.giantBtn, saving && styles.disabled]}
                disabled={saving}
                onPress={() => void finishWorkout()}
              >
                <Text style={styles.giantBtnText}>{saving ? "Salvando…" : "🏁 FINALIZAR TREINO"}</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      )}

      {mode === "historico" && (
        <View style={styles.card}>
          <Text style={styles.section}>🕘 Histórico ({history.length})</Text>
          {history.length === 0 ? (
            <Text style={styles.muted}>Nenhum treino livre ainda. Monte o primeiro em “🏋️ Montar”.</Text>
          ) : (
            history.map((session: FreeWorkoutSession, index) => {
              const previous = history[index + 1];
              const completedSets = session.exercises.reduce(
                (total, exercise) => total + exercise.sets.filter((set) => set.completed).length,
                0
              );
              const previousLoad =
                previous?.exercises.flatMap((exercise) => exercise.sets).reduce((max, set) => Math.max(max, set.loadKg), 0) || 0;
              const currentLoad = session.exercises.flatMap((exercise) => exercise.sets).reduce((max, set) => Math.max(max, set.loadKg), 0);
              return (
                <View key={session.id} style={styles.exercise}>
                  <Text style={styles.exerciseName}>{session.name}</Text>
                  <Text style={styles.muted}>{new Date(session.completedAt).toLocaleString()}</Text>
                  <Text style={styles.text}>
                    {session.exercises.length} exercícios • {completedSets} séries • +{session.xpEarned} XP
                  </Text>
                  {currentLoad > previousLoad && previousLoad > 0 && (
                    <Text style={styles.improvement}>↑ Maior carga: {currentLoad} kg (antes: {previousLoad} kg)</Text>
                  )}
                  {previous && <Text style={styles.improvement}>✓ Consistência: treino anterior registrado</Text>}
                  {session.exercises.map((exercise) => (
                    <Text key={exercise.exerciseId} style={styles.muted}>
                      • {exercise.exerciseName}: {exercise.sets.filter((set) => set.completed).length}/{exercise.sets.length} séries
                    </Text>
                  ))}
                </View>
              );
            })
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12, paddingVertical: 8 },
  title: { color: "#FFF", fontSize: 28, fontWeight: "900" },
  xpBox: { gap: 8 },
  xpText: { color: "#BAE6FD", fontSize: 18, fontWeight: "900" },
  progressBar: { height: 14, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.15)", overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 999, backgroundColor: "#22D3EE" },
  segments: { flexDirection: "row", backgroundColor: "rgba(0,0,0,0.45)", borderRadius: 18, padding: 5, gap: 5 },
  segment: { flex: 1, minHeight: 60, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  segmentOn: { backgroundColor: "#FFFFFF" },
  segmentText: { color: "#BAE6FD", fontSize: 16, fontWeight: "900", textAlign: "center" },
  segmentTextOn: { color: "#111827" },
  section: { color: "#7DD3FC", fontSize: 19, fontWeight: "900" },
  text: { color: "#F8FAFC", fontSize: 16, fontWeight: "800" },
  muted: { color: "#CBD5E1", fontSize: 14, fontWeight: "700", lineHeight: 19 },
  descText: { color: "#E2E8F0", fontSize: 15, lineHeight: 20 },
  message: { color: "#67E8F9", fontWeight: "800", fontSize: 15, lineHeight: 20, backgroundColor: "#0F172A", padding: 12, borderRadius: 14 },
  card: { backgroundColor: "#0F172A", borderColor: "#1F2937", borderWidth: 2, borderRadius: 18, padding: 14, gap: 10 },
  collapseHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 56 },
  chevron: { color: "#7DD3FC", fontSize: 16, fontWeight: "900" },
  filterLabel: { color: "#E2E8F0", fontSize: 15, fontWeight: "900", marginTop: 4 },
  chipsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { minHeight: 56, justifyContent: "center", backgroundColor: "#111827", borderColor: "#475569", borderWidth: 2, paddingHorizontal: 16, borderRadius: 999, marginRight: 6, marginVertical: 3 },
  chipActive: { backgroundColor: "#164E63", borderColor: "#22D3EE" },
  chipText: { color: "#F1F5F9", fontSize: 15, fontWeight: "800" },
  input: { minHeight: 60, backgroundColor: "#111827", borderColor: "#475569", borderWidth: 2, borderRadius: 14, color: "#FFF", fontSize: 17, paddingHorizontal: 14 },
  exercise: { backgroundColor: "#111827", borderColor: "#334155", borderWidth: 2, borderRadius: 16, padding: 14, gap: 6, minHeight: 68, justifyContent: "center" },
  exerciseSelected: { borderColor: "#22D3EE", backgroundColor: "rgba(22,78,99,0.45)" },
  exerciseName: { color: "#FFFFFF", fontSize: 18, fontWeight: "900", lineHeight: 22 },
  giantBtn: { minHeight: 80, backgroundColor: "#0891B2", borderRadius: 20, alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  giantBtnText: { color: "#FFF", fontSize: 22, fontWeight: "900", textAlign: "center" },
  button: { minHeight: 60, backgroundColor: "#164E63", borderColor: "#22D3EE", borderWidth: 2, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
  smallButton: { minHeight: 56, backgroundColor: "#1E3A5F", borderRadius: 12, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#FFF", fontSize: 16, fontWeight: "900", textAlign: "center" },
  templateRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10, minHeight: 60 },
  setRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  setInput: { minWidth: 68, flexGrow: 1, minHeight: 56, backgroundColor: "#0B1220", borderColor: "#475569", borderWidth: 2, borderRadius: 12, color: "#FFF", fontSize: 17, fontWeight: "800", paddingHorizontal: 10, textAlign: "center" },
  setActions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  doneButton: { backgroundColor: "#166534" },
  disabled: { opacity: 0.55 },
  improvement: { color: "#34D399", fontSize: 15, fontWeight: "800" },
});
