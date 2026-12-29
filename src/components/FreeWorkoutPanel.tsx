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

  return <View style={styles.container}>
    <Text style={styles.title}>Treino livre</Text>
    <Text style={styles.muted}>Treino livre concede até {FREE_WORKOUT_DAILY_XP_CAP} XP por dia. Não há drops de itens.</Text>
    <View style={styles.tabs}>{([ ["montagem", "Montar treino"], ["sessao", "Sessão ativa"], ["historico", "Histórico"] ] as Array<[ViewMode, string]>).map(([key, label]) => <TouchableOpacity key={key} style={[styles.chip, mode === key && styles.chipActive]} onPress={() => setMode(key)}><Text style={styles.chipText}>{label}</Text></TouchableOpacity>)}</View>
    {message && <Text style={styles.message}>{message}</Text>}
    <View style={styles.card}><Text style={styles.section}>LIMITE DIÁRIO</Text><Text style={styles.text}>XP de Treino Livre hoje: {progress?.xpEarned || 0}/{FREE_WORKOUT_DAILY_XP_CAP} • Restante: {xpLeft}</Text><Text style={styles.muted}>Máximo de 20 XP por sessão válida; o restante do limite não pode ser excedido.</Text></View>

    {mode === "montagem" && <>
      <View style={styles.card}><Text style={styles.section}>MODELOS SALVOS</Text>{(extended.freeWorkoutTemplates || []).length === 0 ? <Text style={styles.muted}>Nenhum modelo salvo ainda. Monte um treino acima e salve como modelo para repetir depois com um toque.</Text> : (extended.freeWorkoutTemplates || []).map((template) => <View key={template.id} style={styles.templateRow}><Text style={styles.text}>{template.name} ({template.exerciseIds.length})</Text><TouchableOpacity style={styles.smallButton} onPress={() => useTemplate(template)}><Text style={styles.buttonText}>Usar modelo</Text></TouchableOpacity></View>)}</View>
      <View style={styles.card}><Text style={styles.section}>FILTROS DO CATÁLOGO • {getHunterRankTitle(player.nivel)}</Text><TextInput style={styles.input} placeholder="Buscar exercício" placeholderTextColor="#64748B" value={search} onChangeText={setSearch} />
        <Text style={styles.muted}>Grupo muscular</Text><ScrollView horizontal showsHorizontalScrollIndicator={false}>{GROUPS.map((item) => <TouchableOpacity key={item} style={[styles.chip, group === item && styles.chipActive]} onPress={() => setGroup(item)}><Text style={styles.chipText}>{display(item)}</Text></TouchableOpacity>)}</ScrollView>
        <Text style={styles.muted}>Equipamento</Text><ScrollView horizontal showsHorizontalScrollIndicator={false}>{EQUIPMENT.map((item) => <TouchableOpacity key={item} style={[styles.chip, equipment === item && styles.chipActive]} onPress={() => setEquipment(item)}><Text style={styles.chipText}>{display(item)}</Text></TouchableOpacity>)}</ScrollView>
        <Text style={styles.muted}>Padrão de movimento</Text><ScrollView horizontal showsHorizontalScrollIndicator={false}>{PATTERNS.map((item) => <TouchableOpacity key={item} style={[styles.chip, pattern === item && styles.chipActive]} onPress={() => setPattern(item)}><Text style={styles.chipText}>{display(item)}</Text></TouchableOpacity>)}</ScrollView>
        <Text style={styles.muted}>Rank</Text><View style={styles.tabs}>{RANKS.map((item) => <TouchableOpacity key={item} style={[styles.chip, rank === item && styles.chipActive]} onPress={() => setRank(item)}><Text style={styles.chipText}>{item === "todos" ? "Todos" : `Rank ${item}+`}</Text></TouchableOpacity>)}</View>
      </View>
      <View style={styles.card}><Text style={styles.section}>EXERCÍCIOS DISPONÍVEIS ({available.length}) • SELECIONADOS ({selectedIds.length})</Text>{available.map((exercise) => {
        const selected = selectedIds.includes(exercise.id);
        return <TouchableOpacity key={exercise.id} style={[styles.exercise, selected && styles.exerciseSelected]} onPress={() => setSelectedIds((prev) => selected ? prev.filter((id) => id !== exercise.id) : [...prev, exercise.id].slice(0, 20))}>
          <Text style={styles.text}>{selected ? "✓ " : "+ "}{exercise.nome}</Text><Text style={styles.muted}>{display(exercise.grupoMuscular)} • {display(exercise.equipamento)} • {display(exercise.padraoMovimento)} • Rank {exercise.rankMinimo}+</Text><Text style={styles.muted}>{exercise.descricao}</Text>
        </TouchableOpacity>;
      })}</View>
      <View style={styles.card}><TextInput style={styles.input} value={workoutName} onChangeText={setWorkoutName} placeholder="Nome do treino" placeholderTextColor="#64748B" /><TextInput style={styles.input} value={templateName} onChangeText={setTemplateName} placeholder="Nome do modelo (opcional)" placeholderTextColor="#64748B" /><View style={styles.tabs}><TouchableOpacity style={styles.button} onPress={saveTemplate}><Text style={styles.buttonText}>Salvar como modelo</Text></TouchableOpacity><TouchableOpacity style={styles.button} onPress={startWorkout}><Text style={styles.buttonText}>Iniciar treino ({selectedIds.length})</Text></TouchableOpacity></View></View>
    </>}

    {mode === "sessao" && <View style={styles.card}>
      {!draft ? <Text style={styles.muted}>Nenhuma sessão ativa. Monte um treino e inicie quando estiver pronto.</Text> : <>
        <Text style={styles.section}>{draft.name} • iniciado {new Date(draft.startedAt).toLocaleTimeString()}</Text>
        {draft.exercises.map((item, exerciseIndex) => <View key={item.exercise.id} style={styles.exercise}><Text style={styles.text}>{item.exercise.nome}</Text><Text style={styles.muted}>{display(item.exercise.grupoMuscular)} • {item.exercise.grupoMuscular === "cardio" ? "tempo / distância" : "repetições / carga (kg)"}</Text>
          {item.sets.map((set, index) => <View key={set.id} style={styles.setRow}><Text style={styles.text}>Série {index + 1}</Text>
            {item.exercise.grupoMuscular === "cardio" || item.exercise.grupoMuscular === "mobilidade" ? <><TextInput style={styles.setInput} keyboardType="numeric" value={String(set.durationSeconds)} placeholder="seg" placeholderTextColor="#64748B" onChangeText={(value) => updateSet(exerciseIndex, set.id, "durationSeconds", Number(value) || 0)} /><TextInput style={styles.setInput} keyboardType="decimal-pad" value={String(set.distanceKm)} placeholder="km" placeholderTextColor="#64748B" onChangeText={(value) => updateSet(exerciseIndex, set.id, "distanceKm", Number(value.replace(",", ".")) || 0)} /></> : <><TextInput style={styles.setInput} keyboardType="numeric" value={String(set.repetitions)} placeholder="reps" placeholderTextColor="#64748B" onChangeText={(value) => updateSet(exerciseIndex, set.id, "repetitions", Number(value) || 0)} /><TextInput style={styles.setInput} keyboardType="decimal-pad" value={String(set.loadKg)} placeholder="kg" placeholderTextColor="#64748B" onChangeText={(value) => updateSet(exerciseIndex, set.id, "loadKg", Number(value.replace(",", ".")) || 0)} /></>}
            <TouchableOpacity style={[styles.smallButton, set.completed && styles.doneButton]} onPress={() => updateSet(exerciseIndex, set.id, "completed", !set.completed)}><Text style={styles.buttonText}>{set.completed ? "Concluída ✓" : "Concluir"}</Text></TouchableOpacity>
          </View>)}
          <TouchableOpacity style={styles.smallButton} onPress={() => setDraft((current) => current ? ({ ...current, exercises: current.exercises.map((entry, index) => index !== exerciseIndex ? entry : ({ ...entry, sets: [...entry.sets, createWorkoutSet(entry.sets.length, entry.exercise)] })) }) : current)}><Text style={styles.buttonText}>+ Adicionar série</Text></TouchableOpacity>
          <TouchableOpacity style={styles.smallButton} onPress={() => setDraft((current) => current ? ({ ...current, exercises: current.exercises.map((entry, index) => index !== exerciseIndex ? entry : ({ ...entry, sets: entry.sets.map((set) => ({ ...set, completed: true })) })) }) : current)}><Text style={styles.buttonText}>Marcar exercício concluído</Text></TouchableOpacity>
        </View>)}
        <TouchableOpacity style={[styles.button, saving && styles.disabled]} disabled={saving} onPress={() => void finishWorkout()}><Text style={styles.buttonText}>{saving ? "Salvando sessão..." : "Finalizar e salvar treino"}</Text></TouchableOpacity>
      </>}
    </View>}

    {mode === "historico" && <View style={styles.card}><Text style={styles.section}>HISTÓRICO RECENTE ({history.length}/{20})</Text>{history.length === 0 ? <Text style={styles.muted}>Nenhum treino livre ainda. Monte seu primeiro treino na aba de exercícios e conclua para ele aparecer aqui! 🏋️</Text> : history.map((session: FreeWorkoutSession, index) => {
      const previous = history[index + 1];
      const completedSets = session.exercises.reduce((total, exercise) => total + exercise.sets.filter((set) => set.completed).length, 0);
      const previousLoad = previous?.exercises.flatMap((exercise) => exercise.sets).reduce((max, set) => Math.max(max, set.loadKg), 0) || 0;
      const currentLoad = session.exercises.flatMap((exercise) => exercise.sets).reduce((max, set) => Math.max(max, set.loadKg), 0);
      return <View key={session.id} style={styles.exercise}><Text style={styles.text}>{session.name} • {new Date(session.completedAt).toLocaleString()}</Text><Text style={styles.muted}>{session.exercises.length} exercícios • {completedSets} séries concluídas • +{session.xpEarned} XP</Text>{currentLoad > previousLoad && previousLoad > 0 && <Text style={styles.improvement}>↑ Maior carga do treino: {currentLoad} kg (antes: {previousLoad} kg)</Text>}{previous && <Text style={styles.improvement}>✓ Evolução de consistência: sessão anterior registrada</Text>}{session.exercises.map((exercise) => <Text key={exercise.exerciseId} style={styles.muted}>• {exercise.exerciseName}: {exercise.sets.filter((set) => set.completed).length}/{exercise.sets.length} séries</Text>)}</View>;
    })}</View>}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 12, paddingVertical: 8 }, title: { color: "#FFF", fontSize: 18, fontWeight: "900" }, section: { color: "#38BDF8", fontSize: 13, fontWeight: "900" }, text: { color: "#F8FAFC", fontSize: 13, fontWeight: "700" }, muted: { color: "#94A3B8", fontSize: 12, lineHeight: 17 }, message: { color: "#67E8F9", fontWeight: "700", fontSize: 12, backgroundColor: "#0F172A", padding: 10, borderRadius: 8 }, card: { backgroundColor: "#0F172A", borderColor: "#1F2937", borderWidth: 1, borderRadius: 10, padding: 12, gap: 9 }, tabs: { flexDirection: "row", flexWrap: "wrap", gap: 6 }, chip: { backgroundColor: "#111827", borderColor: "#334155", borderWidth: 1, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 18, marginRight: 4, marginVertical: 2, justifyContent: "center", minHeight: 48 }, chipActive: { backgroundColor: "#164E63", borderColor: "#22D3EE" }, chipText: { color: "#E2E8F0", fontSize: 11, fontWeight: "700" }, input: { backgroundColor: "#111827", borderColor: "#334155", borderWidth: 1, borderRadius: 7, color: "#FFF", paddingHorizontal: 10, paddingVertical: 9 }, exercise: { backgroundColor: "#111827", borderColor: "#334155", borderWidth: 1, borderRadius: 8, padding: 10, gap: 5 }, exerciseSelected: { borderColor: "#22D3EE" }, button: { flexGrow: 1, backgroundColor: "#0891B2", borderRadius: 7, padding: 11, alignItems: "center", justifyContent: "center", minHeight: 48 }, smallButton: { backgroundColor: "#1E3A5F", borderRadius: 6, paddingHorizontal: 9, paddingVertical: 7, alignSelf: "flex-start", justifyContent: "center", minHeight: 48 }, buttonText: { color: "#FFF", fontSize: 12, fontWeight: "800" }, templateRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 6 }, setRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }, setInput: { minWidth: 55, flex: 1, backgroundColor: "#0B1220", borderColor: "#334155", borderWidth: 1, borderRadius: 6, color: "#FFF", paddingHorizontal: 7, paddingVertical: 7 }, doneButton: { backgroundColor: "#166534" }, disabled: { opacity: 0.5 }, improvement: { color: "#34D399", fontSize: 12, fontWeight: "700" },
});
