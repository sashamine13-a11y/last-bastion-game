// Быстрые сценарные тесты глобального расчёта конструкции (node)
import {
  createGame, structPass, capOf, stressOf, canPlaceAt, placeAt, startDig, breakTile,
} from "../game/lib/game/engine";
import { DEFS, T, WORLD_W } from "../game/lib/game/data";

let fails = 0;
function check(name: string, cond: boolean, extra = "") {
  console.log(`${cond ? "OK  " : "FAIL"} ${name}${extra ? " — " + extra : ""}`);
  if (!cond) fails++;
}

const g = createGame();
// очищаем мир до чистого поля: земля до surf, остальное воздух
const surf = Math.min(...g.surf);
g.tiles.fill(T.AIR);
for (let x = 0; x < WORLD_W; x++) {
  for (let y = surf; y < g.H; y++) {
    const i = y * WORLD_W + x;
    g.tiles[i] = y >= surf + 3 ? T.STONE : T.DIRT;
    g.placed.delete(i);
    g.hpArr[i] = DEFS[g.tiles[i]].hp;
  }
}
const gy = surf; // ряд поверхности (первый ряд земли)

// дать материалы
g.inv.planks = 999; g.inv.concrete = 999; g.inv.dirt = 999; g.inv.brick = 999; g.inv.steel = 999; g.inv.glass = 999;
g.player.x = WORLD_W / 2; g.player.y = gy - 2; g.player.x -= 0.5; g.player.y += 1.9; // рядом с местом стройки
const px = Math.floor(g.player.x), py = Math.floor(g.player.y);

// чтобы можно было ставить вне досягаемости для теста — читерский радиус не нужен: ставим рядом
const CX = px + 2; // центр тестовой площадки

// --- Сценарий 1: плита бетона на двух кирпичных опорах ---
// опоры высотой 3 (ряды gy-1..gy-3), плита на ряду gy-4? Нет: плита кладётся
// ВМЕСТЕ с опорой на один ряд: ряд gy-1: [опора][плита×5][опора]
function buildStand(colMat: number, slabMat: number, slabW: number, groundRow: number, cx: number) {
  const topRow = groundRow - 4; // ряд плиты: опора 4 клетки (groundRow-1..groundRow-4)... плита на groundRow-4
  for (let y = groundRow - 1; y >= topRow; y--) {
    for (const xx of [cx - 1, cx + slabW]) {
      const i = y * WORLD_W + xx;
      g.tiles[i] = colMat; g.placed.add(i); g.hpArr[i] = DEFS[colMat].hp;
    }
  }
  for (let k = 0; k < slabW; k++) {
    const i = topRow * WORLD_W + cx + k;
    g.tiles[i] = slabMat; g.placed.add(i); g.hpArr[i] = DEFS[slabMat].hp;
  }
}
buildStand(T.BRICK, T.CONCRETE, 5, gy, CX);
structPass(g);
// кирпичная опора: колонна 4×1800=7200 + плита ~6000 → 13200 < 60000 — держится
let topL = (gy - 4) * WORLD_W + CX - 1;
check("S1 плита стабильна", g.spanDist[topL] >= 0 && g.spanDist[topL] <= 4, `dist=${g.spanDist[topL]}`);
const pillarTop = topL; // сама опорная клетка (приняла долю плиты)
const loadTop = g.loadArr[pillarTop];
check("S1 опора получила вес плиты", loadTop > 7000, `load=${Math.round(loadTop)} (колонна 1800 + доля плиты 6000)`);
check("S1 перегрузки нет", loadTop <= capOf(g, pillarTop));
// трещины: стресс заметен
const st = stressOf(g, pillarTop);
check("S1 стресс опоры 0..1", st > 0.1 && st <= 1, `stress=${st.toFixed(2)}`);

// --- Сценарий 2: дощатая опора под бетонной плитой — сминается ---
const g2 = createGame();
g2.tiles.fill(T.AIR);
const surf2 = Math.min(...g2.surf);
for (let x = 0; x < WORLD_W; x++)
  for (let y = surf2; y < g2.H; y++) {
    const i = y * WORLD_W + x;
    g2.tiles[i] = T.STONE; g2.placed.delete(i); g2.hpArr[i] = DEFS[T.STONE].hp;
  }
for (let y = surf2 - 1; y >= surf2 - 4; y--)
  for (const xx of [100, 106]) {
    const i = y * WORLD_W + xx;
    g2.tiles[i] = T.PLANKS; g2.placed.add(i); g2.hpArr[i] = DEFS[T.PLANKS].hp;
  }
for (let k = 0; k < 5; k++) {
  const i = (surf2 - 4) * WORLD_W + 101 + k;
  g2.tiles[i] = T.CONCRETE; g2.placed.add(i); g2.hpArr[i] = DEFS[T.CONCRETE].hp;
}
structPass(g2);
const crushedLeft = g2.tiles[(surf2 - 1) * WORLD_W + 100] === T.AIR || g2.tiles[(surf2 - 2) * WORLD_W + 100] === T.AIR;
check("S2 дощатые опоры смялись под бетоном", crushedLeft);
const msg = g2.msgs.find((m) => m.text.includes("ПЕРЕГРУЗКА"));
check("S2 сообщение о перегрузке", !!msg, msg?.text ?? "");

// --- Сценарий 3: подвесная цепь земли от потолка породы ---
const g3 = createGame();
g3.tiles.fill(T.AIR);
const surf3 = Math.min(...g3.surf);
for (let x = 0; x < WORLD_W; x++)
  for (let y = surf3; y < g3.H; y++) {
    const i = y * WORLD_W + x;
    g3.tiles[i] = T.STONE; g3.placed.delete(i); g3.hpArr[i] = DEFS[T.STONE].hp;
  }
// «потолок» — природная порода на ряду surf3-6 (кусок), цепь земли под ним,
// НИЖЕ цепи — воздух (пещера), до земли не достаёт
for (let y = surf3 - 6; y <= surf3 - 6; y++) {
  const i = y * WORLD_W + 50;
  g3.tiles[i] = T.STONE; g3.hpArr[i] = DEFS[T.STONE].hp;
}
// цепь: surf3-5, surf3-4, surf3-3 — поставленная земля, висит на потолке
for (let y = surf3 - 5; y <= surf3 - 3; y++) {
  const i = y * WORLD_W + 50;
  g3.tiles[i] = T.DIRT; g3.placed.add(i); g3.hpArr[i] = DEFS[T.DIRT].hp;
}
structPass(g3);
const cTop = (surf3 - 5) * WORLD_W + 50, cMid = (surf3 - 4) * WORLD_W + 50, cBot = (surf3 - 3) * WORLD_W + 50;
check("S3 цепь стабильна (подвес)", g3.spanDist[cTop] === 0 && g3.spanDist[cMid] === 0 && g3.spanDist[cBot] === 0,
  `d=${g3.spanDist[cTop]},${g3.spanDist[cMid]},${g3.spanDist[cBot]}`);
check("S3 верхнее звено несёт всю цепь", Math.round(g3.loadArr[cTop]) === 3 * 1650, `load=${Math.round(g3.loadArr[cTop])}`);
check("S3 нижнее звено несёт себя", Math.round(g3.loadArr[cBot]) === 1650, `load=${Math.round(g3.loadArr[cBot])}`);
const crushedChain = g3.tiles[cTop] === T.AIR;
check("S3 верхнее звено смялось (3500 < 4950)", crushedChain);

// --- Сценарий 4: слишком длинный пролёт досок — дальние клетки unstable ---
const g4 = createGame();
g4.tiles.fill(T.AIR);
const surf4 = Math.min(...g4.surf);
for (let x = 0; x < WORLD_W; x++)
  for (let y = surf4; y < g4.H; y++) {
    const i = y * WORLD_W + x;
    g4.tiles[i] = T.STONE; g4.placed.delete(i); g4.hpArr[i] = DEFS[T.STONE].hp;
  }
// выступ слева: природный камень колонки 60-61 на рядах surf4-2 и surf4-1
for (let y = surf4 - 2; y <= surf4 - 1; y++)
  for (let xx = 60; xx <= 61; xx++) {
    const i = y * WORLD_W + xx;
    g4.tiles[i] = T.STONE; g4.placed.delete(i); g4.hpArr[i] = DEFS[T.STONE].hp;
  }
// ряд досок: 62..70 на surf4-2 (вровень с выступом), под ними воздух
for (let xx = 62; xx <= 70; xx++) {
  const i = (surf4 - 2) * WORLD_W + xx;
  g4.tiles[i] = T.PLANKS; g4.placed.add(i); g4.hpArr[i] = DEFS[T.PLANKS].hp;
}
structPass(g4);
const d1 = g4.spanDist[(surf4 - 2) * WORLD_W + 62];
const d4 = g4.spanDist[(surf4 - 2) * WORLD_W + 65];
const d9 = g4.spanDist[(surf4 - 2) * WORLD_W + 70];
check("S4 доска у опоры dist=1", d1 === 1, `d=${d1}`);
check("S4 доска на 4-м шаге нестабильна (span 3)", d4 < 0, `d=${d4}`);
check("S4 дальняя доска нестабильна", d9 < 0, `d=${d9}`);
const fell = g4.msgs.find((m) => m.text.includes("ОБВАЛ"));
check("S4 обвал дальних досок", !!fell, fell?.text ?? "");

// --- Сценарий 5: кубометры бетона на дереве — дерево раздавливает ---
const g5 = createGame();
g5.tiles.fill(T.AIR);
const surf5 = Math.min(...g5.surf);
for (let x = 0; x < WORLD_W; x++)
  for (let y = surf5; y < g5.H; y++) {
    const i = y * WORLD_W + x;
    g5.tiles[i] = T.STONE; g5.placed.delete(i); g5.hpArr[i] = DEFS[T.STONE].hp;
  }
// дерево: ствол 3 клетки над землёй (природный)
for (let y = surf5 - 3; y <= surf5 - 1; y++) {
  const i = y * WORLD_W + 80;
  g5.tiles[i] = T.TREE; g5.hpArr[i] = DEFS[T.TREE].hp;
}
// ставим бетон прямо на крону дерева через настоящий placeAt
g5.inv.concrete = 999;
g5.player.x = 80.5; g5.player.y = surf5 - 2;
const tgt = { wx: 80.5, wy: surf5 - 4 + 0.5 };
const ok5 = placeAt(g5, tgt.wx, tgt.wy, "concrete");
check("S5 бетон на дереве ставится (с проламыванием)", ok5);
structPass(g5);
const treeAlive = [surf5 - 1, surf5 - 2, surf5 - 3].some((y) => g5.tiles[y * WORLD_W + 80] === T.TREE);
const concBelow = g5.tiles[(surf5 - 1) * WORLD_W + 80] === T.CONCRETE;
check("S5 дерево раздавлено бетоном", !treeAlive);
check("S5 бетон лёг на землю", concBelow, `top=${DEFS[g5.tiles[(surf5 - 4) * WORLD_W + 80]].name}`);

// --- Сценарий 6: производительность глобального прохода ---
const g6 = createGame();
g6.tiles.fill(T.AIR);
const surf6 = Math.min(...g6.surf);
for (let x = 0; x < WORLD_W; x++)
  for (let y = surf6; y < g6.H; y++) {
    const i = y * WORLD_W + x;
    g6.tiles[i] = T.STONE; g6.placed.delete(i); g6.hpArr[i] = DEFS[T.STONE].hp;
  }
// плотная застройка: сталь на 40 колонн высотой 10 + плиты
let placed6 = 0;
for (let xx = 20; xx < 180; xx += 4)
  for (let y = surf6 - 1; y >= surf6 - 10; y--) {
    const i = y * WORLD_W + xx;
    g6.tiles[i] = T.STEEL; g6.placed.add(i); g6.hpArr[i] = DEFS[T.STEEL].hp;
    placed6++;
  }
for (let y = surf6 - 11; y >= surf6 - 12; y--)
  for (let xx = 20; xx < 180; xx++) {
    const i = y * WORLD_W + xx;
    g6.tiles[i] = T.CONCRETE; g6.placed.add(i); g6.hpArr[i] = DEFS[T.CONCRETE].hp;
    placed6++;
  }
const t0 = performance.now();
for (let k = 0; k < 100; k++) structPass(g6);
const ms = (performance.now() - t0) / 100;
check(`S6 производительность ${placed6} блоков`, ms < 12, `${ms.toFixed(2)} мс/проход (бюджет < 12 мс)`);

console.log(fails === 0 ? "\nALL PASSED" : `\n${fails} FAILED`);
process.exit(fails === 0 ? 0 : 1);
