import type { PlayerRPGState } from "./rpgSystem";

/**
 * Eventos do Solo Fitness (lógica pura, sem custo/servidor):
 * evento semanal rotativo, temporada mensal, teste Premium e
 * analytics local (só memória + console, nada sai do aparelho).
 */

export type WeeklyEventCategory = "corrida" | "forca" | "pernas" | "guilda";

export interface WeeklyEvent {
  /** Chave da semana ISO, ex.: "2026-W53". */
  key: string;
  categoria: WeeklyEventCategory;
  titulo: string;
  descricao: string;
  /** Bônus de XP (%) das atividades da categoria na semana. */
  bonusPct: 20;
}

export interface SeasonInfo {
  /** Mês da temporada, "AAAA-MM". */
  monthKey: string;
  /** Dias que faltam depois de hoje até o fim do mês (0 no último dia). */
  diasRestantes: number;
  titulo: string;
}

const WEEKLY_EVENTS: Array<Omit<WeeklyEvent, "key" | "bonusPct">> = [
  {
    categoria: "corrida",
    titulo: "Semana da Corrida",
    descricao: "Corridas e cardio rendem +20% de XP nesta semana. Bora sair do sofá!",
  },
  {
    categoria: "forca",
    titulo: "Semana da Força",
    descricao: "Missões de força rendem +20% de XP nesta semana. Hora de puxar ferro!",
  },
  {
    categoria: "pernas",
    titulo: "Semana das Pernas de Aço",
    descricao: "Missões de pernas rendem +20% de XP nesta semana. Sem pular o leg day!",
  },
  {
    categoria: "guilda",
    titulo: "Semana da Guilda",
    descricao: "Treinar com a sua guilda rende +20% de XP nesta semana. Chama a galera!",
  },
];

/** Ano e número da semana ISO 8601 (segunda a domingo) de uma data. */
function isoWeek(date: Date): { isoYear: number; week: number; mondayUtc: number } {
  const utc = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const day = new Date(utc).getUTCDay() || 7; // domingo = 7
  const mondayUtc = utc - (day - 1) * 86_400_000;
  const thursday = new Date(mondayUtc + 3 * 86_400_000);
  const isoYear = thursday.getUTCFullYear();
  const jan1 = Date.UTC(isoYear, 0, 1);
  const jan1Day = new Date(jan1).getUTCDay() || 7;
  const firstMonday = jan1 - (jan1Day - 1) * 86_400_000 + (jan1Day > 4 ? 7 * 86_400_000 : 0);
  const week = Math.round((mondayUtc - firstMonday) / (7 * 86_400_000)) + 1;
  return { isoYear, week, mondayUtc };
}

/** Evento da semana: gira corrida → força → pernas → guilda, semana a semana. */
export function weeklyEvent(date: Date = new Date()): WeeklyEvent {
  const { isoYear, week, mondayUtc } = isoWeek(date);
  // Índice contínuo de semanas (não reinicia na virada do ano).
  const weekIndex = Math.floor(mondayUtc / (7 * 86_400_000));
  const base = WEEKLY_EVENTS[((weekIndex % 4) + 4) % 4];
  return {
    key: `${isoYear}-W${String(week).padStart(2, "0")}`,
    ...base,
    bonusPct: 20,
  };
}

const MONTH_NAMES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

/** Temporada mensal: cada mês é uma temporada nova. */
export function seasonInfo(date: Date = new Date()): SeasonInfo {
  const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  return {
    monthKey,
    diasRestantes: Math.max(0, lastDay - date.getDate()),
    titulo: `Temporada de ${MONTH_NAMES[date.getMonth()]}`,
  };
}

/** O teste Premium gratuito ainda está valendo? */
export function isPremiumTrialActive(
  state: Pick<PlayerRPGState, "premiumTrialUntil"> | null | undefined,
  now: number | Date = Date.now()
): boolean {
  const until = state?.premiumTrialUntil;
  if (typeof until !== "number" || !Number.isFinite(until)) return false;
  return until > (now instanceof Date ? now.getTime() : now);
}

// ---------- Analytics local (memória + console, sem enviar nada) ----------

export interface LocalEvent {
  nome: string;
  dados?: Record<string, unknown>;
  at: number;
}

const MAX_LOCAL_EVENTS = 50;
const localEvents: LocalEvent[] = [];

/** Registra um evento só neste aparelho (últimos 50, p/ depuração). */
export function logLocalEvent(nome: string, dados?: Record<string, unknown>): void {
  const event: LocalEvent = { nome, dados, at: Date.now() };
  localEvents.push(event);
  if (localEvents.length > MAX_LOCAL_EVENTS) {
    localEvents.splice(0, localEvents.length - MAX_LOCAL_EVENTS);
  }
  console.info("[solo-fitness]", nome, dados ?? "");
}

/** Cópia dos eventos locais mais recentes (do mais antigo ao mais novo). */
export function getLocalEvents(): LocalEvent[] {
  return localEvents.map((event) => ({ ...event }));
}
