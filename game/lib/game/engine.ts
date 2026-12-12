// Игровой движок: состояние, стройка, симуляция выживания
import { DEF_BY_ID, BuildingDef, DisasterDef, DISASTERS } from "./data";

export const GRID_W = 18;
export const GRID_H = 11;
export const TILE = 40;
export const SETTLERS = 24;
export const TICK_MS = 750;
export const START_STOCK = 60;

export interface Placed {
  uid: number;
  id: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  hasPower: boolean;
  disabled: number; // тики ЭМИ-отключения
  produced: number; // суммарная польза (для итогов)
}

export type AttackerKind = "zombie" | "robot" | "alien" | "looter";

export interface Attacker {
  kind: AttackerKind;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  dmg: number;
  speed: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ttl: number;
  ttl0: number;
  color: string;
  size: number;
  grav?: number;
  kind?: string; // "streak" для метеоров и т.п.
}

export interface Warning {
  x: number;
  y: number;
  r: number;
  ttl: number;
  kind: string;
}

export interface Shot {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  ttl: number;
}

export interface LogMsg {
  id: number;
  msg: string;
  color: string;
}

export type Phase = "build" | "survival" | "over";

export interface GameStats {
  destroyed: number;
  kills: number;
  producedFood: number;
  producedWater: number;
  cureDone: boolean;
  rescue: number;
  causeKill: Record<string, number>;
}

export interface Game {
  phase: Phase;
  disaster: DisasterDef;
  tick: number;
  money: number;
  money0: number;
  pop: number;
  pop0: number;
  food: number;
  water: number;
  buildings: Placed[];
  attackers: Attacker[];
  particles: Particle[];
  warnings: Warning[];
  shots: Shot[];
  log: LogMsg[];
  logSeq: number;
  waterLevel: number; // сколько рядов снизу затоплено (дробное)
  fogCol: number; // сколько колонн слева накрыто туманом (дробное)
  infected: number;
  cure: number;
  flash: number;
  shake: number;
  stats: GameStats;
  uidSeq: number;
  lastDeathLog: number;
  swarmGone: boolean;
  ended: string | null;
  results: Results | null;
}

const ATTACKER_VISUAL: Record<AttackerKind, { icon: string }> = {
  zombie: { icon: "🧟" },
  robot: { icon: "🤖" },
  alien: { icon: "👽" },
  looter: { icon: "🦹" },
};
export const ATTACKER_ICON = ATTACKER_VISUAL;

// ---------- утилиты ----------

export function rnd(a: number, b: number) {
  return a + Math.random() * (b - a);
}
export function rndInt(a: number, b: number) {
  return Math.floor(rnd(a, b + 1));
}

export function defOf(b: Placed): BuildingDef {
  return DEF_BY_ID[b.id];
}

export function buildingAt(g: Game, x: number, y: number): Placed | null {
  for (const b of g.buildings) {
    const d = defOf(b);
    if (x >= b.x && x < b.x + d.w && y >= b.y && y < b.y + d.h) return b;
  }
  return null;
}

export function canPlace(g: Game, def: BuildingDef, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x + def.w > GRID_W || y + def.h > GRID_H) return false;
  for (let cx = x; cx < x + def.w; cx++)
    for (let cy = y; cy < y + def.h; cy++)
      if (buildingAt(g, cx, cy)) return false;
  return true;
}

export function place(g: Game, def: BuildingDef, x: number, y: number): boolean {
  if (!canPlace(g, def, x, y) || g.money < def.cost) return false;
  g.money -= def.cost;
  g.buildings.push({
    uid: ++g.uidSeq,
    id: def.id,
    x,
    y,
    hp: def.hp,
    maxHp: def.hp,
    hasPower: false,
    disabled: 0,
    produced: 0,
  });
  return true;
}

export function demolish(g: Game, x: number, y: number): boolean {
  const b = buildingAt(g, x, y);
  if (!b) return false;
  const def = defOf(b);
  g.money += Math.floor(def.cost / 2);
  g.buildings = g.buildings.filter((o) => o !== b);
  burst(g, b.x + def.w / 2, b.y + def.h / 2, 8, "#9a8672");
  return true;
}

export function log(g: Game, msg: string, color = "#cfcfcf") {
  g.log.push({ id: ++g.logSeq, msg, color });
  if (g.log.length > 60) g.log.splice(0, g.log.length - 60);
}

export function burst(
  g: Game,
  x: number,
  y: number,
  n: number,
  color: string,
  power = 1
) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rnd(0.05, 0.22) * power;
    g.particles.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp - 0.05,
      ttl: rndInt(14, 30),
      ttl0: 30,
      color,
      size: rnd(2, 5) * power,
      grav: 0.015,
    });
  }
  if (g.particles.length > 500) g.particles.splice(0, g.particles.length - 500);
}

export function killSettlers(g: Game, n: number, cause: string) {
  if (n <= 0 || g.pop <= 0) return;
  n = Math.min(n, g.pop);
  g.pop -= n;
  g.stats.causeKill[cause] = (g.stats.causeKill[cause] || 0) + n;
  if (n >= 1 && g.tick - g.lastDeathLog >= 3) {
    g.lastDeathLog = g.tick;
    log(g, `Погибли поселенцы: ${causeLabel(cause)} (−${Math.round(n)})`, "#ff8484");
  }
}

const CAUSE_TEXT: Record<string, string> = {
  hunger: "голод",
  thirst: "жажда",
  blast: "взрыв",
  siege: "атаки",
  radiation: "радиация",
  frost: "холод",
  poison: "отравление",
  disease: "болезнь",
  drown: "затопление",
};
function causeLabel(c: string) {
  return CAUSE_TEXT[c] || c;
}

export function powerBalance(g: Game): { supply: number; demand: number } {
  let supply = 0;
  let demand = 0;
  for (const b of g.buildings) {
    const d = defOf(b);
    if (d.powerOut && b.disabled <= 0 && !solarOffline(g, b)) supply += d.powerOut;
    if (d.powerIn) demand += d.powerIn;
  }
  return { supply, demand };
}

export function shelterCap(g: Game): number {
  let cap = 0;
  for (const b of g.buildings) {
    const d = defOf(b);
    if (!d.shelter) continue;
    if (d.id === "shelter" && submerged(g, b)) continue;
    if (b.hp <= 0) continue;
    cap += d.shelter;
  }
  return cap;
}

export function submergedRows(g: Game): number {
  return Math.floor(g.waterLevel);
}

export function submerged(g: Game, b: Placed): boolean {
  const d = defOf(b);
  return g.waterLevel > 0 && b.y + d.h - 0.01 >= GRID_H - submergedRows(g);
}

function fogged(g: Game, b: Placed): boolean {
  const d = defOf(b);
  return g.fogCol > 0 && b.x + d.w - 0.01 < Math.floor(g.fogCol) + 0.5;
}

function solarOffline(g: Game, b: Placed): boolean {
  if (defOf(b).id !== "solar") return false;
  if (g.disaster.id === "blizzard") return true;
  if (g.disaster.id === "nuclear" && g.tick >= 5) return true;
  if (g.disaster.id === "fog" && fogged(g, b)) return true;
  return false;
}

// ---------- создание состояния ----------

export function createGame(disaster: DisasterDef, money: number): Game {
  const g: Game = {
    phase: "build",
    disaster,
    tick: 0,
    money,
    money0: money,
    pop: SETTLERS,
    pop0: SETTLERS,
    food: START_STOCK,
    water: START_STOCK,
    buildings: [],
    attackers: [],
    particles: [],
    warnings: [],
    shots: [],
    log: [],
    logSeq: 0,
    waterLevel: 0,
    fogCol: 0,
    infected: 0,
    cure: 0,
    flash: 0,
    shake: 0,
    stats: {
      destroyed: 0,
      kills: 0,
      producedFood: 0,
      producedWater: 0,
      cureDone: false,
      rescue: 0,
      causeKill: {},
    },
    uidSeq: 0,
    lastDeathLog: -10,
    swarmGone: false,
    ended: null,
    results: null,
  };
  log(g, `Бюджет: $${money}. Бедствие: ${disaster.name}.`, "#ffd76e");
  log(g, "Стройте базу и готовьтесь к худшему.", "#cfcfcf");
  return g;
}

export function startSurvival(g: Game) {
  g.phase = "survival";
  log(g, "Бедствие началось! Держитесь!", "#ff9c6e");
}

// ---------- энергия ----------

const POWER_PRIORITY = ["medbay", "filter", "lab", "turret", "radio"];

function computePower(g: Game) {
  let supply = 0;
  for (const b of g.buildings) {
    const d = defOf(b);
    b.hasPower = false;
    if (d.powerOut && b.disabled <= 0 && !solarOffline(g, b)) supply += d.powerOut;
  }
  const order = [...g.buildings].sort(
    (a, b) => POWER_PRIORITY.indexOf(a.id) - POWER_PRIORITY.indexOf(b.id)
  );
  for (const b of order) {
    const d = defOf(b);
    if (d.powerIn) {
      if (b.disabled > 0) continue;
      if (supply >= d.powerIn) {
        supply -= d.powerIn;
        b.hasPower = true;
      }
    } else {
      b.hasPower = true;
    }
  }
}

function anyPowered(g: Game, id: string): boolean {
  return g.buildings.some((b) => b.id === id && b.hasPower && b.disabled <= 0);
}

// ---------- урон и разрушения ----------

function damage(g: Game, b: Placed, dmg: number, causeIcon = "#ff8c5a") {
  if (b.hp <= 0) return;
  b.hp -= dmg;
  const d = defOf(b);
  if (Math.random() < 0.3) burst(g, b.x + d.w / 2, b.y + d.h / 2, 3, causeIcon);
  if (b.hp <= 0) {
    destroyBuilding(g, b);
  }
}

function destroyBuilding(g: Game, b: Placed) {
  const d = defOf(b);
  g.buildings = g.buildings.filter((o) => o !== b);
  g.stats.destroyed++;
  burst(g, b.x + d.w / 2, b.y + d.h / 2, 14 * Math.max(d.w, d.h), "#ffb36b", 1.4);
  log(g, `${d.icon} ${d.name} разрушен!`, "#ff8484");
}

function filterNear(g: Game, x: number, y: number): boolean {
  // есть ли работающий воздухоочиститель в радиусе 3
  return g.buildings.some(
    (b) =>
      b.id === "filter" &&
      b.hasPower &&
      b.disabled <= 0 &&
      b.hp > 0 &&
      Math.hypot(b.x + 0.5 - (x + 0.5), b.y + 0.5 - (y + 0.5)) <= 3.2
  );
}

// ---------- бои ----------

function spawnAttacker(g: Game, kind: AttackerKind, count: number) {
  const P = {
    zombie: { hp: 20, dmg: 5, speed: 0.45 },
    robot: { hp: 34, dmg: 9, speed: 0.5 },
    alien: { hp: 28, dmg: 7, speed: 0.5 },
    looter: { hp: 14, dmg: 4, speed: 0.55 },
  }[kind];
  for (let i = 0; i < count; i++) {
    const side = rndInt(0, 3);
    let x = 0;
    let y = 0;
    if (side === 0) {
      x = rnd(0, GRID_W);
      y = -0.5;
    } else if (side === 1) {
      x = GRID_W + 0.5;
      y = rnd(0, GRID_H);
    } else if (side === 2) {
      x = rnd(0, GRID_W);
      y = GRID_H + 0.5;
    } else {
      x = -0.5;
      y = rnd(0, GRID_H);
    }
    g.attackers.push({
      kind,
      x,
      y,
      hp: P.hp,
      maxHp: P.hp,
      dmg: P.dmg,
      speed: P.speed,
    });
  }
}

function targetFor(g: Game, a: Attacker): Placed | null {
  // роботы предпочитают технику
  let best: Placed | null = null;
  let bestScore = Infinity;
  for (const b of g.buildings) {
    const d = defOf(b);
    let dx = b.x + d.w / 2 - a.x;
    let dy = b.y + d.h / 2 - a.y;
    let score = Math.hypot(dx, dy);
    if (a.kind === "robot" && (d.powerIn || d.powerOut)) score *= 0.6;
    if (score < bestScore) {
      bestScore = score;
      best = b;
    }
  }
  return best;
}

function baseCenter(g: Game): { x: number; y: number } {
  if (g.buildings.length === 0) return { x: GRID_W / 2, y: GRID_H / 2 };
  let sx = 0;
  let sy = 0;
  for (const b of g.buildings) {
    const d = defOf(b);
    sx += b.x + d.w / 2;
    sy += b.y + d.h / 2;
  }
  return { x: sx / g.buildings.length, y: sy / g.buildings.length };
}

function siegeStep(g: Game) {
  // турели стреляют
  const wt = g.buildings.some((b) => b.id === "watchtower" && b.hp > 0);
  for (const t of g.buildings) {
    const d = defOf(t);
    if (!d.turret || !t.hasPower || t.disabled > 0 || t.hp <= 0) continue;
    const range = wt ? 6 : 4;
    let target: Attacker | null = null;
    let bestD = Infinity;
    for (const a of g.attackers) {
      const dist = Math.hypot(a.x - (t.x + 0.5), a.y - (t.y + 0.5));
      if (dist <= range && dist < bestD) {
        bestD = dist;
        target = a;
      }
    }
    if (target) {
      const dmg = wt ? 15 : 12;
      target.hp -= dmg;
      g.shots.push({
        x1: t.x + 0.5,
        y1: t.y + 0.5,
        x2: target.x,
        y2: target.y,
        ttl: 6,
      });
      if (target.hp <= 0) {
        g.attackers = g.attackers.filter((a) => a !== target);
        g.stats.kills++;
        burst(g, target.x, target.y, 10, "#8ee38e");
      }
    }
  }

  // движение и атаки
  const center = baseCenter(g);
  const doomed: Attacker[] = [];
  for (const a of g.attackers) {
    const target = targetFor(g, a);
    const tx = target ? target.x + defOf(target).w / 2 : center.x;
    const ty = target ? target.y + defOf(target).h / 2 : center.y;
    const dx = tx - a.x;
    const dy = ty - a.y;
    const dist = Math.hypot(dx, dy);
    if (target && dist <= 1.25) {
      damage(g, target, a.dmg);
      continue;
    }
    if (!target && dist < 1.5) {
      doomed.push(a);
      continue;
    }
    const step = Math.min(a.speed, dist);
    const nx = a.x + (dx / dist) * step;
    const ny = a.y + (dy / dist) * step;
    const cellB = buildingAt(g, Math.floor(nx), Math.floor(ny));
    if (cellB) {
      damage(g, cellB, a.dmg);
    } else {
      a.x = nx;
      a.y = ny;
    }
  }
  if (doomed.length > 0) {
    killSettlers(g, doomed.length * 0.3, "siege");
  }
}

// ---------- удары по площади ----------

function impactAt(
  g: Game,
  cx: number,
  cy: number,
  dmgCenter: number,
  dmgRing: number,
  color: string
) {
  burst(g, cx, cy, 26, color, 2);
  g.flash = Math.max(g.flash, 0.35);
  g.shake = Math.max(g.shake, 0.5);
  for (const b of [...g.buildings]) {
    const d = defOf(b);
    const bx = b.x + d.w / 2;
    const by = b.y + d.h / 2;
    const dist = Math.hypot(bx - cx, by - cy);
    let dmg = 0;
    if (dist <= 1.2) dmg = dmgCenter;
    else if (dist <= 2.4) dmg = dmgRing;
    if (dmg > 0) {
      if (d.id === "bunker") dmg *= 0.15;
      if (d.id === "wall" && g.disaster.id === "quake") dmg *= 1.7;
      damage(g, b, dmg, color);
    }
  }
  killSettlers(g, dmgCenter * 0.028 + dmgRing * 0.012, "blast");
}

function randomTarget(g: Game): { x: number; y: number } {
  if (g.buildings.length > 0 && Math.random() < 0.7) {
    const b = g.buildings[rndInt(0, g.buildings.length - 1)];
    const d = defOf(b);
    return { x: b.x + d.w / 2, y: b.y + d.h / 2 };
  }
  return { x: rnd(1, GRID_W - 1), y: rnd(1, GRID_H - 1) };
}

// ---------- производство и потребление ----------

function farmMult(g: Game): number {
  if (g.disaster.id === "blizzard") return 0.6;
  if (g.disaster.id === "collapse") return 0.5;
  return 1;
}

function stockCap(g: Game): number {
  return 120 + 60 * g.buildings.filter((b) => b.id === "storage" && b.hp > 0).length;
}

function economy(g: Game) {
  let food = 0;
  let water = 0;
  for (const b of g.buildings) {
    const d = defOf(b);
    if (d.food && b.hp > 0) {
      const m = submerged(g, b) ? 0 : farmMult(g);
      food += d.food * m;
      b.produced += d.food * m;
    }
    if (d.water && b.hp > 0) {
      const ok = !(g.disaster.id === "flood" && submerged(g, b));
      if (ok) {
        water += d.water;
        b.produced += d.water;
      }
    }
  }
  g.stats.producedFood += food;
  g.stats.producedWater += water;
  const cap = stockCap(g);
  g.food = Math.min(cap, g.food + food);
  g.water = Math.min(cap, g.water + water);

  const need = g.pop * 0.25 * (g.disaster.id === "blizzard" ? 1.25 : 1);
  g.food -= need;
  g.water -= need;
  if (g.food < 0) {
    killSettlers(g, (-g.food / Math.max(need, 1)) * g.pop * 0.07, "hunger");
    g.food = 0;
    if (g.tick % 5 === 0) log(g, "Еда закончилась! Люди голодают.", "#ff8484");
  }
  if (g.water < 0) {
    killSettlers(g, (-g.water / Math.max(need, 1)) * g.pop * 0.09, "thirst");
    g.water = 0;
    if (g.tick % 5 === 0) log(g, "Вода закончилась! Люди погибают от жажды.", "#ff8484");
  }
}

// ---------- симуляция: один тик ----------

export function simTick(g: Game) {
  if (g.phase !== "survival") return;
  g.tick++;
  computePower(g);

  // затухание эффектов
  g.flash *= 0.8;
  g.shake *= 0.85;
  for (const b of g.buildings) if (b.disabled > 0) b.disabled--;

  economy(g);
  ambient(g);

  switch (g.disaster.id) {
    case "zombies":
      simZombies(g);
      break;
    case "nuclear":
      simNuclear(g);
      break;
    case "flood":
      simFlood(g);
      break;
    case "meteor":
      simMeteor(g);
      break;
    case "pandemic":
      simPandemic(g);
      break;
    case "robots":
      simRobots(g);
      break;
    case "collapse":
      simCollapse(g);
      break;
    case "blizzard":
      simBlizzard(g);
      break;
    case "locusts":
      simLocusts(g);
      break;
    case "fog":
      simFog(g);
      break;
    case "aliens":
      simAliens(g);
      break;
    case "quake":
      simQuake(g);
      break;
  }

  // частицы
  for (const p of g.particles) {
    p.x += p.vx;
    p.y += p.vy;
    if (p.grav) p.vy += p.grav;
    p.ttl--;
  }
  g.particles = g.particles.filter((p) => p.ttl > 0);
  for (const s of g.shots) s.ttl--;
  g.shots = g.shots.filter((s) => s.ttl > 0);
  for (const w of g.warnings) w.ttl--;
  g.warnings = g.warnings.filter((w) => w.ttl > 0);

  checkEnd(g);
}

function ambient(g: Game) {
  const d = g.disaster.id;
  if (d === "blizzard") {
    for (let i = 0; i < 8; i++)
      g.particles.push({
        x: rnd(0, GRID_W),
        y: rnd(-0.5, GRID_H),
        vx: rnd(-0.25, -0.05),
        vy: rnd(0.08, 0.22),
        ttl: rndInt(30, 60),
        ttl0: 60,
        color: "#e8f4ff",
        size: rnd(1.5, 3),
        kind: "snow",
      });
  } else if (d === "flood") {
    for (let i = 0; i < 10; i++)
      g.particles.push({
        x: rnd(0, GRID_W),
        y: rnd(-0.5, 0),
        vx: rnd(-0.05, 0.05),
        vy: rnd(0.3, 0.5),
        ttl: rndInt(25, 40),
        ttl0: 40,
        color: "#7cc4ff",
        size: rnd(1.5, 2.5),
        kind: "rain",
      });
  } else if (d === "nuclear" && g.tick >= 5) {
    for (let i = 0; i < 4; i++)
      g.particles.push({
        x: rnd(0, GRID_W),
        y: rnd(-0.5, GRID_H),
        vx: rnd(-0.05, 0.05),
        vy: rnd(0.02, 0.08),
        ttl: rndInt(30, 55),
        ttl0: 55,
        color: "#d6ff5e",
        size: rnd(1.5, 3),
        kind: "dust",
      });
  } else if (d === "meteor" && Math.random() < 0.6) {
    g.particles.push({
      x: rnd(0, GRID_W),
      y: rnd(-1, 0),
      vx: rnd(0.12, 0.25),
      vy: rnd(0.25, 0.4),
      ttl: rndInt(18, 30),
      ttl0: 30,
      color: "#ffb36b",
      size: rnd(2, 4),
      kind: "streak",
    });
  }
}

// ---------- бедствия ----------

function simZombies(g: Game) {
  if (g.tick % 4 === 0) {
    const n = rndInt(2, 3);
    spawnAttacker(g, "zombie", n);
    if (g.tick % 12 === 0) log(g, "Стая мертвецов приближается!", "#ff9c6e");
  }
  siegeStep(g);
}

function simNuclear(g: Game) {
  if (g.tick === 2 || g.tick === 4) {
    const t = randomTarget(g);
    impactAt(g, t.x, t.y, 70, 40, "#fff3a1");
    log(g, "☢️ ЯДЕРНЫЙ УДАР! Укройтесь!", "#ff5f5f");
    g.flash = 1;
    g.shake = 1;
  }
  if (g.tick >= 5) {
    // радиация
    for (const b of g.buildings) {
      const d = defOf(b);
      if (d.id === "bunker") continue;
      let dmg = 1.6;
      if (filterNear(g, b.x, b.y)) dmg *= 0.2;
      damage(g, b, dmg, "#d6ff5e");
    }
    const cap = shelterCap(g);
    const unprotected = Math.max(0, g.pop - cap);
    let rate = 0.055;
    if (anyPowered(g, "lab")) rate *= 0.4;
    killSettlers(g, unprotected * rate, "radiation");
    if (g.tick === 6)
      log(g, "Радиация! Люди без укрытий получают дозу.", "#ffd76e");
  }
}

function simFlood(g: Game) {
  if (g.tick >= 2 && g.waterLevel < 8) {
    g.waterLevel = Math.min(8, g.waterLevel + 0.42);
    const rows = submergedRows(g);
    if (rows !== Math.floor(g.waterLevel - 0.42)) {
      log(g, `🌊 Вода затопила ${rows} ряд(ов) снизу.`, "#6ec1ff");
    }
  }
  for (const b of [...g.buildings]) {
    if (!submerged(g, b)) continue;
    const d = defOf(b);
    if (d.id === "bunker") continue;
    if (d.id === "farm") {
      destroyBuilding(g, b);
      continue;
    }
    damage(g, b, d.id === "shelter" ? 10 : 6, "#6ec1ff");
  }
  let cap = 0;
  for (const b of g.buildings) {
    const d = defOf(b);
    if (!d.shelter || b.hp <= 0) continue;
    if (d.id === "shelter" && submerged(g, b)) continue;
    cap += d.shelter;
  }
  const unprotected = Math.max(0, g.pop - cap);
  killSettlers(g, unprotected * 0.09 + (Math.random() < 0.25 ? 1 : 0), "drown");
}

function simMeteor(g: Game) {
  if (g.tick >= 4 && g.tick % 3 === 0) {
    const n = rndInt(1, 2);
    for (let i = 0; i < n; i++) {
      const t = randomTarget(g);
      g.warnings.push({ x: t.x, y: t.y, r: 1.5, ttl: 2, kind: "meteor" });
    }
  }
  for (const w of [...g.warnings]) {
    if (w.ttl === 1 && w.kind === "meteor") {
      impactAt(g, w.x, w.y, 38, 18, "#ff8c5a");
    }
  }
}

function simPandemic(g: Game) {
  if (g.tick === 1) {
    g.infected = Math.max(2, Math.round(g.pop * 0.2));
    log(g, `🦠 Заражено поселенцев: ${g.infected}`, "#ff9ce8");
  }
  const med = anyPowered(g, "medbay");
  const lab = anyPowered(g, "lab");
  if (g.infected > 0) {
    const newInf = g.infected * 0.16 * (med ? 0.4 : 1) * (lab ? 0.1 : 1);
    const deaths = g.infected * 0.055 * (med ? 0.4 : 1);
    killSettlers(g, deaths, "disease");
    g.infected = Math.min(g.pop, g.infected + newInf - deaths * 0.5);
    if (g.infected < 0) g.infected = 0;
    if (g.tick % 6 === 0)
      log(g, `Болезнь: заражено ~${Math.round(g.infected)} чел.`, "#ff9ce8");
  }
  if (lab) {
    g.cure++;
    if (g.cure === 5) log(g, "🧪 Лаборатория: лекарство наполовину готово!", "#9cf5b8");
    if (g.cure >= 10 && !g.stats.cureDone) {
      g.stats.cureDone = true;
      g.infected = 0;
      log(g, "💊 ЛЕКАРСТВО ГОТОВО! Эпидемия остановлена!", "#9cf5b8");
      burst(g, GRID_W / 2, GRID_H / 2, 30, "#9cf5b8", 1.6);
    }
  }
}

function simRobots(g: Game) {
  if (g.tick === 9 || g.tick === 17) {
    for (const b of g.buildings) {
      const d = defOf(b);
      if (d.powerIn || d.powerOut) b.disabled = 3;
    }
    g.flash = 0.7;
    log(g, "⚡ ЭМИ-ИМПУЛЬС! Электроника отключена!", "#ffd76e");
  }
  if (g.tick % 4 === 0) {
    spawnAttacker(g, "robot", 2);
    if (g.tick % 12 === 0) log(g, "Дроны штурмуют базу!", "#ff9c6e");
  }
  siegeStep(g);
}

function simCollapse(g: Game) {
  if (g.tick % 5 === 0) {
    spawnAttacker(g, "looter", rndInt(2, 3));
    if (g.tick % 10 === 0) log(g, "Рейд мародёров!", "#ff9c6e");
  }
  if (g.tick % 6 === 0) {
    const storages = g.buildings.filter((b) => b.id === "storage" && b.hp > 0).length;
    const steal = Math.max(2, 12 - storages * 3);
    g.food = Math.max(0, g.food - steal);
    g.water = Math.max(0, g.water - steal);
    log(g, `🦹 Мародёры украли припасы (−${steal})`, "#ff9c6e");
  }
  siegeStep(g);
}

function simBlizzard(g: Game) {
  let cap = shelterCap(g);
  const gens = g.buildings.filter(
    (b) => b.id === "generator" && b.hp > 0 && b.disabled <= 0
  ).length;
  cap += gens * 7;
  const unprotected = Math.max(0, g.pop - cap);
  killSettlers(g, unprotected * 0.07, "frost");
  for (const b of g.buildings) {
    const d = defOf(b);
    if (d.id === "bunker") continue;
    damage(g, b, 0.6, "#bfe8ff");
  }
  if (g.tick === 4) log(g, "❄️ Мороз усиливается! Укройте людей.", "#a8dadc");
}

function simLocusts(g: Game) {
  const farms = g.buildings.filter((b) => b.id === "farm" && b.hp > 0);
  if (farms.length > 0) {
    // стая выедает до двух ферм за тик — больше ферм = больше шансов
    const targets = farms.sort(() => Math.random() - 0.5).slice(0, 2);
    for (const f of targets) {
      damage(g, f, 16, "#80b918");
      burst(g, f.x + 0.5, f.y + 0.5, 6, "#b8e05a");
    }
    const storages = g.buildings.filter((b) => b.id === "storage" && b.hp > 0).length;
    const eat = Math.max(0.5, 2.5 - storages * 0.8);
    g.food = Math.max(0, g.food - eat);
    if (g.tick === 2) log(g, "🦗 Саранча пожирает посевы!", "#ff9c6e");
  } else if (!g.swarmGone) {
    g.swarmGone = true;
    log(g, "Саранча опустошила поля и улетела.", "#cfcfcf");
  }
  if (g.tick === 14) {
    spawnAttacker(g, "looter", 3);
    log(g, "🦹 Мародёры воспользовались хаосом!", "#ff9c6e");
  }
}

function simFog(g: Game) {
  if (g.tick >= 2 && g.fogCol < GRID_W - 2) {
    g.fogCol += 0.3;
    const cols = Math.floor(g.fogCol);
    if (cols !== Math.floor(g.fogCol - 0.3) && cols % 2 === 0) {
      log(g, `☣️ Туман накрыл ${cols} колонн слева.`, "#95d5b2");
    }
  }
  const lab = anyPowered(g, "lab");
  for (const b of g.buildings) {
    const d = defOf(b);
    if (!fogged(g, b)) continue;
    let dmg = 2.4;
    if (filterNear(g, b.x, b.y)) dmg *= 0.2;
    if (lab) dmg *= 0.35;
    if (d.id === "bunker") dmg *= 0.1;
    damage(g, b, dmg, "#95d5b2");
  }
  let cap = shelterCap(g);
  const filters = g.buildings.filter(
    (b) => b.id === "filter" && b.hasPower && b.disabled <= 0 && b.hp > 0
  ).length;
  cap += filters * 10;
  let unprotected = Math.max(0, g.pop - cap);
  let rate = 0.09;
  if (lab) rate *= 0.35;
  killSettlers(g, unprotected * rate, "poison");
}

function simAliens(g: Game) {
  if (g.tick < 15) {
    if (g.tick % 3 === 0) {
      const t = randomTarget(g);
      g.warnings.push({ x: t.x, y: t.y, r: 1.3, ttl: 2, kind: "beam" });
    }
    for (const w of [...g.warnings]) {
      if (w.ttl === 1 && w.kind === "beam") {
        impactAt(g, w.x, w.y, 50, 20, "#c77dff");
        log(g, "👽 Лучевая бомбардировка!", "#c77dff");
      }
    }
    // НЛО пролетают
    if (Math.random() < 0.7)
      g.particles.push({
        x: -1,
        y: rnd(0.5, 3),
        vx: rnd(0.3, 0.5),
        vy: rnd(-0.05, 0.05),
        ttl: rndInt(40, 60),
        ttl0: 60,
        color: "#c77dff",
        size: 10,
        kind: "ufo",
      });
  } else {
    if ((g.tick - 15) % 3 === 0) {
      spawnAttacker(g, "alien", 2);
      if ((g.tick - 15) % 9 === 0)
        log(g, "Десант пришельцев высадился!", "#c77dff");
    }
    siegeStep(g);
  }
}

function simQuake(g: Game) {
  if (g.tick % 3 === 0) {
    const t = randomTarget(g);
    const cx = Math.round(t.x) + rndInt(-1, 1);
    const cy = Math.round(t.y) + rndInt(-1, 1);
    for (let x = cx; x < cx + 2; x++)
      for (let y = cy; y < cy + 3; y++) {
        const b = buildingAt(g, x, y);
        if (!b) continue;
        const d = defOf(b);
        let dmg = 26;
        if (d.id === "wall") dmg *= 1.7;
        if (d.id === "bunker") dmg *= 0.1;
        damage(g, b, dmg, "#c9ada7");
      }
    const spill = 0.08;
    g.food = Math.max(0, g.food - g.food * spill);
    g.water = Math.max(0, g.water - g.water * spill);
    g.shake = Math.max(g.shake, 0.8);
    if (g.tick % 6 === 0) log(g, "🏚️ Новый толчок! Конструкции трещат.", "#ff9c6e");
  }
}

// ---------- завершение ----------

function checkEnd(g: Game) {
  if (g.pop <= 0.5) {
    finish(g, "Никто не выжил");
    return;
  }
  if (g.tick >= g.disaster.duration) {
    finish(g, "Бедствие закончилось");
  }
}

export interface Results {
  title: string;
  subtitle: string;
  stars: number;
  survivors: number;
  survivorsPct: number;
  casualties: number;
  kills: number;
  destroyed: number;
  moneyLeft: number;
  score: number;
  breakdown: { text: string; good: boolean }[];
}

export function finish(g: Game, reason: string): Results {
  g.phase = "over";
  g.ended = reason;
  const survivors = Math.max(0, Math.round(g.pop));
  const pct = survivors / g.pop0;

  // спасатели
  const radio = g.buildings.some(
    (b) => b.id === "radio" && b.hasPower && b.hp > 0 && b.disabled <= 0
  );
  if (radio && survivors > 0) {
    g.stats.rescue = Math.min(6, Math.max(2, Math.round(survivors * 0.2)));
    log(g, "📡 Радиостанция вызвала спасателей!", "#9cf5b8");
  }

  let score = Math.round(
    pct * 800 +
      g.money * 0.3 +
      g.buildings.length * 8 +
      g.stats.kills * 2 +
      g.stats.rescue * 15 +
      (g.stats.cureDone ? 60 : 0)
  );
  if (survivors === 0) score = 0;
  let stars = 0;
  if (pct >= 0.9) stars = 3;
  else if (pct >= 0.6) stars = 2;
  else if (pct >= 0.3) stars = 1;

  let title: string;
  let subtitle: string;
  if (survivors === 0) {
    title = "Никто не выжил";
    subtitle = "Бедствие оказалось сильнее. Попробуйте другую тактику.";
  } else if (stars === 3) {
    title = "Легендарное выживание!";
    subtitle = "Почти все поселенцы целы. Вы гений выживания.";
  } else if (stars === 2) {
    title = "Бастион устоял!";
    subtitle = "Большая часть группы спасена. Хорошая работа.";
  } else if (stars === 1) {
    title = "Есть выжившие";
    subtitle = "Цена была высока, но люди остались живы.";
  } else {
    title = "Едва выжили…";
    subtitle = "Кое-кто уцелел, но это чудо, а не победа.";
  }

  const breakdown: { text: string; good: boolean }[] = [];
  const ck = g.stats.causeKill;
  const deaths = (k: string) => Math.round(ck[k] || 0);
  if (g.stats.kills > 0)
    breakdown.push({ text: `Турели уничтожили врагов: ${g.stats.kills}`, good: true });
  if (shelterCap(g) > 0)
    breakdown.push({
      text: `Убежища вместимостью ${shelterCap(g)} чел. защитили людей`,
      good: true,
    });
  if (g.stats.cureDone)
    breakdown.push({ text: "Лаборатория изобрела лекарство", good: true });
  if (g.stats.rescue > 0)
    breakdown.push({
      text: `Спасатели эвакуировали ${g.stats.rescue} выживших`,
      good: true,
    });
  if (deaths("hunger") >= 1)
    breakdown.push({ text: `Голод унёс ${deaths("hunger")} жизней`, good: false });
  if (deaths("thirst") >= 1)
    breakdown.push({ text: `Жажда унёсла ${deaths("thirst")} жизней`, good: false });
  if (deaths("blast") >= 1)
    breakdown.push({ text: `Взрывы и удары: ${deaths("blast")} погибших`, good: false });
  if (deaths("siege") >= 1)
    breakdown.push({ text: `Атаки: ${deaths("siege")} погибших`, good: false });
  if (deaths("radiation") >= 1)
    breakdown.push({ text: `Радиация: ${deaths("radiation")} погибших`, good: false });
  if (deaths("frost") >= 1)
    breakdown.push({ text: `Холод: ${deaths("frost")} погибших`, good: false });
  if (deaths("poison") >= 1)
    breakdown.push({ text: `Отравление: ${deaths("poison")} погибших`, good: false });
  if (deaths("disease") >= 1)
    breakdown.push({ text: `Болезнь: ${deaths("disease")} погибших`, good: false });
  if (deaths("drown") >= 1)
    breakdown.push({ text: `Затопление: ${deaths("drown")} погибших`, good: false });
  if (g.stats.destroyed > 0)
    breakdown.push({ text: `Построек разрушено: ${g.stats.destroyed}`, good: false });

  const res: Results = {
    title,
    subtitle,
    stars,
    survivors,
    survivorsPct: pct,
    casualties: g.pop0 - survivors,
    kills: g.stats.kills,
    destroyed: g.stats.destroyed,
    moneyLeft: g.money,
    score,
    breakdown,
  };
  g.results = res;
  return res;
}

// ---------- баланс: оценка бюджета ----------

export function randomBudget(): number {
  return 500 + rndInt(0, 10) * 100;
}

export function randomDisaster(): DisasterDef {
  return DISASTERS[rndInt(0, DISASTERS.length - 1)];
}
