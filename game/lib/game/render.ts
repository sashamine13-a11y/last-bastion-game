// ============================================================
// Отрисовка: side-view мир, освещение, частицы, устройства
// ============================================================
import { DEFS, ITEMS, T, TILE } from "./data";
import type { Game } from "./engine";
import { cancelRoute, clamp, daylight, isSolid, doorOpen, loadProbe, mountDevOf, mountHasWireOf, mountHasPipeOf, routeNewCells, routePrice, REACH, stressOf } from "./engine";

const POWER_TILES = new Set<number>([T.WIRE, T.GENERATOR, T.SOLAR, T.SOLAR2, T.WINDGEN, T.LAMP, T.HEATER, T.HEATER2, T.FILTER, T.FLOODLIGHT]);

// ---------- спрайты блоков ----------
const sprites = new Map<number, HTMLCanvasElement[]>();
let sprCtx: CanvasRenderingContext2D | null = null;

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d")!;
  return [c, ctx];
}

function noiseSpeckles(ctx: CanvasRenderingContext2D, colors: string[], n: number, seed: number, S: number) {
  let s = seed;
  const rand = () => { s = (s * 16807 + 17) % 2147483647; return (s % 1000) / 1000; };
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
    const x = rand() * S, y = rand() * S;
    const w = 1 + rand() * 2.5;
    ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(w), Math.ceil(w * 0.7));
  }
}

// спрайты блоков рисуются в «дизайн-размере» 26 px и масштабируются под TILE при выводе
// (все пиксельные константы внутри написаны под 26)
const SPR_D = 26;
function drawSprite(id: number, v: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(SPR_D, SPR_D);
  const S = SPR_D;
  switch (id) {
    case T.GRASS: {
      ctx.fillStyle = "#6b4a2e"; ctx.fillRect(0, 0, S, S);
      noiseSpeckles(ctx, ["#5a3d25", "#7a5636", "#4a3018"], 26, v * 100 + id, S);
      ctx.fillStyle = "#4f9e3c"; ctx.fillRect(0, 0, S, 5);
      ctx.fillStyle = "#63b54b";
      let s = v * 77 + 3;
      for (let x = 0; x < S; x += 3) {
        s = (s * 16807 + 17) % 2147483647;
        if (s % 3 !== 0) ctx.fillRect(x, 5, 2, 2 + (s % 3));
      }
      ctx.fillStyle = "#3c7d2e"; ctx.fillRect(0, 0, S, 2);
      break;
    }
    case T.DIRT:
      ctx.fillStyle = "#6b4a2e"; ctx.fillRect(0, 0, S, S);
      noiseSpeckles(ctx, ["#5a3d25", "#7a5636", "#4a3018", "#83603c"], 30, v * 100 + id, S);
      break;
    case T.STONE:
      ctx.fillStyle = "#8a8d93"; ctx.fillRect(0, 0, S, S);
      noiseSpeckles(ctx, ["#7a7d83", "#9aa0a6", "#6e7276", "#a3a9b0"], 26, v * 100 + id, S);
      ctx.strokeStyle = "rgba(60,64,70,0.6)"; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(2, 6 + v * 3); ctx.lineTo(S - 4, 10 + v * 4); ctx.lineTo(S - 8, 20);
      ctx.stroke();
      break;
    case T.STONEBLOCK: {
      ctx.fillStyle = "#7d8087"; ctx.fillRect(0, 0, S, S);
      ctx.strokeStyle = "#5c5f66"; ctx.lineWidth = 1.5;
      for (let ry = 0; ry < 2; ry++) {
        const off = ry % 2 === 0 ? 0 : S / 2;
        for (let bx = -1; bx < 2; bx++) {
          ctx.strokeRect(off + bx * S + 1, ry * S / 2 + 1, S / 2 - 1, S / 2 - 1);
        }
      }
      noiseSpeckles(ctx, ["#8f929a", "#6e7178"], 14, v * 100 + id, S);
      break;
    }
    case T.BEDROCK:
      ctx.fillStyle = "#3a3d42"; ctx.fillRect(0, 0, S, S);
      noiseSpeckles(ctx, ["#2e3136", "#464a50"], 20, v * 100 + id, S);
      ctx.strokeStyle = "#26282c";
      for (let k = -S; k < S; k += 6) { ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k + S, S); ctx.stroke(); }
      break;
    case T.PLANKS:
      ctx.fillStyle = "#9c7443"; ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = "#8a6238";
      for (let y = 0; y < S; y += 6) ctx.fillRect(0, y, S, 1.5);
      noiseSpeckles(ctx, ["#a87e4c", "#86602f"], 12, v * 100 + id, S);
      ctx.strokeStyle = "#6e4d26";
      ctx.beginPath(); ctx.moveTo(0, 2.5); ctx.lineTo(S, 2.5); ctx.moveTo(0, 8.5); ctx.lineTo(S, 8.5);
      ctx.moveTo(0, 14.5); ctx.lineTo(S, 14.5); ctx.moveTo(0, 20.5); ctx.lineTo(S, 20.5);
      ctx.stroke();
      break;
    case T.BRICK: {
      ctx.fillStyle = "#9e4a39"; ctx.fillRect(0, 0, S, S);
      ctx.strokeStyle = "#c9b8a8"; ctx.lineWidth = 1.2;
      for (let ry = 0; ry < 3; ry++) {
        const off = ry % 2 === 0 ? 0 : S / 3;
        for (let bx = -1; bx < 3; bx++)
          ctx.strokeRect(off + bx * S / 1.5 + 0.5, ry * S / 3 + 0.5, S / 1.5 - 1, S / 3 - 1);
      }
      noiseSpeckles(ctx, ["#8a3f30", "#ad5a47"], 10, v * 100 + id, S);
      break;
    }
    case T.CONCRETE:
      ctx.fillStyle = "#a8aaac"; ctx.fillRect(0, 0, S, S);
      noiseSpeckles(ctx, ["#9c9ea1", "#b4b6b8", "#94969a"], 24, v * 100 + id, S);
      ctx.strokeStyle = "rgba(120,122,126,0.8)";
      ctx.strokeRect(0.5, 0.5, S - 1, S - 1);
      break;
    case T.STEEL:
      ctx.fillStyle = "#8fa2b5"; ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = "#a7bacd"; ctx.fillRect(2, 2, S - 4, 3);
      noiseSpeckles(ctx, ["#7f92a5", "#9db0c3"], 10, v * 100 + id, S);
      ctx.fillStyle = "#5d7083";
      for (const [rx, ry] of [[3, 3], [S - 6, 3], [3, S - 6], [S - 6, S - 6]] as const)
        ctx.fillRect(rx, ry, 3, 3);
      ctx.strokeStyle = "#54677a"; ctx.strokeRect(0.5, 0.5, S - 1, S - 1);
      break;
    case T.LEAD:
      ctx.fillStyle = "#5f6672"; ctx.fillRect(0, 0, S, S);
      noiseSpeckles(ctx, ["#525a66", "#6c7480"], 16, v * 100 + id, S);
      ctx.fillStyle = "#48505c";
      for (let y = 4; y < S; y += 8) ctx.fillRect(2, y, S - 4, 2);
      ctx.strokeStyle = "#3c434e"; ctx.strokeRect(0.5, 0.5, S - 1, S - 1);
      break;
    case T.GLASS: {
      ctx.fillStyle = "rgba(150,200,235,0.35)"; ctx.fillRect(0, 0, S, S);
      ctx.strokeStyle = "rgba(210,235,250,0.8)"; ctx.lineWidth = 1.5;
      ctx.strokeRect(1, 1, S - 2, S - 2);
      ctx.strokeStyle = "rgba(235,248,255,0.55)";
      ctx.beginPath(); ctx.moveTo(4, S - 4); ctx.lineTo(S - 4, 4); ctx.moveTo(8, S - 3); ctx.lineTo(S - 3, 8);
      ctx.stroke();
      break;
    }
    case T.LADDER: {
      ctx.strokeStyle = "#8a6238"; ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(4, 0); ctx.lineTo(4, S);
      ctx.moveTo(S - 4, 0); ctx.lineTo(S - 4, S);
      for (let y = 3; y < S; y += 7) { ctx.moveTo(4, y); ctx.lineTo(S - 4, y); }
      ctx.stroke();
      break;
    }
    case T.LADDER_STEEL: {
      ctx.strokeStyle = "#78909c"; ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(5, 0); ctx.lineTo(5, S);
      ctx.moveTo(S - 5, 0); ctx.lineTo(S - 5, S);
      for (let y = 3; y < S; y += 6) { ctx.moveTo(5, y); ctx.lineTo(S - 5, y); }
      ctx.stroke();
      ctx.fillStyle = "#b0bec5"; ctx.fillRect(2, 2, 6, 2); ctx.fillRect(S - 8, 2, 6, 2);
      break;
    }
    case T.PROP_WOOD: {
      ctx.fillStyle = "#8a6238";
      ctx.fillRect(S / 2 - 3.5, 0, 7, S);
      ctx.fillStyle = "#6e4d26";
      ctx.fillRect(S / 2 - 3.5, 0, 2, S);
      ctx.fillStyle = "#5e4326";
      ctx.fillRect(S / 2 - 7, 1, 14, 3); // верхний упор
      ctx.fillRect(S / 2 - 7, S - 4, 14, 3); // нижний упор
      ctx.strokeStyle = "#4a3218";
      ctx.beginPath(); ctx.moveTo(S / 2 - 2, 6); ctx.lineTo(S / 2 - 2, S - 6); ctx.stroke();
      break;
    }
    case T.PROP_STEEL: {
      ctx.fillStyle = "#90a4ae";
      ctx.fillRect(S / 2 - 4, 0, 8, S * 0.55); // внешняя труба
      ctx.fillStyle = "#b0bec5";
      ctx.fillRect(S / 2 - 2.5, S * 0.5, 5, S * 0.5); // выдвинутая внутренняя
      ctx.fillStyle = "#546e7a";
      ctx.fillRect(S / 2 - 7, 0, 14, 3); // пята сверху
      ctx.fillRect(S / 2 - 7, S - 3, 14, 3); // пята снизу
      ctx.fillStyle = "#37474f";
      ctx.fillRect(S / 2 - 4, S * 0.42, 8, 2.5); // замок-скоба
      ctx.fillStyle = "#ffca28";
      ctx.fillRect(S / 2 + 2, S * 0.42, 3, 2.5); // ручка
      break;
    }
    case T.SANDBAG: {
      ctx.fillStyle = "#a1887f"; ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = "#8d6e63";
      ctx.fillRect(0, 2, S, 5); ctx.fillRect(0, 10, S, 5); ctx.fillRect(0, 18, S, 5);
      ctx.fillStyle = "#6d4c41";
      ctx.fillRect(0, 7, S, 1.5); ctx.fillRect(0, 15, S, 1.5);
      noiseSpeckles(ctx, ["#795548", "#a1887f"], 10, v * 100 + id, S);
      break;
    }
    case T.SAND:
      ctx.fillStyle = "#d7b877"; ctx.fillRect(0, 0, S, S);
      noiseSpeckles(ctx, ["#c9a75f", "#e3c98c", "#bfa057"], 28, v * 100 + id, S);
      break;
    case T.PROFLIST: {
      ctx.fillStyle = "#78909c"; ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = "#90a4ae";
      for (let x = 1; x < S; x += 5) ctx.fillRect(x, 0, 3, S);
      ctx.fillStyle = "#546e7a";
      for (let x = 4; x < S; x += 5) ctx.fillRect(x, 0, 1.5, S);
      break;
    }
    case T.INSUL: {
      ctx.fillStyle = "#c8b273"; ctx.fillRect(0, 0, S, S);
      ctx.strokeStyle = "#a8905a"; ctx.lineWidth = 1;
      for (let k = -S; k < S * 2; k += 4) {
        ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k - S, S); ctx.stroke();
      }
      break;
    }
    case T.MESH: {
      ctx.strokeStyle = "#9e9e9e"; ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let x = 0; x <= S; x += 5) { ctx.moveTo(x, 0); ctx.lineTo(x + S / 2, S); }
      for (let x = -S / 2; x <= S; x += 5) { ctx.moveTo(x, 0); ctx.lineTo(x + S / 2, S); }
      ctx.stroke();
      break;
    }
    case T.BARBED: {
      ctx.strokeStyle = "#8d8d8d"; ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 8); ctx.quadraticCurveTo(S / 2, 16, S, 8);
      ctx.moveTo(0, 18); ctx.quadraticCurveTo(S / 2, 10, S, 18);
      ctx.stroke();
      ctx.fillStyle = "#c0c0c0";
      for (const [bx, by] of [[6, 13], [13, 10], [19, 13], [9, 15], [16, 16]] as const) {
        ctx.beginPath(); ctx.moveTo(bx - 2, by + 2); ctx.lineTo(bx + 2, by - 2); ctx.stroke();
      }
      break;
    }
    case T.SHEET: {
      ctx.fillStyle = "#4a5a68"; ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = "#5d7180";
      ctx.fillRect(1, 1, S - 2, 4);
      ctx.fillRect(1, S / 2, S - 2, 3);
      ctx.fillStyle = "#37474f";
      ctx.fillRect(3, 6, 3, 3); ctx.fillRect(S - 6, 6, 3, 3);
      ctx.fillRect(3, S / 2 + 4, 3, 3); ctx.fillRect(S - 6, S / 2 + 4, 3, 3);
      break;
    }
    case T.TREE:
      ctx.fillStyle = "#5e4326"; ctx.fillRect(6, 0, S - 12, S);
      ctx.fillStyle = "#6e5130"; ctx.fillRect(8, 0, 3, S);
      ctx.strokeStyle = "#4a3218"; ctx.beginPath(); ctx.moveTo(9, 4); ctx.lineTo(9, S); ctx.moveTo(16, 0); ctx.lineTo(16, S - 6); ctx.stroke();
      break;
    case T.LEAF: {
      ctx.fillStyle = "rgba(70,130,50,0.95)";
      const blobs = [[6, 8, 7], [16, 6, 8], [20, 16, 7], [9, 18, 8], [14, 12, 9]];
      let s = v * 31 + id;
      for (const [bx, by, br] of blobs) {
        s = (s * 16807 + 17) % 2147483647;
        ctx.beginPath();
        ctx.arc(bx + (s % 3) - 1, by, br, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "rgba(90,160,66,0.9)";
      for (const [bx, by, br] of blobs) { ctx.beginPath(); ctx.arc(bx - 2, by - 2, br * 0.45, 0, Math.PI * 2); ctx.fill(); }
      break;
    }
    default:
      ctx.fillStyle = "#f0f"; ctx.fillRect(0, 0, S, S);
  }
  return c;
}

export function sprite(id: number, x: number, y: number): HTMLCanvasElement {
  let arr = sprites.get(id);
  if (!arr) { arr = []; sprites.set(id, arr); }
  const v = (x * 7 + y * 13) % 4;
  if (!arr[v]) {
    // спрайт рисуется один раз в дизайн-размере 26 px и сразу приводится к TILE,
    // чтобы в кадре шли дешёвые 1:1-блиттинг вместо масштабирования
    const big = drawSprite(id, v);
    const c = makeCanvas(TILE, TILE)[0];
    const cc = c.getContext("2d")!;
    cc.imageSmoothingEnabled = true;
    cc.drawImage(big, 0, 0, TILE, TILE);
    arr[v] = c;
  }
  return arr[v];
}

// ---------- кэш чанков местности ----------
// Мир большой (2000×1000 клеток по 14 px): рисовать 60 тыс. спрайтов за кадр
// невозможно. Местность (фон пещер + спрайты + фаски) печётся в чанки 32×32
// клеток и блится целиком; чанк перезапекается только когда он «грязный»
// (движок помечает dirtyChunks при изменении клеток) — правка одной клетки
// не перерисовывает весь экран. Устройства/вода/трещины/свет — динамический слой.
const CHUNK = 32;
const chunkCache = new Map<string, HTMLCanvasElement>();
const CHUNK_CAP = 130;

function renderChunk(g: Game, cx: number, cy: number): HTMLCanvasElement {
  const [canvas, cctx] = makeCanvas(CHUNK * TILE, CHUNK * TILE);
  const x0c = cx * CHUNK, y0c = cy * CHUNK;
  // фон пещер (по колонкам)
  for (let x = 0; x < CHUNK; x++) {
    const wx = x0c + x;
    if (wx >= g.W) break;
    const top = g.topO[wx];
    if (top < g.H) {
      const from = Math.max(top, y0c), to = Math.min(g.H, y0c + CHUNK);
      if (to > from) {
        cctx.fillStyle = "#14100c";
        cctx.fillRect(x * TILE, (from - y0c) * TILE, TILE + 0.5, (to - from) * TILE);
      }
    }
  }
  // блоки + фаски
  for (let y = 0; y < CHUNK; y++)
    for (let x = 0; x < CHUNK; x++) {
      const wx = x0c + x, wy = y0c + y;
      if (wx >= g.W || wy >= g.H) break;
      const id = g.tiles[wy * g.W + wx];
      if (id === T.AIR || id === T.WATER || id === T.WIRE || DEFS[id].device) continue;
      cctx.drawImage(sprite(id, wx, wy), x * TILE, y * TILE);
      drawEdges(cctx, g, id, wx, wy);
    }
  return canvas;
}

function blitChunks(ctx: CanvasRenderingContext2D, g: Game, x0: number, y0: number, x1: number, y1: number) {
  const cx0 = Math.max(0, Math.floor(x0 / CHUNK)), cy0 = Math.max(0, Math.floor(y0 / CHUNK));
  const cx1 = Math.floor(x1 / CHUNK), cy1 = Math.floor(y1 / CHUNK);
  for (let cy = cy0; cy <= cy1; cy++)
    for (let cx = cx0; cx <= cx1; cx++) {
      const key = cx + "," + cy;
      const cid = cy * 64 + cx; // нумерация из markDirty в engine.ts
      let canvas = chunkCache.get(key);
      if (!canvas || g.dirtyChunks.has(cid)) {
        canvas = renderChunk(g, cx, cy);
        chunkCache.delete(key);
        chunkCache.set(key, canvas);
        g.dirtyChunks.delete(cid);
        while (chunkCache.size > CHUNK_CAP) {
          const oldest = chunkCache.keys().next().value as string;
          chunkCache.delete(oldest);
        }
      } else {
        chunkCache.delete(key);
        chunkCache.set(key, canvas); // освежаем LRU
      }
      ctx.drawImage(canvas, cx * CHUNK * TILE, cy * CHUNK * TILE);
    }
}

// ---------- звёзды и облака ----------
interface Star { x: number; y: number; s: number; }
let stars: Star[] | null = null;
function getStars(): Star[] {
  if (!stars) {
    stars = [];
    for (let i = 0; i < 130; i++)
      stars.push({ x: Math.random(), y: Math.random() * 0.7, s: Math.random() * 1.6 + 0.5 });
  }
  return stars;
}
interface Cloud { x: number; y: number; s: number; v: number; }
let clouds: Cloud[] | null = null;
function getClouds(): Cloud[] {
  if (!clouds) {
    clouds = [];
    for (let i = 0; i < 10; i++)
      clouds.push({ x: Math.random() * 3000, y: 40 + Math.random() * 220, s: 0.6 + Math.random() * 1.4, v: 2 + Math.random() * 6 });
  }
  return clouds;
}

// ---------- устройство-рисовалки ----------
// Многоклеточные устройства рисуются целиком от корневой клетки.
// Дизайн-единица DUC = 18 «дизайн-пикселей» на клетку; w,h — габарит в клетках.
const DUC = 18;
function drawDevice(ctx: CanvasRenderingContext2D, g: Game, id: number, x: number, y: number, i: number, powered: boolean, time: number, w = 1, h = 1) {
  const m = g.meta.get(i);
  const px = x * TILE, py = y * TILE;
  const SS = TILE / DUC;
  ctx.save();
  ctx.translate(px, py);
  ctx.scale(SS, SS);
  ctx.translate(-px, -py);
  const W = w * DUC, H = h * DUC; // дизайн-габарит устройства
  switch (id) {
    case T.DOOR: {
      const open = doorOpen(g, i);
      if (open) {
        ctx.fillStyle = "#9c7443";
        ctx.fillRect(2, 0, 7, H);
        ctx.strokeStyle = "rgba(0,0,0,0.4)"; ctx.strokeRect(2, 0, 7, H);
      } else {
        ctx.fillStyle = "#9c7443";
        ctx.fillRect(2, 0, W - 4, H);
        ctx.strokeStyle = "#6e4d26"; ctx.strokeRect(2, 0, W - 4, H);
        ctx.fillStyle = "#7a5636";
        for (let k = 1; k < Math.max(2, Math.round(H / 14)); k++) ctx.fillRect(3, (k * H) / Math.max(2, Math.round(H / 14)), W - 8, 2);
        ctx.fillStyle = "#2e3440";
        ctx.beginPath(); ctx.arc(W - 10, H * 0.52, 3.2, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case T.STEELDOOR: {
      const open = doorOpen(g, i);
      if (open) {
        ctx.fillStyle = "#8fa2b5";
        ctx.fillRect(2, 0, 7, H);
        ctx.strokeStyle = "rgba(0,0,0,0.4)"; ctx.strokeRect(2, 0, 7, H);
      } else {
        ctx.fillStyle = "#8fa2b5"; ctx.fillRect(2, 0, W - 4, H);
        ctx.strokeStyle = "#54677a"; ctx.strokeRect(2, 0, W - 4, H);
        ctx.beginPath();
        ctx.moveTo(4, 4); ctx.lineTo(W - 6, H - 4);
        ctx.moveTo(W - 6, 4); ctx.lineTo(4, H - 4);
        ctx.stroke();
        ctx.fillStyle = "#2e3440";
        ctx.beginPath(); ctx.arc(W - 10, H * 0.52, 3.5, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case T.HATCH: {
      const open = doorOpen(g, i);
      if (!open) {
        ctx.fillStyle = "#6c7684"; ctx.fillRect(1, 1, W - 2, H - 2);
        ctx.strokeStyle = "#3c434e"; ctx.strokeRect(1, 1, W - 2, H - 2);
        ctx.beginPath(); ctx.arc(W / 2, H / 2, Math.min(W, H) * 0.3, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath();
        const a = time * 0.0006;
        ctx.moveTo(W / 2 - Math.cos(a) * Math.min(W, H) * 0.24, H / 2 - Math.sin(a) * Math.min(W, H) * 0.24);
        ctx.lineTo(W / 2 + Math.cos(a) * Math.min(W, H) * 0.24, H / 2 + Math.sin(a) * Math.min(W, H) * 0.24);
        ctx.stroke();
        ctx.fillStyle = "#ffd54a";
        ctx.fillRect(W * 0.2, 3, W * 0.25, 4);
      } else {
        ctx.strokeStyle = "#3c434e";
        ctx.strokeRect(1, 1, W - 2, H - 2);
        ctx.fillStyle = "rgba(143,162,181,0.28)";
        ctx.fillRect(1, 1, W - 2, H - 2);
      }
      break;
    }
    case T.WIRE:
      // связи рисуются отдельно в drawWires
      break;
    case T.LAMP: {
      ctx.strokeStyle = "#5a5f66"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(DUC / 2, 0); ctx.lineTo(DUC / 2, 6); ctx.stroke();
      ctx.fillStyle = powered ? "#fff3b0" : "#888a8e";
      ctx.beginPath(); ctx.arc(DUC / 2, 10, 5, 0, Math.PI * 2); ctx.fill();
      if (powered) {
        const gl = ctx.createRadialGradient(DUC / 2, 10, 2, DUC / 2, 10, DUC * 2.6);
        gl.addColorStop(0, "rgba(255,224,150,0.30)");
        gl.addColorStop(0.45, "rgba(255,214,130,0.12)");
        gl.addColorStop(1, "rgba(255,205,110,0)");
        ctx.fillStyle = gl;
        ctx.fillRect(-DUC * 2.6, -DUC * 2.6, DUC * 6.2, DUC * 6.2);
        ctx.fillStyle = "rgba(255,243,176,0.25)";
        ctx.beginPath(); ctx.arc(DUC / 2, 10, 9, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case T.LAMP_EM: {
      ctx.fillStyle = "#37474f"; ctx.fillRect(3, 4, DUC - 6, DUC - 10);
      ctx.strokeStyle = "#546e7a"; ctx.strokeRect(3, 4, DUC - 6, DUC - 10);
      ctx.fillStyle = "#a5d6a7";
      ctx.fillRect(5, 7, DUC - 10, 4);
      const gl = ctx.createRadialGradient(DUC / 2, 10, 2, DUC / 2, 10, DUC * 1.6);
      gl.addColorStop(0, "rgba(140,220,120,0.22)");
      gl.addColorStop(1, "rgba(140,220,120,0)");
      ctx.fillStyle = gl;
      ctx.fillRect(-DUC * 1.6, -DUC * 1.6, DUC * 4.2, DUC * 4.2);
      break;
    }
    case T.FLOODLIGHT: {
      ctx.strokeStyle = "#546e7a"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(4, DUC - 2); ctx.lineTo(4, DUC - 8); ctx.stroke();
      ctx.fillStyle = "#37474f"; ctx.fillRect(2, 4, DUC - 6, 9);
      ctx.fillStyle = powered ? "#fff9c4" : "#607d8b";
      ctx.beginPath(); ctx.arc(DUC - 5, 8.5, 5.5, 0, Math.PI * 2); ctx.fill();
      if (powered) {
        const gl = ctx.createRadialGradient(DUC - 5, 8.5, 3, DUC - 5, 8.5, DUC * 3.4);
        gl.addColorStop(0, "rgba(255,249,196,0.42)");
        gl.addColorStop(1, "rgba(255,249,196,0)");
        ctx.fillStyle = gl;
        ctx.fillRect(-DUC * 3.4, -DUC * 3.4, DUC * 7.8, DUC * 7.8);
      }
      break;
    }
    case T.CAMERA: {
      ctx.fillStyle = "#455a64"; ctx.fillRect(2, 5, DUC - 7, 8);
      ctx.strokeStyle = "#263238"; ctx.strokeRect(2, 5, DUC - 7, 8);
      ctx.fillStyle = "#263238";
      ctx.beginPath(); ctx.arc(DUC - 7, 9, 3.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#8fa2b5";
      ctx.fillRect(4, DUC - 3, 8, 2);
      const blink = Math.floor(time / 500) % 2 === 0;
      ctx.fillStyle = blink ? "#ff5252" : "#7f1d1d";
      ctx.beginPath(); ctx.arc(6, 9, 1.6, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case T.HEATER: {
      ctx.fillStyle = "#e8e8ea"; ctx.fillRect(2, 4, W - 6, H - 8);
      ctx.strokeStyle = "#9a9ca0"; ctx.strokeRect(2, 4, W - 6, H - 8);
      ctx.fillStyle = powered ? (Math.floor(time / 300) % 2 ? "#ff8a65" : "#ff5a3c") : "#b0b2b6";
      for (let k = 0; k < Math.max(2, Math.floor((H - 16) / 7)); k++) ctx.fillRect(5, 9 + k * 7, W - 12, 3);
      break;
    }
    case T.HEATER2: {
      ctx.fillStyle = "#cfd8dc"; ctx.fillRect(2, 3, W - 5, H - 7);
      ctx.strokeStyle = "#78909c"; ctx.strokeRect(2, 3, W - 5, H - 7);
      ctx.fillStyle = "#37474f"; ctx.fillRect(5, 7, W - 11, 6);
      ctx.fillStyle = powered ? (Math.floor(time / 220) % 2 ? "#ff7043" : "#ffab40") : "#90a4ae";
      ctx.beginPath();
      ctx.arc(W / 2 - 2, H * 0.55, Math.min(W, H) * 0.22, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = powered ? "#ff8a65" : "#546e7a";
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.moveTo(W - 4, H * 0.35 + k * 6);
        ctx.lineTo(W + 6, H * 0.35 + k * 6);
        ctx.stroke();
      }
      break;
    }
    case T.FILTER: {
      ctx.fillStyle = "#cfd8dc"; ctx.fillRect(2, 3, W - 4, H - 6);
      ctx.strokeStyle = "#78909c"; ctx.strokeRect(2, 3, W - 4, H - 6);
      ctx.beginPath(); ctx.arc(W / 2, H / 2 - 1, Math.min(W, H) * 0.32, 0, Math.PI * 2);
      ctx.fillStyle = "#eceff1"; ctx.fill(); ctx.stroke();
      if (powered) {
        ctx.strokeStyle = "#37474f"; ctx.lineWidth = 2;
        const a = time * 0.02;
        for (let b = 0; b < 3; b++) {
          const ang = a + (b * Math.PI * 2) / 3;
          ctx.beginPath();
          ctx.moveTo(W / 2, H / 2 - 1);
          ctx.lineTo(W / 2 + Math.cos(ang) * Math.min(W, H) * 0.28, H / 2 - 1 + Math.sin(ang) * Math.min(W, H) * 0.28);
          ctx.stroke();
        }
      } else {
        ctx.strokeStyle = "#90a4ae"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(W / 2 - 8, H / 2 - 1); ctx.lineTo(W / 2 + 8, H / 2 - 1); ctx.stroke();
      }
      ctx.fillStyle = "#43a047";
      ctx.fillRect(4, H - 7, powered ? W - 10 : 4, 3);
      break;
    }
    case T.GENERATOR: {
      ctx.fillStyle = "#c7a13b"; ctx.fillRect(2, H * 0.3, W - 6, H * 0.62);
      ctx.fillStyle = "#a3832e"; ctx.fillRect(4, H * 0.42, W - 10, 6);
      ctx.fillStyle = "#37474f"; ctx.fillRect(W - 10, 1, 5, H * 0.3); // выхлопная труба
      ctx.fillStyle = "#263238"; ctx.fillRect(5, H - 10, W - 12, 5);
      const fuel = m?.fuel ?? 0;
      ctx.fillStyle = "#1b1e24"; ctx.fillRect(5, H * 0.72, W - 14, 6);
      ctx.fillStyle = fuel > 2 ? "#66bb6a" : fuel > 0 ? "#ffa726" : "#ef5350";
      ctx.fillRect(6, H * 0.72 + 1, Math.min(1, fuel / 5) * (W - 16), 4);
      if ((m?.on ?? false) && fuel > 0) {
        ctx.fillStyle = "rgba(80,80,80,0.35)";
        ctx.beginPath(); ctx.arc(W - 7.5, -3 - ((time / 60) % 6), 3.5, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case T.SOLAR:
    case T.SOLAR2: {
      ctx.fillStyle = "#546e7a";
      ctx.fillRect(W * 0.15, H - 9, 4, 9); ctx.fillRect(W - 9, H - 9, 4, 9);
      ctx.save();
      ctx.translate(W / 2, H * 0.45);
      ctx.rotate(-0.35);
      ctx.fillStyle = "#26c6da";
      ctx.fillRect(-W * 0.48, -H * 0.34, W * 0.96, H * 0.5);
      ctx.strokeStyle = "#006064";
      const rows = id === T.SOLAR2 ? 3 : 2;
      for (let k = 1; k < rows; k++) {
        ctx.beginPath(); ctx.moveTo(-W * 0.48, -H * 0.34 + (k * H * 0.5) / rows); ctx.lineTo(W * 0.48, -H * 0.34 + (k * H * 0.5) / rows); ctx.stroke();
      }
      for (let k = 1; k < 4; k++) {
        ctx.beginPath(); ctx.moveTo(-W * 0.48 + (k * W * 0.96) / 4, -H * 0.34); ctx.lineTo(-W * 0.48 + (k * W * 0.96) / 4, H * 0.16); ctx.stroke();
      }
      ctx.strokeRect(-W * 0.48, -H * 0.34, W * 0.96, H * 0.5);
      if (id === T.SOLAR2) {
        ctx.fillStyle = "#ffd54a";
        ctx.fillRect(-W * 0.44, H * 0.2, 6, 3);
        ctx.fillRect(W * 0.38, H * 0.2, 6, 3);
      }
      ctx.restore();
      break;
    }
    case T.WINDGEN: {
      ctx.strokeStyle = "#90a4ae"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(W / 2, H); ctx.lineTo(W / 2, 7); ctx.stroke();
      ctx.strokeStyle = "#546e7a"; ctx.lineWidth = 1.5;
      for (let k = 1; k <= 3; k++) { ctx.beginPath(); ctx.moveTo(W / 2 - 4, H - k * (H / 4)); ctx.lineTo(W / 2 + 4, H - k * (H / 4)); ctx.stroke(); }
      const rot = powered ? time * 0.004 : time * 0.0008;
      ctx.fillStyle = "#eceff1";
      for (let b = 0; b < 3; b++) {
        const ang = rot + (b * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.moveTo(W / 2, 7);
        ctx.lineTo(W / 2 + Math.cos(ang) * 12, 7 + Math.sin(ang) * 12);
        ctx.lineTo(W / 2 + Math.cos(ang + 0.35) * 9, 7 + Math.sin(ang + 0.35) * 9);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = "#546e7a";
      ctx.beginPath(); ctx.arc(W / 2, 7, 2.5, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case T.WATERTANK: {
      ctx.fillStyle = "#4f86c6"; ctx.fillRect(4, 2, W - 8, H - 5);
      ctx.strokeStyle = "#2c5a8f"; ctx.strokeRect(4, 2, W - 8, H - 5);
      const lvl = (m?.water ?? 0) / 45;
      ctx.fillStyle = "#a8d0f0";
      const wh = (H - 10) * lvl;
      ctx.fillRect(6, 4 + (H - 10 - wh), W - 12, wh);
      ctx.fillStyle = "#2c5a8f";
      ctx.fillRect(4, H * 0.48, W - 8, 3);
      ctx.fillStyle = "#37474f";
      ctx.fillRect(W * 0.42, 0, 4, 3);
      break;
    }
    case T.FOODCRATE: {
      ctx.fillStyle = "#a5763f"; ctx.fillRect(3, H * 0.25, W - 6, H * 0.68);
      ctx.strokeStyle = "#6e4d26"; ctx.strokeRect(3, H * 0.25, W - 6, H * 0.68);
      ctx.beginPath();
      ctx.moveTo(3, H * 0.25); ctx.lineTo(W - 3, H - 6);
      ctx.moveTo(W - 3, H * 0.25); ctx.lineTo(3, H - 6);
      ctx.stroke();
      ctx.fillStyle = "#e5e9f0";
      ctx.fillRect(W / 2 - 6, 3, 12, 7);
      ctx.fillStyle = "#c62828";
      ctx.fillRect(W / 2 - 4, 4, 8, 2.5);
      ctx.fillRect(W / 2 - 1.5, 4, 3, 5);
      break;
    }
    case T.STOREFOOD: {
      ctx.fillStyle = "#6e4d26"; ctx.fillRect(2, 2, W - 4, H - 4);
      ctx.fillStyle = "#5e4326";
      for (let k = 1; k < 3; k++) ctx.fillRect(3, (k * H) / 3, W - 6, 2.5);
      const cans = ["#c62828", "#2e7d32", "#f9a825", "#1565c0"];
      for (let row = 0; row < 2; row++)
        for (let k = 0; k < 4; k++) {
          ctx.fillStyle = cans[(row * 4 + k) % cans.length];
          ctx.fillRect(5 + k * ((W - 10) / 4), (row * H) / 3 + 4, (W - 10) / 4 - 4, H / 3 - 8);
        }
      break;
    }
    case T.AIRTANK: {
      ctx.fillStyle = "#26a69a"; ctx.fillRect(4, 3, W - 8, H - 7);
      ctx.strokeStyle = "#00695c"; ctx.strokeRect(4, 3, W - 8, H - 7);
      ctx.fillStyle = "#b2dfdb";
      for (let k = 1; k < 3; k++) ctx.fillRect(4, 3 + (k * (H - 7)) / 3, W - 8, 2.5);
      ctx.fillStyle = "#37474f";
      ctx.fillRect(W / 2 - 3, 0, 6, 4);
      ctx.fillStyle = "#eceff1";
      ctx.fillRect(W / 2 + 3, 0, 3, 3);
      break;
    }
    case T.WELL: {
      ctx.fillStyle = "#546e7a"; ctx.fillRect(2, 4, W - 4, H - 6);
      ctx.strokeStyle = "#263238"; ctx.strokeRect(2, 4, W - 4, H - 6);
      ctx.fillStyle = "#0d1b2a"; ctx.fillRect(W * 0.3, 6, W * 0.4, H - 10);
      ctx.fillStyle = "#78909c"; ctx.fillRect(W * 0.42, 0, W * 0.16, 6);
      ctx.strokeStyle = "#cfd8dc"; ctx.lineWidth = 2;
      const cr = Math.sin(time * 0.004) * 2;
      ctx.beginPath(); ctx.arc(W / 2, 3, 4 + cr, 0, Math.PI * 2); ctx.stroke();
      break;
    }
    case T.BED: {
      ctx.fillStyle = "#7a5636"; ctx.fillRect(1, H - 9, W - 2, 7);
      ctx.fillStyle = "#c62828"; ctx.fillRect(1, H - 15, W - 2, 7);
      ctx.fillStyle = "#eceff1"; ctx.fillRect(3, H - 19, W * 0.32, 5);
      ctx.fillStyle = "#7a5636"; ctx.fillRect(1, 2, 3, H - 10); // изголовье
      break;
    }
    case T.MEDBOX: {
      ctx.fillStyle = "#eceff1"; ctx.fillRect(5, 6, DUC - 10, DUC - 12);
      ctx.strokeStyle = "#90a4ae"; ctx.strokeRect(5, 6, DUC - 10, DUC - 12);
      ctx.fillStyle = "#c62828";
      ctx.fillRect(DUC / 2 - 2, 8, 4, DUC - 16);
      ctx.fillRect(7, DUC / 2 - 2, DUC - 14, 4);
      break;
    }
    case T.RADIO: {
      ctx.fillStyle = "#4a5560"; ctx.fillRect(4, 10, DUC - 8, DUC - 14);
      ctx.strokeStyle = "#2e3440"; ctx.strokeRect(4, 10, DUC - 8, DUC - 14);
      ctx.strokeStyle = "#cfd8dc"; ctx.beginPath(); ctx.moveTo(DUC - 7, 10); ctx.lineTo(DUC - 2, 0); ctx.stroke();
      ctx.fillStyle = (Math.floor(time / 800) % 2) ? "#66bb6a" : "#2e7d32";
      ctx.fillRect(6, 12, 4, 3);
      ctx.fillStyle = "#78909c"; ctx.fillRect(12, 12, 6, 3);
      break;
    }
    case T.CAMPFIRE: {
      ctx.strokeStyle = "#5e4326"; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(4, H - 4); ctx.lineTo(W - 4, H - 11);
      ctx.moveTo(W - 4, H - 4); ctx.lineTo(4, H - 11);
      ctx.stroke();
      if (m?.on) {
        const fl = Math.sin(time / 60 + i) * 3;
        ctx.fillStyle = "#ff9800";
        ctx.beginPath(); ctx.moveTo(W / 2 - 6, H - 9); ctx.quadraticCurveTo(W / 2, H - 26 - fl, W / 2 + 6, H - 9); ctx.fill();
        ctx.fillStyle = "#ffd54a";
        ctx.beginPath(); ctx.moveTo(W / 2 - 3.5, H - 9); ctx.quadraticCurveTo(W / 2, H - 18 - fl, W / 2 + 3.5, H - 9); ctx.fill();
      }
      break;
    }
    case T.STOVE: {
      ctx.fillStyle = "#37474f"; ctx.fillRect(2, 4, W - 4, H - 6);
      ctx.strokeStyle = "#1c242b"; ctx.strokeRect(2, 4, W - 4, H - 6);
      ctx.fillStyle = m?.on ? "#ff9800" : "#263238";
      ctx.fillRect(5, H * 0.55, W - 11, 9);
      ctx.fillStyle = "#78909c";
      ctx.fillRect(4, 7, W - 8, 3);
      if (m?.on) {
        ctx.fillStyle = "rgba(90,90,90,0.3)";
        ctx.beginPath(); ctx.arc(W - 6, -2 - ((time / 70) % 9), 3.5, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
  }
  ctx.restore();
}

// ---------- кабели ----------
// Сегменты собираются в батчи и рисуются двумя ходами: широкий полупрозрачный
// «ореол» вместо дорогого shadowBlur (который на мобильных съедает кадры)
function drawWires(ctx: CanvasRenderingContext2D, g: Game, x0: number, y0: number, x1: number, y1: number) {
  const segsOn: number[] = [], segsOff: number[] = [], dotsOn: number[] = [], dotsOff: number[] = [];
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = y * g.W + x;
      if (g.tiles[i] !== T.WIRE && !mountHasWireOf(g.mount[i])) continue;
      const powered = g.powered.has(i);
      const cx = x * TILE + TILE / 2, cy = y * TILE + TILE / 2;
      const conns: [number, number][] = [];
      const check = (nx: number, ny: number) => {
        if (nx < 0 || ny < 0 || nx >= g.W || ny >= g.H) return;
        const ni = ny * g.W + nx;
        if (POWER_TILES.has(g.tiles[ni]) || POWER_TILES.has(mountDevOf(g.mount[ni])) || mountHasWireOf(g.mount[ni])) conns.push([nx * TILE + TILE / 2, ny * TILE + TILE / 2]);
      };
      check(x - 1, y); check(x + 1, y); check(x, y - 1); check(x, y + 1);
      if (conns.length === 0) (powered ? dotsOn : dotsOff).push(cx, cy);
      const S = powered ? segsOn : segsOff;
      for (const [tx, ty] of conns) S.push(cx, cy, tx, ty);
    }
  const strokeBatch = (arr: number[], width: number, color: string) => {
    if (!arr.length) return;
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.beginPath();
    for (let k = 0; k < arr.length; k += 4) {
      ctx.moveTo(arr[k], arr[k + 1]);
      ctx.lineTo(arr[k + 2], arr[k + 3]);
    }
    ctx.stroke();
  };
  strokeBatch(segsOn, 5.5, "rgba(255,213,74,0.22)"); // ореол под напряжением
  strokeBatch(segsOff, 2, "#5f6672");
  strokeBatch(segsOn, 2, "#ffd54a");
  const dotBatch = (arr: number[], color: string) => {
    if (!arr.length) return;
    ctx.fillStyle = color;
    for (let k = 0; k < arr.length; k += 2) {
      ctx.beginPath();
      ctx.arc(arr[k], arr[k + 1], 2, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  dotBatch(dotsOn, "#ffd54a");
  dotBatch(dotsOff, "#5f6672");
}

// ---------- воздуховоды ----------
function drawPipes(ctx: CanvasRenderingContext2D, g: Game, x0: number, y0: number, x1: number, y1: number) {
  const segs: number[] = [], flanges: number[] = [], intakes: number[] = [];
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = y * g.W + x;
      if (!mountHasPipeOf(g.mount[i]) && g.tiles[i] !== T.PIPE) continue;
      const cx = x * TILE + TILE / 2, cy = y * TILE + TILE / 2;
      const conns: [number, number][] = [];
      const check = (nx: number, ny: number) => {
        if (nx < 0 || ny < 0 || nx >= g.W || ny >= g.H) return;
        const ni = ny * g.W + nx;
        if (mountHasPipeOf(g.mount[ni]) || g.tiles[ni] === T.FILTER) conns.push([nx * TILE + TILE / 2, ny * TILE + TILE / 2]);
      };
      check(x - 1, y); check(x + 1, y); check(x, y - 1); check(x, y + 1);
      if (conns.length === 0) intakes.push(cx, cy); // открытый конец — воздухозаборник
      for (const [tx, ty] of conns) segs.push(cx, cy, tx, ty);
      flanges.push(cx, cy); // стык-фланец
    }
  // ореол одним ходом вместо shadowBlur
  if (segs.length) {
    ctx.beginPath();
    for (let k = 0; k < segs.length; k += 4) {
      ctx.moveTo(segs[k], segs[k + 1]);
      ctx.lineTo(segs[k + 2], segs[k + 3]);
    }
    ctx.lineWidth = 6.5;
    ctx.strokeStyle = "rgba(120,170,210,0.24)";
    ctx.stroke();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = "#9fb6c9";
    ctx.stroke();
  }
  ctx.fillStyle = "#b9ccd9";
  for (let k = 0; k < flanges.length; k += 2) {
    ctx.beginPath();
    ctx.arc(flanges[k], flanges[k + 1], 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  // раструбы воздухозаборников
  for (let k = 0; k < intakes.length; k += 2) {
    ctx.fillStyle = "#7fa4bd";
    ctx.beginPath(); ctx.arc(intakes[k], intakes[k + 1], 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#39566b";
    ctx.beginPath(); ctx.arc(intakes[k], intakes[k + 1], 1.8, 0, Math.PI * 2); ctx.fill();
  }
}

// ---------- фаски вместо теней ----------
// Вместо отбрасываемых теней — «высеченные» грани блока: светлый кант сверху
// (небо), тёмная линия контакта снизу и лёгкая боковая затяжка. Объём без теней.
// Для постройки игрока фасок НЕТ: кладка чистая, видны только текстуры.
function openAt(g: Game, x: number, y: number): boolean {
  if (y < 0) return true; // над миром — открытое небо
  if (x < 0 || x >= g.W || y >= g.H) return false;
  const i = y * g.W + x;
  const id = g.tiles[i];
  if (g.water[i]) return true;
  if (id === T.AIR || id === T.WIRE || id === T.LADDER) return true;
  const de = DEFS[id];
  return !de.solid || de.transparent || id === T.DOOR || id === T.STEELDOOR || id === T.HATCH;
}

function drawEdges(ctx: CanvasRenderingContext2D, g: Game, id: number, x: number, y: number) {
  const de = DEFS[id];
  if (!de.solid || de.transparent) return; // фаски только на плотных непрозрачных блоках
  if (g.placed.has(y * g.W + x)) return; // постройка игрока — без затенения внутри блоков
  const px = x * TILE, py = y * TILE;
  const t = Math.max(1.5, TILE * 0.15); // толщина грани
  if (openAt(g, x, y - 1)) { // верхняя светлая грань
    ctx.fillStyle = "rgba(255,255,255,0.17)";
    ctx.fillRect(px, py, TILE, t);
  }
  if (openAt(g, x, y + 1)) { // нижняя линия контакта (замена тени под блоком)
    ctx.fillStyle = "rgba(0,0,0,0.32)";
    ctx.fillRect(px, py + TILE - t, TILE, t);
  }
  if (openAt(g, x - 1, y)) { // боковые затяжки
    ctx.fillStyle = "rgba(0,0,0,0.10)";
    ctx.fillRect(px, py, t * 0.7, TILE);
  }
  if (openAt(g, x + 1, y)) {
    ctx.fillStyle = "rgba(0,0,0,0.10)";
    ctx.fillRect(px + TILE - t * 0.7, py, t * 0.7, TILE);
  }
}

// ---------- человекоподобные ----------
// масштаб фигуры под базовый размер клетки (пиксельные константы написаны под 26 px);
// рост игрока 1.7 м = 17 клеток — фигура 34 «дизайн-пикселя» тянется на 17 клеток
const HSCALE = (17 * TILE) / 34;

function paintFigure(
  ctx: CanvasRenderingContext2D, anim: number, facing: number,
  skin: string, shirt: string, pants: string,
  extra?: (c: CanvasRenderingContext2D) => void,
) {
  const F = (c: string) => { ctx.fillStyle = c; };
  const legSw = Math.sin(anim) * 3;
  // ноги
  F(pants);
  ctx.fillRect(-5, -8, 4.5, 8);
  ctx.fillRect(1, -8 + 0, 4.5, 8);
  ctx.save();
  ctx.translate(-3, 0); ctx.rotate(legSw * 0.06);
  ctx.fillRect(-1.5, -8, 4, 8); ctx.restore();
  ctx.save();
  ctx.translate(3, 0); ctx.rotate(-legSw * 0.06);
  ctx.fillRect(-1.5, -8, 4, 8); ctx.restore();
  // тело
  F(shirt);
  ctx.fillRect(-6, -20, 12, 13);
  // голова
  F(skin);
  ctx.fillRect(-4.5, -29, 9, 9);
  F("#1b1e24");
  ctx.fillRect(facing > 0 ? 0 : -4.5, -27, 4.5, 2); // глаза-полоска
  if (extra) extra(ctx);
}

function drawHuman(
  ctx: CanvasRenderingContext2D, wx: number, wy: number, anim: number, facing: number,
  skin: string, shirt: string, pants: string, hurt: boolean, extra?: (c: CanvasRenderingContext2D) => void,
) {
  const px = wx * TILE, py = wy * TILE;
  ctx.save();
  ctx.translate(px, py);
  ctx.scale(HSCALE, HSCALE);
  if (hurt) ctx.filter = "brightness(1.6)";
  paintFigure(ctx, anim, facing, skin, shirt, pants, extra);
  ctx.restore();
}

// ============================================================
export function draw(ctx: CanvasRenderingContext2D, g: Game, time: number) {
  const cw = g.input.cw, ch = g.input.ch;
  const z = g.cam.z;
  const dayL = daylight(g);
  const d = g.disaster;
  const inAsh = d.ash && g.phase !== "prep";
  let amb = 0.16 + 0.44 * dayL;
  if (inAsh) amb *= 0.8;

  // тряска
  const shX = g.shake > 0 ? (Math.random() - 0.5) * g.shake * 14 : 0;
  const shY = g.shake > 0 ? (Math.random() - 0.5) * g.shake * 14 : 0;

  // ---------- небо ----------
  const sky = ctx.createLinearGradient(0, 0, 0, ch);
  const dawn = Math.max(0, 1 - Math.abs(dayL - 0.35) * 3);
  if (dayL > 0.02) {
    sky.addColorStop(0, mixColor("#274b7a", "#7ec8ff", dayL));
    sky.addColorStop(1, mixColor("#5a7aa8", mixColor("#cfeaff", "#ffb26b", dawn * 0.7), dayL));
  } else {
    sky.addColorStop(0, "#070b1e");
    sky.addColorStop(1, "#101733");
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, cw, ch);

  // звёзды
  if (dayL < 0.16) {
    for (const s of getStars()) {
      const sx = ((s.x * cw * 1.5 - g.cam.x * 2) % cw + cw) % cw;
      ctx.fillStyle = `rgba(230,235,255,${(0.9 - amb) * s.s})`;
      ctx.fillRect(sx, s.y * ch * 0.8, s.s, s.s);
    }
  }
  // солнце/луна
  const sunT = (g.tod - 0.25) / 0.5;
  if (sunT > -0.05 && sunT < 1.05) {
    const sx = sunT * cw;
    const sy = ch * 0.82 - Math.sin(clamp(sunT, 0, 1) * Math.PI) * ch * 0.62;
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 60);
    glow.addColorStop(0, "rgba(255,236,160,0.9)");
    glow.addColorStop(1, "rgba(255,236,160,0)");
    ctx.fillStyle = glow; ctx.fillRect(sx - 60, sy - 60, 120, 120);
    ctx.fillStyle = "#ffe082";
    ctx.beginPath(); ctx.arc(sx, sy, 14, 0, Math.PI * 2); ctx.fill();
  } else {
    const moonT = ((g.tod + 0.5) % 1 - 0.25) / 0.5;
    if (moonT > 0 && moonT < 1) {
      const mx = moonT * cw, my = ch * 0.7 - Math.sin(moonT * Math.PI) * ch * 0.5;
      ctx.fillStyle = "#dbe4f0";
      ctx.beginPath(); ctx.arc(mx, my, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#b9c4d6";
      ctx.beginPath(); ctx.arc(mx - 3, my - 2, 3, 0, Math.PI * 2); ctx.fill();
    }
  }
  // облака
  const cloudColor = d.ash ? "rgba(110,105,100,0.5)" : d.temp !== undefined && d.temp < -30 ? "rgba(220,228,240,0.75)" : `rgba(255,255,255,${0.5 + dayL * 0.35})`;
  for (const c of getClouds()) {
    const cxp = ((c.x + time * 0.001 * c.v - g.cam.x * TILE * 0.25) % (cw + 400)) - 200;
    if (cxp < -260 || cxp > cw + 260) continue;
    ctx.fillStyle = cloudColor;
    ctx.save();
    ctx.translate(cxp, c.y * (ch / 900) + Math.sin(time * 0.0002 + c.x) * 4);
    ctx.scale(c.s, c.s);
    ctx.beginPath();
    ctx.ellipse(0, 0, 55, 18, 0, 0, Math.PI * 2);
    ctx.ellipse(-35, 6, 32, 13, 0, 0, Math.PI * 2);
    ctx.ellipse(38, 5, 36, 14, 0, 0, Math.PI * 2);
    ctx.ellipse(8, -12, 34, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // дальние холмы (параллакс)
  for (let layer = 0; layer < 2; layer++) {
    const par = 0.35 + layer * 0.25;
    const baseY = ch * (0.62 + layer * 0.1);
    ctx.fillStyle = layer === 0 ? "rgba(90,120,150,0.35)" : "rgba(60,90,120,0.5)";
    ctx.beginPath();
    ctx.moveTo(0, ch);
    for (let sx = 0; sx <= cw; sx += 12) {
      const wx = (g.cam.x * TILE * par + sx) * 0.004;
      const h = Math.sin(wx + layer * 7) * 26 + Math.sin(wx * 2.7 + layer * 3) * 12;
      ctx.lineTo(sx, baseY - h - 20);
    }
    ctx.lineTo(cw, ch);
    ctx.fill();
  }

  // ---------- мир ----------
  ctx.save();
  ctx.translate(cw / 2 + shX, ch / 2 + shY);
  ctx.scale(z, z);
  ctx.translate(-g.cam.x * TILE, -g.cam.y * TILE);

  const halfW = cw / 2 / (TILE * z), halfH = ch / 2 / (TILE * z);
  const x0 = Math.max(0, Math.floor(g.cam.x - halfW) - 1);
  const x1 = Math.min(g.W - 1, Math.ceil(g.cam.x + halfW) + 1);
  const y0 = Math.max(0, Math.floor(g.cam.y - halfH) - 1);
  const y1 = Math.min(g.H - 1, Math.ceil(g.cam.y + halfH) + 1);

  // местность — блиты из кэш-чанков (фон пещер, спрайты, фаски)
  blitChunks(ctx, g, x0, y0, x1, y1);

  // динамический слой: устройства и трещины поверх местности
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = y * g.W + x;
      const id = g.tiles[i];
      if (id === T.AIR || id === T.WATER) continue;
      const px = x * TILE, py = y * TILE;
      if (id === T.WIRE || DEFS[id].device) {
        // многоклеточное устройство рисуется один раз от корневой клетки
        const m = g.meta.get(i);
        if (m?.root !== undefined) continue; // не корень — рисует корень
        let fw = 1, fh = 1;
        if (m?.cells && m.cells.length) {
          const rx = m.cells[0] % g.W, ry = Math.floor(m.cells[0] / g.W);
          const lx = m.cells[m.cells.length - 1] % g.W;
          fw = lx - rx + 1;
          fh = Math.floor(m.cells[m.cells.length - 1] / g.W) - ry + 1;
        }
        drawDevice(ctx, g, id, x, y, i, g.powered.has(i), time, fw, fh);
        if (id !== T.WIRE) continue;
      }
      // трещины
      const de0 = DEFS[id];
      const maxHp = de0.unit === "cell" ? de0.hp : de0.hp / 10;
      const over = stressOf(g, i);
      if (maxHp > 1 && g.hpArr[i] < maxHp || over > 0.55) {
        const dmg = Math.max(1 - g.hpArr[i] / maxHp, (over - 0.55) / 0.45);
        ctx.strokeStyle = over > 0.55
          ? `rgba(200,60,30,${0.35 + dmg * 0.55})` // перегруз — тревожные рыжие трещины
          : `rgba(10,8,6,${0.25 + dmg * 0.5})`;
        ctx.lineWidth = 1.2;
        const seed = (i * 2654435761) % 97;
        ctx.beginPath();
        for (let k = 0; k < 2 + Math.floor(dmg * 3); k++) {
          const sx = px + 3 + ((seed * (k + 3)) % (TILE - 6));
          const sy = py + 3 + ((seed * (k + 7)) % (TILE - 6));
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + 4 + (k % 3) * 2, sy + 5 + (seed % 3));
        }
        ctx.stroke();
      }
    }

  drawWires(ctx, g, x0, y0, x1, y1);
  drawPipes(ctx, g, x0, y0, x1, y1);

  // крепёж (кабель по стенам, лампы, аптечки, радио) — рисуется поверх блоков
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = y * g.W + x;
      const mid = mountDevOf(g.mount[i]);
      if (!mid || mid === T.WIRE) continue;
      drawDevice(ctx, g, mid, x, y, i, g.powered.has(i), time);
    }

  // вода
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = y * g.W + x;
      if (!g.water[i]) continue;
      const px = x * TILE, py = y * TILE;
      const surface = y === 0 || !g.water[i - g.W];
      const wave = surface ? Math.sin(time / 300 + x * 0.9) * 2.5 : 0;
      ctx.fillStyle = surface ? "rgba(52,120,190,0.62)" : "rgba(38,96,160,0.72)";
      ctx.fillRect(px, py + (surface ? 3 + wave : 0), TILE, TILE - (surface ? 3 + wave : 0));
      if (surface) {
        ctx.fillStyle = "rgba(180,215,245,0.75)";
        ctx.fillRect(px, py + 3 + wave, TILE, 2);
      }
    }

  // отметки глубины (шаг 5 м = 50 клеток)
  ctx.font = "9px monospace";
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  const cxCol = clamp(Math.round(g.cam.x), 0, g.W - 1);
  for (let dpt = 5; dpt <= 60; dpt += 5) {
    const wy = (g.surf[cxCol] + dpt * 10) * TILE;
    if (wy > (g.cam.y - halfH) * TILE && wy < (g.cam.y + halfH) * TILE) {
      ctx.fillText(`-${dpt} м`, (x0 + 0.5) * TILE, wy);
    }
  }


  // метеоры
  for (const m of g.meteors) {
    const px = m.x * TILE, py = m.y * TILE;
    const grad = ctx.createRadialGradient(px, py, 2, px, py, 16);
    grad.addColorStop(0, "rgba(255,220,120,1)");
    grad.addColorStop(0.4, "rgba(255,120,40,0.8)");
    grad.addColorStop(1, "rgba(255,80,30,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(px - 16, py - 16, 32, 32);
    ctx.fillStyle = "#3e2723";
    ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2); ctx.fill();
  }

  // пули
  ctx.strokeStyle = "#ffe082";
  ctx.lineWidth = 2;
  for (const b of g.bullets) {
    ctx.beginPath();
    ctx.moveTo(b.x * TILE, b.y * TILE);
    ctx.lineTo((b.x - b.vx * 0.015) * TILE, (b.y - b.vy * 0.015) * TILE);
    ctx.stroke();
  }

  // враги
  for (const e of g.enemies) {
    if (e.kind === "zombie") {
      drawHuman(ctx, e.x, e.y, e.anim, Math.sign(g.player.x - e.x) || 1, "#7cb342", "#556b2f", "#3e4a1f", false);
    } else if (e.kind === "raider") {
      drawHuman(ctx, e.x, e.y, e.anim, Math.sign(g.player.x - e.x) || 1, "#d7a583", "#37474f", "#263238", false, (c) => {
        c.fillStyle = "#263238"; c.fillRect(-5, -31, 10, 3); // шапка
        c.fillStyle = "#1b1e24"; c.fillRect(6, -16, 10, 2.5); // оружие
      });
    } else {
      const px = e.x * TILE, py = e.y * TILE;
      ctx.save();
      ctx.translate(px, py);
      ctx.scale(HSCALE, HSCALE);
      ctx.fillStyle = "#78909c";
      ctx.fillRect(-7, -20, 14, 14);
      ctx.fillStyle = "#546e7a";
      ctx.fillRect(-5, -8, 4, 8); ctx.fillRect(2, -8, 4, 8);
      ctx.fillStyle = "#90a4ae";
      ctx.fillRect(-6, -28, 12, 8);
      ctx.fillStyle = "#ff5252";
      const blink = Math.floor(time / 400) % 2 === 0 ? 1 : 0.4;
      ctx.globalAlpha = blink;
      ctx.fillRect(Math.sign(g.player.x - e.x) > 0 ? 0 : -4, -26, 4, 3);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "#37474f";
      ctx.beginPath(); ctx.moveTo(0, -28); ctx.lineTo(0, -33); ctx.stroke();
      ctx.restore();
    }
    if (e.hp < e.maxhp) {
      const px = e.x * TILE, py = e.y * TILE;
      ctx.fillStyle = "rgba(0,0,0,0.5)";
      ctx.fillRect(px - 10, py - 36 * HSCALE, 20, 3);
      ctx.fillStyle = "#ef5350";
      ctx.fillRect(px - 10, py - 36 * HSCALE, 20 * (e.hp / e.maxhp), 3);
    }
  }

  // игрок — полноценный персонаж: жилет строителя и каска
  const p = g.player;
  drawHuman(ctx, p.x, p.y, p.anim, p.facing, "#e0b08a", "#e08a2e", "#4e5a66", p.hurtT > 0, (c) => {
    // каска
    c.fillStyle = "#ffd54a";
    c.fillRect(-5, -31.5, 10, 3.5);
    c.fillRect(-3.5, -33, 7, 2);
  });

  // частицы
  for (const pt of g.parts) {
    const a = clamp(pt.life / pt.max, 0, 1);
    const px = pt.x * TILE, py = pt.y * TILE;
    switch (pt.kind) {
      case "dust": ctx.fillStyle = `rgba(120,100,80,${a * 0.7})`; break;
      case "smoke": ctx.fillStyle = `rgba(90,90,90,${a * 0.5})`; break;
      case "fire": ctx.fillStyle = `rgba(255,${120 + a * 100},40,${a})`; break;
      case "spark": ctx.fillStyle = `rgba(255,230,140,${a})`; break;
      case "blood": ctx.fillStyle = `rgba(180,30,30,${a})`; break;
      case "bubble": ctx.fillStyle = `rgba(200,230,255,${a * 0.8})`; break;
      case "flash": ctx.fillStyle = `rgba(255,255,220,${a})`; break;
      case "gas": ctx.fillStyle = `rgba(140,220,60,${a * 0.25})`; break;
      case "rain": {
        ctx.strokeStyle = `rgba(160,200,240,${a * 0.5})`;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - 2, py + pt.size); ctx.stroke();
        continue;
      }
      case "ash": ctx.fillStyle = `rgba(120,115,110,${a * 0.8})`; break;
      case "snow": ctx.fillStyle = `rgba(240,245,255,${a * 0.9})`; break;
    }
    ctx.beginPath();
    ctx.arc(px, py, pt.size / 2, 0, Math.PI * 2);
    ctx.fill();
  }


  // ---------- освещение (сетка в ПОЛОВИННОМ разрешении — блок 2×2 клетки) ----------
  const LS = 2; // клеток в одном «световом блоке»
  const lw = Math.ceil((x1 - x0 + 1) / LS), lh = Math.ceil((y1 - y0 + 1) / LS);
  if (!drawLightBuf || drawLightBuf.width !== lw || drawLightBuf.height !== lh) {
    drawLightBuf = makeCanvas(lw, lh)[0];
    drawLightData = drawLightBuf.getContext("2d")!.createImageData(lw, lh);
    lightGrid = new Float32Array(lw * lh);
  }
  const light = lightGrid!;
  light.fill(0);
  const ld = drawLightData!;

  // что блокирует свет в световом блоке (открытая дверь/люк пропускают свет)
  const blocksLightB = (bx: number, by: number) => {
    for (let dy = 0; dy < LS; dy++)
      for (let dx = 0; dx < LS; dx++) {
        const wx = bx * LS + dx + x0, wy = by * LS + dy + y0;
        if (wx < 0 || wy < 0 || wx >= g.W || wy >= g.H) return true;
        const i = wy * g.W + wx;
        const id = g.tiles[i];
        const de = DEFS[id];
        if (!de.solid || de.transparent || id === T.WIRE || id === T.LADDER) continue;
        if ((id === T.DOOR || id === T.STEELDOOR || id === T.HATCH) && doorOpen(g, i)) continue;
        return true;
      }
    return false;
  };
  // есть ли в световом блоке плотная клетка ПОСТРОЙКИ игрока — она не должна
  // тонуть в темноте (текстуры кладки остаются читаемыми при окружающем свете)
  const placedSolidB = (bx: number, by: number) => {
    for (let dy = 0; dy < LS; dy++)
      for (let dx = 0; dx < LS; dx++) {
        const wx = bx * LS + dx + x0, wy = by * LS + dy + y0;
        if (wx < 0 || wy < 0 || wx >= g.W || wy >= g.H) continue;
        const i = wy * g.W + wx;
        if (g.placed.has(i) && DEFS[g.tiles[i]].solid) return true;
      }
    return false;
  };

  // источники: небо (рассеянный свет неба над поверхностью)
  for (let x = x0; x <= x1; x++) {
    const bx = (x - x0) >> 1;
    const top = Math.min(g.topO[x], y1 + 1);
    for (let y = y0; y < top; y++) {
      const k = ((y - y0) >> 1) * lw + bx;
      light[k] = Math.max(light[k], amb);
    }
  }
  const seedL = (wx: number, wy: number, v: number) => {
    const bx = clamp(Math.floor((wx - x0) / LS), 0, lw - 1);
    const by = clamp(Math.floor((wy - y0) / LS), 0, lh - 1);
    const k = by * lw + bx;
    light[k] = Math.max(light[k], v);
  };
  for (const [i, m] of g.meta) {
    if (m.root !== undefined) continue; // многозачерк: свет — от корня
    const id = g.tiles[i];
    const x = i % g.W, y = Math.floor(i / g.W);
    if (id === T.LAMP && g.powered.has(i)) seedL(x, y, 1);
    if (id === T.CAMPFIRE && m.on) seedL(x + (DEFS[id].foot?.[0] ?? 1) / 2, y + (DEFS[id].foot?.[1] ?? 1) / 2, 0.95);
    if (id === T.STOVE && m.on) seedL(x + (DEFS[id].foot?.[0] ?? 1) / 2, y + (DEFS[id].foot?.[1] ?? 1) / 2, 0.75);
  }
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const mid = mountDevOf(g.mount[y * g.W + x]);
      if (mid === T.LAMP) seedL(x, y, 1);
      else if (mid === T.LAMP_EM) seedL(x, y, 0.55);
      else if (mid === T.FLOODLIGHT && g.powered.has(y * g.W + x)) seedL(x, y, 1.35);
    }
  seedL(Math.floor(p.x), Math.floor(p.y - 9), 0.65);
  for (const pt of g.parts) {
    if (pt.kind === "fire" || pt.kind === "spark" || pt.kind === "flash") seedL(Math.floor(pt.x), Math.floor(pt.y), 0.7);
  }
  // распространение рассеянного света (в воде свет гаснет быстрее — поглощение);
  // затухание на световой блок = затухание на клетку × LS (масштаб сохраняется)
  const q: number[] = [];
  for (let k = 0; k < light.length; k++) if (light[k] > 0.02) q.push(k);
  let qi = 0;
  while (qi < q.length) {
    const k = q[qi++];
    const lx = k % lw, ly = Math.floor(k / lw);
    const l = light[k];
    if (l <= 0.03) continue;
    const nb = [[lx - 1, ly], [lx + 1, ly], [lx, ly - 1], [lx, ly + 1]];
    for (const [nx, ny] of nb) {
      if (nx < 0 || ny < 0 || nx >= lw || ny >= lh) continue;
      if (blocksLightB(nx, ny)) continue;
      const nk = ny * lw + nx;
      const dec = (g.water[Math.min((ny * LS + 1 + y0), g.H - 1) * g.W + Math.min((nx * LS + 1 + x0), g.W - 1)] ? 0.034 : 0.017);
      const nl = l - dec;
      if (light[nk] < nl) { light[nk] = nl; q.push(nk); }
    }
  }
  // запись в буфер: непрозрачные берут свет соседей * 0.9
  for (let ly = 0; ly < lh; ly++)
    for (let lx = 0; lx < lw; lx++) {
      const k = ly * lw + lx;
      let v = light[k];
      if (blocksLightB(lx, ly)) {
        let m = 0;
        for (const [nx, ny] of [[lx - 1, ly], [lx + 1, ly], [lx, ly - 1], [lx, ly + 1]] as const) {
          if (nx < 0 || ny < 0 || nx >= lw || ny >= lh) continue;
          m = Math.max(m, light[ny * lw + nx] * 0.9);
        }
        v = Math.max(v, m);
        // постройка игрока: минимум — окружающий свет, чтобы кладка не была
        // чёрной изнутри толщи (свет неба/ламп в кладку не проникает)
        if (placedSolidB(lx, ly)) v = Math.max(v, amb);
      }
      const alpha = clamp((1 - v) * 255 * 0.97, 0, 247);
      const o = k * 4;
      ld.data[o] = 6; ld.data[o + 1] = 8; ld.data[o + 2] = 18;
      ld.data[o + 3] = alpha;
    }
  drawLightBuf!.getContext("2d")!.putImageData(ld, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(drawLightBuf!, x0 * TILE, y0 * TILE, lw * LS * TILE, lh * LS * TILE);

  ctx.restore();

  // ---------- атмосфера ----------
  if (d.gas && g.phase !== "prep") { ctx.fillStyle = "rgba(110,180,50,0.13)"; ctx.fillRect(0, 0, cw, ch); }
  if (d.ash && g.phase !== "prep") { ctx.fillStyle = "rgba(80,70,60,0.16)"; ctx.fillRect(0, 0, cw, ch); }
  if (d.temp !== undefined && d.temp < -30 && g.phase !== "prep") { ctx.fillStyle = "rgba(150,190,240,0.10)"; ctx.fillRect(0, 0, cw, ch); }
  if (g.floodStage === "rise" || g.floodStage === "hold") { ctx.fillStyle = "rgba(30,60,100,0.12)"; ctx.fillRect(0, 0, cw, ch); }
  // радиационная рамка
  const radWarn = g.radLevel > 8 && !g.sealed && g.phase === "surv";
  if (radWarn || p.hurtT > 0) {
    const pulse = 0.5 + Math.sin(time / 200) * 0.3;
    ctx.strokeStyle = radWarn ? `rgba(180,230,60,${0.4 * pulse})` : `rgba(200,40,40,${p.hurtT * 1.6})`;
    ctx.lineWidth = 14;
    ctx.strokeRect(0, 0, cw, ch);
  }

  // ---------- курсор ----------
  const wx = g.input.wx ?? 0, wy = g.input.wy ?? 0;
  const mxp = (wx - g.cam.x) * TILE * z + cw / 2;
  const myp = (wy - g.cam.y) * TILE * z + ch / 2;
  const inReach = Math.hypot(wx - p.x, wy - (p.y - 0.9)) < REACH;
  // радиус досягаемости — подсказка «через курсор»
  if (g.mode !== "build" || g.sel !== "hand") {
    ctx.strokeStyle = "rgba(255,255,255,0.10)";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.arc(p.x * TILE, (p.y - 9) * TILE, REACH * TILE, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (g.mode === "wire" || g.mode === "pipe") {
    // режимы прокладки сетей: трасса-предпросмотр, цена, отметка обрыва из-за денег
    const pipe = g.mode === "pipe";
    const col = pipe ? "#9fb6c9" : "#ffd54a";
    if (g.layCut && g.time - g.layCut.t < 4) {
      const cx = (g.layCut.x + 0.5 - g.cam.x) * TILE * z + cw / 2;
      const cy = (g.layCut.y + 0.5 - g.cam.y) * TILE * z + ch / 2;
      const pl = 0.5 + Math.sin(time / 130) * 0.4;
      ctx.strokeStyle = `rgba(239,83,80,${0.5 + pl * 0.5})`;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, 9 + pl * 4, 0, Math.PI * 2); ctx.stroke();
      ctx.font = "bold 11px monospace";
      ctx.fillStyle = "#ff8a80";
      ctx.fillText("₽ кончились", cx + 13, cy + 4);
    }
    if (g.route) {
      const r = g.route;
      // маркер начала трассы
      ctx.fillStyle = col;
      ctx.fillRect(r.x0 * TILE + 4 - g.cam.x * TILE * z + cw / 2, r.y0 * TILE + 4 - g.cam.y * TILE * z + ch / 2, (TILE - 8) * z, (TILE - 8) * z);
      const pts: [number, number][] = [
        [(r.x0 + 0.5 - g.cam.x) * TILE * z + cw / 2, (r.y0 + 0.5 - g.cam.y) * TILE * z + ch / 2],
        ...r.cells.map((i) => [
          ((i % g.W) + 0.5 - g.cam.x) * TILE * z + cw / 2,
          (Math.floor(i / g.W) + 0.5 - g.cam.y) * TILE * z + ch / 2,
        ] as [number, number]),
      ];
      ctx.font = "10px monospace";
      let label: string;
      let bad = false;
      if (pts.length > 1) {
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
        ctx.stroke();
        ctx.setLineDash([]);
        const newCells = routeNewCells(g);
        const cost = Math.round(newCells.length * routePrice(pipe) / 10);
        bad = cost > g.money;
        label = `${(newCells.length / 10).toFixed(1)} м · ${cost.toLocaleString("ru-RU")} ₽${bad ? " — НЕ ХВАТАЕТ" : ""}`;
      } else {
        bad = true;
        label = "маршрут не найден";
      }
      const tw = ctx.measureText(label).width + 10;
      let bx = clamp(mxp + 12, 2, cw - tw - 2);
      let byy = clamp(myp - 26, 24, ch - 40);
      ctx.fillStyle = bad ? "rgba(120,20,20,0.85)" : "rgba(15,25,15,0.82)";
      ctx.fillRect(bx, byy, tw, 15);
      ctx.fillStyle = bad ? "#ff8a80" : "#ffe082";
      ctx.fillText(label, bx + 5, byy + 11);
    }
    // перекрестие с цветом сети
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(mxp - 7, myp); ctx.lineTo(mxp + 7, myp);
    ctx.moveTo(mxp, myp - 7); ctx.lineTo(mxp, myp + 7);
    ctx.stroke();
  } else if (g.sel === "shotgun") {
    ctx.strokeStyle = "#ffd54a";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(mxp - 8, myp); ctx.lineTo(mxp + 8, myp);
    ctx.moveTo(mxp, myp - 8); ctx.lineTo(mxp, myp + 8);
    ctx.stroke();
  } else if (g.sel !== "hand") {
    const item = g.sel;
    const placing = !!ITEMS[item as keyof typeof ITEMS]?.place;
    const tx = Math.floor(wx) * TILE * z + cw / 2 - g.cam.x * TILE * z;
    const ty = Math.floor(wy) * TILE * z + ch / 2 - g.cam.y * TILE * z;
    if (placing) {
      const pdef = DEFS[ITEMS[item as keyof typeof ITEMS].place!];
      const foot = pdef.foot ?? [1, 1];
      const gw = foot[0] * TILE * z, gh = foot[1] * TILE * z;
      // стоячие устройства растут вверх от клетки клика; люк — вниз
      const gy = ITEMS[item as keyof typeof ITEMS].place === T.HATCH ? ty : ty - gh + TILE * z;
      const ok = inReach && canPlaceQuick(g, Math.floor(wx), Math.floor(wy));
      ctx.fillStyle = ok ? "rgba(120,220,120,0.30)" : "rgba(230,90,90,0.30)";
      ctx.fillRect(tx, gy, gw, gh);
      ctx.strokeStyle = ok ? "#7cdc7c" : "#e65a5a";
      ctx.lineWidth = 2;
      ctx.strokeRect(tx, gy, gw, gh);
      // подсказка о нагрузке/пролёте
      if (inReach) {
        const probe = loadProbe(g);
        if (probe) {
          ctx.font = "10px monospace";
          const wtxt = ctx.measureText(probe.text).width + 8;
          let bx = tx + (TILE * z) / 2 - wtxt / 2;
          bx = clamp(bx, 2, cw - wtxt - 2);
          let byy = gy - 16;
          if (byy < 24) byy = gy + gh + 4;
          ctx.fillStyle = probe.bad ? "rgba(120,20,20,0.82)" : "rgba(15,25,15,0.78)";
          ctx.fillRect(bx, byy, wtxt, 14);
          ctx.fillStyle = probe.bad ? "#ff8a80" : "#c8e6c9";
          ctx.fillText(probe.text, bx + 4, byy + 10.5);
        }
      }
    } else {
      ctx.strokeStyle = inReach ? "rgba(255,255,255,0.75)" : "rgba(255,120,120,0.5)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(tx, ty, TILE * z, TILE * z);
      if (g.dig && g.dig.need < 1e8) {
        const pr = clamp(g.dig.t / g.dig.need, 0, 1);
        ctx.strokeStyle = "#ffb300";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(tx + (TILE * z) / 2, ty + (TILE * z) / 2, TILE * z * 0.55, -Math.PI / 2, -Math.PI / 2 + pr * Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  // предпросмотр растягиваемого прямоугольника стройки
  if (g.rect) {
    const r = g.rect;
    const x0r = Math.min(r.x0, r.x1), x1r = Math.max(r.x0, r.x1);
    const y0r = Math.min(r.y0, r.y1), y1r = Math.max(r.y0, r.y1);
    const rx = x0r * TILE * z + cw / 2 - g.cam.x * TILE * z;
    const ry = y0r * TILE * z + ch / 2 - g.cam.y * TILE * z;
    const rw = (x1r - x0r + 1) * TILE * z, rh = (y1r - y0r + 1) * TILE * z;
    const stock = g.inv[g.sel as keyof typeof g.inv] ?? 0;
    const total = (x1r - x0r + 1) * (y1r - y0r + 1);
    ctx.fillStyle = "rgba(120,190,255,0.16)";
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = total <= stock ? "#7ec8ff" : "#ffb74d";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 5]);
    ctx.strokeRect(rx, ry, rw, rh);
    ctx.setLineDash([]);
    ctx.font = "11px monospace";
    const label = `${total} кл. (${((x1r - x0r + 1) / 10).toFixed(1)}×${((y1r - y0r + 1) / 10).toFixed(1)} м) · запас ${stock}`;
    const tw = ctx.measureText(label).width + 10;
    const bx = clamp(rx + rw / 2 - tw / 2, 2, cw - tw - 2);
    const byy = clamp(ry - 20, 24, ch - 26);
    ctx.fillStyle = "rgba(12,24,32,0.85)";
    ctx.fillRect(bx, byy, tw, 16);
    ctx.fillStyle = total <= stock ? "#b3e5fc" : "#ffcc80";
    ctx.fillText(label, bx + 5, byy + 12);
  }
}
import { canPlaceAt } from "./engine";
function canPlaceQuick(g: Game, x: number, y: number): boolean {
  return canPlaceAt(g, x + 0.5, y + 0.5).ok;
}

let drawLightBuf: HTMLCanvasElement | null = null;
let drawLightData: ImageData | null = null;
let lightGrid: Float32Array | null = null;

function mixColor(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
  const gg = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
  const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
  return `rgb(${r},${gg},${bl})`;
}

void isSolid;
