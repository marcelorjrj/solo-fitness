import React, { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import {
  RUN_MAX_SPEED_KMH,
  RUN_MIN_DISTANCE_KM,
  RUN_MIN_DURATION_SECONDS,
  RunCompletionResult,
  RunDraft,
  RunSession,
} from "../services/running";

interface GeoPosition {
  coords: { latitude: number; longitude: number; accuracy: number | null };
  timestamp: number;
}
interface GeoError { code: number; message: string }
interface GeolocationApi {
  watchPosition: (
    success: (position: GeoPosition) => void,
    error: (error: GeoError) => void,
    options?: { enableHighAccuracy?: boolean; maximumAge?: number; timeout?: number },
  ) => number;
  clearWatch: (watchId: number) => void;
}
interface RunningPanelProps {
  history: RunSession[];
  totalRunKm: number;
  saving: boolean;
  onComplete: (draft: RunDraft) => Promise<RunCompletionResult>;
}
type SessionStatus = "idle" | "running" | "paused" | "saving" | "summary";
type TrackingSource = "gps" | "manual";

function formatClock(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}
function formatPace(distanceKm: number, elapsedSeconds: number): string {
  if (distanceKm <= 0) return "--:--";
  const totalMinutes = elapsedSeconds / 60 / distanceKm;
  if (!Number.isFinite(totalMinutes) || totalMinutes > 999) return "--:--";
  const minutes = Math.floor(totalMinutes);
  const seconds = Math.round((totalMinutes - minutes) * 60);
  return `${String(minutes + Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}
function distanceMeters(a: GeoPosition, b: GeoPosition): number {
  const rad = (value: number) => value * Math.PI / 180;
  const dLat = rad(b.coords.latitude - a.coords.latitude);
  const dLon = rad(b.coords.longitude - a.coords.longitude);
  const lat1 = rad(a.coords.latitude);
  const lat2 = rad(b.coords.latitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}
function getGeolocation(): GeolocationApi | null {
  if (typeof navigator === "undefined") return null;
  const candidate = (navigator as Navigator & { geolocation?: GeolocationApi }).geolocation;
  return candidate && typeof candidate.watchPosition === "function" ? candidate : null;
}

export function RunningPanel({ history, totalRunKm, saving, onComplete }: RunningPanelProps) {
  const [status, setStatus] = useState<SessionStatus>("idle");
  const [distanceKm, setDistanceKm] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [source, setSource] = useState<TrackingSource>("manual");
  const [gpsAvailable, setGpsAvailable] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [summary, setSummary] = useState<RunSession | null>(null);
  const [distanceInput, setDistanceInput] = useState("0.10");
  const [savingRun, setSavingRun] = useState(false);
  const [invalidReason, setInvalidReason] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const elapsedRef = useRef(0);
  const segmentStartedAtRef = useRef<number | null>(null);
  const startedAtRef = useRef<number | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const distanceRef = useRef(0);
  const sourceRef = useRef<TrackingSource>("manual");
  const lastPositionRef = useRef<GeoPosition | null>(null);
  const geoRef = useRef<GeolocationApi | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const finishingRef = useRef(false);
  const mountedRef = useRef(true);

  const stopTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);
  const stopGps = useCallback(() => {
    if (watchIdRef.current !== null) {
      try { geoRef.current?.clearWatch(watchIdRef.current); } catch (error) { console.warn("[RunningPanel] Falha ao encerrar GPS:", error); }
      watchIdRef.current = null;
    }
    lastPositionRef.current = null;
  }, []);
  const startTimer = useCallback(() => {
    stopTimer();
    segmentStartedAtRef.current = Date.now();
    timerRef.current = setInterval(() => {
      const start = segmentStartedAtRef.current;
      if (start === null || !mountedRef.current) return;
      const elapsed = elapsedRef.current + Math.floor((Date.now() - start) / 1000);
      setElapsedSeconds(elapsed);
    }, 500);
  }, [stopTimer]);

  const startGps = useCallback(() => {
    const geo = getGeolocation();
    if (!geo) {
      setSource("manual");
      sourceRef.current = "manual";
      setGpsAvailable(false);
      setNotice("GPS indisponível neste ambiente. A distância será manual/simulada; use +0,10 km para testar.");
      return;
    }
    geoRef.current = geo;
    try {
      const id = geo.watchPosition((position) => {
        if (!mountedRef.current || statusRef.current !== "running") return;
        const accuracy = position.coords.accuracy;
        if (!Number.isFinite(position.coords.latitude) || !Number.isFinite(position.coords.longitude) ||
            !Number.isFinite(accuracy) || (accuracy as number) > 30) {
          setNotice("Ponto GPS ignorado: precisão acima de 30 m ou coordenadas inválidas.");
          return;
        }
        setGpsAvailable(true);
        setSource("gps");
        sourceRef.current = "gps";
        setNotice("GPS ativo. Saltos com baixa precisão ou velocidade impossível são ignorados.");
        const previous = lastPositionRef.current;
        lastPositionRef.current = position;
        if (!previous) return;
        const meters = distanceMeters(previous, position);
        const deltaSeconds = Math.max(0.1, (position.timestamp - previous.timestamp) / 1000);
        if (!Number.isFinite(meters) || meters < 5) return;
        const speedKmh = meters / deltaSeconds * 3.6;
        if (speedKmh > RUN_MAX_SPEED_KMH) {
          setNotice(`Trecho GPS descartado: velocidade estimada acima de ${RUN_MAX_SPEED_KMH} km/h.`);
          lastPositionRef.current = null;
          return;
        }
        distanceRef.current += meters / 1000;
        setDistanceKm(distanceRef.current);
      }, (error) => {
        if (!mountedRef.current) return;
        setGpsAvailable(false);
        setSource("manual");
        sourceRef.current = "manual";
        setNotice(`Localização indisponível (${error.message || "permissão negada"}). Use a distância manual/simulada; nenhum ponto GPS será inventado.`);
        stopGps();
      }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 });
      watchIdRef.current = id;
      setNotice("Solicitando localização. Se o GPS não estiver disponível, a corrida continua em modo manual/simulado.");
    } catch (error) {
      setGpsAvailable(false);
      setSource("manual");
      sourceRef.current = "manual";
      setNotice(`Não foi possível iniciar o GPS. Distância manual/simulada ativada. ${error instanceof Error ? error.message : ""}`);
    }
  }, [stopGps]);
  const statusRef = useRef(status);
  useEffect(() => { statusRef.current = status; }, [status]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopTimer();
      stopGps();
    };
  }, [stopGps, stopTimer]);

  const clearSession = useCallback(() => {
    stopTimer();
    stopGps();
    elapsedRef.current = 0;
    distanceRef.current = 0;
    segmentStartedAtRef.current = null;
    startedAtRef.current = null;
    sessionIdRef.current = null;
    finishingRef.current = false;
    setElapsedSeconds(0);
    setDistanceKm(0);
    setGpsAvailable(false);
    setSummary(null);
    setInvalidReason(null);
    setNotice(null);
    setSavingRun(false);
    setStatus("idle");
  }, [stopGps, stopTimer]);

  const begin = useCallback(() => {
    clearSession();
    const now = Date.now();
    startedAtRef.current = now;
    sessionIdRef.current = `run-${now}-${Math.random().toString(36).slice(2, 9)}`;
    setStatus("running");
    startTimer();
    startGps();
  }, [clearSession, startGps, startTimer]);

  const pause = useCallback(() => {
    if (statusRef.current !== "running") return;
    const start = segmentStartedAtRef.current;
    if (start !== null) elapsedRef.current += Math.floor((Date.now() - start) / 1000);
    setElapsedSeconds(elapsedRef.current);
    segmentStartedAtRef.current = null;
    stopTimer();
    stopGps();
    setStatus("paused");
    setNotice("Corrida pausada. O cronômetro e o GPS estão parados.");
  }, [stopGps, stopTimer]);

  const resume = useCallback(() => {
    if (statusRef.current !== "paused") return;
    setStatus("running");
    startTimer();
    startGps();
  }, [startGps, startTimer]);

  const addManualDistance = useCallback(() => {
    const value = Number(distanceInput.replace(",", "."));
    if (!Number.isFinite(value) || value <= 0 || value > 5) {
      setNotice("Informe uma distância positiva de até 5 km por ajuste.");
      return;
    }
    if (statusRef.current !== "running" && statusRef.current !== "paused") return;
    distanceRef.current += value;
    setDistanceKm(distanceRef.current);
    setSource("manual");
    sourceRef.current = "manual";
    setNotice("Distância manual/simulada adicionada. Este trecho é identificado como manual no histórico.");
  }, [distanceInput]);

  const finish = useCallback(async () => {
    if (finishingRef.current || (statusRef.current !== "running" && statusRef.current !== "paused")) return;
    finishingRef.current = true;
    let elapsed = elapsedRef.current;
    if (statusRef.current === "running" && segmentStartedAtRef.current !== null) {
      elapsed += Math.floor((Date.now() - segmentStartedAtRef.current) / 1000);
      elapsedRef.current = elapsed;
    }
    stopTimer();
    stopGps();
    setElapsedSeconds(elapsed);
    const distance = distanceRef.current;
    const speed = elapsed > 0 ? distance / (elapsed / 3600) : 0;
    let reason: string | null = null;
    if (distance < RUN_MIN_DISTANCE_KM) reason = `Distância mínima não atingida (${RUN_MIN_DISTANCE_KM.toFixed(1)} km). Registro descartado.`;
    else if (elapsed < RUN_MIN_DURATION_SECONDS) reason = "Tempo mínimo não atingido (5 minutos). Registro descartado.";
    else if (!Number.isFinite(speed) || speed > RUN_MAX_SPEED_KMH) reason = `Velocidade média irreal (acima de ${RUN_MAX_SPEED_KMH} km/h). Registro descartado.`;
    if (reason) {
      setInvalidReason(reason);
      setStatus("summary");
      setNotice("Nenhum histórico ou XP foi salvo para esta tentativa.");
      finishingRef.current = false;
      return;
    }
    const startedAt = startedAtRef.current;
    const id = sessionIdRef.current;
    if (startedAt === null || !id) {
      setInvalidReason("A sessão perdeu sua identificação. Nenhum registro foi salvo.");
      setStatus("summary");
      finishingRef.current = false;
      return;
    }
    const draft: RunDraft = {
      id,
      startedAt,
      completedAt: Date.now(),
      distanceKm: Math.round(distance * 1000) / 1000,
      durationSeconds: elapsed,
      source: sourceRef.current,
    };
    setStatus("saving");
    setSavingRun(true);
    try {
      const result = await onComplete(draft);
      if (!mountedRef.current) return;
      setSummary(result.session);
      setStatus("summary");
      setNotice(result.duplicate ? "Esta corrida já havia sido registrada; nenhuma recompensa foi duplicada." : "Corrida salva no histórico do jogador.");
    } catch (error) {
      if (!mountedRef.current) return;
      setStatus("summary");
      setInvalidReason(error instanceof Error ? error.message : "Falha ao salvar a corrida.");
      setNotice("O estado local continua disponível; verifique a conexão e o status de salvamento.");
    } finally {
      if (mountedRef.current) setSavingRun(false);
      finishingRef.current = false;
    }
  }, [onComplete, stopGps, stopTimer]);

  const pace = formatPace(distanceKm, elapsedSeconds);
  const speed = elapsedSeconds > 0 ? distanceKm / (elapsedSeconds / 3600) : 0;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>🏃 Corrida</Text>
        <Text style={styles.totalBadge}>{totalRunKm.toFixed(2)} km no total</Text>
      </View>

      {status !== "summary" && (
        <View style={styles.liveCard}>
          <View style={styles.liveTop}>
            <Text style={styles.liveLabel}>
              {status === "running" ? "● CORRENDO" : status === "paused" ? "Ⅱ PAUSADA" : status === "saving" ? "SALVANDO…" : "PRONTO?"}
            </Text>
            <Text style={styles.sourceLabel}>{source === "gps" && gpsAvailable ? "📍 GPS" : "MANUAL"}</Text>
          </View>
          <Text style={styles.distance}>{distanceKm.toFixed(2)} <Text style={styles.unit}>km</Text></Text>
          <View style={styles.metrics}>
            <Metric label="TEMPO" value={formatClock(elapsedSeconds)} />
            <Metric label="RITMO" value={`${pace} /km`} />
            <Metric label="VELOCIDADE" value={`${speed.toFixed(1)} km/h`} />
          </View>
          {status === "running" || status === "paused" ? (
            <>
              <ActionButton
                label={savingRun ? "Salvando…" : "🏁 FINALIZAR"}
                onPress={finish}
                kind="primary"
                giant
                disabled={savingRun || saving}
              />
              <View style={styles.controls}>
                {status === "running"
                  ? <ActionButton label="⏸ Pausar" onPress={pause} kind="secondary" />
                  : <ActionButton label="▶ Retomar" onPress={resume} kind="secondary" />}
                <ActionButton label="Descartar" onPress={clearSession} kind="danger" />
              </View>
              <Text style={styles.muted}>Descartar apaga esta corrida sem salvar XP.</Text>
            </>
          ) : status === "saving" ? (
            <Text style={styles.muted}>{saving ? "Sincronizando…" : "Finalizando…"}</Text>
          ) : (
            <>
              <ActionButton label="▶ COMEÇAR CORRIDA" onPress={begin} kind="primary" giant />
              <Text style={styles.muted}>A localização é usada só durante a corrida, para medir a distância.</Text>
            </>
          )}
          {(status === "running" || status === "paused") && !(source === "gps" && gpsAvailable) && (
            <View style={styles.manualBox}>
              <Text style={styles.manualLabel}>Sem GPS: informe a distância (km)</Text>
              <View style={styles.manualRow}>
                <TextInput
                  value={distanceInput}
                  onChangeText={setDistanceInput}
                  keyboardType="decimal-pad"
                  style={styles.distanceInput}
                  accessibilityLabel="Distância manual em quilômetros"
                />
                <TouchableOpacity style={styles.addButton} onPress={addManualDistance}>
                  <Text style={styles.addButtonText}>＋ Adicionar</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      )}

      {notice && <Text style={styles.notice}>{notice}</Text>}
      {invalidReason && (
        <View style={styles.invalidBox}>
          <Text style={styles.invalidTitle}>Corrida não validada</Text>
          <Text style={styles.invalidText}>{invalidReason}</Text>
        </View>
      )}
      {status === "summary" && summary && (
        <View style={styles.summaryCard}>
          <Text style={styles.summaryTitle}>🏁 RESUMO</Text>
          <Text style={styles.summaryDistance}>{summary.distanceKm.toFixed(2)} km</Text>
          <View style={styles.metrics}>
            <Metric label="TEMPO" value={formatClock(summary.durationSeconds)} />
            <Metric label="RITMO" value={`${formatPace(summary.distanceKm, summary.durationSeconds)} /km`} />
            <Metric label="VELOCIDADE" value={`${summary.averageSpeedKmh.toFixed(1)} km/h`} />
          </View>
          <Text style={styles.summaryLine}>XP ganho: <Text style={styles.xp}>+{summary.xpEarned} XP</Text></Text>
          <Text style={styles.summaryLine}>Distância: {summary.source === "gps" ? "📍 GPS" : "manual"}</Text>
          <Text style={styles.summaryLine}>Missões: {summary.missionStatus}</Text>
          <ActionButton label="▶ NOVA CORRIDA" onPress={clearSession} kind="primary" giant />
        </View>
      )}
      {status === "summary" && !summary && (
        <ActionButton label="Fechar resumo" onPress={clearSession} kind="secondary" giant />
      )}

      <View style={styles.historyCard}>
        <TouchableOpacity
          style={styles.historyHead}
          onPress={() => setHistoryOpen((value) => !value)}
          accessibilityRole="button"
          accessibilityLabel={`Histórico, ${history.length} corridas. Toque para ${historyOpen ? "fechar" : "abrir"}`}
        >
          <Text style={styles.historyTitle}>🕘 Histórico ({history.length})</Text>
          <Text style={styles.chevron}>{historyOpen ? "▲" : "▼"}</Text>
        </TouchableOpacity>
        {historyOpen &&
          (history.length === 0 ? (
            <Text style={styles.muted}>Nenhuma corrida ainda. Toque em COMEÇAR CORRIDA acima! 🏃</Text>
          ) : (
            history.slice(0, 5).map((run) => (
              <View key={run.id} style={styles.historyRow}>
                <View>
                  <Text style={styles.historyDistance}>{run.distanceKm.toFixed(2)} km</Text>
                  <Text style={styles.historyMeta}>
                    {new Date(run.completedAt).toLocaleDateString()} • {formatClock(run.durationSeconds)} • {run.source === "gps" ? "GPS" : "manual"}
                  </Text>
                </View>
                <Text style={styles.historyPace}>{formatPace(run.distanceKm, run.durationSeconds)} /km</Text>
              </View>
            ))
          ))}
      </View>
    </View>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
    </View>
  );
}
function ActionButton({
  label,
  onPress,
  kind,
  giant = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  kind: "primary" | "secondary" | "danger";
  giant?: boolean;
  disabled?: boolean;
}) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      style={[styles.button, styles[`button_${kind}`], giant && styles.buttonGiant, disabled && styles.buttonDisabled]}
      onPress={onPress}
      disabled={disabled}
    >
      <Text style={[styles.buttonText, giant && styles.giantButtonText, kind === "primary" && styles.primaryButtonText]}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12, paddingVertical: 8 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  title: { color: "#F8FAFC", fontSize: 28, fontWeight: "900" },
  totalBadge: { color: "#A5F3FC", backgroundColor: "#0E2937", paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, fontSize: 15, fontWeight: "900", overflow: "hidden" },
  liveCard: { backgroundColor: "#0B1725", borderColor: "#164E63", borderWidth: 2, borderRadius: 20, padding: 16, gap: 14 },
  liveTop: { flexDirection: "row", justifyContent: "space-between", gap: 8, alignItems: "center" },
  liveLabel: { color: "#67E8F9", fontSize: 16, fontWeight: "900", letterSpacing: 0.6 },
  sourceLabel: { color: "#A7F3D0", fontSize: 14, fontWeight: "900" },
  distance: { color: "#FFFFFF", fontSize: 60, fontWeight: "900", textAlign: "center", fontVariant: ["tabular-nums"] },
  unit: { color: "#67E8F9", fontSize: 24 },
  metrics: { flexDirection: "row", justifyContent: "space-between", gap: 4, paddingVertical: 10, borderTopColor: "#1E293B", borderTopWidth: 1 },
  metric: { flex: 1, alignItems: "center", gap: 5 },
  metricLabel: { color: "#94A3B8", fontSize: 12, fontWeight: "900", textAlign: "center" },
  metricValue: { color: "#F8FAFC", fontSize: 18, fontWeight: "900", textAlign: "center" },
  controls: { flexDirection: "row", gap: 10 },
  button: { flex: 1, minHeight: 60, borderRadius: 16, paddingHorizontal: 14, alignItems: "center", justifyContent: "center" },
  buttonGiant: { flexGrow: 0, minHeight: 80, borderRadius: 20 },
  button_primary: { backgroundColor: "#22D3EE" },
  button_secondary: { borderWidth: 2, borderColor: "#38BDF8", backgroundColor: "#10263A" },
  button_danger: { borderWidth: 2, borderColor: "#7F1D1D", backgroundColor: "#2A151D" },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: "#E2E8F0", fontWeight: "900", fontSize: 17, textAlign: "center" },
  giantButtonText: { fontSize: 23 },
  primaryButtonText: { color: "#04202B" },
  manualBox: { borderTopWidth: 1, borderTopColor: "#1E293B", paddingTop: 12, gap: 8 },
  manualLabel: { color: "#FBBF24", fontSize: 15, fontWeight: "800" },
  manualRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  distanceInput: { minWidth: 96, minHeight: 60, color: "white", backgroundColor: "#111827", borderColor: "#475569", borderWidth: 2, borderRadius: 14, paddingHorizontal: 12, fontSize: 18, fontWeight: "800", textAlign: "center" },
  addButton: { flex: 1, minHeight: 60, backgroundColor: "#334155", borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  addButtonText: { color: "white", fontWeight: "900", fontSize: 17 },
  notice: { color: "#BAE6FD", backgroundColor: "#0C2535", padding: 12, borderRadius: 14, fontSize: 15, fontWeight: "700", lineHeight: 20 },
  invalidBox: { padding: 14, backgroundColor: "#35151B", borderColor: "#F87171", borderWidth: 2, borderRadius: 16, gap: 4 },
  invalidTitle: { color: "#FCA5A5", fontSize: 18, fontWeight: "900" },
  invalidText: { color: "#FECACA", fontSize: 15, lineHeight: 20 },
  summaryCard: { backgroundColor: "#10251F", borderColor: "#34D399", borderWidth: 2, borderRadius: 20, padding: 16, gap: 12 },
  summaryTitle: { color: "#A7F3D0", fontSize: 18, fontWeight: "900", letterSpacing: 1 },
  summaryDistance: { color: "white", fontSize: 44, fontWeight: "900" },
  summaryLine: { color: "#E2E8F0", fontSize: 16, fontWeight: "700" },
  xp: { color: "#FBBF24", fontWeight: "900" },
  historyCard: { backgroundColor: "#0B1220", borderColor: "#263447", borderWidth: 2, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 6, gap: 10 },
  historyHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 60 },
  historyTitle: { color: "#E2E8F0", fontSize: 18, fontWeight: "900" },
  chevron: { color: "#67E8F9", fontSize: 16, fontWeight: "900" },
  historyRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderTopWidth: 1, borderTopColor: "#1E293B", paddingVertical: 12, gap: 8 },
  historyDistance: { color: "#F8FAFC", fontSize: 18, fontWeight: "900" },
  historyMeta: { color: "#94A3B8", fontSize: 13, marginTop: 3 },
  historyPace: { color: "#67E8F9", fontWeight: "900", fontSize: 16 },
  muted: { color: "#CBD5E1", fontSize: 14, fontWeight: "700", lineHeight: 19, textAlign: "center" },
});
