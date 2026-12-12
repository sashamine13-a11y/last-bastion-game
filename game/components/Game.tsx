"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  buy, canPlaceAt, canSleep, cancelRoute, clamp, confirmRoute, createGame, frameUpdate, interact, placeAt, placeDev,
  priceOf, shootOnce, startDig, startRoute, stockTotals,
} from "@/lib/game/engine";
import { T, TILE } from "@/lib/game/data";
import type { BuildMode, Game } from "@/lib/game/engine";
import { CAT_LABEL, DIFF_LABEL, DISASTERS as DISASTERS_ARR, fmtMoney, ITEMS, PREP_DAYS, specLine } from "@/lib/game/data";
import type { ItemId } from "@/lib/game/data";
import { draw } from "@/lib/game/render";

type Screen = "menu" | "brief" | "game";

export const MODES: { id: BuildMode; label: string; key: string; hint: string }[] = [
  { id: "build", label: "СТРОЙ", key: "Z", hint: "ставить блоки и приборы" },
  { id: "dig", label: "КОП", key: "X", hint: "копать инструментом" },
  { id: "pipe", label: "ТРУБ", key: "V", hint: "трубоукладчик: две точки — маршрут сам, оплата 900 ₽/м, нужен инструмент из магазина" },
  { id: "wire", label: "ЭЛ", key: "C", hint: "кабелеукладчик: две точки — маршрут сам, оплата 120 ₽/м, нужен инструмент из магазина" },
];

const isTouchDevice = () =>
  typeof window !== "undefined" &&
  (("ontouchstart" in window) || navigator.maxTouchPoints > 0 ||
    (typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches));

const HOT_ORDER: ItemId[] = [
  "pickaxe", "axe", "jackhammer", "shotgun",
  "dirt", "stone", "planks", "brick", "concrete", "steel", "lead", "glass",
  "ladder", "lamp", "heater", "door", "steeldoor", "hatch",
  "filter", "generator", "solar", "watertank", "foodcrate", "bed", "radio", "campfire", "stove",
];

const SHOP_TABS = ["tool", "weapon", "mat", "door", "power", "life"] as const;

export default function Game() {
  const [screen, setScreen] = useState<Screen>("menu");
  const [, setBump] = useState(0);
  const [shopOpen, setShopOpen] = useState(false);
  const [shopTab, setShopTab] = useState<(typeof SHOP_TABS)[number]>("mat");
  const [helpOpen, setHelpOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [briefMoney, setBriefMoney] = useState(0);
  const [hudMin, setHudMin] = useState(false);
  const [mode, setMode] = useState<BuildMode>("build");
  const [touchMode] = useState(isTouchDevice);

  const gameRef = useRef<Game | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef(0);
  const lastRef = useRef(0);
  const accRef = useRef(0);
  const pausedRef = useRef(false);
  const speedRef = useRef(1);
  const shopRef = useRef(false);
  const modeRef = useRef<BuildMode>("build");

  pausedRef.current = paused;
  speedRef.current = speed;
  shopRef.current = shopOpen || helpOpen;
  modeRef.current = mode;

  const setModeSafe = useCallback((m: BuildMode) => {
    const g = gameRef.current;
    if (g) cancelRoute(g, true);
    setMode(m);
  }, []);

  const bump = useCallback(() => setBump((b) => (b + 1) % 1000000), []);

  const newRound = useCallback(() => {
    gameRef.current = createGame();
    setShopOpen(false);
    setHelpOpen(false);
    setPaused(false);
    setSpeed(1);
    setBriefMoney(0);
    setScreen("brief");
  }, []);

  // анимация суммы в брифе
  useEffect(() => {
    if (screen !== "brief" || !gameRef.current) return;
    const target = gameRef.current.money;
    let cur = 0;
    const step = Math.max(25000, Math.round(target / 40));
    const t = setInterval(() => {
      cur += step;
      if (cur >= target) { cur = target; clearInterval(t); }
      setBriefMoney(cur);
    }, 30);
    return () => clearInterval(t);
  }, [screen]);

  // игровой цикл
  useEffect(() => {
    if (screen !== "game") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      const wrap = wrapRef.current;
      if (!wrap || !gameRef.current) return;
      const r = wrap.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      canvas.style.width = `${r.width}px`;
      canvas.style.height = `${r.height}px`;
      gameRef.current.input.cw = r.width;
      gameRef.current.input.ch = r.height;
    };
    resize();
    const ro = new ResizeObserver(resize);
    if (wrapRef.current) ro.observe(wrapRef.current);

    const loop = (now: number) => {
      const g = gameRef.current;
      if (!g) return;
      g.mode = modeRef.current;
      (window as unknown as Record<string, unknown>).__g = g;
      (window as unknown as Record<string, unknown>).__dev = { placeDev, tileAt: (x: number, y: number) => g.tiles[y * g.W + x], T, DISASTERS: DISASTERS_ARR, placeAt, canPlaceAt, startDig };
      const dt = Math.min(80, now - (lastRef.current || now));
      lastRef.current = now;
      const frozen = pausedRef.current || shopRef.current;
      if (!frozen && g.phase !== "over") {
        accRef.current += dt * speedRef.current;
        let guard = 0;
        while (accRef.current > 12 && guard < 20) {
          const step = Math.min(accRef.current, 40);
          accRef.current -= step;
          frameUpdate(g, step / 1000, 1);
          guard++;
        }
      } else {
        frameUpdate(g, 0.0001, 1); // только камера/частицы
      }
      ctx.setTransform(window.devicePixelRatio || 1, 0, 0, window.devicePixelRatio || 1, 0, 0);
      draw(ctx, g, now);
      rafRef.current = requestAnimationFrame(loop);
    };
    const wheelH = (e: WheelEvent) => {
      const gg = gameRef.current;
      if (!gg) return;
      e.preventDefault();
      gg.cam.z = clamp(gg.cam.z * (e.deltaY < 0 ? 1.12 : 0.9), 0.55, 2.6);
    };
    canvas.addEventListener("wheel", wheelH, { passive: false });

    // сенсорное управление: жесты.
    // СТРОЙ: один палец — перенос игрока, короткий тап — поставить блок;
    // КОП/ЭЛ/ТРУБ: удержание пальца — копать / тянуть кабель / тянуть трубу;
    // два пальца — щипок-зум
    const touchToWorld = (t: Touch) => {
      const gg = gameRef.current;
      if (!gg) return;
      const r = canvas.getBoundingClientRect();
      gg.input.mx = t.clientX - r.left;
      gg.input.my = t.clientY - r.top;
      gg.input.wx = gg.cam.x + (gg.input.mx - r.width / 2) / (TILE * gg.cam.z);
      gg.input.wy = gg.cam.y + (gg.input.my - r.height / 2) / (TILE * gg.cam.z);
    };
    let pan: { id: number; sx: number; sy: number; wx: number; wy: number; moved: boolean; t0: number } | null = null;
    let pinch: { d0: number; z0: number } | null = null;
    const onTouchStart = (e: TouchEvent) => {
      const gg = gameRef.current;
      if (!gg) return;
      e.preventDefault();
      if (e.touches.length >= 2) {
        const a = e.touches[0], b = e.touches[1];
        pinch = { d0: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z0: gg.cam.z };
        gg.input.mouseDown = false;
        pan = null;
        return;
      }
      const t = e.changedTouches[0];
      if (!t) return;
      touchToWorld(t);
      const m = modeRef.current;
      if (m === "dig") {
        if (gg.sel === "shotgun") shootOnce(gg);
        gg.input.mouseDown = true;
      } else if (m === "wire" || m === "pipe") {
        // прокладка сетей: первый тап — начало, второй — подтверждение с оплатой
        if (gg.route) confirmRoute(gg);
        else startRoute(gg, gg.input.wx ?? 0, gg.input.wy ?? 0);
        gg.input.mouseDown = false;
      } else {
        pan = { id: t.identifier, sx: t.clientX, sy: t.clientY, wx: gg.player.x, wy: gg.player.y, moved: false, t0: performance.now() };
        gg.input.mouseDown = false;
      }
      bump();
    };
    const onTouchMove = (e: TouchEvent) => {
      const gg = gameRef.current;
      if (!gg) return;
      e.preventDefault();
      if (pinch && e.touches.length >= 2) {
        const a = e.touches[0], b = e.touches[1];
        const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        if (pinch.d0 > 4) gg.cam.z = clamp(pinch.z0 * (d / pinch.d0), 0.55, 2.6);
        return;
      }
      const t = e.touches[0];
      if (!t) return;
      const m = modeRef.current;
      if (m === "dig") {
        if (gg.input.mouseDown) touchToWorld(t);
        return;
      }
      if (m === "wire" || m === "pipe") {
        touchToWorld(t); // ведёт палец — предпросмотр маршрута следует за ним
        return;
      }
      if (!pan || t.identifier !== pan.id) return;
      const dx = t.clientX - pan.sx, dy = t.clientY - pan.sy;
      if (Math.abs(dx) + Math.abs(dy) > 6) pan.moved = true;
      gg.player.x = clamp(pan.wx - dx / (TILE * gg.cam.z), 1.5, gg.W - 1.5);
      gg.player.y = clamp(pan.wy - dy / (TILE * gg.cam.z), 2, gg.H - 0.5);
      touchToWorld(t);
    };
    const onTouchEnd = (e: TouchEvent) => {
      const gg = gameRef.current;
      if (!gg) return;
      if (e.touches.length < 2) pinch = null;
      if (e.touches.length === 0) {
        gg.input.mouseDown = false;
        const p0 = pan;
        pan = null;
        if (p0 && !p0.moved && performance.now() - p0.t0 < 350) {
          const t = e.changedTouches[0];
          if (t) touchToWorld(t);
          const m = modeRef.current;
          if (gg.sel === "shotgun" && m === "build") shootOnce(gg);
          else if (m === "build" && gg.sel !== "hand" && ITEMS[gg.sel as ItemId]?.place)
            placeAt(gg, gg.input.wx ?? 0, gg.input.wy ?? 0);
          bump();
        }
      } else if (modeRef.current === "build") {
        const t = e.touches[0];
        if (t) {
          touchToWorld(t);
          pan = { id: t.identifier, sx: t.clientX, sy: t.clientY, wx: gg.player.x, wy: gg.player.y, moved: true, t0: performance.now() };
        }
      }
    };
    canvas.addEventListener("touchstart", onTouchStart, { passive: false });
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    canvas.addEventListener("touchend", onTouchEnd);
    canvas.addEventListener("touchcancel", onTouchEnd);
    rafRef.current = requestAnimationFrame(loop);
    const hudTimer = setInterval(bump, 150);
    return () => {
      cancelAnimationFrame(rafRef.current);
      canvas.removeEventListener("wheel", wheelH);
      canvas.removeEventListener("touchstart", onTouchStart);
      canvas.removeEventListener("touchmove", onTouchMove);
      canvas.removeEventListener("touchend", onTouchEnd);
      canvas.removeEventListener("touchcancel", onTouchEnd);
      clearInterval(hudTimer);
      ro.disconnect();
    };
  }, [screen, bump]);

  const startGame = useCallback(() => {
    accRef.current = 0;
    lastRef.current = 0;
    setScreen("game");
  }, []);

  // клавиатура
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      const g = gameRef.current;
      if (!g || screen !== "game") return;
      switch (e.code) {
        case "KeyA": case "ArrowLeft": g.input.l = true; e.preventDefault(); break;
        case "KeyD": case "ArrowRight": g.input.r = true; e.preventDefault(); break;
        case "KeyW": case "ArrowUp": case "Space": g.input.u = true; e.preventDefault(); break;
        case "KeyS": case "ArrowDown": g.input.d = true; e.preventDefault(); break;
        case "KeyE": interact(g); bump(); break;
        case "KeyB": setShopOpen((v) => !v); break;
        case "KeyH": setHelpOpen((v) => !v); break;
        case "KeyZ": setModeSafe("build"); break;
        case "KeyX": setModeSafe("dig"); break;
        case "KeyC": setModeSafe("wire"); break;
        case "KeyV": setModeSafe("pipe"); break;
        case "Escape":
          if (shopOpen) setShopOpen(false);
          else if (helpOpen) setHelpOpen(false);
          else if (g.route) cancelRoute(g);
          else setPaused((v) => !v);
          break;
        default:
          if (e.code.startsWith("Digit")) {
            const n = parseInt(e.code.slice(5), 10);
            const hot = hotbarItems(g);
            if (n >= 1 && n <= hot.length) { g.sel = hot[n - 1]; bump(); }
          }
      }
    };
    const onUp = (e: KeyboardEvent) => {
      const g = gameRef.current;
      if (!g) return;
      switch (e.code) {
        case "KeyA": case "ArrowLeft": g.input.l = false; break;
        case "KeyD": case "ArrowRight": g.input.r = false; break;
        case "KeyW": case "ArrowUp": case "Space": g.input.u = false; break;
        case "KeyS": case "ArrowDown": g.input.d = false; break;
      }
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
    };
  }, [screen, shopOpen, helpOpen, bump]);

  const mousePos = (e: React.MouseEvent) => {
    const g = gameRef.current;
    const canvas = canvasRef.current;
    if (!g || !canvas) return;
    const r = canvas.getBoundingClientRect();
    g.input.mx = e.clientX - r.left;
    g.input.my = e.clientY - r.top;
  };

  const onCanvasDown = (e: React.MouseEvent) => {
    const g = gameRef.current;
    if (!g || screen !== "game") return;
    mousePos(e);
    if (e.button === 2) {
      // в ЭЛ/ТРУБ ПКМ отменяет маршрут, иначе — взаимодействие
      if ((g.mode === "wire" || g.mode === "pipe") && g.route) cancelRoute(g);
      else interact(g);
      bump();
      return;
    }
    g.input.mouseDown = true;
    if (g.mode === "wire" || g.mode === "pipe") {
      // прокладка сетей: первый клик — начало трассы, второй — подтверждение с оплатой
      if (g.route) confirmRoute(g);
      else startRoute(g, g.input.wx ?? 0, g.input.wy ?? 0);
    } else if (g.mode === "build") {
      if (g.sel === "shotgun") shootOnce(g);
      else if (g.sel !== "hand" && ITEMS[g.sel as ItemId]?.place) placeAt(g, g.input.wx ?? 0, g.input.wy ?? 0);
    }
    bump();
  };
  const onCanvasUp = () => {
    const g = gameRef.current;
    if (g) g.input.mouseDown = false;
  };

  // ---------- экраны ----------
  const g = gameRef.current;

  if (screen === "menu") {
    return (
      <main className="main menu-bg">
        <div className="menu">
          <div className="menu-tag">2D выживание · вид сбоку · ручная стройка</div>
          <h1 className="title">ПОСЛЕДНИЙ БАСТИОН</h1>
          <p className="subtitle">
            Случайная катастрофа. Случайный капитал. Вы копаете, строите, проводите свет
            и запираетесь — или не запираетесь.
          </p>
          <div className="rules">
            <div className="rule"><span className="rule-ico">I</span><span><b>Вид сбоку</b>: мир из блоков 1×1 м. Ходите, копайте котлован, ставьте стены, крышу и вход вручную — клетка за клеткой.</span></div>
            <div className="rule"><span className="rule-ico">II</span><span><b>12 катастроф</b>: ядерная война, потоп, зомби, мародёры, метеоры, эпидемия, мороз и другие. Каждая — свои правила выживания.</span></div>
            <div className="rule"><span className="rule-ico">III</span><span><b>Реальные цены в ₽</b>: от кирпича за 1 200 до бункерного люка за 180 000. Капитал случайный — от 900 тысяч до 2,6 млн.</span></div>
            <div className="rule"><span className="rule-ico">IV</span><span><b>Режимы стройки</b>: СТРОЙ — блоки, КОП — копать, ЭЛ и ТРУБ — прокладка кабеля и труб инструментом: две точки, маршрут по стенам игра строит сама, оплата за метры после подтверждения.</span></div>
            <div className="rule"><span className="rule-ico">V</span><span><b>Крышу можно не делать</b>. Радиация, газ, вода и гости найдут щель. Вода при потопе приходит сверху — везде, где открыто небу.</span></div>
            <div className="rule"><span className="rule-ico">VI</span><span><b>Физика стройки</b>: у материалов реальный вес и предел прочности. Кубометры бетона проломят ствол дерева и насыпную землю. Перегруженный блок трескается заранее. Сломаете опору — рухнет всё, что висело на ней.</span></div>
            <div className="rule"><span className="rule-ico">VII</span><span><b>Настоящие размеры</b>: кабель, воздуховод, лампа, аптечка и радио — тонкий крепёж на стенах и потолке, они не занимают целый кубометр.</span></div>
          </div>
          <div className="controls-hint">
            <span>A/D — ходьба, W/пробел — прыжок, S — вниз</span><span>ЛКМ — действие курсором</span>
            <span>E — двери и устройства под курсором</span><span>Z/X/C/V — режимы стройки</span>
            <span>B — магазин</span><span>1–9 — быстрый выбор</span><span>Колесо — зум</span><span>H — помощь</span>
            <span>На телефоне: палец — перенос игрока, тап — поставить, КОП/ЭЛ/ТРУБ — удержание, щипок — зум</span>
          </div>
          <button className="btn btn-primary btn-big" onClick={newRound}>НОВАЯ ИГРА</button>
        </div>
      </main>
    );
  }

  if (screen === "brief" && g) {
    const d = g.disaster;
    return (
      <main className="main menu-bg">
        <div className="brief">
          <div className="brief-warning">ЭКСТРЕННОЕ ПРЕДУПРЕЖДЕНИЕ</div>
          <div className="disaster-card" style={{ borderColor: d.accent, boxShadow: `0 0 40px ${d.accent}22` }}>
            <div className="disaster-icon" style={{ color: d.accent }}>{d.icon}</div>
            <h2 className="disaster-name">{d.name}</h2>
            <p className="disaster-desc">{d.desc}</p>
            <div className="disaster-threat"><b>Угроза:</b> {d.threat}</div>
            <div className="disaster-meta">
              <span>Сложность: <b style={{ color: d.accent }}>{"★".repeat(d.difficulty)} {DIFF_LABEL[d.difficulty]}</b></span>
              <span>Выжить после удара: <b>{d.surviveDays} дней</b></span>
            </div>
            <div className="tips">
              <div className="tips-title">Рекомендации штаба ГО:</div>
              {d.tips.map((t, i) => <div key={i} className="tip">• {t}</div>)}
            </div>
          </div>
          <div className="brief-budget">
            <span className="brief-budget-label">Ваш капитал:</span>
            <span className="brief-budget-value">{fmtMoney(briefMoney)} ₽</span>
            <span className="brief-budget-sub">На подготовку — {PREP_DAYS} дней до удара</span>
          </div>
          <button className="btn btn-primary btn-big" onClick={startGame}>НАЧАТЬ ПОДГОТОВКУ</button>
        </div>
      </main>
    );
  }

  if (!g) return null;

  // ---------- игровой экран ----------
  const p = g.player;
  const d = g.disaster;
  const stocks = stockTotals(g);
  const depth = Math.round(g.surf[clamp(Math.floor(p.x), 0, g.W - 1)] - (p.y - 0.9));
  const hours = Math.floor(g.tod * 24);
  const mins = Math.floor((g.tod * 24 - hours) * 60);
  const clock = `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
  const phaseLabel = g.phase === "prep" ? `Подготовка ${g.day + 1}/${PREP_DAYS}` : `Выживание ${clamp(g.day - PREP_DAYS + 1, 1, d.surviveDays)}/${d.surviveDays}`;
  const hot = hotbarItems(g);
  const over = g.phase === "over";

  const bar = (label: string, v: number, color: string, danger?: boolean) => (
    <div className={`stat ${danger ? "danger" : ""}`}>
      <span className="stat-label">{label}</span>
      <div className="stat-track"><div className="stat-fill" style={{ width: `${clamp(v, 0, 100)}%`, background: color }} /></div>
    </div>
  );

  return (
    <main className="main game-main" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        className="board"
        style={{ touchAction: "none" }}
        onMouseMove={mousePos}
        onMouseDown={onCanvasDown}
        onMouseUp={onCanvasUp}
        onMouseLeave={() => { if (g) g.input.mouseDown = false; }}
        onContextMenu={(e) => e.preventDefault()}
      />

      {/* верхняя панель */}
      <div className={`hud-top ${hudMin ? "min" : ""}`}>
        <div className="hud-row">
          <div className="chip chip-money">{fmtMoney(g.money)} ₽</div>
          <div className="chip chip-disaster" style={{ borderColor: d.accent }}>{d.icon} {d.name}</div>
          <div className="chip">{phaseLabel}</div>
          <div className="chip">{clock}</div>
          {!hudMin && <div className="chip">{depth >= 0 ? `−${depth} м` : `+${-depth} м`}</div>}
          {!hudMin && <div className="chip">{g.outTemp.toFixed(0)}°C</div>}
          {g.sealed
            ? <div className="chip chip-ok">Герметично</div>
            : <div className="chip chip-bad">НЕ герметично</div>}
          {!hudMin && g.filterOk && <div className="chip chip-ok">Фильтр</div>}
          {!hudMin && g.powered.size > 0 && <div className="chip chip-ok">Питание</div>}
          {g.enemies.length > 0 && <div className="chip chip-bad">Враги: {g.enemies.length}</div>}
          {g.floodStage !== "none" && g.floodStage !== "done" && (
            <div className="chip chip-bad">Вода: {g.floodStage === "rise" ? "подъём" : g.floodStage === "hold" ? "пик" : "спад"}</div>
          )}
          <button className="chip hud-toggle" onClick={() => setHudMin((v) => !v)} title={hudMin ? "Развернуть HUD" : "Свернуть HUD"}>{hudMin ? "▾" : "▴"}</button>
        </div>
        {!hudMin && (
          <div className="hud-row">
            {bar("ОЗ", p.hp, "#ef5350", p.hp < 30)}
            {bar("Еда", p.hunger, "#ffb74d", p.hunger < 25)}
            {bar("Вода", p.thirst, "#4fc3f7", p.thirst < 25)}
            {bar("Тепло", p.warm, "#ff8a65", p.warm < 30)}
            {d.rad ? bar("Доза", p.dose, "#9ccc65", p.dose > 60) : null}
            {p.breath < 1 ? bar("Воздух", p.breath * 100, "#80deea") : null}
            <div className="chip">
              Запасы: {Math.floor(stocks.food)} сут / {Math.floor(stocks.water)} л · Дрова {g.inv.wood ?? 0}
              {(g.inv.medkit ?? 0) > 0 && ` · Аптечки ${g.inv.medkit}`}
              {(g.inv.fuel ?? 0) > 0 && ` · Топливо ${g.inv.fuel}`}
            </div>
          </div>
        )}
        {touchMode && (
          <div className="msgs">
            {g.msgs.slice(-5).map((m) => (
              <div key={m.id} className={`msg msg-${m.kind}`}>{m.text}</div>
            ))}
          </div>
        )}
      </div>

      {/* сообщения (на ПК — снизу слева, на сенсорных — внутри верхней панели) */}
      {!touchMode && (
        <div className="msgs">
          {g.msgs.slice(-5).map((m) => (
            <div key={m.id} className={`msg msg-${m.kind}`}>{m.text}</div>
          ))}
        </div>
      )}

      {/* хотбар */}
      <div className="hotbar">
        {hot.map((id, n) => {
          const spec = specLine(id as ItemId);
          return (
          <button
            key={id}
            className={`slot ${g.sel === id ? "sel" : ""}`}
            onClick={() => { g.sel = id; bump(); }}
            title={`${(ITEMS[id as ItemId]?.desc ?? "Рука: осмотр. ПКМ/E — двери и устройства").replace(/\.$/, "")}${spec ? ` · ${spec}` : ""}`}
          >
            <span className="slot-key">{n < 9 ? n + 1 : ""}</span>
            <span className="slot-name">{slotLabel(id)}</span>
            <span className="slot-count">{id === "shotgun" ? `×${g.inv.ammo ?? 0}` : `×${g.inv[id] ?? 0}`}</span>
          </button>
          );
        })}
      </div>

      {/* кнопки управления */}
      <div className="side-btns">
        <button className="btn btn-small" onClick={() => setShopOpen(true)}>{touchMode ? "B" : "B · Магазин"}</button>
        <button className="btn btn-small" onClick={() => setHelpOpen(true)}>{touchMode ? "H" : "H · Помощь"}</button>
        <button className="btn btn-small" onClick={() => setPaused((v) => !v)}>{paused ? "▶" : "II"}</button>
        {speed !== 1 && <button className={`btn btn-small ${speed === 1 ? "sel" : ""}`} onClick={() => setSpeed(1)}>1×</button>}
        <button className={`btn btn-small ${speed === 3 ? "sel" : ""}`} onClick={() => setSpeed(3)}>3×</button>
        <button className={`btn btn-small ${speed === 8 ? "sel" : ""}`} onClick={() => setSpeed(8)}>8×</button>
        {canSleep(g) && !g.sleep && <button className="btn btn-small btn-sleep" onClick={() => { interact(g); bump(); }}>Спать</button>}
      </div>

      {/* режимы стройки */}
      <div className="mode-row">
        {MODES.map((m) => (
          <button
            key={m.id}
            className={`mbtn ${mode === m.id ? "mbtn-on" : ""} mbtn-${m.id}`}
            onClick={() => { setModeSafe(m.id); bump(); }}
            title={`${m.hint} (${m.key})`}
          >
            <span className="mbtn-key">{m.key}</span>{m.label}
          </button>
        ))}
      </div>

      {/* сенсорное управление */}
      {touchMode && !paused && !over && (
        <div className="touch-btns">
          <button className="tbtn" onClick={() => { interact(g); bump(); }}>E</button>
          <button className="tbtn" onClick={() => setShopOpen((v) => !v)}>B</button>
          <div className="mode-grid">
            {MODES.map((m) => (
              <button
                key={m.id}
                className={`tbtn tbtn-mode ${mode === m.id ? "tbtn-on" : ""}`}
                onClick={() => { setModeSafe(m.id); bump(); }}
                title={m.hint}
              >{m.label}</button>
            ))}
          </div>
        </div>
      )}

      {/* магазин */}
      {shopOpen && (
        <div className="shop">
          <div className="shop-head">
            <div className="shop-title">СНАБЖЕНИЕ {g.priceMul > 1 ? `· цены ${Math.round(g.priceMul * 100)}%` : ""}</div>
            <div className="shop-money">{fmtMoney(g.money)} ₽</div>
            <button className="btn btn-small" onClick={() => setShopOpen(false)}>✕</button>
          </div>
          <div className="shop-tabs">
            {SHOP_TABS.map((t) => (
              <button key={t} className={`shop-tab ${shopTab === t ? "sel" : ""}`} onClick={() => setShopTab(t)}>
                {CAT_LABEL[t]}
              </button>
            ))}
          </div>
          <div className="shop-list">
            {(Object.keys(ITEMS) as ItemId[])
              .filter((id) => ITEMS[id].cat === shopTab && ITEMS[id].price > 0)
              .map((id) => {
                const price = priceOf(g, id);
                const afford = g.money >= price;
                return (
                  <div key={id} className={`shop-item ${afford ? "" : "poor"}`}>
                    <div className="shop-item-info">
                      <div className="shop-item-name">{ITEMS[id].name}{(g.inv[id] ?? 0) > 0 ? ` · есть ${g.inv[id]}` : ""}</div>
                      <div className="shop-item-desc">{ITEMS[id].desc.replace(/\.$/, "")}{specLine(id) ? ` · ${specLine(id)}` : ""}</div>
                    </div>
                    <div className="shop-item-buy">
                      <div className="shop-item-price">{fmtMoney(price)} ₽</div>
                      <div className="shop-item-btns">
                        <button className="btn btn-tiny" disabled={!afford} onClick={() => { buy(g, id, 1); bump(); }}>×1</button>
                        <button className="btn btn-tiny" disabled={!afford || g.money < price * 10} onClick={() => { buy(g, id, 10); bump(); }}>×10</button>
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* помощь */}
      {helpOpen && (
        <div className="modal-back" onClick={() => setHelpOpen(false)}>
          <div className="modal help" onClick={(e) => e.stopPropagation()}>
            <h2>Как играть</h2>
            <div className="help-grid">
              <div><b>Управление</b><br />Вы — строитель на стройплощадке: A/D — ходьба, W/пробел — прыжок, S — вниз/вниз по лестнице.<br />
                ЛКМ — действие курсором: копать / ставить блок / стрелять<br />
                ПКМ или E — двери, генератор (заправка), печь, кровать ПОД КУРСОРОМ<br />
                Z/X/C/V — режимы СТРОЙ / КОП / ЭЛ (кабель) / ТРУБ (воздуховод)<br />
                B — магазин, 1–9 — быстрый слот, колесо — зум, Esc — пауза<br />
                На сенсорном экране: ведите пальцем — перенос игрока, щипок — зум,<br />
                короткий тап — поставить блок, режимы КОП/ЭЛ/ТРУБ — удержание пальца</div>
              <div><b>Стройка</b><br />
                Копайте котлован (лопата — земля, кирка — камень). Стены, крыша, вход — вручную.<br />
                Дверь ставится на 2 м высоты, открывается на E. Люк — полная герметичность.<br />
                Камень из выработанной породы — бесплатный стройматериал.<br />
                Внутри сплошной породы вы не задохнётесь, но и живёте в выкопанном воздухе.</div>
              <div><b>Нагрузка и размеры</b><br />
                У материалов реальный вес: бетон — 2,4 т/блок, сталь — 7,85 т, свинец — 11,3 т.<br />
                Дерево и стекло несут мало; насыпная земля — всего 3,5 т: серьёзную кладку на неё не ставят.<br />
                Перекрытие держит пролёт: доски — до 3 м, кирпич — 2 м, бетон — 4 м, сталь — 5 м.<br />
                Подвес к потолку проверяет прочность потолка: бетон на дощатом навесе его продавит.<br />
                Перегруженный блок (свыше 55% предела) покрывается рыжими трещинами — усильте опору.<br />
                Сломайте опору — всё, что висело в воздухе, рухнет (материалы теряются).<br />
                Кабель, воздуховод, лампа, аптечка и радио — тонкий крепёж, кубометр не занимают.</div>
              <div><b>Электрика и вентиляция</b><br />
                Купите КАБЕЛЕУКЛАДЧИК (18 000 ₽) или ТРУБОУКЛАДЧИК (26 000 ₽) — они открывают режимы ЭЛ и ТРУБ.<br />
                Режим ЭЛ: первый клик — начало линии, второй — конец. Кабель сам ляжет по стенам и потолку. Оплата 120 ₽/м после подтверждения.<br />
                Режим ТРУБ: так же, 900 ₽/м. Труба проходит сквозь стены (сверление дороже) и должна выйти на ОТКРЫТОЕ НЕБО.<br />
                Если денег не хватает, линия обрывается на том месте, где они закончились — там загорится отметка. Достроите позже.
                Демонтаж киркой/лопатой возвращает деньги за метры.<br />
                Фильтр без воздуховода не очистит воздух; без питания фильтр и обогреватель — ящики.<br />
                Панель днём и на открытом небе; генератору нужно топливо (заправка — E).</div>
              <div><b>Выживание</b><br />
                Еда и вода тратятся автоматически, если рядом (7 м) ящик/цистерна.<br />
                Под водой запас воздуха ~9 секунд — следите за шкалой «Воздух».<br />
                Падение с высоты травмирует: ставьте лестницы у котлованов.<br />
                Враги реалистичны: теряют цель из виду и бродят, раненые мародёры отступают, бьют по слабым местам стен.<br />
                Герметичная комната + фильтр с трубой = чистый воздух при радиации, газе и заразе.<br />
                Кровать позволяет спать до утра (E рядом с ней).</div>
            </div>
            <button className="btn btn-primary" onClick={() => setHelpOpen(false)}>Понятно</button>
          </div>
        </div>
      )}

      {/* сон */}
      {g.sleep && (
        <div className="sleep-overlay" onClick={() => { g.sleep = false; }}>
          <div className="sleep-text">Сон… (нажмите, чтобы проснуться)</div>
        </div>
      )}

      {/* пауза */}
      {paused && !over && (
        <div className="modal-back">
          <div className="modal">
            <h2>Пауза</h2>
            <div className="modal-btns">
              <button className="btn btn-primary" onClick={() => setPaused(false)}>Продолжить</button>
              <button className="btn" onClick={() => { setPaused(false); setHelpOpen(true); }}>Помощь</button>
              <button className="btn" onClick={newRound}>Новая игра</button>
            </div>
          </div>
        </div>
      )}

      {/* итоги */}
      {over && (
        <div className="modal-back">
          <div className="modal result">
            <div className="result-tag" style={{ color: g.win ? "#81c784" : "#ef5350" }}>
              {g.win ? "ВЫ ВЫЖИЛИ" : "ИГРА ОКОНЧЕНА"}
            </div>
            <h2 className="result-title">{g.win ? "Бастион устоял" : deathTitle(g.cause)}</h2>
            <p className="result-sub">
              {g.win
                ? `${d.name} отступила. Вы пережили все ${d.surviveDays} дней.`
                : `Причина: ${g.cause}. ${d.name} не прощает ошибок.`}
            </p>
            <div className="result-grid">
              <div className="result-cell"><div className="result-num">{fmtMoney(g.money)}</div><div className="result-cap">₽ осталось</div></div>
              <div className="result-cell"><div className="result-num">{fmtMoney(g.stats.spent)}</div><div className="result-cap">₽ потрачено</div></div>
              <div className="result-cell"><div className="result-num">{Math.max(0, Math.round(p.hp))}</div><div className="result-cap">здоровье</div></div>
              <div className="result-cell"><div className="result-num">{g.stats.kills}</div><div className="result-cap">врагов</div></div>
              <div className="result-cell"><div className="result-num">{g.stats.dug}</div><div className="result-cap">м³ выкопано</div></div>
              <div className="result-cell"><div className="result-num">{g.stats.placed}</div><div className="result-cap">блоков поставлено</div></div>
            </div>
            <div className="modal-btns">
              <button className="btn btn-primary" onClick={newRound}>ЕЩЁ РАУНД</button>
              <button className="btn" onClick={() => setScreen("menu")}>В МЕНЮ</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

// ---------- вспомогательные ----------
function hotbarItems(g: Game): string[] {
  const list: string[] = ["hand"];
  for (const id of HOT_ORDER) if ((g.inv[id] ?? 0) > 0) list.push(id);
  return list;
}

const SLOT_LABELS: Record<string, string> = {
  hand: "Рука", pickaxe: "Кирка", axe: "Топор", jackhammer: "Отбойник", shotgun: "Дробовик",
  dirt: "Земля", stone: "Камень", planks: "Доски", brick: "Кирпич", concrete: "Бетон",
  steel: "Сталь", lead: "Свинец", glass: "Стекло", ladder: "Лестница", wire: "Кабель", pipe: "Воздуховод",
  door: "Дверь", steeldoor: "Ст.дверь", hatch: "Люк", lamp: "Лампа", heater: "Обогрев",
  filter: "Фильтр", generator: "Ген-р", solar: "Панель", watertank: "Цистерна",
  foodcrate: "Провизия", bed: "Кровать", radio: "Радио", campfire: "Костёр", stove: "Печь",
};

function slotLabel(id: string): string {
  return SLOT_LABELS[id] ?? ITEMS[id as ItemId]?.name ?? id;
}

function deathTitle(cause: string): string {
  const map: Record<string, string> = { // cause приходит из движка
    "лучевая болезнь": "Доза оказалась смертельной",
    "утонул": "Вода добралась до вас",
    "падение с высоты": "Земля подъехала слишком быстро",
    "отравление газом": "Облако нашло щель",
    "голод": "Запасы кончились",
    "жажда": "Капли воды не осталось",
    "обморожение": "Холод пробрался внутрь",
    "болезнь": "Зараза победила",
    "взрыв метеорита": "Небесный камень нашёл цель",
    "перестрелка": "Пуля не выбирала",
    "мертвец": "Мертвецы прорвались",
    "машина": "Машина выполнила приказ",
    "мародёр": "Мародёры взяли штурмом",
    "обвал конструкции": "Постройка похоронила зодчего",
  };
  for (const k of Object.keys(map)) if (cause.includes(k)) return map[k];
  return "Бастион пал";
}
