import { Platform, Share } from "react-native";

export type ShareKind = "treino" | "conquista" | "corrida";

export interface ShareStat {
  label: string;
  value: string;
}

export interface ShareMoment {
  kind: ShareKind;
  /** Nome de quem fez (aparece no cartão). */
  playerName: string;
  rankTitle: string;
  nivel: number;
  regiao?: string;
  title: string;
  subtitle: string;
  stats: ShareStat[];
  accent?: string;
  /** Selo ⭐ PREMIUM no cartão (benefício Premium). */
  premium?: boolean;
  /** Código de convite de quem compartilha (entra no link como ?convite=CODIGO). */
  inviteCode?: string;
}

export const APP_LINK = "https://marcelorjrj.github.io/solo-fitness/";

/** Link do app; com código de convite, vira APP_LINK + "?convite=CODIGO". */
export function buildShareLink(inviteCode?: string | null): string {
  const code = inviteCode?.trim();
  return code ? `${APP_LINK}?convite=${encodeURIComponent(code)}` : APP_LINK;
}

const KIND_LABEL: Record<ShareKind, string> = {
  treino: "TREINO CONCLUÍDO",
  conquista: "NOVA CONQUISTA",
  corrida: "CORRIDA CONCLUÍDA",
};

export function shareKindLabel(kind: ShareKind): string {
  return KIND_LABEL[kind];
}

export function buildShareText(moment: ShareMoment): string {
  const stats = moment.stats.map((stat) => `${stat.label}: ${stat.value}`).join(" • ");
  return [
    `⚔️ ${KIND_LABEL[moment.kind]} no Solo Fitness!`,
    `${moment.title} — ${moment.subtitle}`,
    stats,
    `${moment.premium ? "⭐ PREMIUM • " : ""}${moment.playerName} • ${moment.rankTitle} • Nível ${moment.nivel}${moment.regiao ? ` • ${moment.regiao}` : ""}`,
    `Treine, evolua e suba de rank: ${buildShareLink(moment.inviteCode)}`,
  ]
    .filter(Boolean)
    .join("\n");
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !line) {
      line = candidate;
    } else {
      lines.push(line);
      line = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Desenha o cartão 1080x1350 (formato de feed/story) e devolve o PNG. */
async function renderShareImage(moment: ShareMoment): Promise<Blob | null> {
  if (typeof document === "undefined") return null;
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const accent = moment.accent || "#22D3EE";

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#020617");
  bg.addColorStop(0.55, "#0B1728");
  bg.addColorStop(1, "#1E1B4B");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Brilhos
  for (const [x, y, r, color] of [
    [W * 0.85, H * 0.08, 420, accent],
    [W * 0.1, H * 0.92, 460, "#7C3AED"],
  ] as Array<[number, number, number, string]>) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, color + "55");
    glow.addColorStop(1, color + "00");
    ctx.fillStyle = glow;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Moldura
  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  roundRect(ctx, 36, 36, W - 72, H - 72, 48);
  ctx.stroke();
  ctx.strokeStyle = "rgba(148,163,184,0.35)";
  ctx.lineWidth = 2;
  roundRect(ctx, 56, 56, W - 112, H - 112, 38);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = accent;
  ctx.font = "900 44px system-ui, sans-serif";
  ctx.fillText("⚔  S O L O   F I T N E S S", W / 2, 165);
  ctx.fillStyle = "#94A3B8";
  ctx.font = "700 30px system-ui, sans-serif";
  ctx.fillText("TREINE  •  EVOLUA  •  SUBA DE RANK", W / 2, 215);

  // Selo do tipo
  ctx.font = "900 34px system-ui, sans-serif";
  const label = `★ ${KIND_LABEL[moment.kind]} ★`;
  const labelW = ctx.measureText(label).width + 72;
  ctx.fillStyle = accent;
  roundRect(ctx, (W - labelW) / 2, 265, labelW, 72, 36);
  ctx.fill();
  ctx.fillStyle = "#06101B";
  ctx.fillText(label, W / 2, 314);

  // Selo Premium (canto superior direito, dentro da moldura)
  if (moment.premium) {
    ctx.font = "900 32px system-ui, sans-serif";
    const premiumLabel = "⭐ PREMIUM";
    const premiumW = ctx.measureText(premiumLabel).width + 56;
    ctx.fillStyle = "#F59E0B";
    roundRect(ctx, W - 72 - premiumW, 72, premiumW, 64, 32);
    ctx.fill();
    ctx.fillStyle = "#1C1005";
    ctx.fillText(premiumLabel, W - 72 - premiumW / 2, 114);
  }

  // Título
  ctx.fillStyle = "#F8FAFC";
  ctx.font = "900 84px system-ui, sans-serif";
  const titleLines = wrapText(ctx, moment.title, W - 200, 3);
  titleLines.forEach((line, index) => ctx.fillText(line, W / 2, 455 + index * 96));
  const afterTitle = 455 + titleLines.length * 96;

  ctx.fillStyle = "#CBD5E1";
  ctx.font = "600 38px system-ui, sans-serif";
  wrapText(ctx, moment.subtitle, W - 220, 2).forEach((line, index) =>
    ctx.fillText(line, W / 2, afterTitle + 20 + index * 50)
  );

  // Estatísticas
  const stats = moment.stats.slice(0, 4);
  const cols = stats.length > 2 ? 2 : Math.max(stats.length, 1);
  const boxW = (W - 220 - (cols - 1) * 28) / cols;
  const boxH = 150;
  const startY = 860;
  stats.forEach((stat, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = 110 + col * (boxW + 28);
    const y = startY + row * (boxH + 28);
    ctx.fillStyle = "rgba(15,23,42,0.85)";
    roundRect(ctx, x, y, boxW, boxH, 28);
    ctx.fill();
    ctx.strokeStyle = accent + "88";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "900 54px system-ui, sans-serif";
    ctx.fillText(stat.value, x + boxW / 2, y + 72);
    ctx.fillStyle = "#94A3B8";
    ctx.font = "800 26px system-ui, sans-serif";
    ctx.fillText(stat.label.toUpperCase(), x + boxW / 2, y + 118);
  });

  // Rodapé (com o link do app; com convite, o link leva ?convite=CODIGO)
  ctx.fillStyle = "#E2E8F0";
  ctx.font = "900 40px system-ui, sans-serif";
  ctx.fillText(moment.playerName, W / 2, 1228);
  ctx.fillStyle = accent;
  ctx.font = "800 32px system-ui, sans-serif";
  ctx.fillText(
    `${moment.rankTitle} • Nível ${moment.nivel}${moment.regiao ? ` • ${moment.regiao}` : ""}`,
    W / 2,
    1272
  );
  ctx.fillStyle = "#94A3B8";
  ctx.font = "700 25px system-ui, sans-serif";
  ctx.fillText(buildShareLink(moment.inviteCode).replace("https://", ""), W / 2, 1308);

  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

export type ShareResult = "shared" | "downloaded" | "cancelled";

/**
 * Compartilha o momento: na web gera a imagem do cartão e abre a folha de
 * compartilhamento (WhatsApp, Instagram etc.); sem suporte, baixa a imagem.
 * No app nativo usa o compartilhamento do sistema com texto e link.
 */
export async function shareMoment(moment: ShareMoment): Promise<ShareResult> {
  const text = buildShareText(moment);

  if (Platform.OS !== "web") {
    const result = await Share.share({ title: "Solo Fitness", message: text, url: buildShareLink(moment.inviteCode) });
    return result.action === Share.dismissedAction ? "cancelled" : "shared";
  }

  const blob = await renderShareImage(moment).catch(() => null);
  const nav = typeof navigator !== "undefined" ? navigator : undefined;
  if (blob && nav?.share) {
    const file = new File([blob], "solo-fitness.png", { type: "image/png" });
    const withFiles = { title: "Solo Fitness", text, files: [file] };
    try {
      if (!nav.canShare || nav.canShare(withFiles)) {
        await nav.share(withFiles);
        return "shared";
      }
      await nav.share({ title: "Solo Fitness", text, url: buildShareLink(moment.inviteCode) });
      return "shared";
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return "cancelled";
    }
  }
  if (blob && typeof document !== "undefined") {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "solo-fitness.png";
    anchor.click();
    URL.revokeObjectURL(url);
    return "downloaded";
  }
  if (nav?.share) {
    await nav.share({ title: "Solo Fitness", text, url: buildShareLink(moment.inviteCode) });
    return "shared";
  }
  return "cancelled";
}
