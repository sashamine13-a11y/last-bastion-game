// Баланс-тест: автоматическая игра за разные стратегии и бедствия
import {
  createGame,
  startSurvival,
  simTick,
  place,
  GRID_W,
  GRID_H,
} from "../lib/game/engine";
import { DISASTERS, BUILDINGS, DEF_BY_ID, BuildingDef } from "../lib/game/data";

type Strategy = (defIds: string[], money: number, disId: string) => string[];

// Стратегия A: "сбалансированная" — еда, вода, оборона по мерам бедствия
const COUNTERS: Record<string, string[]> = {
  zombies: ["farm", "tank", "wall", "wall", "turret", "generator", "watchtower", "wall", "shelter"],
  nuclear: ["bunker", "farm", "tank", "filter", "generator", "shelter", "wall"],
  flood: ["farm", "tank", "shelter", "shelter", "bunker", "tank"],
  meteor: ["farm", "tank", "bunker", "storage", "shelter", "wall", "wall"],
  pandemic: ["generator", "farm", "tank", "medbay", "storage"],
  robots: ["generator", "turret", "turret", "farm", "tank", "wall", "wall"],
  collapse: ["farm", "tank", "storage", "storage", "turret", "wall", "wall"],
  blizzard: ["shelter", "shelter", "generator", "farm", "tank", "generator"],
  locusts: ["farm", "farm", "farm", "storage", "tank", "storage"],
  fog: ["bunker", "farm", "tank", "filter", "generator"],
  aliens: ["turret", "generator", "farm", "tank", "bunker", "wall", "shelter"],
  quake: ["bunker", "farm", "tank", "storage", "shelter", "shelter"],
};

const ESSENTIAL: string[] = [];

function balancedShop(): Strategy {
  return (_ids, money, disId) => {
    const plan: string[] = [...ESSENTIAL, ...(COUNTERS[disId] || [])];
    // добиваем стенами/складом по остатку
    plan.push("storage", "wall", "wall", "wall", "wall");
    return plan;
  };
}

// Стратегия B: "экономная" — только самое необходимое
function cheapShop(): Strategy {
  return () => ["farm", "tank", "storage", "wall", "wall", "shelter", "wall", "wall"];
}

// Стратегия C: "богатая" — закупка всего подряд
function richShop(): Strategy {
  return () => [
    "farm", "tank", "bunker", "generator", "medbay", "turret", "turret",
    "storage", "wall", "wall", "wall", "wall",
    "wall", "wall", "radio", "filter",
  ];
}

function runGame(
  disId: string,
  money: number,
  planIds: string[]
): { survivors: number; score: number; destroyed: number } {
  const dis = DISASTERS.find((d) => d.id === disId)!;
  const g = createGame(dis, money);
  startSurvival(g);
  // "мгновенная стройка": применяем план в начале симуляции (деньги уже списаны как бюджет)
  // Симуляция покупки: строим по плану, пока хватает денег, в уголках карты
  g.money = money;
  let px = 2;
  let py = 1;
  let row = 0;
  for (const id of planIds) {
    const def = DEF_BY_ID[id];
    // ищем место (простое заполнение сверху вниз)
    let placed = false;
    for (let attempt = 0; attempt < 200 && !placed; attempt++) {
      if (px + def.w > GRID_W - 1) {
        px = 2;
        py++;
      }
      if (py + def.h > GRID_H - 1) {
        px = 2;
        py = 1;
      }
      if (canPlaceSim(g, def, px, py)) {
        if (place(g, def, px, py)) placed = true;
        px += def.w + 1;
      } else {
        px++;
      }
    }
    row++;
  }
  // если бюджет кончился — остаток плана не строится
  while (g.phase !== "over") {
    simTick(g);
    if (g.tick > 200) break;
  }
  return {
    survivors: Math.max(0, Math.round(g.pop)),
    score: g.results?.score ?? 0,
    destroyed: g.stats.destroyed,
  };
}

// canPlace из движка принимает Game
import { canPlace as canPlaceSim } from "../lib/game/engine";

const strategies: Record<string, Strategy> = {
  balanced: balancedShop(),
  cheap: cheapShop(),
  rich: richShop(),
};

const budgets = [500, 800, 1000, 1200, 1500];

let total = 0;
let zeroSurv = 0;
const perDisaster: Record<string, number[]> = {};

console.log("=== БАЛАНС-ТЕСТ: выжившие из 24 ===\n");
for (const dis of DISASTERS) {
  const row: number[] = [];
  for (const [sname, strat] of Object.entries(strategies)) {
    for (const money of budgets) {
      const plan = strat([], money, dis.id);
      const r = runGame(dis.id, money, plan);
      row.push(r.survivors);
      total++;
      if (r.survivors === 0) zeroSurv++;
    }
  }
  const avg = (row.reduce((a, b) => a + b, 0) / row.length).toFixed(1);
  const min = Math.min(...row);
  const max = Math.max(...row);
  console.log(
    `${dis.icon} ${dis.name.padEnd(26)} avg=${avg.padStart(5)}  min=${String(min).padStart(2)}  max=${String(max).padStart(2)}`
  );
}
console.log(`\nИгр: ${total}, полных вымираний: ${zeroSurv} (${((zeroSurv / total) * 100).toFixed(0)}%)`);
