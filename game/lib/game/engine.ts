// ============================================================
// Движок: мир side-view, физика, строительство, симуляция бедствий
// 1 клетка = 10 см (M2T = 10 клеток в метре). Y растёт вниз.
// ============================================================
import {
  DEFS, DISASTERS, FRAME_IDS, FRANGIBLE, ITEMS, M2T, MONEY_SOURCES, PIPE_M_PRICE, PREP_DAYS, PROP_IDS, STRUCT_IDS, T, TILE, WORLD_H, WORLD_W,
  WIRE_M_PRICE, fmtWeight,
} from "./data";
import type { DisasterDef, ItemId, TileDef } from "./data";

export const DAY_LEN = 90; // секунд на игровые сутки (при скорости 1x)
const GRAV = 340;
const JUMP_V = 122;
const REACH = 62; // 6.2 м
export { REACH };
const WALK_V = 46; // скорость ходьбы игрока
const CLIMB_V = 32; // скорость по лестнице

// ---------- клеточные величины (10 см) ----------
// масса клетки, кг (плотность × 0.001 м³)
export const cellMass = (id: number): number => {
  const d = DEFS[id];
  const m = d?.mass ?? 0;
  return d?.unit === "cell" ? m : m / 1000;
};
// несущая способность клетки, кг (сечение 10 см: ÷100 от блока 1 м³)
export const cellCap = (d: TileDef): number => {
  const c = d.cap ?? 0;
  return d.unit === "cell" ? c : c / 100;
};
const spanCells = (id: number): number => {
  const d = DEFS[id];
  const s = d?.span ?? 0;
  return d?.unit === "cell" ? s : s * M2T;
};
const cellHp = (id: number): number => {
  const d = DEFS[id];
  return d?.unit === "cell" ? d.hp : d.hp / 10;
};
const cellShield = (id: number): number => {
  const d = DEFS[id];
  return d?.unit === "cell" ? (d.shield ?? 0) : (d.shield ?? 0) / 10;
};
const isFrame = (id: number): boolean => FRAME_IDS.has(id);
const isProp = (id: number): boolean => PROP_IDS.has(id);

// быстрая таблица "несущая клетка" для структурного расчёта (без мета-lookup):
// рама (двери/люк) не несёт, подпорки несут несмотря на проходимость
const CARRY_FLAG = new Uint8Array(64);
function buildCarryTable() {
  for (let id = 0; id < 64; id++) {
    const d = DEFS[id];
    if (!d) continue;
    CARRY_FLAG[id] = !FRAME_IDS.has(id) && (d.solid || PROP_IDS.has(id)) ? 1 : 0;
  }
}
buildCarryTable();

// ---------- типы ----------
export interface DeviceMeta {
  open?: boolean;
  fuel?: number; // дней работы генератора
  on?: boolean;
  water?: number; // литры
  food?: number; // сут. запасов
  burn?: number; // накопитель расхода дров
  pair?: number; // индекс второй клетки двери
  top?: number;
  root?: number; // корневая клетка многозачеркового устройства
  cells?: number[]; // все клетки устройства (только в корне)
}

export interface Player {
  x: number; y: number; vx: number; vy: number;
  onGround: boolean; facing: number;
  hp: number; hunger: number; thirst: number; warm: number; dose: number;
  breath: number; sick: boolean;
  medCd: number; eatCd: number; drinkCd: number;
  anim: number; swing: number; hurtT: number;
}

export interface Enemy {
  kind: "zombie" | "robot" | "raider";
  x: number; y: number; vx: number; vy: number;
  hp: number; maxhp: number; onGround: boolean;
  meleeCd: number; shootCd: number; anim: number;
  tBreak: number; breakIdx: number; despawn: number;
  stun: number; // оглушение после попадания/спотыкания
  kbx: number; // отбрасывание (гаснет со временем)
  noLosT: number; // сколько секунд цель не видна
  wanderT: number; wanderDir: number; // бродяжничество
  shamble: number; // индивидуальная скорость/шаткость
}

export type BuildMode = "build" | "dig" | "wire" | "pipe";

export interface Bullet { x: number; y: number; vx: number; vy: number; life: number; enemy: boolean; dmg: number; }
export interface Meteor { x: number; y: number; vx: number; vy: number; }
export interface Particle {
  x: number; y: number; vx: number; vy: number; life: number; max: number;
  kind: "smoke" | "fire" | "dust" | "ash" | "rain" | "snow" | "spark" | "blood" | "bubble" | "gas" | "flash";
  size: number;
}
export interface Msg { id: number; text: string; kind: "info" | "warn" | "good" | "bad" | "radio" | "news"; t: number; }

export interface Game {
  W: number; H: number;
  tiles: Uint8Array;
  mount: Uint8Array; // крепёж (кабель, лампа, аптечка, радио) — не занимает клетку
  placed: Set<number>; // клетки, заполненные игроком (учёт в нагрузках)
  hpArr: Float32Array;
  meta: Map<number, DeviceMeta>;
  topO: Int16Array; // первый ряд, блокирующий небо, в столбце
  surf: Int16Array; // исходная высота поверхности
  water: Uint8Array;
  floodLevel: number;
  floodStage: "none" | "rise" | "hold" | "recede" | "done";
  player: Player;
  money: number;
  inv: Record<string, number>;
  sel: string;
  phase: "prep" | "surv" | "over";
  win: boolean;
  cause: string;
  lastHurt: string;
  day: number;
  tod: number;
  disaster: DisasterDef;
  priceMul: number;
  enemies: Enemy[];
  bullets: Bullet[];
  meteors: Meteor[];
  parts: Particle[];
  powered: Set<number>;
  vented: Set<number>; // фильтры с воздуховодом до открытого неба
  roomCells: Set<number>;
  sealed: boolean;
  filterOk: boolean;
  dirtySeal: boolean;
  dirtyPower: boolean;
  mode: BuildMode; // режим строительства
  autoJump: boolean;
  route: { x0: number; y0: number; tx: number; ty: number; cells: number[] } | null; // прокладка кабеля/трубы: точка → цель
  layCut: { x: number; y: number; t: number } | null; // место, где кончились деньги на трассе
  dig: { idx: number; t: number; need: number; mount?: boolean; mountWire?: boolean; mountPipe?: boolean } | null;
  collapsing: boolean; // идёт обвал (защита от рекурсии)
  structDirty: boolean; // нужен глобальный пересчёт конструкции (опоры/нагрузка)
  structT: number; // таймер отложенного пересчёта (мир большой — считаем не чаще раза в 0.25 с)
  loadArr: Float32Array; // глобальный расчёт: суммарный вес, который несёт клетка (кг)
  spanDist: Int16Array; // глобальный расчёт: расстояние до опоры (-1 — не держится)
  rect: { x0: number; y0: number; x1: number; y1: number } | null; // растягиваемый прямоугольник стройки
  tileVer: number; // версия мира (счётчик изменений)
  dirtyChunks: Set<number>; // чанки рендера, требующие перезапекания (номер = cy*64+cx)
  cam: { x: number; y: number; z: number };
  shake: number;
  msgs: Msg[];
  msgId: number;
  input: {
    l: boolean; r: boolean; u: boolean; d: boolean; uPrev: boolean;
    jumpBuffer: number; jumpCoyote: number;
    mx: number; my: number; cw: number; ch: number;
    mouseDown: boolean; rDown: boolean;
    wx?: number; wy?: number;
  };
  timers: {
    netT: number; waterT: number; zombT: number; meteorT: number;
    raidNext: number; raidWarned: boolean; robotSquadT: number; quakeT: number;
  };
  radLevel: number;
  outTemp: number;
  sleep: boolean;
  stats: { dug: number; placed: number; kills: number; spent: number; eaten: number; dmg: number };
  time: number;
}

// ---------- вспомогательные ----------
const idxOf = (x: number, y: number) => y * WORLD_W + x;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const irnd = (a: number, b: number) => Math.floor(rnd(a, b + 1));

export function tileAt(g: Game, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= g.W || y >= g.H) return T.BEDROCK;
  return g.tiles[idxOf(x, y)];
}
export function isSolid(g: Game, i: number): boolean {
  const id = g.tiles[i];
  const d = DEFS[id];
  if (!d.solid) return false;
  if (id === T.DOOR || id === T.STEELDOOR || id === T.HATCH) return !doorOpen(g, i);
  return true;
}
export function doorOpen(g: Game, i: number): boolean {
  const m = g.meta.get(i);
  if (m?.root !== undefined) return g.meta.get(m.root)?.open ?? false;
  return m?.open ?? false;
}
export function isAirtight(g: Game, i: number): boolean {
  const id = g.tiles[i];
  const d = DEFS[id];
  if (!d.airtight) return false;
  if (id === T.DOOR || id === T.STEELDOOR || id === T.HATCH) return !doorOpen(g, i);
  return true;
}
export function isSky(g: Game, x: number, y: number): boolean {
  if (x < 0 || x >= g.W) return true;
  return y < g.topO[x];
}
export function surfaceY(g: Game, x: number): number {
  const xx = clamp(Math.round(x), 0, g.W - 1);
  for (let y = 0; y < g.H; y++) if (isSolid(g, idxOf(xx, y))) return y;
  return g.H - 1;
}

export function pushMsg(g: Game, text: string, kind: Msg["kind"] = "info") {
  g.msgs.push({ id: g.msgId++, text, kind, t: g.time });
  if (g.msgs.length > 60) g.msgs.splice(0, g.msgs.length - 60);
}

function markDirty(g: Game, x: number, y: number) {
  // клетка + 4 соседа: фаски соседних блоков пекутся в соседние чанки
  for (let k = 0; k < 5; k++) {
    const nx = x + (k === 1 ? 1 : k === 2 ? -1 : 0);
    const ny = y + (k === 3 ? 1 : k === 4 ? -1 : 0);
    if (nx < 0 || ny < 0 || nx >= g.W || ny >= g.H) continue;
    g.dirtyChunks.add((ny >> 5) * 64 + (nx >> 5));
  }
}

function recomputeColumn(g: Game, x: number) {
  let found = g.H;
  for (let y = 0; y < g.H; y++) {
    const id = g.tiles[idxOf(x, y)];
    if (DEFS[id].solid || id === T.GLASS || id === T.TREE) { found = y; break; }
  }
  const old = g.topO[x];
  if (old === found) return;
  g.topO[x] = found;
  // фон пещер рисуется от topO вниз: при смене границы меняются только чанки
  // между старой и новой отметкой
  const cx = x >> 5;
  for (let cy = Math.min(old, found) >> 5, e = Math.max(old, found) >> 5; cy <= e; cy++)
    g.dirtyChunks.add(cy * 64 + cx);
}

// ---------- генерация мира ----------
function genWorld(g: Game) {
  const noise = new Array<number>(g.W).fill(0);
  const oct = (freq: number, amp: number) => {
    const seed = Math.random() * 1000;
    for (let x = 0; x < g.W; x++) {
      noise[x] += Math.sin((x + seed) * freq) * amp + Math.sin((x + seed) * freq * 2.7 + 1.3) * amp * 0.4;
    }
  };
  oct(0.005, 32); oct(0.013, 16); oct(0.031, 7);
  for (let x = 0; x < g.W; x++) {
    const hy = Math.round(340 + noise[x]);
    g.surf[x] = hy;
    for (let y = hy; y < g.H; y++) {
      const depth = y - hy;
      let id: number = T.STONE;
      if (depth === 0) id = T.GRASS;
      else if (depth < 50 + (x % 30)) id = T.DIRT;
      if (y >= g.H - 20) id = T.BEDROCK;
      g.tiles[idxOf(x, y)] = id;
      g.hpArr[idxOf(x, y)] = cellHp(id);
    }
  }
  // пещеры
  for (let n = 0; n < 140; n++) {
    const cx = irnd(100, g.W - 110);
    const cy = irnd(480, g.H - 80);
    const r = rnd(16, 34);
    for (let y = Math.floor(cy - r); y <= cy + r; y++)
      for (let x = Math.floor(cx - r * 1.5); x <= cx + r * 1.5; x++) {
        if (x < 20 || y < 20 || x >= g.W - 20 || y >= g.H - 20) continue;
        if (tileAt(g, x, y) === T.BEDROCK) continue;
        const dx = (x - cx) / (r * 1.5), dy = (y - cy) / r;
        if (dx * dx + dy * dy <= 1) g.tiles[idxOf(x, y)] = T.AIR;
      }
  }
  // деревья: ствол + пышная КРУГЛАЯ крона — гладкий эллипс с чуть рваной кромкой
  // (шум по решётке 3×3 клетки), без щели посередине
  for (let x = 60; x < g.W - 60; x++) {
    if (Math.random() >= 0.11) continue;
    const hy = g.surf[x];
    if (tileAt(g, x, hy) !== T.GRASS) continue;
    const h = irnd(40, 70);
    let ok = true;
    for (let y = hy - h - 40; y < hy; y++) if (tileAt(g, x, y) !== T.AIR) ok = false;
    if (!ok) continue;
    for (let y = hy - h; y < hy; y++) { g.tiles[idxOf(x, y)] = T.TREE; g.hpArr[idxOf(x, y)] = cellHp(T.TREE); }
    const cy0 = hy - h - 9;
    const rx = irnd(19, 27), ry = irnd(13, 18);
    const ph = Math.random() * 100;
    for (let dy = -ry - 6; dy <= ry + 6; dy++)
      for (let dx = -rx - 6; dx <= rx + 6; dx++) {
        const lx = x + dx, ly = cy0 + dy;
        if (lx < 0 || ly < 0 || lx >= g.W || ly >= g.H) continue;
        if (tileAt(g, lx, ly) !== T.AIR) continue; // ствол и чужие кроны не затираем
        const e = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry);
        const nz = Math.abs(Math.sin((Math.floor(lx / 3) * 12.9898 + Math.floor(ly / 3) * 78.233 + ph) * 43758.5453) % 1);
        if (e <= 0.8 + nz * 0.28) {
          g.tiles[idxOf(lx, ly)] = T.LEAF;
          g.hpArr[idxOf(lx, ly)] = cellHp(T.LEAF);
        }
      }
  }
  for (let x = 0; x < g.W; x++) recomputeColumn(g, x);
}

// ---------- создание игры ----------
export function createGame(): Game {
  const g: Game = {
    W: WORLD_W, H: WORLD_H,
    tiles: new Uint8Array(WORLD_W * WORLD_H),
    mount: new Uint8Array(WORLD_W * WORLD_H),
    placed: new Set<number>(),
    hpArr: new Float32Array(WORLD_W * WORLD_H),
    meta: new Map(),
    topO: new Int16Array(WORLD_W),
    surf: new Int16Array(WORLD_W),
    water: new Uint8Array(WORLD_W * WORLD_H),
    structDirty: true,
    loadArr: new Float32Array(WORLD_W * WORLD_H),
    spanDist: new Int16Array(WORLD_W * WORLD_H),
    floodLevel: -1,
    floodStage: "none",
    player: {
      x: 0, y: 0, vx: 0, vy: 0, onGround: false, facing: 1,
      hp: 100, hunger: 85, thirst: 85, warm: 80, dose: 0, breath: 1,
      sick: false, medCd: 0, eatCd: 0, drinkCd: 0, anim: 0, swing: 0, hurtT: 0,
    },
    money: 0, inv: {}, sel: "hand",
    phase: "prep", win: false, cause: "", lastHurt: "",
    day: 0, tod: 0.35,
    disaster: DISASTERS[0],
    priceMul: 1,
    enemies: [], bullets: [], meteors: [], parts: [],
    powered: new Set(), vented: new Set(), roomCells: new Set(),
    sealed: false, filterOk: false,
    dirtySeal: true, dirtyPower: true,
    mode: "build", autoJump: false,
    route: null,
    layCut: null,
    dig: null,
    collapsing: false,
    structT: 0,
    cam: { x: 0, y: 0, z: 0.3 },
    rect: null,
    tileVer: 0,
    dirtyChunks: new Set(),
    shake: 0,
    msgs: [], msgId: 0,
    input: { l: false, r: false, u: false, d: false, uPrev: false, jumpBuffer: 0, jumpCoyote: 0, mx: 0, my: 0, cw: 800, ch: 600, mouseDown: false, rDown: false },
    timers: { netT: 0, waterT: 0, zombT: 0, meteorT: 0, raidNext: 0, raidWarned: false, robotSquadT: 0, quakeT: 0 },
    radLevel: 0, outTemp: 14,
    sleep: false,
    stats: { dug: 0, placed: 0, kills: 0, spent: 0, eaten: 0, dmg: 0 },
    time: 0,
  };
  genWorld(g);
  g.disaster = DISASTERS[irnd(0, DISASTERS.length - 1)];
  g.money = irnd(900, 2600) * 1000;
  const src = MONEY_SOURCES[irnd(0, MONEY_SOURCES.length - 1)];
  const cx = Math.floor(g.W / 2) + irnd(-80, 80);
  g.player.x = cx + 0.5;
  g.player.y = surfaceY(g, cx) - 22;
  g.cam.x = g.player.x; g.cam.y = g.player.y - 10;
  pushMsg(g, `СРОЧНО: ${g.disaster.news[0]}`, "news");
  pushMsg(g, `Ресурсный резерв — ${g.money.toLocaleString("ru-RU")} ₽ (${src}).`, "good");
  pushMsg(g, `До бедствия ${PREP_DAYS} дней. Возводите убежище! (B — снабжение, H — инструкция)`, "warn");
  pushMsg(g, "Z — строительство · X — копание. Кабель и воздуховод прокладываются выбранным инструментом.", "info");
  return g;
}

// ---------- магазин ----------
export const priceOf = (g: Game, id: ItemId): number =>
  Math.ceil((ITEMS[id].price * g.priceMul) / 10) * 10;

// сколько клеток приходит за единицу цены
export const itemPer = (id: ItemId): number => ITEMS[id]?.per ?? 1;

export function buy(g: Game, id: ItemId, qty: number): boolean {
  const total = Math.ceil(priceOf(g, id) * qty / itemPer(id));
  if (g.money < total) { pushMsg(g, "Не хватает денег!", "bad"); return false; }
  g.money -= total;
  g.stats.spent += total;
  g.inv[id] = (g.inv[id] ?? 0) + qty;
  if (g.disaster.inflation && g.phase === "prep")
    pushMsg(g, `Куплено: ${ITEMS[id].name} ×${qty}. Цены растут каждый день!`, "info");
  return true;
}

// ---------- копание ----------
function toolPower(sel: string, tileId: number): number {
  if (tileId === T.BEDROCK) return 0;
  if (sel === "jackhammer") return 6.5;
  const soft = tileId === T.GRASS || tileId === T.DIRT || tileId === T.LEAF || tileId === T.SAND || tileId === T.SANDBAG || tileId === T.INSUL || tileId === T.SHEET;
  const wood = tileId === T.TREE || tileId === T.PLANKS || tileId === T.DOOR || tileId === T.LADDER || tileId === T.PROP_WOOD;
  const hard = tileId === T.STONE || tileId === T.STONEBLOCK || tileId === T.BRICK || tileId === T.CONCRETE || tileId === T.STEEL || tileId === T.LEAD || tileId === T.HATCH || tileId === T.STEELDOOR || tileId === T.LADDER_STEEL || tileId === T.PROFLIST || tileId === T.MESH;
  if (sel === "pickaxe") {
    if (hard) return tileId === T.CONCRETE || tileId === T.STEEL || tileId === T.LEAD || tileId === T.HATCH || tileId === T.STEELDOOR ? 0.45 : 1;
    if (soft) return 0.7;
    if (wood) return 0.5;
    return 0.35;
  }
  if (sel === "drill") {
    if (tileId === T.STEEL || tileId === T.LEAD || tileId === T.STEELDOOR) return 0.2;
    if (hard) return 1.6;
    if (soft) return 1.4;
    if (wood) return 1.6;
    return 0.6;
  }
  if (sel === "axe") {
    if (tileId === T.TREE || tileId === T.LEAF) return 1.7;
    if (wood) return 1.3;
    if (soft) return 0.5;
    return hard ? 0.12 : 0.1;
  }
  // лопата
  if (soft) return 1;
  if (tileId === T.GLASS || tileId === T.WIRE || tileId === T.LAMP || tileId === T.CAMPFIRE || tileId === T.MEDBOX || tileId === T.RADIO || tileId === T.BED || tileId === T.FOODCRATE || tileId === T.WATERTANK) return 0.8;
  if (wood) return 0.6;
  return 0;
}

export function distToPlayer(g: Game, wx: number, wy: number): number {
  return Math.hypot(wx - g.player.x, wy - (g.player.y - 9));
}

export function startDig(g: Game, wx: number, wy: number) {
  const x = Math.floor(wx), y = Math.floor(wy);
  if (x < 0 || y < 0 || x >= g.W || y >= g.H) { g.dig = null; return; }
  const i = idxOf(x, y);
  const id = g.tiles[i];
  if (distToPlayer(g, wx, wy) > REACH) { g.dig = null; return; }
  // сначала снимаем крепёж: труба → кабель → устройство
  if (g.mount[i]) {
    const v = g.mount[i];
    const dev = mountDev(v);
    const hasDev = dev !== 0 && dev !== T.PIPE;
    const mk: "pipe" | "wire" | "dev" = mountHasPipe(v) ? "pipe" : mountHasWire(v) ? "wire" : "dev";
    const need = mk === "pipe" ? 0.015 : mk === "wire" ? 0.02 : hasDev ? 0.035 : 0.02;
    if (!g.dig || g.dig.idx !== i || !g.dig.mount)
      g.dig = { idx: i, t: 0, need, mount: true, mountPipe: mk === "pipe", mountWire: mk === "wire" };
    return;
  }
  if (id === T.AIR || id === T.WATER || id === T.BEDROCK) { g.dig = null; return; }
  const p = toolPower(g.sel, id);
  if (p <= 0) {
    if (!g.dig || g.dig.idx !== i)
      pushMsg(g, `${DEFS[id].name} лопатой не копается — нужна кирка или отбойный молоток.`, "warn");
    g.dig = { idx: i, t: 0, need: 1e9 };
    return;
  }
  // клетка 10 см — время копания пропорционально объему (м³: 1000 клеток)
  const need = DEFS[id].dig / (p * 1000);
  if (!g.dig || g.dig.idx !== i) g.dig = { idx: i, t: 0, need };
}

function breakTile(g: Game, i: number, refund: boolean, silent = false) {
  const x = i % g.W, y = Math.floor(i / g.W);
  const id = g.tiles[i];
  if (id === T.AIR || id === T.BEDROCK) return;
  const def = DEFS[id];
  // многозачерковое устройство (дверь, люк, генератор...): сносим целиком
  const m0 = g.meta.get(i);
  const rootIdx = m0?.root !== undefined ? m0.root : (m0?.cells ? i : -1);
  if (rootIdx >= 0) {
    const rm = g.meta.get(rootIdx);
    const cells = rm?.cells ?? [rootIdx];
    // возврат: инвентарь хранит КЛЕТКИ. Для метровых предметов (подпорки/лестницы,
    // per>1) возвращаем все клетки элемента; для штучных (двери/люк) — одну штуку
    const per = def.item ? ITEMS[def.item as ItemId]?.per ?? 0 : 0;
    const refundN = per > 1 ? cells.length : 1;
    for (const c of cells) {
      g.tiles[c] = T.AIR;
      g.meta.delete(c);
      g.placed.delete(c);
      g.water[c] = 0;
      markDirty(g, c % g.W, Math.floor(c / g.W));
      recomputeColumn(g, c % g.W);
    }
    g.tileVer++;
    if (refund && def.item) g.inv[def.item] = (g.inv[def.item] ?? 0) + refundN;
    g.dirtySeal = true; g.dirtyPower = true;
    g.stats.dug++;
    g.structDirty = true;
    return;
  }
  if (refund && def.item) {
    if (id === T.TREE) g.inv.wood = (g.inv.wood ?? 0) + 1;
    else if (id !== T.LEAF) g.inv[def.item] = (g.inv[def.item] ?? 0) + 1;
  }
  if (id === T.GENERATOR || id === T.SOLAR || id === T.FILTER || id === T.HEATER)
    pushMsg(g, `${def.name} разрушена!`, "bad");
  g.tiles[i] = T.AIR;
  g.meta.delete(i);
  g.water[i] = 0;
  g.placed.delete(i);
  markDirty(g, x, y);
  recomputeColumn(g, x);
  g.tileVer++;
  g.dirtySeal = true; g.dirtyPower = true;
  g.stats.dug++;
  spawnParticles(g, x + 0.5, y + 0.5, 5, "dust");
  mountFallCheck(g, x, y);
  g.structDirty = true; // глобальный расчёт конструкции подхватит обвалы на следующем кадре
}

// ============================================================
// НАГРУЗКА И ОБВАЛЫ: у материалов есть вес, несущая способность и пролёт.
// ============================================================

// масса всей стопки несущих блоков прямо над (x, y); рама (двери/люк) вес не передаёт
export function stackLoadAbove(g: Game, x: number, y: number): number {
  let L = 0;
  for (let yy = y - 1; yy >= 0; yy--) {
    const id = g.tiles[idxOf(x, yy)];
    if (isFrame(id)) break;
    const d = DEFS[id];
    if (!d.mass || !d.solid) break;
    L += cellMass(id);
  }
  return L;
}

// несущая способность конкретной клетки: насыпная земля/дёрн/песок/мешки, поставленные игроком,
// — это рыхлая засыпка, а не материк, и держит совсем немного
export function capOf(g: Game, i: number): number {
  const id = g.tiles[i];
  const d = DEFS[id];
  const cap = cellCap(d);
  if (cap >= 1e5 && g.placed.has(i) && (id === T.DIRT || id === T.GRASS || id === T.SAND))
    return 35; // насыпной грунт на клетку: уплотнён слабо
  return cap;
}

// насколько блок перегружен весом (0..1) — по ГЛОБАЛЬНОЙ нагрузке (включая
// вес плит/пролётов, переданный на опоры), для визуальных трещин-предупреждений
export function stressOf(g: Game, i: number): number {
  if (!g.placed.has(i)) return 0;
  const id = g.tiles[i];
  const d = DEFS[id];
  const cap = cellCap(d);
  if (!cap || cap >= 1e5) return 0;
  const L = g.loadArr[i] || stackLoadAbove(g, i % g.W, Math.floor(i / g.W)) + cellMass(id);
  return clamp(L / cap, 0, 1);
}

// ---------- глобальный расчёт конструкции ----------
// После любого изменения клетки весь мир пересчитывается за один проход (не чаще
// раза в 0.25 с — мир большой):
//  1) Дейкстра стабильности: корни — природные клетки (не поставленные игроком).
//     Поток опоры: вверх свободно (стопка), вниз свободно (подвес цепочкой любой
//     глубины), горизонталь +1 шаг с бюджетом span принимающей клетки.
//     Двери/люк опорой НЕ служат (не входят в граф), подпорки служат (несут вниз).
//  2) Вес: стопки сверху вниз; нагрузка плит/пролётов (клеток без опоры снизу)
//     переносится на крайние опоры и давит на их колонны; подвесные цепочки тянут якорь.
//  3) Отказы: клетки без опоры — обвал; клетки с весом выше предела — смятие.
//     Мир пересчитывается на следующих кадрах, пока всё не уляжется.
const scratchSat = new Uint8Array(WORLD_W * WORLD_H); // клетка сидит (сжатие снизу)
const scratchHung = new Uint8Array(WORLD_W * WORLD_H); // клетка висит (растяжение сверху)
const scratchRecv = new Float32Array(WORLD_W * WORLD_H); // принятый вес от пролётов/подвесов
const scratchV = new Float32Array(WORLD_W * WORLD_H); // вес стопки над клеткой (до переноса)

export function structPass(g: Game) {
  const W = g.W, H = g.H, N = W * H;
  const dist = g.spanDist, load = g.loadArr;
  const sat = scratchSat, hung = scratchHung, recv = scratchRecv, vt = scratchV;
  dist.fill(-1); load.fill(0);
  sat.fill(0); hung.fill(0); recv.fill(0); vt.fill(0);
  const solid = (i: number) => isSolid(g, i);
  // несущая клетка — по таблице флагов (двери/люк исключены, подпорки включены)
  const carry = (i: number) => CARRY_FLAG[g.tiles[i]] === 1;
  const nat = (i: number) => !g.placed.has(i);

  // 1) Дейкстра стабильности (вёдерная очередь: дистанции — малые целые)
  const MAXD = 96;
  const buckets: number[][] = Array.from({ length: MAXD + 2 }, () => []);
  for (let i = 0; i < N; i++) {
    if (!carry(i) || g.placed.has(i)) continue;
    dist[i] = 0; buckets[0].push(i); // природный массив — корень опоры
  }
  for (let d = 0; d <= MAXD; d++) {
    const b = buckets[d];
    for (let k = 0; k < b.length; k++) {
      const i = b[k];
      if (dist[i] !== d) continue;
      const x = i % W, y = Math.floor(i / W);
      // вверх (стопка) и вниз (подвес) — бесплатно, только в поставленные клетки
      if (y > 0) {
        const ni = i - W;
        if (g.placed.has(ni) && carry(ni) && (dist[ni] < 0 || dist[ni] > d)) { dist[ni] = d; buckets[d].push(ni); }
      }
      if (y < H - 1) {
        const ni = i + W;
        if (g.placed.has(ni) && carry(ni) && (dist[ni] < 0 || dist[ni] > d)) { dist[ni] = d; buckets[d].push(ni); }
      }
      // горизонталь — пролёт: бюджет span принимающей клетки
      if (x > 0) {
        const ni = i - 1;
        const nd = d + 1;
        if (g.placed.has(ni) && carry(ni) && nd <= spanCells(g.tiles[ni]) && (dist[ni] < 0 || dist[ni] > nd)) {
          dist[ni] = nd; buckets[nd].push(ni);
        }
      }
      if (x < W - 1) {
        const ni = i + 1;
        const nd = d + 1;
        if (g.placed.has(ni) && carry(ni) && nd <= spanCells(g.tiles[ni]) && (dist[ni] < 0 || dist[ni] > nd)) {
          dist[ni] = nd; buckets[nd].push(ni);
        }
      }
    }
  }

  // кто на чём держится: сидит (сжатие снизу) / висит (растяжение сверху) / пролёт
  for (let i = 0; i < N; i++) if (!g.placed.has(i) && carry(i)) sat[i] = 1; // природный массив
  for (let x = 0; x < W; x++) {
    for (let y = H - 1; y >= 0; y--) { // снизу вверх по колонке
      const i = y * W + x;
      if (!g.placed.has(i) || !carry(i) || dist[i] < 0) continue;
      if (y === H - 1) { sat[i] = 1; continue; } // дно мира — опора
      const below = i + W;
      if (carry(below) && (nat(below) || (dist[below] >= 0 && sat[below]))) sat[i] = 1;
    }
  }
  for (let i = W; i < N; i++) {
    if (!g.placed.has(i) || !carry(i) || dist[i] < 0 || sat[i] || isProp(g.tiles[i])) continue;
    if (carry(i - W) && dist[i - W] >= 0) hung[i] = 1; // держится сверху — растяжение
  }

  // 2а) вес стопок сверху вниз (до переноса через пролёты); рама вес не передаёт
  for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let y = 0; y < H; y++) {
      const i = y * W + x;
      const id = g.tiles[i];
      if (!carry(i)) { acc = 0; vt[i] = 0; continue; }
      if (isFrame(id)) { acc = 0; vt[i] = 0; continue; }
      if (hung[i]) acc = 0; // растяжение: вес сверху не давит сквозь подвес
      acc += cellMass(id);
      vt[i] = acc;
    }
  }

  // 2б) пролёты: ряды клеток без опоры снизу переносят вес на крайние опоры
  for (let y = 0; y < H; y++) {
    let x = 0;
    while (x < W) {
      const i0 = y * W + x;
      if (!(g.placed.has(i0) && carry(i0) && dist[i0] >= 0 && !sat[i0] && !hung[i0])) { x++; continue; }
      let x1 = x;
      while (x1 + 1 < W) {
        const j = y * W + x1 + 1;
        if (!(g.placed.has(j) && carry(j) && dist[j] >= 0 && !sat[j] && !hung[j])) break;
        x1++;
      }
      // опоры по краям пролёта: стабильные несущие клетки (природные/сидящие/подвешенные)
      const li = i0 - 1, ri = y * W + x1 + 1;
      const supL = x > 0 && carry(li) && dist[li] >= 0 ? li : -1;
      const supR = x1 < W - 1 && carry(ri) && dist[ri] >= 0 ? ri : -1;
      if (supL >= 0 || supR >= 0) {
        const flOf = (xx: number) => {
          const dl = xx - x + 1, dr = x1 - xx + 1;
          return supL >= 0 && supR >= 0 ? dr / (dl + dr) : supL >= 0 ? 1 : 0;
        };
        const frOf = (xx: number) => {
          const dl = xx - x + 1, dr = x1 - xx + 1;
          return supL >= 0 && supR >= 0 ? dl / (dl + dr) : supR >= 0 ? 1 : 0;
        };
        let accR = 0, sumR = 0;
        for (let xx = x; xx <= x1; xx++) {
          const k = y * W + xx;
          load[k] += accR; // вес от клеток левее, идущий вправо сквозь эту
          const fr = frOf(xx);
          accR += vt[k] * fr;
          sumR += vt[k] * fr;
        }
        let accL = 0, sumL = 0;
        for (let xx = x1; xx >= x; xx--) {
          const k = y * W + xx;
          load[k] += accL; // вес от клеток правее, идущий влево сквозь эту
          const fl = flOf(xx);
          accL += vt[k] * fl;
          sumL += vt[k] * fl;
        }
        if (supL >= 0) recv[supL] += sumL;
        if (supR >= 0) recv[supR] += sumR;
      }
      x = x1 + 1;
    }
  }

  // 2в) подвесные цепочки: звено несёт себя и всё ниже, цепь тянет якорь вниз
  for (let i = W; i < N; i++) {
    if (!hung[i] || !g.placed.has(i) || !carry(i)) continue;
    if (hung[i - W] && g.placed.has(i - W)) continue; // не верх цепочки
    const x = i % W;
    const cells: number[] = [];
    let j = i;
    while (j < N && j % W === x && hung[j] && g.placed.has(j) && carry(j)) {
      cells.push(j); j += W;
    }
    let suffix = 0;
    for (let k = cells.length - 1; k >= 0; k--) {
      suffix += cellMass(g.tiles[cells[k]]) + recv[cells[k]];
      load[cells[k]] = suffix;
    }
    const anchor = i - W;
    if (anchor >= 0 && carry(anchor)) recv[anchor] += suffix;
  }

  // 2г) финальные нагрузки: стопки + принятый вес от пролётов и подвесов
  for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let y = 0; y < H; y++) {
      const i = y * W + x;
      const id = g.tiles[i];
      if (!carry(i) || isFrame(id)) { acc = 0; continue; }
      if (hung[i]) { acc = 0; continue; } // звено подвеса посчитано цепочкой
      if (!sat[i] && dist[i] >= 0) { load[i] += recv[i]; acc = 0; continue; } // пролётная клетка: вес ушёл по горизонтали
      acc += cellMass(id) + recv[i];
      load[i] += acc;
    }
  }

  // 3) отказы (рама — двери/люк — не отказывает никогда)
  const unstable: number[] = [];
  const crushed: number[] = [];
  for (let i = 0; i < N; i++) {
    if (!g.placed.has(i) || !carry(i) || isFrame(g.tiles[i])) continue;
    if (dist[i] < 0) { unstable.push(i); continue; }
    const cap = capOf(g, i);
    if (cap < 1e5 && load[i] > cap) crushed.push(i);
  }
  if (unstable.length) collapseCheck(g, unstable);
  if (crushed.length) {
    crushed.sort((a, b) => Math.floor(a / W) - Math.floor(b / W)); // сверху вниз
    const counts = new Map<string, number>();
    let broken = 0;
    for (const i of crushed) {
      if (broken >= 24) break; // смятие порциями — мир пересчитается на следующем кадре
      const id = g.tiles[i];
      if (id === T.AIR || id === T.BEDROCK) continue;
      const nm = DEFS[id].name.toLowerCase();
      counts.set(nm, (counts.get(nm) ?? 0) + 1);
      breakTile(g, i, false, true);
      broken++;
    }
    if (counts.size)
      pushMsg(g, `ПЕРЕГРУЗКА! Смялись под весом: ${[...counts].map(([nm, n]) => n > 1 ? `${nm} ×${n}` : nm).join(", ")}.`, "bad");
    g.shake = Math.max(g.shake, 0.4);
  }
}

// проверка опоры при установке нового блока. Чистая функция: ничего не меняет,
// возвращает план (нужно ли крушить хрупкие опоры, куда упадёт блок).
export interface SupportPlan { ok: boolean; why: string; crush: number[]; landY: number; load: number; }

export function supportCheck(g: Game, x: number, y: number, nameNew: string, massNew: number, capNew: number, spanNew: number, isNewProp = false): SupportPlan {
  const fail = (why: string): SupportPlan => ({ ok: false, why, crush: [], landY: y, load: massNew });
  if (x < 0 || y < 0 || x >= g.W || y >= g.H) return fail("за границей мира");
  const stackAbove = stackLoadAbove(g, x, y);
  const carryAt = (i: number) => {
    const id = g.tiles[i];
    if (isFrame(id)) return false;
    return isSolid(g, i) || isProp(id);
  };

  // подпорка — сжатый элемент: ставится только стоймя на опору снизу (грунт, блок, другая подпорка)
  if (isNewProp) {
    if (y + 1 >= g.H) return { ok: true, why: "", crush: [], landY: y, load: massNew }; // дно мира
    const belowI = idxOf(x, y + 1);
    if (carryAt(belowI)) return { ok: true, why: "", crush: [], landY: y, load: massNew };
    return fail("подпорке нужна опора снизу — она работает только на сжатие");
  }

  // подвес на чём-то сверху (кладка «снизу вверх от потолка»):
  // потолок тоже имеет предел прочности — он должен выдержать наш вес.
  // Рама (двери/люк) опорой не считается.
  if (y > 0) {
    const aboveI = idxOf(x, y - 1);
    const aboveId = g.tiles[aboveI];
    if (!isFrame(aboveId) && (isSolid(g, aboveI) || isProp(aboveId))) {
      const capA = capOf(g, aboveI);
      const L = massNew + stackAbove;
      if (capA < 1e5 && capA > 0 && L > capA)
        return fail(`${DEFS[aboveId].name.toLowerCase()} сверху держит только ${fmtWeight(capA)} — подвесить ${fmtWeight(massNew)} не выйдет`);
      return { ok: true, why: "", crush: [], landY: y, load: L };
    }
  }

  // собственный предел прочности: стекло под стопой бетона не поставить
  if (capNew < 1e5 && capNew > 0 && stackAbove > capNew)
    return fail(`${nameNew} не удержит ${fmtWeight(stackAbove)} сверху`);

  // падение вниз с проламыванием хрупких опор (симуляция: проломленные клетки = воздух)
  let cy = y;
  const crush: number[] = [];
  const crushed = new Set<number>();
  for (let iter = 0; iter < 40; iter++) {
    const sy = cy + 1;
    if (sy >= g.H) break;
    const belowI = idxOf(x, sy);
    const belowCrushed = crushed.has(belowI);
    const belowId = g.tiles[belowI];
    // рама (двери/люк) — не опора: считаем как пустоту
    if (!belowCrushed && isFrame(belowId)) break;
    if (!belowCrushed && carryAt(belowI)) {
      // цепочка опор вниз: каждая несущая клетка держит всё, что выше
      let L = massNew + stackAbove;
      let k = sy;
      let failIdx = -1, failCap = 0;
      while (k < g.H) {
        const ii = idxOf(x, k);
        if (crushed.has(ii)) { k++; continue; } // проломлено — считаем воздухом
        if (!carryAt(ii)) break;
        const tid = g.tiles[ii];
        L += cellMass(tid);
        const cap = capOf(g, ii);
        if (cap < 1e5 && cap > 0 && L > cap) { failIdx = k; failCap = cap; break; }
        if (cap >= 1e5) { k = g.H; break; } // грунт и порода держат всё
        k++;
      }
      if (failIdx < 0)
        return { ok: true, why: "", crush, landY: cy, load: L };
      const fid = g.tiles[idxOf(x, failIdx)];
      if (!FRANGIBLE.has(fid))
        return fail(`${DEFS[fid].name.toLowerCase()} держит до ${fmtWeight(failCap)}, а нагрузка будет ${fmtWeight(L)}`);
      crush.push(idxOf(x, failIdx));
      crushed.add(idxOf(x, failIdx));
      cy = failIdx; // блок проседает на место проломленной опоры
    } else {
      const tid = g.tiles[belowI];
      if (!belowCrushed && (tid === T.AIR || tid === T.WATER)) break; // прямой опоры снизу нет
      if (!belowCrushed) crush.push(belowI); // листва/приборы на пути падения
      crushed.add(belowI);
      cy = sy;
    }
  }

  // снизу опоры нет и ничего не проламывалось — держит горизонтальный пролёт?
  if (crush.length === 0 && spanNew > 0 && spanReachable(g, x, y, spanNew))
    return { ok: true, why: "", crush: [], landY: y, load: massNew + stackAbove };
  if (crush.length === 0)
    return fail(spanNew > 0
      ? `${nameNew.toLowerCase()}: до ближайшей опоры дальше ${spanNew / M2T} м — нужна подпорка или стойка`
      : `${nameNew.toLowerCase()} не держится в воздухе — нужна опора снизу или сверху`);
  return fail("опора не выдержала — под блоком пустота до самого низа");
}

// достижима ли опора для НОВОГО блока с пролётом span: соседняя стабильная
// клетка, у которой до природной опоры не дальше span-1 шагов (по глобальной
// карте расстояний spanDist — она отражает всю конструкцию мира)
function spanReachable(g: Game, x: number, y: number, span: number): boolean {
  if (y + 1 >= g.H) return true; // дно мира
  if (g.structDirty) { structPass(g); g.structDirty = false; } // свежая карта
  let best = Infinity;
  if (x > 0) {
    const d = g.spanDist[idxOf(x - 1, y)];
    if (d >= 0 && d + 1 < best) best = d + 1;
  }
  if (x < g.W - 1) {
    const d = g.spanDist[idxOf(x + 1, y)];
    if (d >= 0 && d + 1 < best) best = d + 1;
  }
  return best <= span;
}

// плановый обвал: клетки, признанные глобальным расчётом не держащимися
// (каскад продолжается на следующих кадрах — breakTile поднимает structDirty)
function collapseCheck(g: Game, seeds: number[]) {
  if (g.collapsing) return;
  g.collapsing = true;
  let fallen = 0;
  const q = [...new Set(seeds)];
  try {
    while (q.length && fallen < 240) {
      const i = q.shift()!;
      const id = g.tiles[i];
      const d = DEFS[id];
      if (!d.mass || (!d.solid && !isProp(id))) continue;
      const x = i % g.W, y = Math.floor(i / g.W);
      const dmg = Math.min(5.5, cellMass(id) / 1.2);
      const p = g.player;
      if (Math.hypot(p.x - (x + 0.5), (p.y - 9) - (y + 0.5)) < 22)
        hurtPlayer(g, dmg, "обвал конструкции");
      for (const e of [...g.enemies]) {
        if (Math.hypot(e.x - (x + 0.5), (e.y - 9) - (y + 0.5)) < 22) {
          e.hp -= dmg * 1.4;
          if (e.hp <= 0) killEnemy(g, e);
        }
      }
      breakTile(g, i, false, true);
      fallen++;
      g.shake = Math.max(g.shake, 0.35);
    }
  } finally { g.collapsing = false; }
  if (fallen > 0)
    pushMsg(g, `ОБВАЛ! Рухнуло блоков: ${fallen}. Материалы потеряны.`, "bad");
}

const MOUNT_WIRE = 128; // бит 7: в клетке есть кабель
const MOUNT_PIPE = 64; // бит 6: в клетке есть воздуховод (младшие биты — устройство)
const mountDev = (v: number) => v & 63;
const mountHasWire = (v: number) => (v & MOUNT_WIRE) !== 0;
const mountHasPipe = (v: number) => (v & MOUNT_PIPE) !== 0;
export { mountDev as mountDevOf, mountHasWire as mountHasWireOf, mountHasPipe as mountHasPipeOf };

// ---------- крепёж (монтажный слой) ----------
// what: 'dev' — снять устройство, 'wire' — снять кабель, 'pipe' — снять трубу, 'all' — всё
// демонтаж возвращает деньги за метры (сдал металлолом)
function removeMount(g: Game, i: number, refund: boolean, what: "dev" | "wire" | "pipe" | "all" = "all", quiet = false) {
  const v = g.mount[i];
  if (!v) return;
  const dev = mountDev(v);
  if ((what === "dev" || what === "all") && dev && dev !== T.PIPE) {
    g.mount[i] = what === "all" ? 0 : v & (MOUNT_WIRE | MOUNT_PIPE);
    const item = DEFS[dev].item;
    if (refund && item) g.inv[item] = (g.inv[item] ?? 0) + 1;
    if (dev === T.LAMP) g.dirtyPower = true;
    if (!quiet) spawnParticles(g, (i % g.W) + 0.5, Math.floor(i / g.W) + 0.5, 3, "dust");
  }
  if ((what === "wire" || what === "all") && mountHasWire(v)) {
    g.mount[i] = what === "all" ? 0 : (v & ~MOUNT_WIRE);
    if (refund) g.money += WIRE_M_PRICE;
    g.dirtyPower = true;
    if (!quiet) spawnParticles(g, (i % g.W) + 0.5, Math.floor(i / g.W) + 0.5, 3, "dust");
  }
  if ((what === "pipe" || what === "all") && mountHasPipe(v)) {
    g.mount[i] = what === "all" ? 0 : (v & ~MOUNT_PIPE);
    if (refund) g.money += PIPE_M_PRICE;
    g.dirtyPower = true;
    if (!quiet) spawnParticles(g, (i % g.W) + 0.5, Math.floor(i / g.W) + 0.5, 3, "dust");
  }
}

// крепёж теряет опору: лампа/аптечка/радио падают, кабель и труба висят сами
function mountFallCheck(g: Game, x: number, y: number) {
  for (const [cx, cy] of [[x, y], [x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]] as const) {
    if (cx < 0 || cy < 0 || cx >= g.W || cy >= g.H) continue;
    const i = idxOf(cx, cy);
    const v = g.mount[i];
    const mid = mountDev(v);
    if (!mid || mid === T.WIRE || mid === T.PIPE) continue;
    let attach = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= g.W || ny >= g.H) continue;
      const ni = idxOf(nx, ny);
      if (isSolid(g, ni) || mountHasWire(g.mount[ni]) || g.tiles[ni] === T.WIRE) { attach = true; break; }
    }
    if (attach) continue;
    g.mount[i] = v & MOUNT_WIRE; // кабель остаётся, устройство падает
    if (mid === T.LAMP) {
      pushMsg(g, "Лампа сорвалась и разбилась.", "warn");
      g.dirtyPower = true;
    } else {
      const item = DEFS[mid].item;
      if (item) g.inv[item] = (g.inv[item] ?? 0) + 1;
      pushMsg(g, `${DEFS[mid].name} потеряла опору и упала — подобрано.`, "info");
    }
    spawnParticles(g, cx + 0.5, cy + 0.5, 3, "dust");
  }
}

// подсказка о нагрузке для курсора
export function loadProbe(g: Game): { text: string; bad: boolean } | null {
  const item = g.sel as ItemId;
  const def = ITEMS[item];
  if (!def?.place || def.mount) return null;
  const d = DEFS[def.place];
  if (!STRUCT_IDS.has(def.place)) return null;
  const wx = g.input.wx, wy = g.input.wy;
  if (wx === undefined || wy === undefined) return null;
  const isProp = PROP_IDS.has(def.place);
  const plan = supportCheck(g, Math.floor(wx), Math.floor(wy), d.name, cellMass(def.place), cellCap(d), spanCells(def.place), isProp);
  if (!plan.ok) return { text: plan.why, bad: true };
  const cap = cellCap(d);
  const span = spanCells(def.place);
  const parts: string[] = [`вес ${fmtWeight(cellMass(def.place))}/кл`];
  if (cap > 0 && cap < 1e5) parts.push(`несёт до ${fmtWeight(cap)}`);
  if (span > 0) parts.push(`пролёт до ${span / M2T} м`);
  return { text: parts.join(" · "), bad: false };
}

// можно ли тянуть выбранный предмет прямоугольником (материалы и подпорки)
export function rectItemOk(item: string): boolean {
  const def = ITEMS[item as ItemId];
  if (!def?.place || def.mount) return false;
  return STRUCT_IDS.has(def.place) || def.place === T.LADDER || def.place === T.LADDER_STEEL;
}

export interface RectResult { placed: number; total: number; far: number; }

// примыкающий элемент того же типа: ряд над верхом или под низом данных клеток
// (для слияния подпорок/лестниц в одну стойку)
function elementAdjRoot(g: Game, cells: number[], placeId: number): number | null {
  const W = g.W;
  const topY = Math.floor(cells[0] / W), botY = Math.floor(cells[cells.length - 1] / W);
  const cols: number[] = [];
  for (const c of cells) { const cx = c % W; if (!cols.includes(cx)) cols.push(cx); }
  const findInRow = (row: number): number | null => {
    for (const cx of cols) {
      const i = row * W + cx;
      if (g.tiles[i] !== placeId) continue;
      const m = g.meta.get(i);
      const r = m?.root !== undefined ? m.root : m?.cells ? i : -1;
      if (r >= 0) return r;
    }
    return null;
  };
  if (topY > 0) { const r = findInRow(topY - 1); if (r !== null) return r; }
  if (botY < g.H - 1) { const r = findInRow(botY + 1); if (r !== null) return r; }
  return null;
}

function mergeIntoElement(g: Game, root: number, cells: number[]) {
  const rm = g.meta.get(root);
  if (!rm?.cells) return;
  for (const c of cells) g.meta.set(c, { root });
  rm.cells = [...rm.cells, ...cells].sort((a, b) => a - b);
}

// ширина «предметного» элемента (подпорки/лестницы) в клетках; 0 — обычный материал
const unitFootOf = (placeId: number): number =>
  placeId === T.LADDER || placeId === T.LADDER_STEEL || PROP_IDS.has(placeId)
    ? DEFS[placeId].foot?.[0] ?? 1 : 0;

// прямоугольная заливка: столбцы снизу вверх; проверка опор — глобальным расчётом
// (неподдержанные клетки честно обвалятся), материал берётся из инвентаря.
// Подпорки и лестницы ставятся прогонами по столбцам кратно их ширине; каждый
// непрерывный прогон — ОДИН элемент, примыкающие сливаются в одну стойку
export function placeRect(g: Game, item: ItemId, ax: number, ay: number, bx: number, by: number): RectResult {
  const def = ITEMS[item];
  const placeId = def?.place;
  if (!placeId || def.mount || !(STRUCT_IDS.has(placeId) || placeId === T.LADDER || placeId === T.LADDER_STEEL))
    return { placed: 0, total: 0, far: 0 };
  const x0 = clamp(Math.floor(Math.min(ax, bx)), 0, g.W - 1);
  const x1 = clamp(Math.floor(Math.max(ax, bx)), 0, g.W - 1);
  const y0 = clamp(Math.floor(Math.min(ay, by)), 0, g.H - 1);
  const y1 = clamp(Math.floor(Math.max(ay, by)), 0, g.H - 1);
  const total = (x1 - x0 + 1) * (y1 - y0 + 1);
  let placed = 0, far = 0;
  const cols: number[] = [];
  const fw = unitFootOf(placeId);
  if (fw > 0) {
    // предметные элементы: прогоны по столбцам; узкий прямоугольник (линия)
    // ставит один прогон от левого края — вертикальное растягивание работает
    const lastX = Math.max(x1, x0 + fw - 1);
    for (let cx = x0; cx + fw - 1 <= lastX; cx += fw) {
      let run: number[] = [];
      const flush = () => {
        if (!run.length) return;
        run.sort((a, b) => a - b); // корень — верхняя клетка, как в placeAt
        for (const c of run) {
          g.tiles[c] = placeId;
          g.hpArr[c] = cellHp(placeId);
          if (g.mount[c]) removeMount(g, c, true, "all", true);
          g.placed.add(c);
          g.stats.placed++;
          markDirty(g, c % g.W, Math.floor(c / g.W));
        }
        const adj = elementAdjRoot(g, run, placeId);
        if (adj !== null && g.meta.get(adj)?.cells) mergeIntoElement(g, adj, run);
        else for (const c of run) g.meta.set(c, c === run[0] ? { cells: [...run] } : { root: run[0] });
        run = [];
      };
      for (let y = y1; y >= y0; y--) { // снизу вверх
        const row: number[] = [];
        let blocked = false;
        for (let fx = cx; fx < cx + fw; fx++) {
          const i = idxOf(fx, y);
          const cur = g.tiles[i];
          if (cur !== T.AIR && cur !== T.LEAF) { blocked = true; break; }
          if (g.water[i]) { blocked = true; break; }
          if (distToPlayer(g, fx + 0.5, y + 0.5) > REACH) { far++; blocked = true; break; }
          row.push(i);
        }
        if (blocked) { flush(); continue; }
        if ((g.inv[item] ?? 0) < fw) { flush(); break; } // материал кончился
        for (const i of row) g.inv[item] = (g.inv[item] ?? 0) - 1;
        placed += row.length;
        if (!cols.includes(cx)) cols.push(cx);
        run.push(...row);
      }
      flush();
    }
  } else {
    for (let x = x0; x <= x1; x++) {
      let colTouched = false;
      for (let y = y1; y >= y0; y--) { // снизу вверх
        const i = idxOf(x, y);
        const cur = g.tiles[i];
        if (cur !== T.AIR && cur !== T.LEAF) continue;
        if (g.water[i]) continue;
        if (distToPlayer(g, x + 0.5, y + 0.5) > REACH) { far++; continue; }
        if ((g.inv[item] ?? 0) <= 0) {
          x = x1 + 1; // материал кончился — останавливаемся
          break;
        }
        g.tiles[i] = placeId;
        g.hpArr[i] = cellHp(placeId);
        g.inv[item] = (g.inv[item] ?? 0) - 1;
        if (g.mount[i]) removeMount(g, i, true, "all", true);
        g.placed.add(i);
        markDirty(g, x, y);
        g.stats.placed++;
        placed++;
        colTouched = true;
      }
      if (colTouched) cols.push(x);
      if ((g.inv[item] ?? 0) <= 0) break;
    }
  }
  for (const c of cols) recomputeColumn(g, c);
  if (placed > 0) {
    g.structDirty = true;
    g.dirtySeal = true; g.dirtyPower = true;
    const w = ((x1 - x0 + 1) / M2T).toFixed(1).replace(".", ",");
    const h = ((y1 - y0 + 1) / M2T).toFixed(1).replace(".", ",");
    let msg = `Построено ${placed} кл. (${w}×${h} м)`;
    if (placed < total && (g.inv[item] ?? 0) <= 0) msg += " — материал кончился";
    if (far > 0) msg += ` · ${far} вне досягаемости`;
    pushMsg(g, msg + ".", placed < total ? "warn" : "info");
  }
  return { placed, total, far };
}

// ---------- установка блоков ----------
export function canPlaceAt(g: Game, wx: number, wy: number, force?: ItemId): { ok: boolean; why: string } {
  const x = Math.floor(wx), y = Math.floor(wy);
  if (x < 0 || y < 0 || x >= g.W || y >= g.H) return { ok: false, why: "за границей" };
  if (distToPlayer(g, wx + 0.5, wy + 0.5) > REACH) return { ok: false, why: "далеко" };
  const i = idxOf(x, y);
  const cur = g.tiles[i];
  const item = (force ?? g.sel) as ItemId;
  const def = ITEMS[item];
  if (!def?.place) return { ok: false, why: "" };
  if ((g.inv[item] ?? 0) <= 0) return { ok: false, why: "нет материала" };

  // крепёж: кабель/труба/лампа/аптечка/радио — на стену, потолок, кабель или трубу
  if (def.mount) {
    if (g.water[i]) return { ok: false, why: "вода" };
    const v = g.mount[i];
    const isWire = def.place === T.WIRE;
    const isPipe = def.place === T.PIPE;
    if (isWire && mountHasWire(v)) return { ok: false, why: "кабель уже проведён" };
    if (isPipe && mountHasPipe(v)) return { ok: false, why: "труба уже проложена" };
    if (!isWire && !isPipe && mountDev(v) === def.place) return { ok: false, why: "уже установлено" };
    if (!isWire && !isPipe && mountDev(v) !== 0) return { ok: false, why: "здесь уже закреплено другое" };
    // кабель и труба проходят сквозь стены (сверление), приборы — только в пустой клетке
    if (!isWire && !isPipe && DEFS[cur].solid) return { ok: false, why: "занято" };
    let attach = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= g.W || ny >= g.H) continue;
      const ni = idxOf(nx, ny);
      const ntid = g.tiles[ni];
      if (isSolid(g, ni) || isProp(ntid)) { attach = true; break; }
      const nv = g.mount[ni];
      if (isPipe) {
        // труба соединяется с трубой, фильтром или выходит на открытое небо (воздухозаборник)
        if (mountHasPipe(nv) || ntid === T.FILTER || mountDev(nv) === T.FILTER || isSky(g, nx, ny)) { attach = true; break; }
      } else {
        const conductive = ntid === T.WIRE || mountHasWire(nv) || (ntid !== T.AIR && DEFS[ntid].device) || (mountDev(nv) !== 0 && DEFS[mountDev(nv)].device);
        if ((isWire || def.place === T.LAMP) && conductive) { attach = true; break; }
      }
    }
    if (!attach)
      return { ok: false, why: isWire ? "кабелю нужна стена, потолок или прибор рядом" : isPipe ? "трубе нужен стык, стена, фильтр или выход на небо" : "нужна стена, потолок или кабель рядом" };
    return { ok: true, why: "" };
  }

  const placeId = def.place;
  const d = DEFS[placeId];
  // габаритные устройства и предметные элементы (двери, люк, подпорки, лестницы):
  // проверяем весь прямоугольник. Стоячие устройства — якорь ЛЕВЫЙ НИЖНИЙ
  // (растут вверх от клетки клика), люк — якорь ЛЕВЫЙ ВЕРХНИЙ (уходит вниз, в пол)
  const foot = d.foot ?? [1, 1];
  if (foot[0] > 1 || foot[1] > 1) {
    const ax = x, ay = placeId === T.HATCH ? y : y - foot[1] + 1;
    const isLadderT = placeId === T.LADDER || placeId === T.LADDER_STEEL;
    const isPropT = isProp(placeId);
    let airOk = true, water = false;
    for (let fy = ay; fy < ay + foot[1] && airOk; fy++)
      for (let fx = ax; fx < ax + foot[0]; fx++) {
        if (fx < 0 || fy < 0 || fx >= g.W || fy >= g.H) return { ok: false, why: "за границей" };
        const ci = idxOf(fx, fy);
        const tid = g.tiles[ci];
        if (tid !== T.AIR && tid !== T.LEAF) { airOk = false; break; }
        if (g.water[ci]) water = true;
      }
    if (!airOk) return { ok: false, why: placeId === T.HATCH ? "нужно 90×90 см свободного места" : placeId === T.STEELDOOR || placeId === T.DOOR ? "нужен проём 90×200 см" : isLadderT ? "нужно 40×100 см свободного места" : isPropT ? "нужно 20×100 см свободного места" : "нужно место под габарит" };
    if (water) return { ok: false, why: "вода" };
    if (isPropT) {
      // подпорка работает на сжатие: под подошвой хотя бы одна несущая клетка
      let sup = false;
      for (let fx = ax; fx < ax + foot[0]; fx++) {
        const by = ay + foot[1];
        if (by >= g.H) { sup = true; break; } // дно мира
        const bi = idxOf(fx, by);
        const bid = g.tiles[bi];
        if (!isFrame(bid) && (isSolid(g, bi) || isProp(bid))) { sup = true; break; }
      }
      if (!sup) return { ok: false, why: "подпорке нужна опора снизу — она работает только на сжатие" };
    } else if (!isLadderT) {
      // рама: хотя бы одна несущая клетка по периметру (двери/люк не считаются)
      let frameTouch = false;
      for (let fy = ay - 1; fy <= ay + foot[1] && !frameTouch; fy++)
        for (let fx = ax - 1; fx <= ax + foot[0]; fx++) {
          if (fx < 0 || fy < 0 || fx >= g.W || fy >= g.H) continue;
          const tid = g.tiles[idxOf(fx, fy)];
          if ((isSolid(g, idxOf(fx, fy)) || isProp(tid)) && !isFrame(tid)) { frameTouch = true; break; }
        }
      if (!frameTouch) return { ok: false, why: "нужна рама: хотя бы одна стена или опора рядом" };
    }
    if ((placeId === T.SOLAR || placeId === T.SOLAR2) && !isSky(g, ax, ay))
      return { ok: false, why: "панелям нужно открытое небо" };
    return { ok: true, why: "" };
  }

  if (cur !== T.AIR && cur !== T.LEAF) return { ok: false, why: "занято" };
  if (g.water[i]) return { ok: false, why: "вода" };
  if (placeId === T.SOLAR && !isSky(g, x, y))
    return { ok: false, why: "панели нужно открытое небо" };
  if (STRUCT_IDS.has(placeId)) {
    const plan = supportCheck(g, x, y, d.name, cellMass(placeId), cellCap(d), spanCells(placeId), isProp(placeId));
    if (!plan.ok) return { ok: false, why: plan.why };
    return { ok: true, why: "" };
  }
  let support = false;
  const nb = [idxOf(x - 1, y), idxOf(x + 1, y), idxOf(x, y - 1), idxOf(x, y + 1)];
  for (const n of nb) {
    const t = g.tiles[n];
    if (isSolid(g, n) || isProp(t) || t === T.LADDER || t === T.LADDER_STEEL || (t !== T.AIR && DEFS[t].device) || g.mount[n]) support = true;
  }
  if (placeId === T.LADDER || placeId === T.LADDER_STEEL) support = true;
  if (!support) return { ok: false, why: "нет опоры рядом" };
  return { ok: true, why: "" };
}

export function placeAt(g: Game, wx: number, wy: number, force?: ItemId): boolean {
  const chk = canPlaceAt(g, wx, wy, force);
  if (!chk.ok) {
    if (chk.why && chk.why !== "занято" && chk.why !== "далеко")
      pushMsg(g, `Нельзя поставить: ${chk.why}.`, "warn");
    return false;
  }
  const x = Math.floor(wx), y = Math.floor(wy);
  const item = (force ?? g.sel) as ItemId;
  const def = ITEMS[item];
  const placeId = def.place!;

  // крепёж идёт в монтажный слой
  if (def.mount) {
    const mi = idxOf(x, y);
    if (placeId === T.WIRE) g.mount[mi] |= MOUNT_WIRE;
    else if (placeId === T.PIPE) g.mount[mi] |= MOUNT_PIPE;
    else g.mount[mi] = (g.mount[mi] & (MOUNT_WIRE | MOUNT_PIPE)) | placeId;
    g.inv[item] = (g.inv[item] ?? 0) - 1;
    g.dirtyPower = true;
    g.stats.placed++;
    return true;
  }

  const d = DEFS[placeId];
  let ty = y;
  if (STRUCT_IDS.has(placeId)) {
    const plan = supportCheck(g, x, y, d.name, cellMass(placeId), cellCap(d), spanCells(placeId), isProp(placeId));
    if (!plan.ok) { pushMsg(g, `Нельзя поставить: ${plan.why}.`, "warn"); return false; }
    if (plan.crush.length) {
      const counts = new Map<string, number>();
      for (const ci of plan.crush) {
        const cid = g.tiles[ci];
        if (cid === T.AIR) continue;
        const nm = DEFS[cid].name.toLowerCase();
        counts.set(nm, (counts.get(nm) ?? 0) + 1);
        breakTile(g, ci, cid === T.TREE, true);
      }
      if (counts.size)
        pushMsg(g, `Опора не выдержала ${fmtWeight(cellMass(placeId))} ${d.name.toLowerCase()}а — проломились: ${[...counts].map(([nm, n]) => n > 1 ? `${nm} ×${n}` : nm).join(", ")}.`, "bad");
    }
    ty = plan.landY;
    if (ty !== y)
      pushMsg(g, `${d.name} просел на ${(ty - y) / M2T} м и лёг ниже — опора не выдержала.`, "bad");
  }

  // габаритные устройства: заполняем прямоугольник, корень хранит состояние
  const foot = d.foot ?? [1, 1];
  if (foot[0] > 1 || foot[1] > 1 || d.device) {
    const ax = x, ay = placeId === T.HATCH ? y : ty - foot[1] + 1;
    const cells: number[] = [];
    for (let fy = ay; fy < ay + foot[1]; fy++)
      for (let fx = ax; fx < ax + foot[0]; fx++) cells.push(idxOf(fx, fy));
    for (const c of cells) {
      g.tiles[c] = placeId;
      g.hpArr[c] = cellHp(placeId);
      g.placed.add(c);
      markDirty(g, c % g.W, Math.floor(c / g.W));
      const rm = g.mount[c];
      if (rm) removeMount(g, c, true, "all", true);
      g.meta.set(c, c === cells[0] ? { cells } : { root: cells[0] });
    }
    const rootMeta = g.meta.get(cells[0])!;
    if (placeId === T.WATERTANK) rootMeta.water = 45;
    if (placeId === T.FOODCRATE) rootMeta.food = 25;
    if (placeId === T.STOREFOOD) rootMeta.food = 60;
    if (placeId === T.GENERATOR) { rootMeta.fuel = 0; rootMeta.on = false; }
    if (placeId === T.STOVE || placeId === T.CAMPFIRE) rootMeta.on = true;
    if (placeId === T.WINDGEN) rootMeta.on = true;
    if (placeId === T.DOOR || placeId === T.STEELDOOR || placeId === T.HATCH) rootMeta.open = false;
    // предметные элементы (подпорки/лестницы): примыкающие по вертикали
    // сливаются в один элемент — общая длина, общий демонтаж
    if (!d.device) {
      const adj = elementAdjRoot(g, cells, placeId);
      if (adj !== null && g.meta.get(adj)?.cells) {
        mergeIntoElement(g, adj, cells);
        g.meta.delete(cells[0]);
      }
    }
    g.inv[item] = (g.inv[item] ?? 0) - 1;
    recomputeColumn(g, ax);
    for (let fx = ax; fx < ax + foot[0]; fx++) recomputeColumn(g, fx);
    g.tileVer++;
    g.dirtySeal = true; g.dirtyPower = true;
    g.structDirty = true;
    g.stats.placed++;
    if (placeId === T.FILTER) {
      ventScan(g);
      if (!g.vented.has(cells[0]))
        pushMsg(g, "Фильтр установлен, но воздуховода нет — проложите линию до открытого неба, иначе он бесполезен.", "warn");
    }
    return true;
  }

  const i2 = idxOf(x, ty);
  g.tiles[i2] = placeId;
  g.hpArr[i2] = cellHp(placeId);
  g.inv[item] = (g.inv[item] ?? 0) - 1;
  markDirty(g, x, ty);
  if (DEFS[placeId].device) {
    const m: DeviceMeta = {};
    if (placeId === T.LAMP_EM) m.on = true;
    g.meta.set(i2, m);
  }
  // кладка в клетку с крепежом — кабель/труба/лампа демонтируются
  if (g.mount[i2]) {
    const v = g.mount[i2];
    const names: string[] = [];
    const dev = mountDev(v);
    if (dev && dev !== T.PIPE) names.push(DEFS[dev].name.toLowerCase());
    if (mountHasWire(v)) names.push("кабель");
    if (mountHasPipe(v)) names.push("воздуховод");
    removeMount(g, i2, true, "all", true);
    pushMsg(g, `Снято перед кладкой: ${names.join(", ")}.`, "info");
  }
  g.placed.add(i2);
  recomputeColumn(g, x);
  g.tileVer++;
  g.dirtySeal = true; g.dirtyPower = true;
  g.structDirty = true;
  g.stats.placed++;
  return true;
}

// ---------- взаимодействие ----------
// все взаимодействия — через курсор: устройство берём под курсором,
// а не рядом с телом игрока (курсор должен быть в пределах досягаемости)
export function nearestDevice(g: Game): { i: number; kind: string; d: number } | null {
  const p = g.player;
  const wx = g.input.wx ?? p.x, wy = g.input.wy ?? p.y - 9;
  if (Math.hypot(wx - p.x, wy - (p.y - 9)) > REACH + 12) return null; // курсор слишком далеко от тела
  const cx = Math.floor(wx), cy = Math.floor(wy);
  let best: { i: number; kind: string; d: number } | null = null;
  for (let dy = -25; dy <= 25; dy++)
    for (let dx = -25; dx <= 25; dx++) {
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= g.W || y >= g.H) continue;
      const i = idxOf(x, y);
      const dev = DEFS[g.tiles[i]].device || DEFS[mountDev(g.mount[i])]?.device;
      if (!dev) continue;
      const d = Math.hypot(x + 0.5 - wx, y + 0.5 - wy);
      if (d < 22 && (!best || d < best.d)) best = { i, kind: dev, d };
    }
  return best;
}

export function canSleep(g: Game): boolean {
  const p = g.player;
  const cx = Math.floor(p.x), cy = Math.floor(p.y - 9);
  let bed = false;
  for (let dy = -30; dy <= 30; dy++) for (let dx = -40; dx <= 40; dx++)
    if (tileAt(g, cx + dx, cy + dy) === T.BED) bed = true;
  if (!bed) return false;
  for (const e of g.enemies) if (Math.hypot(e.x - p.x, e.y - p.y) < 180) return false;
  return true;
}

export function interact(g: Game) {
  const n = nearestDevice(g);
  if (!n) return;
  const i = n.i;
  const m = g.meta.get(i);
  const root = m?.root !== undefined ? m.root : i;
  const rm = g.meta.get(root);
  if (n.kind === "door" || n.kind === "hatch") {
    if (rm) {
      rm.open = !rm.open;
      g.dirtySeal = true;
      g.structDirty = true;
      for (const c of (rm.cells ?? [root])) markDirty(g, c % g.W, Math.floor(c / g.W)); // перезапекание чанков с фасками соседей
      pushMsg(g, rm.open ? "Открыто." : "Закрыто.", "info");
    }
  } else if (n.kind === "generator" && rm) {
    if ((g.inv.fuel ?? 0) > 0) {
      g.inv.fuel!--;
      rm.fuel = (rm.fuel ?? 0) + 5;
      rm.on = true;
      g.dirtyPower = true;
      pushMsg(g, `Генератор заправлен: запас ${rm.fuel!.toFixed(1)} дн.`, "good");
    } else {
      rm.on = !(rm.on ?? false);
      g.dirtyPower = true;
      pushMsg(g, rm.on ? "Генератор включён (без топлива не заработает)." : "Генератор выключен.", rm.on ? "warn" : "info");
    }
  } else if ((n.kind === "stove" || n.kind === "campfire") && rm) {
    rm.on = !(rm.on ?? false);
    pushMsg(g, rm.on ? "Огонь разожжён." : "Огонь потушен.", "info");
  } else if (n.kind === "watertank") {
    pushMsg(g, `В цистерне ${Math.floor(rm?.water ?? 0)} л воды.`, "info");
  } else if (n.kind === "well") {
    const tank = findNearDevice(g, T.WATERTANK, 70);
    if (tank !== null && (g.meta.get(tank)?.water ?? 0) < 45) {
      const tm = g.meta.get(tank)!;
      tm.water = Math.min(45, (tm.water ?? 0) + 10);
      pushMsg(g, `Набрано из скважины: в цистерне ${Math.floor(tm.water ?? 0)} л.`, "good");
    } else if (tank !== null) pushMsg(g, "Цистерна полна.", "info");
    else pushMsg(g, "Скважина есть, а цистерны рядом нет — поставьте её в 7 м.", "warn");
  } else if (n.kind === "foodcrate") {
    pushMsg(g, `В ящике ${Math.floor(rm?.food ?? 0)} сут. запасов.`, "info");
  } else if (n.kind === "storefood") {
    pushMsg(g, `На стеллаже ${Math.floor(rm?.food ?? 0)} сут. запасов.`, "info");
  } else if (n.kind === "camera") {
    const e = g.enemies.length ? g.enemies[Math.floor(g.enemies.length / 2)] : null;
    pushMsg(g, e
      ? `Камера: движение в ${(Math.hypot(e.x - g.player.x, (e.y - 9) - (g.player.y - 9)) / M2T).toFixed(0)} м от вас!`
      : "Камера: вокруг чисто.", e ? "warn" : "info");
  } else if (n.kind === "bed") {
    if (canSleep(g)) { g.sleep = true; pushMsg(g, "Засыпаем до утра…", "good"); }
    else pushMsg(g, "Не уснуть: рядом враг или кровати нет в досягаемости.", "warn");
  } else if (n.kind === "radio") {
    pushMsg(g, "Радио шипит: «…экстренные сводки каждые два часа…»", "radio");
  }
}

// ---------- выстрел ----------
export function shootOnce(g: Game): boolean {
  if (g.sel !== "shotgun") return false;
  if ((g.inv.ammo ?? 0) <= 0) { pushMsg(g, "Нет патронов! Купите в магазине (B).", "warn"); return false; }
  const p = g.player;
  const wx = g.input.wx ?? p.x + p.facing * 30;
  const wy = g.input.wy ?? p.y - 10;
  const ang = Math.atan2(wy - (p.y - 10), wx - p.x);
  g.inv.ammo!--;
  p.swing = 0.25;
  const dx = Math.cos(ang), dy = Math.sin(ang);
  spawnParticles(g, p.x + dx * 8, p.y - 10 + dy * 8, 4, "spark");
  let hit: Enemy | null = null;
  let tHit = 96;
  for (const e of g.enemies) {
    for (let t = 4; t < 96; t += 2) {
      const bx = p.x + dx * t, by = p.y - 10 + dy * t;
      const cell = tileAt(g, Math.floor(bx), Math.floor(by));
      if (DEFS[cell].solid && cell !== T.LADDER) break;
      if (Math.hypot(bx - e.x, by - (e.y - 8)) < 8) { if (t < tHit) { tHit = t; hit = e; } break; }
    }
  }
  if (hit) {
    hit.hp -= 34;
    hit.stun = 0.35; // отброс в оглушение
    hit.kbx = Math.cos(ang) * 80;
    hit.vy = Math.min(hit.vy, -20);
    spawnParticles(g, hit.x, hit.y - 8, 8, hit.kind === "robot" ? "spark" : "blood");
    if (hit.hp <= 0) killEnemy(g, hit);
  }
  return true;
}

function killEnemy(g: Game, e: Enemy) {
  const k = g.enemies.indexOf(e);
  if (k >= 0) g.enemies.splice(k, 1);
  g.stats.kills++;
  spawnParticles(g, e.x, e.y - 0.8, 10, e.kind === "robot" ? "spark" : "blood");
  const names: Record<string, string> = { zombie: "Мертвец", robot: "Машина", raider: "Мародёр" };
  pushMsg(g, `${names[e.kind]} уничтожен (всего ${g.stats.kills}).`, "good");
}

export function hurtPlayer(g: Game, dmg: number, cause: string) {
  const p = g.player;
  if (g.phase === "over") return;
  if ((g.inv.helmet ?? 0) > 0) dmg *= 0.5; // каска
  p.hp -= dmg;
  p.hurtT = 0.4;
  g.stats.dmg += dmg;
  g.lastHurt = cause;
  g.shake = Math.max(g.shake, 0.25);
  if (p.hp <= 0) die(g, cause);
}

function die(g: Game, cause: string) {
  g.phase = "over";
  g.win = false;
  g.cause = cause;
}

// ---------- враги ----------
function spawnEnemy(g: Game, kind: Enemy["kind"], x?: number) {
  if (g.enemies.length > 26) return;
  let sx: number;
  if (x !== undefined) sx = x;
  else {
    sx = Math.random() < 0.5 ? irnd(20, 140) : irnd(g.W - 150, g.W - 30);
    if (Math.abs(sx - g.player.x) < 200) sx = Math.round(g.player.x + (sx < g.W / 2 ? -300 : 300));
    sx = clamp(sx, 20, g.W - 30);
  }
  const y = surfaceY(g, sx) - 26;
  const hp = kind === "zombie" ? 45 : kind === "robot" ? 115 : 85;
  g.enemies.push({
    kind, x: sx + 0.5, y, vx: 0, vy: 0, hp, maxhp: hp,
    onGround: false, meleeCd: 0, shootCd: rnd(1, 2), anim: Math.random() * 6,
    tBreak: 0, breakIdx: -1, despawn: 0,
    stun: 0, kbx: 0, noLosT: 0, wanderT: 0, wanderDir: 0,
    shamble: kind === "zombie" ? rnd(0.65, 1.15) : rnd(0.9, 1.1),
  });
  // камера заметила появление врага
  if ([...g.meta.values()].some((mm) => mm.cells && g.tiles[mm.cells[0]] === T.CAMERA))
    pushMsg(g, "Камера: зафиксировано движение — кто-то появился на участке.", "warn");
}

function losClear(g: Game, x0: number, y0: number, x1: number, y1: number): boolean {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const x = Math.floor(x0 + (x1 - x0) * t), y = Math.floor(y0 + (y1 - y0) * t);
    const id = tileAt(g, x, y);
    if (DEFS[id].solid && !DEFS[id].transparent) return false;
    if (isFrame(id) && !doorOpen(g, idxOf(clamp(x, 0, g.W - 1), clamp(y, 0, g.H - 1)))) return false;
  }
  return true;
}

interface Body { x: number; y: number; vx: number; vy: number; onGround: boolean; }

function collideBody(g: Game, b: Body, w: number, h: number): boolean {
  const x0 = Math.floor(b.x - w), x1 = Math.floor(b.x + w);
  const y0 = Math.floor(b.y - h + 0.02), y1 = Math.floor(b.y - 0.02);
  for (let yy = y0; yy <= y1; yy++)
    for (let xx = x0; xx <= x1; xx++)
      if (isSolid(g, idxOf(clamp(xx, 0, g.W - 1), clamp(yy, 0, g.H - 1)))) return true;
  return false;
}

function moveBody(g: Game, b: Body, dt: number, wishX: number, wantJump: boolean, w: number, h: number, climbVy?: number | null, coyoteJump = false, autoJump = false): { hitWall: boolean; wallIdx: number } {
  const midI = idxOf(clamp(Math.floor(b.x), 0, g.W - 1), clamp(Math.floor(b.y - h * 0.5), 0, g.H - 1));
  const inWater = g.water[midI] === 1;
  if (climbVy !== undefined && climbVy !== null) {
    b.vy = climbVy; // лестница/плавание: движение без гравитации
  } else {
    b.vy += GRAV * (inWater ? 0.22 : 1) * dt;
    if (inWater) b.vy = clamp(b.vy, -30, 22);
  }
  b.vx = wishX;
  b.x += b.vx * dt;
  let hitWall = false, wallIdx = -1, autoJumpBlocked = false;
  if (collideBody(g, b, w, h)) {
    // автошаг на блок высотой 1 клетку (10 см)
    const lifted: Body = { ...b, y: b.y - 1.08 };
    if (b.onGround && !collideBody(g, lifted, w, h)) {
      b.y -= 1.08;
    } else {
      b.x -= b.vx * dt;
      hitWall = true;
      autoJumpBlocked = autoJump && b.onGround && wishX !== 0;
      const fx = clamp(Math.floor(b.x + Math.sign(b.vx || 1) * (w + 1)), 0, g.W - 1);
      wallIdx = idxOf(fx, Math.floor(b.y - 6));
    }
  }
  b.y += b.vy * dt;
  if (collideBody(g, b, w, h)) {
    if (b.vy > 0) { b.y = Math.floor(b.y); b.onGround = true; }
    else { b.y = Math.floor(b.y - h) + 1 + h; }
    b.vy = 0;
  } else if (b.vy > 1) {
    b.onGround = false;
  }
  if ((wantJump && (b.onGround || coyoteJump)) || autoJumpBlocked) {
    b.vy = -JUMP_V * (inWater ? 0.55 : 1);
    b.onGround = false;
  }
  if (b.y > g.H + 30) { b.y = 20; b.vy = 0; }
  b.x = clamp(b.x, 10, g.W - 10);
  b.y = clamp(b.y, 10, g.H - 0.01);
  return { hitWall, wallIdx };
}

function enemyAI(g: Game, e: Enemy, dt: number) {
  const p = g.player;
  const dx = p.x - e.x, dy = (p.y - 10) - (e.y - 9);
  const dist = Math.hypot(dx, dy);
  const names: Record<string, string> = { zombie: "мертвец", robot: "машина", raider: "мародёр" };
  const speedBase = (e.kind === "zombie" ? 15.5 : e.kind === "raider" ? 21 : 13.5) * e.shamble;
  const daySlow = e.kind === "zombie" && daylight(g) > 0.3 ? 0.4 : 1;
  e.meleeCd -= dt; e.shootCd -= dt;
  e.stun = Math.max(0, e.stun - dt);
  e.kbx *= Math.pow(0.004, dt); // отбрасывание гаснет

  const los = losClear(g, e.x, e.y - 9, p.x, p.y - 10);
  if (los && dist < 160) e.noLosT = 0;
  else e.noLosT += dt;

  let wish: number;
  const ranged = e.kind === "raider" || e.kind === "robot";
  const inRange = ranged && dist < 90 && dist > 14;
  if (e.stun > 0) {
    wish = e.kbx; // оглушён: только отбрасывание
  } else if (inRange && los) {
    if (e.shootCd <= 0) {
      e.shootCd = e.kind === "robot" ? 1.15 : 1.5;
      const ang = Math.atan2(dy, dx) + rnd(-0.05, 0.05);
      g.bullets.push({ x: e.x, y: e.y - 9, vx: Math.cos(ang) * 260, vy: Math.sin(ang) * 260, life: 1.1, enemy: true, dmg: e.kind === "robot" ? 12 : 10 });
      spawnParticles(g, e.x + Math.cos(ang) * 8, e.y - 9 + Math.sin(ang) * 8, 2, "spark");
    }
    wish = dist > 40 ? Math.sign(dx) * speedBase * 0.5 : 0;
  } else if (e.kind === "raider" && e.hp < e.maxhp * 0.3 && dist < 120) {
    // раненый мародёр отступает, продолжая отстреливаться
    if (los && e.shootCd <= 0) {
      e.shootCd = 1.7;
      const ang = Math.atan2(dy, dx) + rnd(-0.08, 0.08);
      g.bullets.push({ x: e.x, y: e.y - 9, vx: Math.cos(ang) * 260, vy: Math.sin(ang) * 260, life: 1.1, enemy: true, dmg: 10 });
    }
    wish = -Math.sign(dx) * speedBase * 0.8;
  } else if (e.noLosT > 5 && dist > 110) {
    // цель потеряна из виду — не долбятся в стену, а бродят рядом
    e.wanderT -= dt;
    if (e.wanderT <= 0) {
      e.wanderT = rnd(1.2, 3.2);
      e.wanderDir = Math.random() < 0.35 ? 0 : Math.random() < 0.5 ? -1 : 1;
    }
    wish = e.wanderDir * speedBase * 0.45;
  } else {
    wish = Math.abs(dx) > 3 ? Math.sign(dx) * speedBase * daySlow : 0;
    // мертвецы шатаются и спотыкаются на ходу
    if (e.kind === "zombie" && wish !== 0 && Math.random() < dt * 0.1) {
      e.stun = 0.35;
      e.kbx = 0;
    }
  }

  const wasGround = e.onGround;
  const preVy = e.vy;
  const r = moveBody(g, e, dt, wish, false, 3.4, 17);
  // урон от падения
  if (e.onGround && !wasGround && preVy > 190)
    e.hp -= (preVy - 190) * 0.5;
  if (e.hp <= 0) { killEnemy(g, e); return; }
  // колючая проволока под ногами
  const footI = idxOf(clamp(Math.floor(e.x), 0, g.W - 1), clamp(Math.floor(e.y - 1), 0, g.H - 1));
  if (g.tiles[footI] === T.BARBED && e.stun <= 0) {
    e.hp -= 8 * dt;
    e.stun = Math.max(e.stun, 0.1);
    if (e.hp <= 0) { killEnemy(g, e); return; }
  }
  // прыжок: через ступеньки и при упоре в стену
  if (e.stun <= 0 && Math.abs(dx) > 4 && e.onGround && Math.random() < dt * (r.hitWall ? 4 : 1.1))
    e.vy = -JUMP_V * 0.92;
  e.anim += Math.abs(wish) * dt * 3;

  // ближняя атака
  if (e.stun <= 0 && Math.abs(dx) < 12.5 && Math.abs(dy) < 17 && e.meleeCd <= 0) {
    e.meleeCd = 1.0;
    hurtPlayer(g, e.kind === "zombie" ? 7 : e.kind === "raider" ? 9 : 11, names[e.kind]);
  }

  // ломание блока перед собой: целятся в СЛАБЫЙ материал (как настоящие сапёры)
  if (r.hitWall && e.stun <= 0 && Math.abs(dx) > 3) {
    const fx = clamp(Math.floor(e.x + Math.sign(dx) * 7), 0, g.W - 1);
    let wi = r.wallIdx, bestCap = Infinity;
    for (const yy of [Math.floor(e.y - 6), Math.floor(e.y - 13)]) {
      const ci = idxOf(fx, clamp(yy, 0, g.H - 1));
      const cid = g.tiles[ci];
      if (cid === T.AIR || cid === T.BEDROCK || !isSolid(g, ci)) continue;
      const c = cellCap(DEFS[cid]);
      if (c < bestCap) { bestCap = c; wi = ci; }
    }
    const id = g.tiles[wi];
    if (id !== T.AIR && id !== T.BEDROCK && isSolid(g, wi)) {
      const dps = e.kind === "raider" ? 140 : e.kind === "robot" ? 100 : 70;
      g.hpArr[wi] = Math.max(0, g.hpArr[wi] - dps * dt);
      spawnParticles(g, (wi % g.W) + 0.5, Math.floor(wi / g.W) + 0.5, 1, "dust");
      if (g.hpArr[wi] <= 0) {
        breakTile(g, wi, false, true);
        pushMsg(g, `${names[e.kind][0].toUpperCase()}${names[e.kind].slice(1)} проломил ${DEFS[id].name.toLowerCase()}!`, "bad");
        g.shake = Math.max(g.shake, 0.3);
      }
    }
  }
  // утопление
  const headI = idxOf(clamp(Math.floor(e.x), 0, g.W - 1), clamp(Math.floor(e.y - 14), 0, g.H - 1));
  if (g.water[headI]) {
    e.hp -= 3 * dt;
    if (e.hp <= 0) { killEnemy(g, e); return; }
  }
  e.despawn += dt;
  if (e.despawn > 25 && dist > 550) {
    const k = g.enemies.indexOf(e);
    if (k >= 0) g.enemies.splice(k, 1);
  }
}

// ---------- свет/среда ----------
export function daylight(g: Game): number {
  const tod = g.tod;
  if (tod < 0.25 || tod > 0.75) return 0;
  return clamp(Math.sin(((tod - 0.25) / 0.5) * Math.PI) * 1.35, 0, 1);
}

function playerShield(g: Game): number {
  const p = g.player;
  const x = clamp(Math.floor(p.x), 0, g.W - 1);
  if (inSolid(g)) return 0; // фантом внутри породы — защиты нет
  let sum = 0;
  for (let y = Math.floor(p.y - 18); y >= 0; y--) {
    const i = idxOf(x, y);
    if (isAirtight(g, i)) sum += cellShield(g.tiles[i]);
    if (isSky(g, x, y)) break;
  }
  const depth = Math.max(0, (g.surf[x] - (p.y - 9)) / M2T); // метры
  return Math.min(0.95, sum / 9 + depth * 0.028);
}

function sealScan(g: Game) {
  const p = g.player;
  g.roomCells.clear();
  const px = clamp(Math.floor(p.x), 0, g.W - 1);
  const start = idxOf(px, clamp(Math.floor(p.y - 9), 0, g.H - 1));
  if (DEFS[g.tiles[start]].solid) { g.sealed = false; g.filterOk = false; return; }
  const seen = new Set<number>([start]);
  const q: number[] = [start];
  let isSealed = !isSky(g, px, Math.floor(p.y - 9));
  while (q.length) {
    const i = q.pop()!;
    g.roomCells.add(i);
    const x = i % g.W, y = Math.floor(i / g.W);
    for (let k = 0; k < 4; k++) {
      const nx = x + (k === 0 ? -1 : k === 1 ? 1 : 0);
      const ny = y + (k === 2 ? -1 : k === 3 ? 1 : 0);
      if (nx < 0 || ny < 0 || nx >= g.W || ny >= g.H) { isSealed = false; continue; }
      const n = idxOf(nx, ny);
      if (seen.has(n) || isAirtight(g, n)) continue;
      seen.add(n);
      q.push(n);
      if (isSky(g, nx, ny)) isSealed = false;
    }
  }
  g.sealed = isSealed;
  g.filterOk = false;
  for (const c of g.roomCells)
    if (g.tiles[c] === T.FILTER && g.powered.has(c) && g.vented.has(c)) { g.filterOk = true; break; }
}

function powerScan(g: Game) {
  g.powered.clear();
  const conduct = (id: number) =>
    id === T.WIRE || id === T.GENERATOR || id === T.SOLAR || id === T.SOLAR2 || id === T.WINDGEN || id === T.LAMP || id === T.HEATER || id === T.HEATER2 || id === T.FILTER;
  const conductCell = (i: number) => conduct(g.tiles[i]) || conduct(mountDev(g.mount[i])) || mountHasWire(g.mount[i]);
  for (const [i, m] of g.meta) {
    if (m.root !== undefined) continue; // многозачерк: источники считаем в корне
    const id = g.tiles[i];
    const isSrc =
      (id === T.GENERATOR && (m.on ?? false) && (m.fuel ?? 0) > 0) ||
      ((id === T.SOLAR || id === T.SOLAR2) && daylight(g) > 0.06) ||
      (id === T.WINDGEN && !isSkyBlockedForWind(g, i));
    if (!isSrc || g.powered.has(i)) continue;
    const q = [i];
    g.powered.add(i);
    while (q.length) {
      const c = q.pop()!;
      const x = c % g.W, y = Math.floor(c / g.W);
      for (let k = 0; k < 4; k++) {
        const nx = x + (k === 0 ? -1 : k === 1 ? 1 : 0);
        const ny = y + (k === 2 ? -1 : k === 3 ? 1 : 0);
        if (nx < 0 || ny < 0 || nx >= g.W || ny >= g.H) continue;
        const n = idxOf(nx, ny);
        if (g.powered.has(n) || !conductCell(n)) continue;
        g.powered.add(n);
        q.push(n);
      }
    }
  }
}

// ветряк работает только на открытом воздухе (мачта выше всего в столбце)
function isSkyBlockedForWind(g: Game, i: number): boolean {
  const x = i % g.W;
  const top = i - x >= 0 ? i - x : 0;
  void top;
  return !isSky(g, x, Math.floor(i / g.W));
}

// ---------- вентиляция ----------
// фильтр гонит воздух только если воздуховод (монтажный слой) ведёт от него
// до клетки открытого неба — воздухозаборник. Трубы проходят сквозь стены.
function ventScan(g: Game) {
  g.vented.clear();
  for (const [i, m] of g.meta) {
    if (m.root !== undefined) continue; // многозачерк: фильтр считаем в корне
    if (g.tiles[i] !== T.FILTER) continue;
    const seen = new Set<number>([i]);
    const q = [i];
    let ok = false;
    while (q.length && !ok) {
      const c = q.pop()!;
      const x = c % g.W, y = Math.floor(c / g.W);
      for (let k = 0; k < 4 && !ok; k++) {
        const nx = x + (k === 0 ? -1 : k === 1 ? 1 : 0);
        const ny = y + (k === 2 ? -1 : k === 3 ? 1 : 0);
        if (nx < 0 || ny < 0 || nx >= g.W || ny >= g.H) continue;
        if (isSky(g, nx, ny)) { ok = true; break; } // конец трубы на открытом небе
        const n = idxOf(nx, ny);
        if (seen.has(n)) continue;
        if ((g.mount[n] & MOUNT_PIPE) || g.tiles[n] === T.FILTER) { seen.add(n); q.push(n); }
      }
    }
    if (ok) g.vented.add(i);
  }
}
// ---------- вода ----------
// вода приходит СВЕРХУ, как и в жизни: заполняются все открытые небу клетки
// ниже уровня наводнения (дождь и подъём русла), а потом растекается по
// связанным полостям. Изолированная пещера остаётся сухой, пока в ней нет щели.
function updateWater(g: Game) {
  if (g.floodStage === "none" || g.floodStage === "done" || g.floodLevel < 0) return;
  const level = g.floodLevel;
  g.water.fill(0);
  const q: number[] = [];
  const enq = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= g.W || y >= g.H) return;
    if (y < level) return;
    const i = idxOf(x, y);
    if (g.water[i] || isSolid(g, i)) return;
    g.water[i] = 1;
    q.push(i);
  };
  // посев: вся колонна открытого неба от уровня потопа до первого препятствия
  for (let x = 0; x < g.W; x++) {
    const top = g.topO[x];
    for (let y = level; y < top; y++) enq(x, y);
  }
  // растекание по связанному воздуху (в подвалы, пещеры, щели)
  while (q.length) {
    const i = q.pop()!;
    const x = i % g.W, y = Math.floor(i / g.W);
    enq(x - 1, y); enq(x + 1, y); enq(x, y + 1); enq(x, y - 1);
  }
}

function avgSurface(g: Game): number {
  let s = 0;
  for (let x = 0; x < g.W; x += 4) s += g.surf[x];
  return Math.round(s / Math.ceil(g.W / 4));
}

function floodProgress(g: Game) {
  const d = g.disaster;
  if (!d.flood) return;
  const sDays = g.day - PREP_DAYS + g.tod;
  const avg = avgSurface(g);
  if (sDays < 0) { g.floodStage = "none"; g.floodLevel = -1; return; }
  if (sDays < 2.5) {
    g.floodStage = "rise";
    g.floodLevel = Math.round(avg + 10 - 80 * (sDays / 2.5));
  } else if (sDays < 5.5) {
    g.floodStage = "hold";
    g.floodLevel = Math.round(avg - 70);
  } else if (sDays < 8.5) {
    g.floodStage = "recede";
    g.floodLevel = Math.round(avg - 70 + ((sDays - 5.5) / 3) * 80);
  } else {
    g.floodStage = "done";
    g.floodLevel = -1;
  }
}

// ---------- метеоры / взрывы / толчки ----------
function explode(g: Game, x: number, y: number, r: number) {
  for (let dy = -r - 10; dy <= r + 10; dy++)
    for (let dx = -r - 10; dx <= r + 10; dx++) {
      const tx = Math.floor(x + dx), ty = Math.floor(y + dy);
      if (tx < 0 || ty < 0 || tx >= g.W || ty >= g.H) continue;
      const d = Math.hypot(tx + 0.5 - x, ty + 0.5 - y);
      if (d > r) continue;
      const i = idxOf(tx, ty);
      const id = g.tiles[i];
      if (id === T.AIR || id === T.BEDROCK) continue;
      if (d < r * 0.6) breakTile(g, i, false, true);
      else g.hpArr[i] = Math.max(0, g.hpArr[i] - 12 * (1 - d / r));
      if (g.tiles[i] !== T.AIR && g.tiles[i] !== T.BEDROCK && g.hpArr[i] <= 0)
        breakTile(g, i, false, true);
    }
  const p = g.player;
  const pd = Math.hypot(p.x - x, p.y - 9 - y);
  if (pd < r + 25) hurtPlayer(g, (1 - pd / (r + 25)) * 70, "взрыв метеорита");
  for (const e of [...g.enemies]) {
    const ed = Math.hypot(e.x - x, e.y - 9 - y);
    if (ed < r + 20) { e.hp -= (1 - ed / (r + 20)) * 90; if (e.hp <= 0) killEnemy(g, e); }
  }
  g.shake = Math.max(g.shake, 0.8);
  for (let n = 0; n < 26; n++) {
    const a = Math.random() * Math.PI * 2, sp = rnd(20, 90);
    g.parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30, life: rnd(0.4, 1.2), max: 1.2, kind: Math.random() < 0.5 ? "fire" : "smoke", size: rnd(3, 9) });
  }
  g.dirtySeal = true; g.dirtyPower = true;
}

function doQuake(g: Game) {
  const mag = rnd(4.5, 7.6);
  g.shake = Math.max(g.shake, 1.4 + (mag - 4.5) * 0.3);
  pushMsg(g, `Землетрясение! Магнитуда ${mag.toFixed(1)} — держитесь!`, "bad");
  const n = Math.round(400 + mag * 160);
  for (let k = 0; k < n; k++) {
    const x = irnd(20, g.W - 30);
    const depth = Math.floor(Math.abs(rnd(0, 1) - rnd(0, 1)) * 140);
    const y = clamp(g.surf[x] + depth, 10, g.H - 30);
    const i = idxOf(x, y);
    if (g.tiles[i] === T.AIR || g.tiles[i] === T.BEDROCK) continue;
    g.hpArr[i] -= mag * rnd(0.4, 0.9);
    if (g.hpArr[i] <= 0) {
      breakTile(g, i, false, true);
      spawnParticles(g, x + 0.5, y + 0.5, 5, "dust");
    }
  }
  g.dirtySeal = true; g.dirtyPower = true;
}

function updateMeteors(g: Game, dt: number) {
  if (!g.disaster.meteorsPerDay || g.phase !== "surv") return;
  g.timers.meteorT -= dt;
  if (g.timers.meteorT <= 0) {
    g.timers.meteorT = DAY_LEN / (g.disaster.meteorsPerDay * rnd(0.7, 1.3));
    const x = clamp(g.player.x + rnd(-450, 450), 30, g.W - 40);
    g.meteors.push({ x, y: -30, vx: rnd(-25, 25), vy: rnd(110, 150) });
    if (g.inv.radio) pushMsg(g, "Радио: свист в небе — падает!", "radio");
  }
  for (const m of [...g.meteors]) {
    m.x += m.vx * dt; m.y += m.vy * dt;
    if (Math.random() < dt * 40)
      g.parts.push({ x: m.x, y: m.y, vx: rnd(-10, 10), vy: rnd(-10, 0), life: 0.5, max: 0.5, kind: "fire", size: rnd(3, 6) });
    const cellId = tileAt(g, Math.floor(m.x), Math.floor(m.y));
    if ((m.y > 0 && cellId !== T.AIR && cellId !== T.WATER) || m.y > g.H - 30) {
      explode(g, m.x, m.y, 27);
      const k = g.meteors.indexOf(m);
      if (k >= 0) g.meteors.splice(k, 1);
    }
  }
}

// ---------- частицы ----------
function spawnParticles(g: Game, x: number, y: number, n: number, kind: Particle["kind"]) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = rnd(5, 30);
    g.parts.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 10,
      life: rnd(0.3, 0.9), max: 0.9, kind, size: kind === "dust" ? rnd(2, 5) : rnd(2, 4),
    });
  }
  if (g.parts.length > 600) g.parts.splice(0, g.parts.length - 600);
}

function updateParticles(g: Game, dt: number) {
  for (const p of [...g.parts]) {
    p.life -= dt;
    if (p.life <= 0) { g.parts.splice(g.parts.indexOf(p), 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.kind === "smoke" || p.kind === "fire" || p.kind === "spark") p.vy -= 60 * dt;
    if (p.kind === "dust" || p.kind === "blood") p.vy += 80 * dt;
    if (p.kind === "ash" || p.kind === "snow") { p.vx += Math.sin(g.time * 2 + p.y) * dt * 6; p.vy += 12 * dt; }
    if (p.kind === "rain") p.vy += 140 * dt;
    if (p.kind === "gas") { p.vx += Math.sin(g.time + p.x) * dt * 10; p.vy -= 4 * dt; }
    if (p.kind === "bubble") p.vy -= 25 * dt;
  }
}

function spawnWeather(g: Game, dt: number) {
  const d = g.disaster;
  const halfW = g.input.cw / 2 / (TILE * g.cam.z);
  const camL = g.cam.x - halfW, camR = g.cam.x + halfW;
  const camT = g.cam.y - g.input.ch / 2 / (TILE * g.cam.z);
  const wet = g.floodStage === "rise" || g.floodStage === "hold";
  const raining = wet || (g.phase === "prep" && d.flood);
  if (raining && Math.random() < 70 * dt) {
    g.parts.push({ x: rnd(camL, camR), y: camT - 10, vx: 25, vy: 0, life: 6, max: 6, kind: "rain", size: 9 });
  }
  if (d.ash && g.phase !== "prep" && Math.random() < 16 * dt) {
    g.parts.push({ x: rnd(camL, camR), y: camT - 10, vx: rnd(-10, 10), vy: 0, life: 7, max: 7, kind: "ash", size: rnd(2, 3.5) });
  }
  if (d.temp !== undefined && d.temp < -35 && !d.ash && g.phase !== "prep" && Math.random() < 16 * dt) {
    g.parts.push({ x: rnd(camL, camR), y: camT - 10, vx: rnd(-10, 10), vy: 0, life: 7, max: 7, kind: "snow", size: rnd(2, 3.5) });
  }
  if (d.gas && g.phase !== "prep" && Math.random() < 9 * dt) {
    g.parts.push({ x: rnd(camL, camR), y: rnd(camT, camT + 200), vx: rnd(-5, 5), vy: rnd(-3, 3), life: 4, max: 4, kind: "gas", size: rnd(8, 18) });
  }
}

// ---------- нужды ----------
function findNearDevice(g: Game, tileId: number, r: number): number | null {
  const p = g.player;
  const cx = Math.floor(p.x), cy = Math.floor(p.y - 9);
  let best: number | null = null, bd = 1e9;
  for (const [i, m] of g.meta) {
    if (m.root !== undefined) continue; // многозачерк: считаем корень
    if (g.tiles[i] !== tileId) continue;
    const cells = m.cells;
    const fx = cells ? cells[0] % g.W + (DEFS[tileId].foot?.[0] ?? 1) / 2 : (i % g.W) + 0.5;
    const fy = cells ? Math.floor(cells[0] / g.W) + (DEFS[tileId].foot?.[1] ?? 1) / 2 : Math.floor(i / g.W) + 0.5;
    const d = Math.hypot(fx - cx, fy - cy);
    if (d <= r && d < bd) { bd = d; best = i; }
  }
  return best;
}

export function envTemp(g: Game): number {
  const p = g.player;
  const x = clamp(Math.floor(p.x), 0, g.W - 1);
  const depth = inSolid(g) ? 0 : Math.max(0, (g.surf[x] - (p.y - 9)) / M2T);
  let env = g.outTemp + depth * 0.85 + (g.sealed ? 6 : 0);
  for (const [i, m] of g.meta) {
    if (m.root !== undefined) continue;
    const id = g.tiles[i];
    const dx = (i % g.W) + 0.5 - p.x, dy = Math.floor(i / g.W) + 0.5 - (p.y - 9);
    const dd = Math.hypot(dx, dy);
    if (id === T.HEATER && g.powered.has(i) && dd < 60) env += 26 * (1 - dd / 80);
    if (id === T.HEATER2 && g.powered.has(i) && dd < 100) env += 40 * (1 - dd / 120);
    if (id === T.STOVE && (m.on ?? false) && dd < 70) env += 24 * (1 - dd / 90);
    if (id === T.CAMPFIRE && (m.on ?? false) && dd < 50) env += 16 * (1 - dd / 70);
  }
  return env;
}

// фантомная камера не имеет тела: внутри сплошной породы нет ни воздуха, ни защиты
function inSolid(g: Game): boolean {
  const p = g.player;
  const i = idxOf(clamp(Math.floor(p.x), 0, g.W - 1), clamp(Math.floor(p.y - 9), 0, g.H - 1));
  return DEFS[g.tiles[i]].solid;
}
void inSolid;

// ============================================================
// ПРОКЛАДКА СЕТЕЙ: режимы ЭЛ/ТРУБ с инструментом. Указываете две
// точки — маршрут по стенам/потолку игра считает сама (Дейкстра),
// деньги списываются за метры после подтверждения. Если денег
// не хватает — линия обрывается на той клетке, где закончились.
// ============================================================

const routeTool = (pipe: boolean): ItemId => (pipe ? "pipetool" : "cabletool");
export const routePrice = (pipe: boolean): number => (pipe ? PIPE_M_PRICE : WIRE_M_PRICE);
export const hasRouteTool = (g: Game, pipe: boolean): boolean =>
  (g.inv[routeTool(pipe)] ?? 0) > 0;

// Дейкстра по клеткам. Стоимость шага: база 1; сквозь стену (сверление) +2;
// клетка без опоры рядом +4 (провис); вдоль уже проложенной линии — 0.4.
export function routePath(g: Game, x0: number, y0: number, x1: number, y1: number, pipe: boolean, maxCost = 2400): number[] | null {
  const inB = (x: number, y: number) => x >= 0 && y >= 0 && x < g.W && y < g.H;
  if (!inB(x0, y0) || !inB(x1, y1)) return null;
  const N = g.W * g.H;
  const dist = new Float32Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const done = new Uint8Array(N);
  const routeSupported = (x: number, y: number) => {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy;
      if (!inB(nx, ny)) continue;
      const tid = g.tiles[idxOf(nx, ny)];
      if (isSolid(g, idxOf(nx, ny)) || PROP_IDS.has(tid)) return true;
    }
    return false;
  };
  const passable = (i: number) => g.tiles[i] !== T.BEDROCK && !g.water[i];
  const hasLine = (i: number) => (pipe ? mountHasPipe(g.mount[i]) : mountHasWire(g.mount[i]));
  // простая двоичная куча
  const hI: number[] = [], hK: number[] = [];
  const push = (k: number, d: number) => {
    hI.push(k); hK.push(d);
    let c = hI.length - 1;
    while (c > 0) { const p = (c - 1) >> 1; if (hK[p] <= hK[c]) break; [hI[p], hI[c]] = [hI[c], hI[p]]; [hK[p], hK[c]] = [hK[c], hK[p]]; c = p; }
  };
  const pop = (): number => {
    const k = hI[0];
    const lk = hI.pop()!, ld = hK.pop()!;
    if (hI.length) {
      hI[0] = lk; hK[0] = ld;
      let c = 0;
      for (;;) {
        const l = 2 * c + 1, r = l + 1; let m = c;
        if (l < hI.length && hK[l] < hK[m]) m = l;
        if (r < hI.length && hK[r] < hK[m]) m = r;
        if (m === c) break;
        [hI[c], hI[m]] = [hI[m], hI[c]]; [hK[c], hK[m]] = [hK[m], hK[c]]; c = m;
      }
    }
    return k;
  };
  const tI = idxOf(x1, y1);
  if (!passable(tI)) return null;
  const s = idxOf(x0, y0);
  dist[s] = 0; push(s, 0);
  let found = false;
  while (hI.length) {
    const k = pop();
    const d = dist[k];
    if (done[k]) continue;
    done[k] = 1;
    if (k === tI) { found = true; break; }
    const x = k % g.W, y = Math.floor(k / g.W);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx, ny = y + dy;
      if (!inB(nx, ny)) continue;
      const ni = idxOf(nx, ny);
      if (done[ni] || !passable(ni)) continue;
      let c = 0.1;
      if (DEFS[g.tiles[ni]].solid) c += 0.2; // сверление сквозь стену
      if (!routeSupported(nx, ny) && !hasLine(ni)) c += 0.4; // провис без опоры
      if (hasLine(ni)) c = 0.04; // вдоль уже проложенной линии дешевле
      const nd = d + c;
      if (nd < dist[ni] && nd <= maxCost) { dist[ni] = nd; prev[ni] = k; push(ni, nd); }
    }
  }
  if (!found) return null;
  const cells: number[] = [];
  let c = tI;
  while (c !== -1 && c !== s) { cells.push(c); c = prev[c]; }
  cells.reverse();
  return cells;
}

// начало трассы: первый клик (нужен инструмент)
export function startRoute(g: Game, wx: number, wy: number): boolean {
  const pipe = g.mode === "pipe";
  if (!hasRouteTool(g, pipe)) {
    pushMsg(g, `Нужен ${pipe ? "трубоукладчик" : "кабелеукладчик"} — получите его в снабжении (B).`, "warn");
    return false;
  }
  const x = Math.floor(wx), y = Math.floor(wy);
  if (x < 0 || y < 0 || x >= g.W || y >= g.H) return false;
  g.route = { x0: x, y0: y, tx: x, ty: y, cells: [] };
  pushMsg(g, pipe
    ? "Трубоукладчик готов: укажите конечную точку. Демонтаж воздуховода возвращает оплату."
    : "Кабелеукладчик готов: укажите конечную точку. ПКМ — отмена маршрута.", "info");
  return true;
}

// предпросмотр: пересчёт маршрута к текущей цели (если клетка цели сменилась)
function updateRoutePreview(g: Game) {
  const r = g.route;
  if (!r) return;
  const wx = g.input.wx ?? -99, wy = g.input.wy ?? -99;
  const tx = Math.floor(wx), ty = Math.floor(wy);
  if (tx === r.tx && ty === r.ty) return;
  r.tx = tx; r.ty = ty;
  r.cells = routePath(g, r.x0, r.y0, tx, ty, g.mode === "pipe") ?? [];
}

// сколько метров линии надо реально положить (уже существующие — бесплатно)
export function routeNewCells(g: Game): number[] {
  const r = g.route;
  if (!r) return [];
  const bit = g.mode === "pipe" ? MOUNT_PIPE : MOUNT_WIRE;
  return r.cells.filter((i) => (g.mount[i] & bit) === 0);
}

// подтверждение: списываем деньги за метры, кладём трассу.
// Если денег не хватает — кладём сколько есть и помечаем клетку обрыва.
export function confirmRoute(g: Game): boolean {
  const r = g.route;
  if (!r) return false;
  updateRoutePreview(g);
  const pipe = g.mode === "pipe";
  const price = routePrice(pipe);
  const bit = pipe ? MOUNT_PIPE : MOUNT_WIRE;
  const cells = routeNewCells(g);
  if (cells.length === 0) {
    pushMsg(g, pipe ? "Здесь труба уже проложена." : "Здесь кабель уже проложен.", "info");
    g.route = null;
    return false;
  }
  let laid = 0;
  let cut: { x: number; y: number } | null = null;
  const perCell = price / M2T; // оплата за клетку 10 см
  for (const i of cells) {
    if (g.money < perCell) { cut = { x: i % g.W, y: Math.floor(i / g.W) }; break; }
    g.money -= perCell;
    g.mount[i] |= bit;
    laid++;
    spawnParticles(g, (i % g.W) + 0.5, Math.floor(i / g.W) + 0.5, 1, "spark");
  }
  g.dirtyPower = true;
  g.route = null;
  if (cut) {
    g.layCut = { x: cut.x, y: cut.y, t: g.time };
    pushMsg(g, `ДЕНЬГИ КОНЧИЛИСЬ: проложено ${(laid / M2T).toFixed(1)} из ${(cells.length / M2T).toFixed(1)} м. Линия оборвалась на отметке — заработаете, достроите.`, "bad");
  } else {
    const total = Math.round(laid * perCell);
    pushMsg(g, pipe
      ? `Проложено ${(laid / M2T).toFixed(1)} м воздуховода — оплачено ${total.toLocaleString("ru-RU")} ₽.`
      : `Проложено ${(laid / M2T).toFixed(1)} м кабеля — оплачено ${total.toLocaleString("ru-RU")} ₽.`, "good");
  }
  return true;
}

export function cancelRoute(g: Game, quiet = false) {
  if (g.route && !quiet) pushMsg(g, "Маршрут отменён.", "info");
  g.route = null;
}

function needsUpdate(g: Game, dt: number) {
  const p = g.player;
  const d = g.disaster;
  const dayF = dt / DAY_LEN;

  p.hunger = Math.max(0, p.hunger - 55 * dayF);
  p.thirst = Math.max(0, p.thirst - 75 * dayF);
  p.eatCd -= dt; p.drinkCd -= dt; p.medCd -= dt;

  if (p.hunger < 40 && p.eatCd <= 0) {
    const crate = findNearDevice(g, T.FOODCRATE, 70) ?? findNearDevice(g, T.STOREFOOD, 70);
    if (crate !== null && (g.meta.get(crate)?.food ?? 0) > 0) {
      const cm = g.meta.get(crate)!;
      cm.food = (cm.food ?? 0) - 1;
      p.hunger = Math.min(100, p.hunger + 60);
      p.eatCd = 6;
      g.stats.eaten++;
    } else if ((g.inv.ration ?? 0) > 0) {
      g.inv.ration!--;
      p.hunger = Math.min(100, p.hunger + 60);
      p.eatCd = 6;
      pushMsg(g, "Съеден сухпаёк из рюкзака.", "info");
    }
  }
  if (p.thirst < 40 && p.drinkCd <= 0) {
    const tank = findNearDevice(g, T.WATERTANK, 70);
    if (tank !== null && (g.meta.get(tank)?.water ?? 0) > 0) {
      const tm = g.meta.get(tank)!;
      tm.water = Math.max(0, (tm.water ?? 0) - 3);
      p.thirst = Math.min(100, p.thirst + 55);
      p.drinkCd = 5;
    } else if ((g.inv.bottle ?? 0) > 0) {
      g.inv.bottle!--;
      p.thirst = Math.min(100, p.thirst + 55);
      p.drinkCd = 5;
      pushMsg(g, "Выпита бутыль воды из рюкзака.", "info");
    }
  }
  if (p.medCd <= 0 && (p.hp < 45 || p.sick) && (g.inv.medkit ?? 0) > 0) {
    g.inv.medkit = (g.inv.medkit ?? 0) - 1;
    p.hp = Math.min(100, p.hp + 40);
    p.sick = false;
    p.medCd = 30;
    pushMsg(g, "Аптечка использована.", "good");
  }

  // дыхание: игрок под водой выдыхает запас воздуха за ~9 секунд;
  // рядом баллон воздуха — расход в 5 раз медленнее
  const headI = idxOf(clamp(Math.floor(p.x), 0, g.W - 1), clamp(Math.floor(p.y - 15), 0, g.H - 1));
  if (g.water[headI]) {
    const tankNear = findNearDevice(g, T.AIRTANK, 50) !== null;
    p.breath = Math.max(0, p.breath - dt / (tankNear ? 45 : 9));
    if (p.breath <= 0) { p.hp -= 12 * dt; g.lastHurt = "утонул"; }
  } else {
    p.breath = Math.min(1, p.breath + dt * 0.35);
  }

  // температура
  const env = envTemp(g);
  const target = clamp(((env + 15) / 40) * 100, 0, 100);
  p.warm = clamp(p.warm + (target - p.warm) * (dt / (0.6 * DAY_LEN)), 0, 100);

  // радиация
  const sDays = g.day - PREP_DAYS + g.tod;
  let radNow = 0;
  if (d.rad && sDays >= 0) radNow = d.rad.l0 * Math.pow(d.rad.decay, sDays);
  g.radLevel = radNow;
  if (radNow > 0) {
    const shield = playerShield(g);
    const iod = (g.inv.iodine ?? 0) > 0 ? 0.6 : 1;
    const mul = g.sealed ? (g.filterOk ? 0.02 : 0.35) : 1;
    p.dose = Math.min(100, p.dose + radNow * (1 - shield) * mul * iod * dayF);
    if (p.dose >= 100) { die(g, "лучевая болезнь"); return; }
  }

  // токсичный газ
  if (d.gas && sDays >= 0) {
    const gm = (g.inv.gasmask ?? 0) > 0 ? 0.3 : 1;
    if (!g.sealed) hurtPlayer(g, 5.5 * dt * (g.filterOk ? 0.2 : 1) * gm, "отравление газом");
    else if (!g.filterOk) hurtPlayer(g, 0.8 * dt * gm, "отравление газом");
    if (g.phase === "over") return;
  }

  // болезнь
  if (p.sick) {
    p.hp -= 5 * dayF;
    if (p.hp <= 0) { die(g, "болезнь"); return; }
  }

  // холод, голод, жажда
  if (p.warm < 12) { p.hp -= 5 * dayF; g.lastHurt = "обморожение"; }
  if (p.hunger <= 0) { p.hp -= 6 * dayF; g.lastHurt = "голод"; }
  if (p.thirst <= 0) { p.hp -= 10 * dayF; g.lastHurt = "жажда"; }
  if (p.hp <= 0) { die(g, g.lastHurt || "истощение"); return; }

  // регенерация
  if (p.hunger > 55 && p.thirst > 50 && p.warm > 40 && p.hp < 100)
    p.hp = Math.min(100, p.hp + 6 * dayF);
}

// ---------- смена дня ----------
function onNewDay(g: Game) {
  g.day++;
  const d = g.disaster;
  const sDays = g.day - PREP_DAYS;
  if (g.phase === "prep") {
    if (d.inflation) {
      g.priceMul = 1 + d.inflation * g.day;
      pushMsg(g, `День ${g.day + 1}: цены в магазинах выросли до ${Math.round(g.priceMul * 100)}% от исходных!`, "warn");
    }
    const news = d.news[g.day];
    if (news) pushMsg(g, `День ${g.day + 1}: ${news}`, "news");
    else pushMsg(g, `День ${g.day + 1}. До катастрофы осталось ${PREP_DAYS - g.day} дн.`, "warn");
    if (g.day >= PREP_DAYS) {
      g.phase = "surv";
      pushMsg(g, `КАТАСТРОФА: ${d.name.toUpperCase()}! Выживите ${d.surviveDays} дней.`, "bad");
      pushMsg(g, d.threat, "warn");
      if (d.rad) pushMsg(g, "Дозиметр: фон на улице смертельный. Не выходите без нужды!", "bad");
      if (d.flood) pushMsg(g, "Вода уже в пути. Проверьте герметичность!", "bad");
      const st = stockTotals(g);
      if (st.food <= 0) pushMsg(g, "Внимание: у вас нет еды! Купите ящик провизии и поставьте его рядом с убежищем.", "warn");
      if (st.water <= 0) pushMsg(g, "Внимание: у вас нет воды! Поставьте цистерну рядом с убежищем.", "warn");
      if (!g.inv.pickaxe && !g.inv.jackhammer) pushMsg(g, "Совет: без кирки камень не копается — только земля и деревья.", "info");
    }
  } else if (g.phase === "surv") {
    pushMsg(g, `День выживания ${sDays + 1} из ${d.surviveDays}.`, "info");
    if (d.rad)
      pushMsg(g, `Дозиметр: фон на улице ${(d.rad.l0 * Math.pow(d.rad.decay, sDays)).toFixed(1)} Зт (спад ${Math.round((1 - d.rad.decay) * 1000) / 10}%/день).`, "info");
    if (d.infection && sDays > 0) {
      const chance = g.sealed ? (g.filterOk ? 0.004 : 0.03) : d.infection;
      if (Math.random() < chance && !g.player.sick) {
        g.player.sick = true;
        pushMsg(g, "Вы заболели! Нужна аптечка.", "bad");
      }
    }
    if (sDays >= d.surviveDays) {
      g.phase = "over";
      g.win = true;
    }
  }
  if (d.quakeEvery && g.phase === "surv") g.timers.quakeT = rnd(0.5, 1) * d.quakeEvery * DAY_LEN;
  if (d.raidersEvery && g.phase === "surv") {
    g.timers.raidNext = g.day + g.tod + rnd(0.7, 1.2) * d.raidersEvery;
    g.timers.raidWarned = false;
  }
}

// ---------- главный кадр ----------
export function frameUpdate(g: Game, dtReal: number, speed: number) {
  const p = g.player;
  const zoom = g.cam.z;
  g.input.wx = g.cam.x + (g.input.mx - g.input.cw / 2) / (TILE * zoom);
  g.input.wy = g.cam.y + (g.input.my - g.input.ch / 2) / (TILE * zoom);

  if (g.phase === "over") {
    updateParticles(g, dtReal);
    g.shake = Math.max(0, g.shake - dtReal * 2);
    updateCam(g, dtReal);
    return;
  }

  let dt = dtReal * speed;
  if (g.sleep) dt = dtReal * 45;
  const steps = Math.min(8, Math.max(1, Math.ceil(dt / 0.033)));
  const sdt = dt / steps;
  for (let s = 0; s < steps; s++) {
    stepPhysics(g, sdt);
    if ((g.phase as string) === "over") break;
  }

  spawnWeather(g, dt);
  updateParticles(g, dt);
  g.shake = Math.max(0, g.shake - dtReal * 1.6);
  updateCam(g, dtReal);

  g.timers.netT -= dt;
  if (g.timers.netT <= 0 || g.dirtyPower) { powerScan(g); ventScan(g); g.timers.netT = 1; g.dirtyPower = false; }
  if (g.dirtySeal) { sealScan(g); g.dirtySeal = false; }
  // глобальный расчёт конструкции — не чаще раза в 0.4 с (мир 2 млн клеток)
  g.structT -= dt;
  if (g.structDirty && !g.collapsing && g.structT <= 0) { structPass(g); g.structDirty = false; g.structT = 0.4; }
  g.timers.waterT -= dt;
  if (g.timers.waterT <= 0) {
    g.timers.waterT = 0.45;
    floodProgress(g);
    if (g.floodStage !== "none" && g.floodStage !== "done") updateWater(g);
  }

  // сон
  if (g.sleep) {
    const morning = g.tod >= 0.29 && g.tod < 0.32;
    const danger = g.enemies.some((e) => Math.hypot(e.x - p.x, e.y - p.y) < 180);
    if (morning || danger) {
      g.sleep = false;
      pushMsg(g, danger ? "Вы проснулись: рядом опасность!" : "Доброе утро.", danger ? "warn" : "good");
    }
  }

  // генераторы и печи
  for (const [i, m] of g.meta) {
    if (m.root !== undefined) continue; // многозачерк: состояние в корне
    const id = g.tiles[i];
    if (id === T.GENERATOR && (m.on ?? false)) {
      if ((m.fuel ?? 0) > 0) {
        m.fuel = (m.fuel ?? 0) - dt / DAY_LEN;
        if ((m.fuel ?? 0) <= 0) {
          m.fuel = 0; m.on = false;
          g.dirtyPower = true;
          pushMsg(g, "Генератор заглох — нет топлива!", "bad");
        }
      }
    }
    if ((id === T.STOVE || id === T.CAMPFIRE) && (m.on ?? false)) {
      const rate = id === T.STOVE ? 2 : 1;
      m.burn = (m.burn ?? 0) + (dt / DAY_LEN) * rate;
      if (m.burn >= 1) {
        if ((g.inv.wood ?? 0) > 0) { g.inv.wood = (g.inv.wood ?? 0) - 1; m.burn = 0; }
        else {
          m.on = false; m.burn = 0;
          pushMsg(g, id === T.STOVE ? "Печь погасла — нет дров." : "Костёр погас — нет дров.", "warn");
        }
      }
    }
  }

  updateMeteors(g, dt);
  survivalSpawns(g, dt);
}

function updateCam(g: Game, dt: number) {
  const p = g.player;
  const halfW = g.input.cw / 2 / (TILE * g.cam.z);
  const halfH = g.input.ch / 2 / (TILE * g.cam.z);
  const minX = Math.min(halfW - 20, g.W / 2);
  const maxX = Math.max(g.W - halfW + 20, g.W / 2);
  const minY = Math.min(halfH - 60, g.H / 2);
  const maxY = Math.max(g.H - halfH + 20, g.H / 2);
  // камера плавно следует за игроком
  const k = clamp(dt * 6, 0, 1);
  g.cam.x = clamp(g.cam.x + (p.x - g.cam.x) * k, minX, maxX);
  g.cam.y = clamp(g.cam.y + (p.y - 9 - g.cam.y) * k, minY, maxY);
}

function stepPhysics(g: Game, dt: number) {
  const p = g.player;
  const inp = g.input;
  g.tod += dt / DAY_LEN;
  g.time += dt;
  if (g.tod >= 1) { g.tod -= 1; onNewDay(g); }

  // уличная температура
  const d = g.disaster;
  const sDays = g.day - PREP_DAYS + g.tod;
  let tTarget = 14;
  if (d.temp !== undefined) {
    if (sDays >= 0) tTarget = d.temp;
    else tTarget = 14 + (d.temp - 14) * clamp((g.day + g.tod) / PREP_DAYS, 0, 0.3);
  }
  g.outTemp += (tTarget - g.outTemp) * (dt / (1.2 * DAY_LEN));

  // игрок вернулся: полноценная физика тела — ходьба, прыжок, лестницы, плавание
  const midI = idxOf(clamp(Math.floor(p.x), 0, g.W - 1), clamp(Math.floor(p.y - 9), 0, g.H - 1));
  const inWater = g.water[midI] === 1;
  const bodyId1 = tileAt(g, Math.floor(p.x), Math.floor(p.y - 5));
  const bodyId2 = tileAt(g, Math.floor(p.x), Math.floor(p.y - 13));
  const onLadder = bodyId1 === T.LADDER || bodyId1 === T.LADDER_STEEL || bodyId2 === T.LADDER || bodyId2 === T.LADDER_STEEL;
  let wish = 0;
  if (inp.l) wish -= WALK_V;
  if (inp.r) wish += WALK_V;
  // лестница и вода — вертикальное движение без гравитации; прыжок — по краю нажатия
  const climbVy = onLadder
    ? (inp.u ? -CLIMB_V : inp.d ? CLIMB_V : 0)
    : inWater
      ? (inp.u ? -28 : inp.d ? 28 : null)
      : null;
  const jumpPressed = inp.u && !inp.uPrev;
  if (jumpPressed) inp.jumpBuffer = 0.14;
  else inp.jumpBuffer = Math.max(0, inp.jumpBuffer - dt);
  inp.uPrev = inp.u;
  inp.jumpCoyote = p.onGround ? 0.12 : Math.max(0, inp.jumpCoyote - dt);
  const wantJump = inp.jumpBuffer > 0 && climbVy === null;
  // урон от падения отключён (по решению геймдизайна)
  moveBody(g, p, dt, wish, wantJump, 3.6, 17, climbVy, inp.jumpCoyote > 0, g.autoJump);
  if (wantJump && p.vy < 0) {
    inp.jumpBuffer = 0;
    inp.jumpCoyote = 0;
  }
  if (wish !== 0) p.facing = Math.sign(wish);
  p.vx = wish;
  p.anim += Math.abs(wish) * dt * 0.14;
  p.hurtT = Math.max(0, p.hurtT - dt);
  p.swing = Math.max(0, p.swing - dt);
  // колючая проволока — и для игрока тоже
  {
    const footI = idxOf(clamp(Math.floor(p.x), 0, g.W - 1), clamp(Math.floor(p.y - 1), 0, g.H - 1));
    if (g.tiles[footI] === T.BARBED) hurtPlayer(g, 2.5 * dt, "колючая проволока");
  }

  // копание — курсором; с клетками 10 см за кадр обрабатываем столько, сколько успеет dt
  if (inp.mouseDown && (g.mode === "dig" || (g.mode === "build" && g.sel !== "shotgun" && !ITEMS[g.sel as ItemId]?.place))) {
    let budget = dt;
    let guard = 0;
    while (budget > 0 && guard < 200) {
      guard++;
      startDig(g, inp.wx ?? 0, inp.wy ?? 0);
      if (!g.dig || g.dig.need >= 1e8) break;
      p.swing = 0.2;
      if (Math.random() < dt * 6)
        spawnParticles(g, (g.dig.idx % g.W) + 0.5, Math.floor(g.dig.idx / g.W) + 0.5, 1, "dust");
      if (g.dig.t + budget >= g.dig.need) {
        budget -= Math.max(0, g.dig.need - g.dig.t);
        if (g.dig.mount) removeMount(g, g.dig.idx, true, g.dig.mountPipe ? "pipe" : g.dig.mountWire ? "wire" : "dev");
        else breakTile(g, g.dig.idx, true);
        g.dig = null;
      } else {
        g.dig.t += budget;
        budget = 0;
      }
    }
  } else g.dig = null;
  if ((g.mode === "wire" || g.mode === "pipe") && g.route) updateRoutePreview(g);

  // враги и пули
  for (const e of [...g.enemies]) enemyAI(g, e, dt);
  for (const b of [...g.bullets]) {
    b.life -= dt;
    b.x += b.vx * dt; b.y += b.vy * dt;
    const id = tileAt(g, Math.floor(b.x), Math.floor(b.y));
    if (DEFS[id].solid && id !== T.LADDER) { g.bullets.splice(g.bullets.indexOf(b), 1); continue; }
    if (b.enemy) {
      if (Math.hypot(b.x - p.x, b.y - (p.y - 10)) < 5) {
        hurtPlayer(g, b.dmg, "перестрелка");
        g.bullets.splice(g.bullets.indexOf(b), 1);
        continue;
      }
    } else {
      let done = false;
      for (const e of g.enemies) {
        if (Math.hypot(b.x - e.x, b.y - (e.y - 8)) < 6) {
          e.hp -= b.dmg;
          spawnParticles(g, e.x, e.y - 8, 4, "blood");
          if (e.hp <= 0) killEnemy(g, e);
          g.bullets.splice(g.bullets.indexOf(b), 1);
          done = true;
          break;
        }
      }
      if (done) continue;
    }
    if (b.life <= 0) g.bullets.splice(g.bullets.indexOf(b), 1);
  }

  needsUpdate(g, dt);
  if (g.phase === "over") return;

  // толчки
  if (d.quakeEvery && g.phase === "surv") {
    g.timers.quakeT -= dt;
    if (g.timers.quakeT <= 0) {
      doQuake(g);
      g.timers.quakeT = d.quakeEvery * DAY_LEN * rnd(0.8, 1.2);
    }
  }

  // отряды мародёров
  if (d.raidersEvery && g.phase === "surv") {
    if (!g.timers.raidWarned && g.timers.raidNext > 0 && g.day + g.tod > g.timers.raidNext - 0.03) {
      g.timers.raidWarned = true;
      if (g.inv.radio) pushMsg(g, "Радио: замечен вооружённый отряд! Они идут к вам.", "radio");
      else pushMsg(g, "Вы слышите голоса и лязг оружия…", "bad");
    }
    if (g.timers.raidWarned && g.timers.raidNext > 0 && g.day + g.tod >= g.timers.raidNext) {
      spawnSquad(g);
      g.timers.raidNext = 0;
    }
  }
}

function survivalSpawns(g: Game, dt: number) {
  const d = g.disaster;
  if (g.phase !== "surv") return;
  const night = g.tod > 0.83 || g.tod < 0.22;
  if (d.zombies) {
    g.timers.zombT -= dt;
    const cap = Math.min(14, d.zombies + Math.floor((g.day - PREP_DAYS) * 0.8));
    const active = g.enemies.filter((e) => e.kind === "zombie" || e.kind === "robot").length;
    if (g.timers.zombT <= 0 && active < cap) {
      g.timers.zombT = night ? rnd(6, 12) : rnd(25, 40);
      spawnEnemy(g, d.robots ? "robot" : "zombie");
      if (d.robots && g.inv.radio && Math.random() < 0.4)
        pushMsg(g, "Радио: двигатели… патруль машин рядом!", "radio");
    }
  }
}

function spawnSquad(g: Game) {
  const d = g.disaster;
  if (!d.raidersEvery) return;
  const size = Math.min(6, 3 + Math.floor((g.day - PREP_DAYS) * 0.3));
  const side = Math.random() < 0.5 ? irnd(30, 120) : irnd(g.W - 130, g.W - 40);
  for (let k = 0; k < size; k++)
    spawnEnemy(g, "raider", clamp(side + irnd(-30, 30), 20, g.W - 30));
  pushMsg(g, "Отряд мародёров приближается!", "bad");
}

// отладочная установка тайла (используется тестами и дев-хуком)
export function placeDev(g: Game, x: number, y: number, id: number): void {
  if (x < 0 || y < 0 || x >= g.W || y >= g.H) return;
  const d = DEFS[id];
  const foot = d?.foot ?? [1, 1];
  const ax = x, ay = id === T.HATCH ? y : y - foot[1] + 1;
  const cells: number[] = [];
  for (let fy = ay; fy < ay + foot[1]; fy++)
    for (let fx = ax; fx < ax + foot[0]; fx++) {
      if (fx < 0 || fy < 0 || fx >= g.W || fy >= g.H) continue;
      cells.push(idxOf(fx, fy));
    }
  for (const c of cells) {
    g.tiles[c] = id;
    g.hpArr[c] = cellHp(id);
    g.mount[c] = 0;
    g.placed.add(c);
    g.meta.set(c, c === cells[0] ? { cells } : { root: cells[0] });
    if (id === T.AIR) { g.meta.delete(c); g.water[c] = 0; }
    markDirty(g, c % g.W, Math.floor(c / g.W));
  }
  const rm = g.meta.get(cells[0]);
  if (rm) {
    if (id === T.WATERTANK) rm.water = 45;
    if (id === T.FOODCRATE) rm.food = 25;
    if (id === T.STOREFOOD) rm.food = 60;
    if (id === T.GENERATOR) { rm.fuel = 10; rm.on = true; }
    if (id === T.STOVE || id === T.CAMPFIRE) rm.on = true;
    if (id === T.WINDGEN) rm.on = true;
    if (id === T.DOOR || id === T.STEELDOOR || id === T.HATCH) rm.open = false;
  }
  for (let fx = ax; fx < ax + foot[0]; fx++) recomputeColumn(g, fx);
  g.tileVer++;
  g.dirtySeal = true; g.dirtyPower = true;
}

// ---------- данные для HUD ----------
export function stockTotals(g: Game): { food: number; water: number } {
  let food = 0, water = 0;
  for (const [i, m] of g.meta) {
    if (m.root !== undefined) continue;
    if (g.tiles[i] === T.FOODCRATE || g.tiles[i] === T.STOREFOOD) food += g.meta.get(i)?.food ?? 0;
    if (g.tiles[i] === T.WATERTANK) water += g.meta.get(i)?.water ?? 0;
  }
  return { food, water };
}
