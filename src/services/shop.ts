import { PlayerRPGState } from "./rpgSystem";

export type ShopKind = "aura" | "cabelo" | "armadura" | "espada" | "moldura" | "titulo" | "consumivel";

export interface ShopItem {
  id: string;
  kind: ShopKind;
  nome: string;
  descricao: string;
  preco: number;
  /** Cor/valor aplicado (aura, cabelo, skin, moldura, título). */
  valor?: string;
  raridade: "comum" | "raro" | "epico" | "lendario";
  /** Só quem é Premium pode comprar (com moedas). */
  premiumOnly?: boolean;
  /** Edição limitada do mês (sai da loja na virada do mês). */
  edicaoLimitada?: boolean;
}

/**
 * Item de edição limitada do mês: gira todo mês (nome, raridade e preço
 * mudam), alternando aura e título. Id no formato "limitado-AAAA-MM".
 */
const LIMITED_VARIANTS: Array<Omit<ShopItem, "id" | "descricao" | "edicaoLimitada">> = [
  { kind: "titulo", nome: "Recomeço de Aço", valor: "Recomeço de Aço", preco: 900, raridade: "raro" },
  { kind: "aura", nome: "Aura Coração Valente", valor: "sakura_rosa", preco: 1400, raridade: "epico" },
  { kind: "titulo", nome: "Fúria de Março", valor: "Fúria de Março", preco: 1100, raridade: "raro" },
  { kind: "aura", nome: "Aura Chuva de Abril", valor: "chama_azul", preco: 1600, raridade: "epico" },
  { kind: "titulo", nome: "Lenda de Maio", valor: "Lenda de Maio", preco: 1800, raridade: "epico" },
  { kind: "aura", nome: "Aura Fogueira de Junho", valor: "chama_dourada", preco: 2200, raridade: "lendario" },
  { kind: "titulo", nome: "Sol de Julho", valor: "Sol de Julho", preco: 1300, raridade: "raro" },
  { kind: "aura", nome: "Aura Noite de Agosto", valor: "sombra_roxa", preco: 2400, raridade: "epico" },
  { kind: "titulo", nome: "Primavera Selvagem", valor: "Primavera Selvagem", preco: 1500, raridade: "epico" },
  { kind: "aura", nome: "Aura Brisa de Outubro", valor: "veneno_verde", preco: 1700, raridade: "raro" },
  { kind: "titulo", nome: "Tempestade de Novembro", valor: "Tempestade de Novembro", preco: 2600, raridade: "lendario" },
  { kind: "aura", nome: "Aura Estrela de Dezembro", valor: "premium_dourada", preco: 3000, raridade: "lendario" },
];

export function limitedItemForMonth(date: Date = new Date()): ShopItem {
  const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  const variant = LIMITED_VARIANTS[date.getMonth()];
  return {
    ...variant,
    id: `limitado-${monthKey}`,
    descricao: "⏳ Edição limitada: só fica na loja neste mês!",
    edicaoLimitada: true,
  };
}

const BASE_SHOP_ITEMS: ShopItem[] = [
  // Auras
  { id: "aura-chama-azul", kind: "aura", nome: "Aura Chama Azul", descricao: "Aura azul intensa ao redor do caçador.", preco: 500, valor: "chama_azul", raridade: "raro" },
  { id: "aura-sombra", kind: "aura", nome: "Aura Sombra Roxa", descricao: "Aura roxa de monarca das sombras.", preco: 2000, valor: "sombra_roxa", raridade: "epico" },
  { id: "aura-ouro", kind: "aura", nome: "Aura Ouro Monarca", descricao: "Aura dourada lendária.", preco: 5000, valor: "chama_dourada", raridade: "lendario" },
  { id: "aura-verde", kind: "aura", nome: "Aura Veneno Verde", descricao: "Aura verde tóxica.", preco: 1200, valor: "veneno_verde", raridade: "raro" },
  { id: "aura-rosa", kind: "aura", nome: "Aura Sakura Rosa", descricao: "Aura rosa de pétalas.", preco: 1200, valor: "sakura_rosa", raridade: "raro" },
  // Cabelo
  { id: "cabelo-azul", kind: "cabelo", nome: "Cabelo Azul Elétrico", descricao: "Tintura azul exclusiva.", preco: 400, valor: "#2563EB", raridade: "comum" },
  { id: "cabelo-vermelho", kind: "cabelo", nome: "Cabelo Vermelho Fogo", descricao: "Tintura vermelha exclusiva.", preco: 400, valor: "#DC2626", raridade: "comum" },
  { id: "cabelo-prata", kind: "cabelo", nome: "Cabelo Prata Lunar", descricao: "Tintura prateada brilhante.", preco: 1500, valor: "#E5E7EB", raridade: "epico" },
  { id: "cabelo-dourado", kind: "cabelo", nome: "Cabelo Dourado Real", descricao: "Tintura dourada lendária.", preco: 4000, valor: "#F59E0B", raridade: "lendario" },
  // Skins
  { id: "armadura-sombra", kind: "armadura", nome: "Armadura das Sombras", descricao: "Armadura negra com detalhes roxos.", preco: 2500, valor: "#3B0764", raridade: "epico" },
  { id: "armadura-ouro", kind: "armadura", nome: "Armadura do Monarca", descricao: "Armadura dourada lendária.", preco: 6000, valor: "#B45309", raridade: "lendario" },
  { id: "armadura-gelo", kind: "armadura", nome: "Armadura de Gelo", descricao: "Armadura azul glacial.", preco: 1800, valor: "#0E7490", raridade: "raro" },
  { id: "espada-fogo", kind: "espada", nome: "Espada Flamejante", descricao: "Lâmina em chamas.", preco: 2500, valor: "#F97316", raridade: "epico" },
  { id: "espada-gelo", kind: "espada", nome: "Espada Glacial", descricao: "Lâmina de gelo eterno.", preco: 1800, valor: "#67E8F9", raridade: "raro" },
  { id: "espada-vazio", kind: "espada", nome: "Espada do Vazio", descricao: "Lâmina roxa lendária.", preco: 6000, valor: "#A855F7", raridade: "lendario" },
  // Molduras
  { id: "moldura-ouro", kind: "moldura", nome: "Moldura Dourada", descricao: "Moldura dourada no cartão do caçador.", preco: 2000, valor: "#F59E0B", raridade: "epico" },
  { id: "moldura-neon", kind: "moldura", nome: "Moldura Neon", descricao: "Moldura neon ciano.", preco: 800, valor: "#22D3EE", raridade: "raro" },
  // Títulos
  { id: "titulo-preguica", kind: "titulo", nome: "Matador de Preguiça", descricao: "Título exibido no seu perfil.", preco: 600, valor: "Matador de Preguiça", raridade: "comum" },
  { id: "titulo-lenda", kind: "titulo", nome: "Lenda da Cidade", descricao: "Título exibido no seu perfil.", preco: 3000, valor: "Lenda da Cidade", raridade: "epico" },
  { id: "titulo-monarca", kind: "titulo", nome: "Monarca das Sombras", descricao: "Título lendário no seu perfil.", preco: 8000, valor: "Monarca das Sombras", raridade: "lendario" },
  // Consumíveis
  { id: "pocao-xp", kind: "consumivel", nome: "Poção de XP em Dobro", descricao: "XP em dobro nas missões por 24 horas.", preco: 700, raridade: "raro" },
  { id: "congelar-ofensiva", kind: "consumivel", nome: "Congelar Ofensiva", descricao: "Protege sua ofensiva se faltar 1 dia.", preco: 500, raridade: "comum" },
  { id: "trocar-missao", kind: "consumivel", nome: "Trocar Missão", descricao: "Troca uma missão do dia por outra.", preco: 300, raridade: "comum" },
  // Exclusivos Premium (compráveis com moedas só por quem é Premium)
  { id: "aura-premium-dourada", kind: "aura", nome: "Aura Premium Dourada", descricao: "⭐ Exclusiva Premium: aura dourada brilhante ao redor do caçador.", preco: 1500, valor: "premium_dourada", raridade: "lendario", premiumOnly: true },
  { id: "moldura-premium", kind: "moldura", nome: "Moldura Premium", descricao: "⭐ Exclusiva Premium: moldura dourada no cartão do caçador.", preco: 1000, valor: "#F59E0B", raridade: "epico", premiumOnly: true },
  { id: "titulo-premium", kind: "titulo", nome: "Caçador Premium", descricao: "⭐ Exclusivo Premium: título exibido no seu perfil.", preco: 1000, valor: "Caçador Premium", raridade: "epico", premiumOnly: true },
];

/** Catálogo da loja já com o item de edição limitada do mês atual. */
export const SHOP_ITEMS: ShopItem[] = [...BASE_SHOP_ITEMS, limitedItemForMonth()];

export function buyShopItem(
  state: PlayerRPGState,
  item: ShopItem,
  isPremium = false
): { nextState: PlayerRPGState; erro?: string } {
  if (item.premiumOnly && !isPremium)
    return { nextState: state, erro: "⭐ Esse item é exclusivo para quem é Premium." };
  if ((state.moedas ?? 0) < item.preco) return { nextState: state, erro: "Moedas insuficientes." };
  const owned = state.ownedCosmetics ?? [];
  if (item.kind !== "consumivel" && owned.includes(item.id)) return { nextState: state, erro: "Você já tem esse item." };
  let next: PlayerRPGState = { ...state, moedas: state.moedas - item.preco };
  if (item.kind === "consumivel") {
    if (item.id === "pocao-xp") next = { ...next, xpPotionUntil: Date.now() + 24 * 3_600_000 };
    if (item.id === "congelar-ofensiva") next = { ...next, streakFreezes: (next.streakFreezes ?? 0) + 1 };
    if (item.id === "trocar-missao") next = { ...next, missionRerolls: (next.missionRerolls ?? 0) + 1 };
    return { nextState: next };
  }
  next = { ...next, ownedCosmetics: [...owned, item.id] };
  return { nextState: equipShopItem(next, item) };
}

export function equipShopItem(state: PlayerRPGState, item: ShopItem): PlayerRPGState {
  if (item.kind === "aura") return { ...state, aparencia: { ...state.aparencia, aura: item.valor ?? state.aparencia.aura } };
  if (item.kind === "cabelo") return { ...state, aparencia: { ...state.aparencia, cabelo: item.valor ?? state.aparencia.cabelo } };
  if (item.kind === "titulo") return { ...state, titulo: item.valor };
  return {
    ...state,
    equippedCosmetics: { ...(state.equippedCosmetics ?? {}), [item.kind]: item.valor ?? item.id },
  };
}

export function isEquipped(state: PlayerRPGState, item: ShopItem): boolean {
  if (item.kind === "aura") return state.aparencia.aura === item.valor;
  if (item.kind === "cabelo") return state.aparencia.cabelo === item.valor;
  if (item.kind === "titulo") return state.titulo === item.valor;
  return state.equippedCosmetics?.[item.kind] === item.valor;
}
