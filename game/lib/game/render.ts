// Отрисовка игрового мира на canvas
import {
  Game,
  GRID_W,
  GRID_H,
  TILE,
  defOf,
  submergedRows,
  ATTACKER_ICON,
  Placed,
} from "./engine";
import { BuildingDef } from "./data";

const EMOJI_FONT =
  '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

function hash(x: number, y: number) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function drawTerrain(ctx: CanvasRenderingContext2D) {
  for (let x = 0; x < GRID_W; x++) {
    for (let y = 0; y < GRID_H; y++) {
      const h = hash(x, y);
      const base = 40 + h * 14;
      ctx.fillStyle = `rgb(${Math.round(base * 0.72)},${Math.round(
        base * 0.95
      )},${Math.round(base * 0.7)})`;
      ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
      if (h > 0.9) {
        ctx.fillStyle = "rgba(255,255,255,0.04)";
        ctx.fillRect(x * TILE + 6, y * TILE + 10, TILE - 12, 4);
      }
    }
  }
  ctx.strokeStyle = "rgba(255,255,255,0.045)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= GRID_W; x++) {
    ctx.beginPath();
    ctx.moveTo(x * TILE, 0);
    ctx.lineTo(x * TILE, GRID_H * TILE);
    ctx.stroke();
  }
  for (let y = 0; y <= GRID_H; y++) {
    ctx.beginPath();
    ctx.moveTo(0, y * TILE);
    ctx.lineTo(GRID_W * TILE, y * TILE);
    ctx.stroke();
  }
}

function drawBuilding(
  ctx: CanvasRenderingContext2D,
  b: Placed,
  survival: boolean
) {
  const d = defOf(b);
  const px = b.x * TILE;
  const py = b.y * TILE;
  const pw = d.w * TILE;
  const ph = d.h * TILE;

  ctx.fillStyle = "rgba(16,20,24,0.55)";
  ctx.fillRect(px + 2, py + 2, pw - 4, ph - 4);
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = 2;
  ctx.strokeRect(px + 2, py + 2, pw - 4, ph - 4);

  ctx.font = `${Math.round(TILE * 0.62 * Math.min(d.w, d.h))}px ${EMOJI_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(d.icon, px + pw / 2, py + ph / 2 + 2);

  // HP
  if (b.hp < b.maxHp) {
    const ratio = Math.max(0, b.hp / b.maxHp);
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(px + 3, py + 3, pw - 6, 5);
    ctx.fillStyle = ratio > 0.5 ? "#7fd97f" : ratio > 0.25 ? "#ffb36b" : "#ff6b6b";
    ctx.fillRect(px + 3, py + 3, (pw - 6) * ratio, 5);
  }

  if (survival) {
    if (b.disabled > 0) {
      ctx.font = `12px ${EMOJI_FONT}`;
      ctx.fillText("💥", px + pw - 8, py + ph - 9);
    } else if (d.powerIn && !b.hasPower) {
      ctx.font = `11px ${EMOJI_FONT}`;
      ctx.fillText("🔌", px + pw - 9, py + ph - 10);
    } else if (d.powerIn && b.hasPower) {
      ctx.fillStyle = "#9cf5b8";
      ctx.beginPath();
      ctx.arc(px + pw - 7, py + ph - 8, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export interface DrawOpts {
  hover: { x: number; y: number } | null;
  ghost: BuildingDef | null;
  demolishMode: boolean;
  time: number;
}

export function draw(
  ctx: CanvasRenderingContext2D,
  g: Game,
  opts: DrawOpts
) {
  const cw = GRID_W * TILE;
  const ch = GRID_H * TILE;
  ctx.save();
  if (g.shake > 0.02) {
    ctx.translate(
      (Math.random() - 0.5) * g.shake * 10,
      (Math.random() - 0.5) * g.shake * 10
    );
  }
  drawTerrain(ctx);

  const survival = g.phase === "survival" || g.phase === "over";

  // постройки
  for (const b of g.buildings) drawBuilding(ctx, b, survival);

  // призрак постройки / снос
  if (g.phase === "build" && opts.hover && opts.ghost) {
    const d = opts.ghost;
    const ok =
      opts.hover.x + d.w <= GRID_W &&
      opts.hover.y + d.h <= GRID_H &&
      !g.buildings.some((b) => {
        const bd = defOf(b);
        return (
          opts.hover!.x < b.x + bd.w &&
          opts.hover!.x + d.w > b.x &&
          opts.hover!.y < b.y + bd.h &&
          opts.hover!.y + d.h > b.y
        );
      });
    ctx.fillStyle = ok ? "rgba(126,217,127,0.35)" : "rgba(255,107,107,0.35)";
    ctx.fillRect(opts.hover.x * TILE, opts.hover.y * TILE, d.w * TILE, d.h * TILE);
    ctx.strokeStyle = ok ? "#7fd97f" : "#ff6b6b";
    ctx.lineWidth = 2;
    ctx.strokeRect(opts.hover.x * TILE, opts.hover.y * TILE, d.w * TILE, d.h * TILE);
    ctx.font = `${Math.round(TILE * 0.62)}px ${EMOJI_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.globalAlpha = 0.8;
    ctx.fillText(d.icon, opts.hover.x * TILE + TILE / 2, opts.hover.y * TILE + TILE / 2 + 2);
    ctx.globalAlpha = 1;
  }
  if (g.phase === "build" && opts.hover && opts.demolishMode) {
    ctx.strokeStyle = "#ff6b6b";
    ctx.lineWidth = 2;
    ctx.strokeRect(opts.hover.x * TILE + 1, opts.hover.y * TILE + 1, TILE - 2, TILE - 2);
    ctx.beginPath();
    ctx.moveTo(opts.hover.x * TILE + 8, opts.hover.y * TILE + 8);
    ctx.lineTo(opts.hover.x * TILE + TILE - 8, opts.hover.y * TILE + TILE - 8);
    ctx.moveTo(opts.hover.x * TILE + TILE - 8, opts.hover.y * TILE + 8);
    ctx.lineTo(opts.hover.x * TILE + 8, opts.hover.y * TILE + TILE - 8);
    ctx.stroke();
  }

  if (survival) {
    // вода (потоп)
    if (g.waterLevel > 0) {
      const rows = submergedRows(g);
      const frac = g.waterLevel - rows;
      const topFull = (GRID_H - rows) * TILE;
      ctx.fillStyle = "rgba(38,110,180,0.55)";
      ctx.fillRect(0, topFull, cw, ch - topFull);
      if (frac > 0 && rows < GRID_H) {
        ctx.fillStyle = "rgba(38,110,180,0.35)";
        const wave = Math.sin(opts.time * 0.003) * 3;
        ctx.fillRect(0, topFull - TILE * frac + wave, cw, TILE * frac);
      }
      ctx.strokeStyle = "rgba(160,220,255,0.5)";
      ctx.lineWidth = 1.5;
      for (let y = GRID_H - rows; y < GRID_H; y++) {
        const yy = y * TILE + TILE / 2 + Math.sin(opts.time * 0.004 + y) * 4;
        ctx.beginPath();
        for (let x = 0; x <= GRID_W; x++) {
          ctx.lineTo(x * TILE, yy + Math.sin(x * 0.9 + opts.time * 0.005) * 3);
        }
        ctx.stroke();
      }
    }

    // туман
    if (g.fogCol > 0) {
      const cols = Math.floor(g.fogCol);
      const frac = g.fogCol - cols;
      const right = cols * TILE;
      ctx.fillStyle = "rgba(110,150,90,0.5)";
      ctx.fillRect(0, 0, right, ch);
      if (frac > 0 && cols < GRID_W) {
        const grad = ctx.createLinearGradient(right, 0, right + TILE * frac, 0);
        grad.addColorStop(0, "rgba(110,150,90,0.5)");
        grad.addColorStop(1, "rgba(110,150,90,0)");
        ctx.fillStyle = grad;
        ctx.fillRect(right, 0, TILE * frac, ch);
      }
    }

    // предупреждения
    for (const w of g.warnings) {
      const pulse = 0.5 + 0.5 * Math.sin(opts.time * 0.02);
      ctx.strokeStyle = `rgba(255,70,70,${0.5 + pulse * 0.5})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(w.x * TILE, w.y * TILE, (w.r * TILE) * (0.75 + pulse * 0.2), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(255,70,70,0.15)";
      ctx.fill();
      ctx.font = `16px ${EMOJI_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("⚠️", w.x * TILE, w.y * TILE);
    }

    // выстрелы
    for (const s of g.shots) {
      ctx.strokeStyle = `rgba(255,220,90,${s.ttl / 6})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(s.x1 * TILE, s.y1 * TILE);
      ctx.lineTo(s.x2 * TILE, s.y2 * TILE);
      ctx.stroke();
    }

    // атакующие
    for (const a of g.attackers) {
      const icon = ATTACKER_ICON[a.kind]?.icon || "👹";
      ctx.font = `24px ${EMOJI_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(icon, a.x * TILE, a.y * TILE);
      const ratio = a.hp / a.maxHp;
      ctx.fillStyle = "rgba(0,0,0,0.6)";
      ctx.fillRect(a.x * TILE - 12, a.y * TILE - 18, 24, 3);
      ctx.fillStyle = "#ff6b6b";
      ctx.fillRect(a.x * TILE - 12, a.y * TILE - 18, 24 * ratio, 3);
    }

    // частицы
    for (const p of g.particles) {
      const alpha = Math.max(0, p.ttl / p.ttl0);
      ctx.globalAlpha = alpha;
      if (p.kind === "streak") {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.x * TILE, p.y * TILE);
        ctx.lineTo(p.x * TILE - p.vx * 90, p.y * TILE - p.vy * 90);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x * TILE, p.y * TILE, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  // вспышка
  if (g.flash > 0.02) {
    ctx.fillStyle = `rgba(255,255,255,${Math.min(0.85, g.flash)})`;
    ctx.fillRect(0, 0, cw, ch);
  }

  // тон бедствия
  const accent = g.disaster.accent;
  ctx.fillStyle = accent + "12";
  ctx.fillRect(0, 0, cw, ch);

  ctx.restore();
}
