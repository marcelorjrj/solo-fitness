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
