import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

const DAILY_ID = "solo-fitness-missoes-diarias";

/** Pede permissão e agenda o lembrete diário das missões (18h). */
export async function enableReminders(): Promise<boolean> {
  try {
    if (Platform.OS === "web") {
      if (typeof Notification === "undefined") return false;
      const permission = await Notification.requestPermission();
      return permission === "granted";
    }
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Lembretes do Solo Fitness",
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    const current = await Notifications.getPermissionsAsync();
    const status =
      current.status === "granted"
        ? current.status
        : (await Notifications.requestPermissionsAsync()).status;
    if (status !== "granted") return false;
    await Notifications.cancelScheduledNotificationAsync(DAILY_ID).catch(() => undefined);
    await Notifications.scheduleNotificationAsync({
      identifier: DAILY_ID,
      content: {
        title: "⚔️ Missões do dia esperando",
        body: "Complete suas missões e mantenha a ofensiva viva, caçador!",
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: 18,
        minute: 0,
      },
    });
    return true;
  } catch (error) {
    console.warn("[reminders] Não foi possível ativar lembretes:", error);
    return false;
  }
}

export async function remindersEnabled(): Promise<boolean> {
  try {
    if (Platform.OS === "web") {
      return typeof Notification !== "undefined" && Notification.permission === "granted";
    }
    const current = await Notifications.getPermissionsAsync();
    return current.status === "granted";
  } catch {
    return false;
  }
}

/** Aviso imediato (ex.: Missão Extra perto de expirar). */
export async function notifyNow(title: string, body: string): Promise<void> {
  try {
    if (Platform.OS === "web") {
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        new Notification(title, { body });
      }
      return;
    }
    const current = await Notifications.getPermissionsAsync();
    if (current.status !== "granted") return;
    await Notifications.scheduleNotificationAsync({
      content: { title, body },
      trigger: null,
    });
  } catch (error) {
    console.warn("[reminders] Aviso não enviado:", error);
  }
}

const SMART_ID = "solo-fitness-lembrete-inteligente";
let webSmartTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Hora do lembrete inteligente: 1 hora antes do horário típico de treino
 * (ex.: treina às 19h → lembra às 18h). Retorna -1 se a hora for inválida.
 */
export function smartReminderHour(typicalHour: number): number {
  if (!Number.isFinite(typicalHour)) return -1;
  const hour = Math.round(typicalHour);
  if (hour < 0 || hour > 23) return -1;
  return (hour + 23) % 24;
}

/**
 * Agenda o lembrete diário 1 hora antes do horário típico de treino.
 * No app nativo fica agendado no sistema; na web usa Notification +
 * temporizador (vale enquanto a aba/app estiver aberto — sem servidor,
 * não há push web de verdade). Retorna se conseguiu agendar.
 */
export async function scheduleSmartReminder(typicalHour: number): Promise<boolean> {
  const hour = smartReminderHour(typicalHour);
  if (hour < 0) return false;
  try {
    if (Platform.OS === "web") {
      if (typeof Notification === "undefined") return false;
      const permission =
        Notification.permission === "granted"
          ? "granted"
          : await Notification.requestPermission();
      if (permission !== "granted") return false;
      if (webSmartTimer) clearTimeout(webSmartTimer);
      const now = new Date();
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, 0, 0);
      if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1);
      webSmartTimer = setTimeout(() => {
        new Notification("⚔️ Daqui a 1 hora é seu horário de treino", {
          body: "Prepare-se, caçador: suas missões de hoje esperam por você!",
        });
        void scheduleSmartReminder(typicalHour);
      }, next.getTime() - now.getTime());
      return true;
    }
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Lembretes do Solo Fitness",
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    const current = await Notifications.getPermissionsAsync();
    const status =
      current.status === "granted"
        ? current.status
        : (await Notifications.requestPermissionsAsync()).status;
    if (status !== "granted") return false;
    await Notifications.cancelScheduledNotificationAsync(SMART_ID).catch(() => undefined);
    await Notifications.scheduleNotificationAsync({
      identifier: SMART_ID,
      content: {
        title: "⚔️ Daqui a 1 hora é seu horário de treino",
        body: "Prepare-se, caçador: suas missões de hoje esperam por você!",
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour,
        minute: 0,
      },
    });
    return true;
  } catch (error) {
    console.warn("[reminders] Não foi possível agendar o lembrete inteligente:", error);
    return false;
  }
}
