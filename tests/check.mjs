// Testes da lógica pura do Solo Fitness, sem instalar nada:
// usa o TypeScript que já está no projeto para transpilar os serviços
// reais (rpgSystem, events, shop, shareMoment) e roda as verificações.
// Rode com: npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cache = new Map();

// Stubs mínimos p/ módulos que só existem no aparelho/navegador.
const STUBS = {
  "react-native": {
    Platform: { OS: "web" },
    Share: { share: async () => ({ action: "sharedAction" }), dismissedAction: "dismissedAction" },
  },
};

function loadTs(file) {
  if (cache.has(file)) return cache.get(file).exports;
  const source = readFileSync(file, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: file,
  });
  const module = { exports: {} };
  cache.set(file, module);
  const localRequire = (spec) => {
    if (STUBS[spec]) return STUBS[spec];
    if (spec.startsWith(".")) return loadTs(join(dirname(file), `${spec}.ts`));
    throw new Error(`Import não esperado no teste: ${spec}`);
  };
  new Function("require", "module", "exports", outputText)(localRequire, module, module.exports);
  return module.exports;
}

const rpg = loadTs(join(root, "src/services/rpgSystem.ts"));
const events = loadTs(join(root, "src/services/events.ts"));
const shop = loadTs(join(root, "src/services/shop.ts"));
const share = loadTs(join(root, "src/services/shareMoment.ts"));

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

// XP por nível
check("XP do próximo nível cresce com o nível", () => {
  assert.equal(rpg.getXpForNextLevel(1), 100);
  assert.equal(rpg.xpForLevel(1), 100);
  assert.ok(rpg.getXpForNextLevel(5) > rpg.getXpForNextLevel(2));
  assert.equal(rpg.getTotalXp({ nivel: 2, xp: 10 }), 110);
});

// Teto diário de XP de treino (600/dia)
check("teto diário de XP limita o ganho do dia", () => {
  const today = rpg.getLocalDateKey();
  const quase = { xpEarnedToday: 580, xpEarnedDateKey: today };
  const cap = rpg.applyDailyXpCap(quase, 60);
  assert.equal(cap.xpAwarded, 20);
  assert.equal(cap.capped, true);
  const ontem = { xpEarnedToday: 600, xpEarnedDateKey: "2000-01-01" };
  assert.equal(rpg.applyDailyXpCap(ontem, 60).xpAwarded, 60);
});

// CNPJ (dígitos verificadores)
check("CNPJ válido e inválido", () => {
  assert.equal(rpg.validateCnpjDigits("11.222.333/0001-81"), true);
  assert.equal(rpg.validateCnpjDigits("11222333000181"), true);
  assert.equal(rpg.validateCnpjDigits("11.222.333/0001-82"), false);
  assert.equal(rpg.validateCnpjDigits("11.111.111/1111-11"), false);
  assert.equal(rpg.validateCnpjDigits("123"), false);
});

// Raridade
check("rarityRank ordena as raridades", () => {
  assert.ok(rpg.rarityRank("comum") < rpg.rarityRank("raro"));
  assert.ok(rpg.rarityRank("raro") < rpg.rarityRank("epico"));
  assert.ok(rpg.rarityRank("epico") < rpg.rarityRank("lendario"));
  assert.equal(rpg.rarityRank("desconhecida"), -1);
});

// Evento semanal rotativo
check("evento semanal gira e é estável na mesma semana", () => {
  const segunda = new Date(2026, 11, 28); // segunda-feira
  const domingo = new Date(2027, 0, 3);
  const proxima = new Date(2027, 0, 4);
  const a = events.weeklyEvent(segunda);
  assert.equal(a.bonusPct, 20);
  assert.equal(events.weeklyEvent(domingo).key, a.key);
  assert.equal(events.weeklyEvent(domingo).categoria, a.categoria);
  assert.notEqual(events.weeklyEvent(proxima).categoria, a.categoria);
  const categorias = new Set(
    [0, 7, 14, 21].map((d) => events.weeklyEvent(new Date(2026, 0, 5 + d)).categoria)
  );
  assert.equal(categorias.size, 4);
});

// Temporada mensal
check("seasonInfo traz mês, dias restantes e título", () => {
  const info = events.seasonInfo(new Date(2026, 11, 29));
  assert.equal(info.monthKey, "2026-12");
  assert.equal(info.diasRestantes, 2);
  assert.match(info.titulo, /dezembro/);
  assert.equal(events.seasonInfo(new Date(2026, 11, 31)).diasRestantes, 0);
});

// Teste Premium
check("isPremiumTrialActive respeita o prazo", () => {
  const now = 1_000_000;
  assert.equal(events.isPremiumTrialActive({ premiumTrialUntil: now + 1 }, now), true);
  assert.equal(events.isPremiumTrialActive({ premiumTrialUntil: now - 1 }, now), false);
  assert.equal(events.isPremiumTrialActive({}, now), false);
  assert.equal(events.isPremiumTrialActive(null, now), false);
});

// Analytics local (últimos 50)
check("logLocalEvent guarda só os últimos 50", () => {
  const originalInfo = console.info;
  console.info = () => {};
  try {
    for (let i = 0; i < 60; i += 1) events.logLocalEvent(`evento-${i}`, { i });
  } finally {
    console.info = originalInfo;
  }
  const lista = events.getLocalEvents();
  assert.equal(lista.length, 50);
  assert.equal(lista[lista.length - 1].nome, "evento-59");
});

// Item limitado mensal
check("item limitado gira por mês e entra na loja", () => {
  const dez = shop.limitedItemForMonth(new Date(2026, 11, 15));
  const jan = shop.limitedItemForMonth(new Date(2027, 0, 15));
  assert.equal(dez.id, "limitado-2026-12");
  assert.equal(jan.id, "limitado-2027-01");
  assert.notEqual(dez.nome, jan.nome);
  assert.ok(["aura", "titulo"].includes(dez.kind));
  const atual = shop.limitedItemForMonth();
  assert.ok(shop.SHOP_ITEMS.some((item) => item.id === atual.id && item.edicaoLimitada));
});

// Compartilhar com convite
check("link de compartilhamento leva o código de convite", () => {
  assert.equal(share.buildShareLink(), share.APP_LINK);
  assert.equal(share.buildShareLink("ABC123"), `${share.APP_LINK}?convite=ABC123`);
  const texto = share.buildShareText({
    kind: "treino", playerName: "Marcelo", rankTitle: "Rank C", nivel: 7,
    title: "Missão cumprida", subtitle: "Força", stats: [{ label: "XP", value: "+80" }],
    inviteCode: "ABC123",
  });
  assert.ok(texto.includes("?convite=ABC123"));
});

console.log(`\n${passed} verificações passaram.`);
