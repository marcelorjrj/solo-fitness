import React, { useEffect, useState } from "react";
import { Platform, StyleSheet, Text, TouchableOpacity } from "react-native";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

/** Botão "Instalar app" (PWA) — aparece só quando o navegador permite instalar. */
export function InstallAppButton() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    // Manifesto + service worker para o navegador oferecer a instalação.
    if (!document.querySelector('link[rel="manifest"]')) {
      const link = document.createElement("link");
      link.rel = "manifest";
      link.href = "/solo-fitness/manifest.json";
      document.head.appendChild(link);
    }
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/solo-fitness/sw.js").catch(() => undefined);
    }
    const handler = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  if (!promptEvent) return null;
  return (
    <TouchableOpacity
      style={styles.button}
      onPress={() => {
        void promptEvent.prompt();
        setPromptEvent(null);
      }}
    >
      <Text style={styles.text}>📲 Instalar o Solo Fitness neste aparelho</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: { backgroundColor: "#164E63", borderColor: "#22D3EE", borderWidth: 1, borderRadius: 10, padding: 12, alignItems: "center" },
  text: { color: "#ECFEFF", fontWeight: "900", fontSize: 13 },
});
