// ============================================================
// Отрисовка: side-view мир, освещение, частицы, устройства
// ============================================================
import { DEFS, ITEMS, T, TILE } from "./data";
import type { Game } from "./engine";
import { cancelRoute, clamp, daylight, isSolid, doorOpen, loadProbe, mountDevOf, mountHasWireOf, mountHasPipeOf, routeNewCells, routePrice, REACH, stressOf } from "./engine";

const POWER_TILES = new Set<number>([T.WIRE, T.GENERATOR, T.SOLAR, T.LAMP, T.HEATER, T.FILTER]);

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
function drawDevice(ctx: CanvasRenderingContext2D, g: Game, id: number, x: number, y: number, i: number, powered: boolean, time: number) {
  const m = g.meta.get(i);
  const px = x * TILE, py = y * TILE;
  // устройства рисуются в «дизайн-размере» 18 px и масштабируются под текущую сетку
  const SS = TILE / 18;
  ctx.save();
  ctx.translate(px, py);
  ctx.scale(SS, SS);
  ctx.translate(-px, -py);
  {
    // внутри блока TILE — дизайн-размер 18 (пиксельные константы рисовалок писались под него)
    const TILE = 18;
    switch (id) {
    case T.DOOR: {
      const open = doorOpen(g, i);
      const steel = false;
      if (open) {
        ctx.fillStyle = steel ? "#8fa2b5" : "#9c7443";
        ctx.fillRect(px + 1, py, 6, TILE);
        ctx.strokeStyle = "rgba(0,0,0,0.4)"; ctx.strokeRect(px + 1, py, 6, TILE);
      } else {
        ctx.fillStyle = steel ? "#8fa2b5" : "#9c7443";
        ctx.fillRect(px + 2, py, TILE - 6, TILE);
        ctx.strokeStyle = steel ? "#54677a" : "#6e4d26";
        ctx.strokeRect(px + 2, py, TILE - 6, TILE);
        ctx.fillStyle = steel ? "#5d7083" : "#7a5636";
        for (let k = 1; k < 3; k++) ctx.fillRect(px + 3, py + (k * TILE) / 3, TILE - 8, 2);
        ctx.fillStyle = "#2e3440";
        ctx.beginPath(); ctx.arc(px + TILE - 9, py + TILE / 2, 2.4, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case T.STEELDOOR: {
      const open = doorOpen(g, i);
      if (open) {
        ctx.fillStyle = "#8fa2b5"; ctx.fillRect(px + 1, py, 6, TILE);
        ctx.strokeStyle = "rgba(0,0,0,0.4)"; ctx.strokeRect(px + 1, py, 6, TILE);
      } else {
        ctx.fillStyle = "#8fa2b5"; ctx.fillRect(px + 1, py, TILE - 4, TILE);
        ctx.strokeStyle = "#54677a";
        ctx.strokeRect(px + 1, py, TILE - 4, TILE);
        ctx.beginPath(); ctx.moveTo(px + 2, py + 3); ctx.lineTo(px + TILE - 4, py + TILE - 3);
        ctx.moveTo(px + TILE - 4, py + 3); ctx.lineTo(px + 2, py + TILE - 3); ctx.stroke();
        ctx.fillStyle = "#2e3440";
        ctx.beginPath(); ctx.arc(px + TILE - 8, py + TILE / 2, 2.6, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case T.HATCH: {
      const open = doorOpen(g, i);
      ctx.fillStyle = open ? "rgba(143,162,181,0.35)" : "#6c7684";
      ctx.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
      if (!open) {
        ctx.strokeStyle = "#3c434e"; ctx.strokeRect(px + 1, py + 1, TILE - 2, TILE - 2);
        ctx.beginPath(); ctx.arc(px + TILE / 2, py + TILE / 2, 6, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath();
        const a = time * 0.0006;
        ctx.moveTo(px + TILE / 2 - Math.cos(a) * 5, py + TILE / 2 - Math.sin(a) * 5);
        ctx.lineTo(px + TILE / 2 + Math.cos(a) * 5, py + TILE / 2 + Math.sin(a) * 5);
        ctx.stroke();
        ctx.fillStyle = "#ffd54a";
        ctx.fillRect(px + 3, py + 2, 4, 2);
      } else {
        ctx.strokeStyle = "#3c434e"; ctx.strokeRect(px + 1, py + 1, TILE - 2, TILE - 2);
      }
      break;
    }
    case T.WIRE: {
      // связи рисуются отдельно в drawWires
      break;
    }
    case T.LAMP: {
      ctx.strokeStyle = "#5a5f66"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(px + TILE / 2, py); ctx.lineTo(px + TILE / 2, py + 6); ctx.stroke();
      ctx.fillStyle = powered ? "#fff3b0" : "#888a8e";
      ctx.beginPath(); ctx.arc(px + TILE / 2, py + 10, 5, 0, Math.PI * 2); ctx.fill();
      if (powered) {
        // мягкий ореол света вокруг работающей лампы
        const gl = ctx.createRadialGradient(px + TILE / 2, py + 10, 2, px + TILE / 2, py + 10, TILE * 2.6);
        gl.addColorStop(0, "rgba(255,224,150,0.30)");
        gl.addColorStop(0.45, "rgba(255,214,130,0.12)");
        gl.addColorStop(1, "rgba(255,205,110,0)");
        ctx.fillStyle = gl;
        ctx.fillRect(px - TILE * 2.6, py - TILE * 2.6, TILE * 6.2, TILE * 6.2);
        ctx.fillStyle = "rgba(255,243,176,0.25)";
        ctx.beginPath(); ctx.arc(px + TILE / 2, py + 10, 9, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case T.HEATER: {
      ctx.fillStyle = "#e8e8ea"; ctx.fillRect(px + 3, py + 4, TILE - 8, TILE - 8);
      ctx.strokeStyle = "#9a9ca0"; ctx.strokeRect(px + 3, py + 4, TILE - 8, TILE - 8);
      ctx.fillStyle = powered ? (Math.floor(time / 300) % 2 ? "#ff8a65" : "#ff5a3c") : "#b0b2b6";
      for (let k = 0; k < 3; k++) ctx.fillRect(px + 6, py + 8 + k * 5, TILE - 14, 3);
      break;
    }
    case T.FILTER: {
      ctx.fillStyle = "#cfd8dc"; ctx.fillRect(px + 2, py + 3, TILE - 4, TILE - 6);
      ctx.strokeStyle = "#78909c"; ctx.strokeRect(px + 2, py + 3, TILE - 4, TILE - 6);
      ctx.beginPath(); ctx.arc(px + TILE / 2, py + TILE / 2 - 1, 8, 0, Math.PI * 2);
      ctx.fillStyle = "#eceff1"; ctx.fill(); ctx.stroke();
      if (powered) {
        ctx.strokeStyle = "#37474f"; ctx.lineWidth = 2;
        const a = time * 0.02;
        for (let b = 0; b < 3; b++) {
          const ang = a + (b * Math.PI * 2) / 3;
          ctx.beginPath();
          ctx.moveTo(px + TILE / 2, py + TILE / 2 - 1);
          ctx.lineTo(px + TILE / 2 + Math.cos(ang) * 7, py + TILE / 2 - 1 + Math.sin(ang) * 7);
          ctx.stroke();
        }
      } else {
        ctx.strokeStyle = "#90a4ae"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(px + TILE / 2 - 6, py + TILE / 2 - 1); ctx.lineTo(px + TILE / 2 + 6, py + TILE / 2 - 1); ctx.stroke();
      }
      ctx.fillStyle = "#43a047";
      ctx.fillRect(px + 4, py + TILE - 6, powered ? TILE - 8 : 3, 2);
      break;
    }
    case T.GENERATOR: {
      ctx.fillStyle = "#c7a13b"; ctx.fillRect(px + 2, py + 6, TILE - 4, TILE - 10);
      ctx.fillStyle = "#a3832e"; ctx.fillRect(px + 4, py + 8, TILE - 8, 4);
      ctx.fillStyle = "#37474f"; ctx.fillRect(px + TILE - 8, py - 2, 4, 9); // выхлопная труба
      ctx.fillStyle = "#263238"; ctx.fillRect(px + 5, py + TILE - 8, TILE - 10, 4);
      const fuel = m?.fuel ?? 0;
      ctx.fillStyle = "#1b1e24"; ctx.fillRect(px + 5, py + 13, TILE - 12, 4);
      ctx.fillStyle = fuel > 2 ? "#66bb6a" : fuel > 0 ? "#ffa726" : "#ef5350";
      ctx.fillRect(px + 6, py + 14, Math.min(1, fuel / 20) * (TILE - 14), 2);
      if ((m?.on ?? false) && fuel > 0) {
        ctx.fillStyle = "rgba(80,80,80,0.35)";
        ctx.beginPath(); ctx.arc(px + TILE - 6, py - 4 - ((time / 60) % 6), 2.5, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case T.SOLAR: {
      ctx.fillStyle = "#546e7a"; ctx.fillRect(px + 8, py + TILE - 8, 4, 8);
      ctx.save();
      ctx.translate(px + TILE / 2, py + TILE / 2);
      ctx.rotate(-0.35);
      ctx.fillStyle = "#26c6da"; ctx.fillRect(-TILE / 2 + 1, -TILE / 2 + 5, TILE - 2, TILE / 2);
      ctx.strokeStyle = "#006064";
      for (let k = 1; k < 4; k++) {
        ctx.beginPath(); ctx.moveTo(-TILE / 2 + 1, -TILE / 2 + 5 + (k * TILE / 2) / 4); ctx.lineTo(TILE / 2 - 1, -TILE / 2 + 5 + (k * TILE / 2) / 4); ctx.stroke();
      }
      ctx.strokeRect(-TILE / 2 + 1, -TILE / 2 + 5, TILE - 2, TILE / 2);
      ctx.restore();
      break;
    }
    case T.WATERTANK: {
      ctx.fillStyle = "#4f86c6"; ctx.fillRect(px + 4, py + 2, TILE - 8, TILE - 4);
      ctx.strokeStyle = "#2c5a8f"; ctx.strokeRect(px + 4, py + 2, TILE - 8, TILE - 4);
      const w = (m?.water ?? 0) / 45;
      ctx.fillStyle = "#a8d0f0";
      ctx.fillRect(px + 6, py + 3 + (1 - w) * (TILE - 10), TILE - 12, (TILE - 10) * w);
      ctx.fillStyle = "#2c5a8f";
      ctx.fillRect(px + 4, py + TILE / 2 - 2, TILE - 8, 2);
      break;
    }
    case T.FOODCRATE: {
      ctx.fillStyle = "#a5763f"; ctx.fillRect(px + 3, py + 6, TILE - 6, TILE - 10);
      ctx.strokeStyle = "#6e4d26"; ctx.strokeRect(px + 3, py + 6, TILE - 6, TILE - 10);
      ctx.beginPath(); ctx.moveTo(px + 3, py + 6); ctx.lineTo(px + TILE - 3, py + TILE - 4);
      ctx.moveTo(px + TILE - 3, py + 6); ctx.lineTo(px + 3, py + TILE - 4); ctx.stroke();
      ctx.fillStyle = "#e5e9f0";
      ctx.fillRect(px + TILE / 2 - 5, py + 2, 10, 6);
      ctx.fillStyle = "#c62828";
      ctx.fillRect(px + TILE / 2 - 3, py + 3, 6, 2);
      ctx.fillRect(px + TILE / 2 - 1, py + 3, 2, 4);
      break;
    }
    case T.BED: {
      ctx.fillStyle = "#7a5636"; ctx.fillRect(px + 1, py + TILE - 8, TILE - 2, 5);
      ctx.fillStyle = "#c62828"; ctx.fillRect(px + 1, py + TILE - 12, TILE - 2, 5);
      ctx.fillStyle = "#eceff1"; ctx.fillRect(px + 2, py + TILE - 14, 9, 4);
      break;
    }
    case T.MEDBOX: {
      ctx.fillStyle = "#eceff1"; ctx.fillRect(px + 5, py + 6, TILE - 10, TILE - 12);
      ctx.strokeStyle = "#90a4ae"; ctx.strokeRect(px + 5, py + 6, TILE - 10, TILE - 12);
      ctx.fillStyle = "#c62828";
      ctx.fillRect(px + TILE / 2 - 2, py + 8, 4, TILE - 16);
      ctx.fillRect(px + 7, py + TILE / 2 - 2, TILE - 14, 4);
      break;
    }
    case T.RADIO: {
      ctx.fillStyle = "#4a5560"; ctx.fillRect(px + 4, py + 10, TILE - 8, TILE - 14);
      ctx.strokeStyle = "#2e3440"; ctx.strokeRect(px + 4, py + 10, TILE - 8, TILE - 14);
      ctx.strokeStyle = "#cfd8dc"; ctx.beginPath(); ctx.moveTo(px + TILE - 7, py + 10); ctx.lineTo(px + TILE - 2, py); ctx.stroke();
      ctx.fillStyle = (Math.floor(time / 800) % 2) ? "#66bb6a" : "#2e7d32";
      ctx.fillRect(px + 6, py + 12, 4, 3);
      ctx.fillStyle = "#78909c"; ctx.fillRect(px + 12, py + 12, 6, 3);
      break;
    }
    case T.CAMPFIRE: {
      ctx.strokeStyle = "#5e4326"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(px + 4, py + TILE - 4); ctx.lineTo(px + TILE - 4, py + TILE - 10);
      ctx.moveTo(px + TILE - 4, py + TILE - 4); ctx.lineTo(px + 4, py + TILE - 10); ctx.stroke();
      if (m?.on) {
        const fl = Math.sin(time / 60 + i) * 2;
        ctx.fillStyle = "#ff9800";
        ctx.beginPath(); ctx.moveTo(px + TILE / 2 - 5, py + TILE - 8); ctx.quadraticCurveTo(px + TILE / 2, py + TILE - 22 - fl, px + TILE / 2 + 5, py + TILE - 8); ctx.fill();
        ctx.fillStyle = "#ffd54a";
        ctx.beginPath(); ctx.moveTo(px + TILE / 2 - 3, py + TILE - 8); ctx.quadraticCurveTo(px + TILE / 2, py + TILE - 16 - fl, px + TILE / 2 + 3, py + TILE - 8); ctx.fill();
      }
      break;
    }
    case T.STOVE: {
      ctx.fillStyle = "#37474f"; ctx.fillRect(px + 2, py + 4, TILE - 4, TILE - 6);
      ctx.strokeStyle = "#1c242b"; ctx.strokeRect(px + 2, py + 4, TILE - 4, TILE - 6);
      ctx.fillStyle = m?.on ? "#ff9800" : "#263238";
      ctx.fillRect(px + 6, py + 12, TILE - 12, 8);
      ctx.fillStyle = "#78909c";
      ctx.fillRect(px + 4, py + 6, TILE - 8, 3);
      if (m?.on) {
        ctx.fillStyle = "rgba(90,90,90,0.3)";
        ctx.beginPath(); ctx.arc(px + TILE / 2, py - 2 - ((time / 70) % 8), 3, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
  }
  }
  ctx.restore();
}

// ---------- кабели ----------
function drawWires(ctx: CanvasRenderingContext2D, g: Game, x0: number, y0: number, x1: number, y1: number, time: number) {
  ctx.lineWidth = 2;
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
      ctx.strokeStyle = powered ? "#ffd54a" : "#5f6672";
      ctx.shadowColor = powered ? "#ffd54a" : "transparent";
      ctx.shadowBlur = powered ? 4 + Math.sin(time / 200 + i) * 2 : 0;
      if (conns.length === 0) {
        ctx.fillStyle = ctx.strokeStyle;
        ctx.beginPath(); ctx.arc(cx, cy, 2, 0, Math.PI * 2); ctx.fill();
      }
      for (const [tx, ty] of conns) {
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(tx, ty); ctx.stroke();
      }
      ctx.shadowBlur = 0;
    }
}

// ---------- воздуховоды ----------
function drawPipes(ctx: CanvasRenderingContext2D, g: Game, x0: number, y0: number, x1: number, y1: number) {
  ctx.lineWidth = 3.5;
  ctx.lineCap = "round";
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
      ctx.strokeStyle = "#9fb6c9";
      ctx.shadowColor = "rgba(120,170,210,0.5)";
      ctx.shadowBlur = 3;
      if (conns.length === 0) {
        // открытый конец — воздухозаборник: рисуем раструб
        ctx.fillStyle = "#7fa4bd";
        ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#39566b";
        ctx.beginPath(); ctx.arc(cx, cy, 1.8, 0, Math.PI * 2); ctx.fill();
      }
      for (const [tx, ty] of conns) {
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(tx, ty); ctx.stroke();
      }
      // стык-фланец
      ctx.fillStyle = "#b9ccd9";
      ctx.beginPath(); ctx.arc(cx, cy, 2.4, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    }
}

// ---------- человекоподобные ----------
// масштаб фигуры под базовый размер клетки (пиксельные константы написаны под 26 px)
const HSCALE = TILE / 26;
// тень-силуэт от небесного светила (заполняется в draw() каждый кадр)
let entShadowA = 0; // прозрачность тени
let entShear = 0;   // сдвиг тени: x' = x + shear*y (отрицательный y — вверх по фигуре)

function paintFigure(
  ctx: CanvasRenderingContext2D, anim: number, facing: number,
  skin: string, shirt: string, pants: string,
  extra?: (c: CanvasRenderingContext2D) => void,
  mono?: string, // цвет-заглушка для тени-силуэта (без ctx.filter — он очень дорог)
) {
  const F = (c: string) => { ctx.fillStyle = mono ?? c; };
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
  if (extra && !mono) extra(ctx);
}

function drawHuman(
  ctx: CanvasRenderingContext2D, wx: number, wy: number, anim: number, facing: number,
  skin: string, shirt: string, pants: string, hurt: boolean, extra?: (c: CanvasRenderingContext2D) => void,
) {
  const px = wx * TILE, py = wy * TILE;
  // тень-силуэт: фигура «срезается» на землю по направлению света
  if (entShadowA > 0.02) {
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(HSCALE, HSCALE);
    ctx.transform(1, 0, entShear, 0.2, 0, 0);
    ctx.globalAlpha = entShadowA;
    paintFigure(ctx, anim, facing, skin, shirt, pants, extra, "#14161c");
    ctx.restore();
  }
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

  // ---------- небесное светило (солнце днём, луна ночью) ----------
  // угол высоты: 0 — восход у левого края, π/2 — полдень, π — закат у правого края
  let celA = 0;
  let celStrength = 0;
  if (dayL > 0.02) {
    celA = ((g.tod - 0.25) / 0.5) * Math.PI;
    celStrength = 0.85 * dayL * (inAsh ? 0.55 : 1);
  } else {
    const moonT = ((g.tod + 0.5) % 1 - 0.25) / 0.5;
    if (moonT > 0.03 && moonT < 0.97) { celA = moonT * Math.PI; celStrength = 0.12; }
  }
  // направление НА светило в мире (солнце движется слева направо, как на экране)
  const sinM = Math.max(Math.sin(celA), 0.24); // не даём лучам становиться строго горизонтальными
  const cosA = Math.cos(celA);
  const invLen = 1 / Math.hypot(cosA, sinM);
  const sunDX = -cosA * invLen, sunDY = -sinM * invLen;
  // тени персонажей: длина и направление следуют за светилом
  entShadowA = clamp(celStrength * 0.42, 0, 0.34);
  entShear = clamp(-cosA / sinM, -2.3, 2.3);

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

  // фон пещер
  for (let x = x0; x <= x1; x++) {
    const top = g.topO[x];
    if (top < g.H) {
      ctx.fillStyle = "#14100c";
      ctx.fillRect(x * TILE, top * TILE, TILE + 0.5, (g.H - top) * TILE);
    }
  }

  // блоки
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = y * g.W + x;
      const id = g.tiles[i];
      if (id === T.AIR || id === T.WATER) continue;
      const px = x * TILE, py = y * TILE;
      if (id === T.DOOR || id === T.STEELDOOR || id === T.HATCH || id === T.WIRE || DEFS[id].device) {
        drawDevice(ctx, g, id, x, y, i, g.powered.has(i), time);
        if (id !== T.WIRE) continue;
      } else {
        ctx.drawImage(sprite(id, x, y), px, py);
      }
      // трещины
      const maxHp = DEFS[id].hp;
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

  drawWires(ctx, g, x0, y0, x1, y1, time);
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

  // отметки глубины
  ctx.font = "9px monospace";
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  const cxCol = clamp(Math.round(g.cam.x), 0, g.W - 1);
  for (let dpt = 5; dpt <= 60; dpt += 5) {
    const wy = (g.surf[cxCol] + dpt) * TILE;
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
      // тень-силуэт робота
      if (entShadowA > 0.02) {
        ctx.save();
        ctx.translate(px, py);
        ctx.scale(HSCALE, HSCALE);
        ctx.transform(1, 0, entShear, 0.2, 0, 0);
        ctx.globalAlpha = entShadowA;
        ctx.fillStyle = "#14161c";
        ctx.strokeStyle = "#14161c";
        ctx.lineWidth = 1.5;
        ctx.fillRect(-7, -20, 14, 14);
        ctx.fillRect(-5, -8, 4, 8); ctx.fillRect(2, -8, 4, 8);
        ctx.fillRect(-6, -28, 12, 8);
        ctx.beginPath(); ctx.moveTo(0, -28); ctx.lineTo(0, -33); ctx.stroke();
        ctx.restore();
      }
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


  // ---------- освещение ----------
  const lw = x1 - x0 + 1, lh = y1 - y0 + 1;
  if (!drawLightBuf || drawLightBuf.width !== lw || drawLightBuf.height !== lh) {
    drawLightBuf = makeCanvas(lw, lh)[0];
    drawLightData = drawLightBuf.getContext("2d")!.createImageData(lw, lh);
    lightGrid = new Float32Array(lw * lh);
  }
  const light = lightGrid!;
  light.fill(0);
  const ld = drawLightData!;

  // что блокирует свет (открытая дверь/люк пропускают свет)
  const blocksLight = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= g.W || y >= g.H) return true;
    const i = y * g.W + x;
    const id = g.tiles[i];
    const de = DEFS[id];
    if (!de.solid || de.transparent || id === T.WIRE || id === T.LADDER) return false;
    if ((id === T.DOOR || id === T.STEELDOOR || id === T.HATCH) && doorOpen(g, i)) return false;
    return true;
  };

  // ---------- тени облаков (мягкие, плывут вместе с облаками) ----------
  interface CloudSh { wx: number; wy: number; hw: number; a: number; }
  const cloudShades: CloudSh[] = [];
  if (celStrength > 0.02) {
    for (const c of getClouds()) {
      const cxp = ((c.x + time * 0.001 * c.v - g.cam.x * TILE * 0.25) % (cw + 400)) - 200;
      if (cxp < -300 || cxp > cw + 300) continue;
      const wxC = g.cam.x + (cxp - cw / 2) / (TILE * z);
      const wyC = g.cam.y + (c.y * (ch / 900) - ch / 2) / (TILE * z);
      const ca = d.ash ? 0.5 : (d.temp !== undefined && d.temp < -30 ? 0.75 : 0.5 + dayL * 0.35);
      cloudShades.push({ wx: wxC, wy: wyC, hw: Math.max(3, 82 * c.s / (TILE * z)), a: ca });
    }
  }
  const cloudShade = (x: number, y: number) => {
    let m = 1;
    for (const cs of cloudShades) {
      if (y < cs.wy) continue; // точка выше облака — не затеняет
      const dd = Math.abs(x - cs.wx);
      if (dd >= cs.hw) continue;
      const t = Math.min(1, (cs.hw - dd) / (cs.hw * 0.45));
      m = Math.min(m, 1 - 0.6 * cs.a * t);
    }
    return m;
  };

  // источники: небо (рассеянный свет неба — проникает и в тень, как в жизни)
  // облака затеняют только поверхности (земля/вода/листва), а не прозрачный воздух
  const surfaceAt = (x: number, y: number) => {
    const ti = y * g.W + x;
    const id = g.tiles[ti];
    return id !== T.AIR || !!g.water[ti];
  };
  const skyAmb = (0.16 + 0.44 * dayL) * (inAsh ? 0.8 : 1);
  for (let x = x0; x <= x1; x++) {
    for (let y = y0; y < Math.min(g.topO[x], y1 + 1); y++) {
      light[(y - y0) * lw + (x - x0)] = Math.max(light[(y - y0) * lw + (x - x0)], skyAmb * (surfaceAt(x, y) ? 0.82 + 0.18 * cloudShade(x, y) : 1));
    }
  }
  const seedL = (wx: number, wy: number, v: number) => {
    if (wx < x0 || wx > x1 || wy < y0 || wy > y1) return;
    const k = (wy - y0) * lw + (wx - x0);
    light[k] = Math.max(light[k], v);
  };
  for (const [i] of g.meta) {
    const id = g.tiles[i];
    const x = i % g.W, y = Math.floor(i / g.W);
    if (id === T.LAMP && g.powered.has(i)) seedL(x, y, 1);
    if (id === T.CAMPFIRE && g.meta.get(i)?.on) seedL(x, y, 0.95);
    if (id === T.STOVE && g.meta.get(i)?.on) seedL(x, y, 0.75);
  }
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++)
      if (mountDevOf(g.mount[y * g.W + x]) === T.LAMP) seedL(x, y, 1);
  seedL(Math.floor(p.x), Math.floor(p.y - 1), 0.65);
  for (const pt of g.parts) {
    if (pt.kind === "fire" || pt.kind === "spark" || pt.kind === "flash") seedL(Math.floor(pt.x), Math.floor(pt.y), 0.7);
  }
  // распространение рассеянного света (в воде свет гаснет быстрее — поглощение)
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
      if (blocksLight(nx + x0, ny + y0)) continue;
      const nk = ny * lw + nx;
      const dec = g.water[(ny + y0) * g.W + (nx + x0)] ? 0.17 : 0.085;
      const nl = l - dec;
      if (light[nk] < nl) { light[nk] = nl; q.push(nk); }
    }
  }
  // ---------- направленные тени: распространение вдоль луча (ДП) ----------
  // S(x,y) = блок? 0 : ослабление × S(клетка со стороны светила, с интерполяцией).
  // Сетка тени хранится от неба (строка 0) до низа экрана — луч «приходит» из-за верха экрана.
  if (celStrength > 0.01) {
    const H = y1 + 1;
    if (!sunGrid || sunW !== lw || sunH !== H) { sunGrid = new Float32Array(lw * H); sunW = lw; sunH = H; }
    const sg = sunGrid;
    sg.fill(0);
    // множитель клетки: 0 — свет заблокирован; <1 — ослабление (вода/листва/стекло); 1 — прозрачно
    const att = (x: number, y: number) => {
      if (x < 0 || x >= g.W || y < 0) return 1; // за границей мира — открытое небо
      if (y >= g.H) return 0;
      const ti = y * g.W + x;
      const id = g.tiles[ti];
      const de = DEFS[id];
      if (de.solid && !de.transparent && id !== T.WIRE && id !== T.LADDER) {
        const isDoor = id === T.DOOR || id === T.STEELDOOR || id === T.HATCH;
        if (!(isDoor && doorOpen(g, ti))) return 0;
      }
      if (g.water[ti]) return 0.62; // вода поглощает свет
      if (id === T.LEAF) return 0.55; // листва даёт кружевную тень
      if (id === T.GLASS) return 0.88;
      return 1;
    };
    // короткий марш для затравочной линии (со стороны светила, ловит тени из-за края экрана)
    if (Math.abs(cosA) >= sinM) {
      // луч ближе к горизонтали (утро/вечер): ДП по столбцам от солнца внутрь
      const tanM = sinM / Math.abs(cosA); // подъём луча за 1 клетку по горизонтали
      const toSun = cosA > 0 ? -1 : 1;    // шаг к светилу: утром влево, вечером вправо
      const xSeed = toSun < 0 ? x0 : x1;
      // затравка солнечного края: марш для каждого ряда этой колонки
      for (let y = 0; y <= y1; y++) {
        let f = 1;
        let rx = xSeed + 0.5, ry = y + 0.5;
        for (let s = 0; s < 36; s++) {
          rx += sunDX * 0.7; ry += sunDY * 0.7;
          const tx = Math.floor(rx), ty = Math.floor(ry);
          if (ty < 0 || tx < 0 || tx >= g.W) break;
          if (ty >= g.H) { f = 0; break; }
          f *= att(tx, ty);
          if (f <= 0.04) { f = 0; break; }
        }
        sg[y * lw + (xSeed - x0)] = f;
      }
      for (let x = xSeed + (toSun < 0 ? 1 : -1); x >= x0 && x <= x1; x += (toSun < 0 ? 1 : -1)) {
        const px_ = x - x0, pxP = px_ + toSun;
        const hasPrev = pxP >= 0 && pxP < lw;
        for (let y = 0; y <= y1; y++) {
          const k = y * lw + px_;
          const a = att(x, y);
          if (a === 0) continue;
          let sp: number;
          if (!hasPrev) sp = 1;
          else {
            const yp = y - tanM;
            if (yp < 0) sp = 1;
            else {
              const yi = Math.min(Math.floor(yp), y1), t = yp - yi;
              const yb = Math.min(yi + 1, y1);
              sp = sg[yi * lw + pxP] * (1 - t) + sg[yb * lw + pxP] * t;
            }
          }
          sg[k] = a * sp;
        }
      }
    } else {
      // луч ближе к вертикали (около полудня): ДП по строкам снизу вверх
      const drift = -cosA / sinM; // смещение по x к светилу за 1 клетку вниз
      const ySeed = y1;
      for (let x = x0; x <= x1; x++) {
        let f = 1;
        let rx = x + 0.5, ry = ySeed + 0.5;
        for (let s = 0; s < 36; s++) {
          rx += sunDX * 0.7; ry += sunDY * 0.7;
          const tx = Math.floor(rx), ty = Math.floor(ry);
          if (ty < 0 || tx < 0 || tx >= g.W) break;
          if (ty >= g.H) { f = 0; break; }
          f *= att(tx, ty);
          if (f <= 0.04) { f = 0; break; }
        }
        sg[ySeed * lw + (x - x0)] = f;
      }
      for (let y = ySeed - 1; y >= 0; y--) {
        for (let x = x0; x <= x1; x++) {
          const k = y * lw + (x - x0);
          const a = att(x, y);
          if (a === 0) continue;
          const xp = x + drift;
          const xi = Math.floor(xp), t = xp - xi;
          const xa = clamp(xi, x0, x1) - x0, xb = clamp(xi + 1, x0, x1) - x0;
          const sp = sg[(y + 1) * lw + xa] * (1 - t) + sg[(y + 1) * lw + xb] * t;
          sg[k] = a * sp;
        }
      }
    }
    // добавляем прямой свет светила (с мягкой полутенью — усреднение с соседями)
    for (let ly = 0; ly < lh; ly++)
      for (let lx = 0; lx < lw; lx++) {
        const k = ly * lw + lx;
        const y = ly + y0;
        const kk = y * lw + lx;
        const c = sg[kk];
        const up = Math.max(0, y - 1) * lw + lx;
        const dn = Math.min(y1, y + 1) * lw + lx;
        const lft = lx > 0 ? kk - 1 : kk, rgt = lx < lw - 1 ? kk + 1 : kk;
        const sm = (c * 2 + sg[lft] + sg[rgt] + sg[up] + sg[dn]) / 6;
        const xT = lx + x0, yT = y;
        const csf = surfaceAt(xT, yT) ? cloudShade(xT, yT) : 1;
        light[k] = Math.min(1.35, light[k] + celStrength * sm * csf);
      }
  }
  // запись в буфер: непрозрачные берут свет соседей * 0.9
  // цвет тени: ночью — тёмно-синяя мгла, днём — холодный голубой полумрак
  const shR = Math.round(6 + 18 * dayL), shG = Math.round(8 + 26 * dayL), shB = Math.round(18 + 36 * dayL);
  for (let ly = 0; ly < lh; ly++)
    for (let lx = 0; lx < lw; lx++) {
      const k = ly * lw + lx;
      let v = light[k];
      if (blocksLight(lx + x0, ly + y0)) {
        let m = 0;
        for (const [nx, ny] of [[lx - 1, ly], [lx + 1, ly], [lx, ly - 1], [lx, ly + 1]] as const) {
          if (nx < 0 || ny < 0 || nx >= lw || ny >= lh) continue;
          m = Math.max(m, light[ny * lw + nx] * 0.9);
        }
        v = Math.max(v, m);
      }
      const alpha = clamp((1 - v) * 255 * 0.97, 0, 247);
      const o = k * 4;
      ld.data[o] = shR; ld.data[o + 1] = shG; ld.data[o + 2] = shB;
      ld.data[o + 3] = alpha;
    }
  drawLightBuf!.getContext("2d")!.putImageData(ld, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(drawLightBuf!, x0 * TILE, y0 * TILE, lw * TILE, lh * TILE);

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
    ctx.arc(p.x * TILE, (p.y - 0.9) * TILE, REACH * TILE, 0, Math.PI * 2);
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
        const cost = newCells.length * routePrice(pipe);
        bad = cost > g.money;
        label = `${newCells.length} м · ${cost.toLocaleString("ru-RU")} ₽${bad ? " — НЕ ХВАТАЕТ" : ""}`;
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
      const ok = inReach && canPlaceQuick(g, Math.floor(wx), Math.floor(wy));
      ctx.fillStyle = ok ? "rgba(120,220,120,0.30)" : "rgba(230,90,90,0.30)";
      ctx.fillRect(tx, ty, TILE * z, TILE * z);
      ctx.strokeStyle = ok ? "#7cdc7c" : "#e65a5a";
      ctx.lineWidth = 2;
      ctx.strokeRect(tx, ty, TILE * z, TILE * z);
      // подсказка о нагрузке/пролёте
      if (inReach) {
        const probe = loadProbe(g);
        if (probe) {
          ctx.font = "10px monospace";
          const wtxt = ctx.measureText(probe.text).width + 8;
          let bx = tx + (TILE * z) / 2 - wtxt / 2;
          bx = clamp(bx, 2, cw - wtxt - 2);
          let byy = ty - 16;
          if (byy < 24) byy = ty + TILE * z + 4;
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
}

// вспомогательное для курсора
import { canPlaceAt } from "./engine";
function canPlaceQuick(g: Game, x: number, y: number): boolean {
  return canPlaceAt(g, x + 0.5, y + 0.5).ok;
}

let drawLightBuf: HTMLCanvasElement | null = null;
let drawLightData: ImageData | null = null;
let lightGrid: Float32Array | null = null;
let sunGrid: Float32Array | null = null; // фактор прямой тени от светила (0 — тень, 1 — свет)
let sunW = 0, sunH = 0; // размер сетки тени

function mixColor(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t);
  const gg = Math.round(((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t);
  const bl = Math.round((pa & 255) * (1 - t) + (pb & 255) * t);
  return `rgb(${r},${gg},${bl})`;
}

void isSolid;
