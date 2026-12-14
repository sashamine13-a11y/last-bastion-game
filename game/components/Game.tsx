"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  buy, canPlaceAt, canSleep, cancelRoute, clamp, confirmRoute, createGame, frameUpdate, interact, itemPer, placeAt, placeDev, placeRect,
  priceOf, rectItemOk, shootOnce, startDig, startRoute, stockTotals,
} from "@/lib/game/engine";
import { T, TILE } from "@/lib/game/data";
import type { BuildMode, Game } from "@/lib/game/engine";
import { CAT_LABEL, DIFF_LABEL, DISASTERS as DISASTERS_ARR, fmtMoney, ITEMS, PREP_DAYS, specLine } from "@/lib/game/data";
import type { ItemId } from "@/lib/game/data";
import { draw } from "@/lib/game/render";
import { playSound, setAmbience, updateAudioLevels } from "@/lib/game/audio";

type Screen = "menu" | "brief" | "game";
type ControlAction = "left" | "right" | "jump" | "down" | "interact" | "shop" | "help" | "build" | "dig";
type GameSettings = {
  master: number;
  music: number;
  effects: number;
  muted: boolean;
  ambience: boolean;
  quality: number;
  screenShake: boolean;
  autoJump: boolean;
  compactHud: boolean;
  bindings: Record<ControlAction, string>;
};

const SETTINGS_KEY = "last-bastion-settings-v1";
const DEFAULT_SETTINGS: GameSettings = {
  master: 0.8, music: 0.3, effects: 0.65, muted: false, ambience: false,
  quality: 1, screenShake: true, autoJump: false, compactHud: false,
  bindings: {
    left: "KeyA", right: "KeyD", jump: "Space", down: "KeyS", interact: "KeyE",
    shop: "KeyB", help: "KeyH", build: "KeyZ", dig: "KeyX",
  },
};

const CONTROL_LABELS: Record<ControlAction, string> = {
  left: "Движение влево", right: "Движение вправо", jump: "Прыжок",
  down: "Спуск / вниз", interact: "Взаимодействие", shop: "Снабжение",
  help: "Инструкция", build: "Строительство", dig: "Копание",
};

function readSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const saved = JSON.parse(raw) as Partial<GameSettings>;
    const savedBindings: Partial<Record<ControlAction, string>> =
      saved.bindings && typeof saved.bindings === "object" ? saved.bindings : {};
    const level = (value: unknown, fallback: number) =>
      typeof value === "number" && Number.isFinite(value) ? clamp(value, 0, 1) : fallback;
    const flag = (value: unknown, fallback: boolean) => typeof value === "boolean" ? value : fallback;
    const binding = (key: ControlAction) =>
      typeof savedBindings[key] === "string" ? savedBindings[key] : DEFAULT_SETTINGS.bindings[key];
    return {
      master: level(saved.master, DEFAULT_SETTINGS.master),
      music: level(saved.music, DEFAULT_SETTINGS.music),
      effects: level(saved.effects, DEFAULT_SETTINGS.effects),
      muted: flag(saved.muted, DEFAULT_SETTINGS.muted),
      ambience: flag(saved.ambience, DEFAULT_SETTINGS.ambience),
      quality: typeof saved.quality === "number" && Number.isFinite(saved.quality)
        ? clamp(saved.quality, 0.75, 1.5) : DEFAULT_SETTINGS.quality,
      screenShake: flag(saved.screenShake, DEFAULT_SETTINGS.screenShake),
      autoJump: flag(saved.autoJump, DEFAULT_SETTINGS.autoJump),
      compactHud: flag(saved.compactHud, DEFAULT_SETTINGS.compactHud),
      bindings: {
        left: binding("left"), right: binding("right"), jump: binding("jump"), down: binding("down"),
        interact: binding("interact"), shop: binding("shop"), help: binding("help"),
        build: binding("build"), dig: binding("dig"),
      },
    };
  } catch (error) {
    console.error("Не удалось загрузить параметры убежища.", error);
    return DEFAULT_SETTINGS;
  }
}

export const MODES: { id: "build" | "dig"; label: string; hint: string }[] = [
  { id: "build", label: "СТРОИТЕЛЬСТВО", hint: "ставить блоки и приборы" },
  { id: "dig", label: "КОПАНИЕ", hint: "копать инструментом" },
];

const isTouchDevice = () =>
  typeof window !== "undefined" &&
  (("ontouchstart" in window) || navigator.maxTouchPoints > 0 ||
    (typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches));

const HOT_ORDER: ItemId[] = [
  "pickaxe", "axe", "drill", "jackhammer", "shotgun", "cabletool", "pipetool",
  "dirt", "stone", "sand", "sandbag", "planks", "brick", "concrete", "steel", "lead", "glass",
  "proflist", "sheet", "insul", "mesh", "barbed",
  "ladder", "laddersteel", "propwood", "propsteel",
  "lamp", "lampem", "floodlight", "camera", "heater", "heater2", "door", "steeldoor", "hatch",
  "filter", "generator", "solar", "solar2", "windgen", "well", "airtank",
  "watertank", "foodcrate", "storefood", "bed", "radio", "campfire", "stove",
  "medkit", "fuel", "gasmask", "helmet", "iodine",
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
  const [settings, setSettings] = useState<GameSettings>(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rebinding, setRebinding] = useState<ControlAction | null>(null);
  const [touchMode] = useState(isTouchDevice);

  const gameRef = useRef<Game | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef(0);
  const lastSoundMsgRef = useRef(-1);
  const lastRef = useRef(0);
  const accRef = useRef(0);
  const pausedRef = useRef(false);
  const speedRef = useRef(1);
  const shopRef = useRef(false);
  const modeRef = useRef<BuildMode>("build");

  pausedRef.current = paused;
  speedRef.current = speed;
  shopRef.current = shopOpen || helpOpen || settingsOpen;
  modeRef.current = mode;

  const setModeSafe = useCallback((m: BuildMode) => {
    const g = gameRef.current;
    if (g) { cancelRoute(g, true); g.rect = null; }
    setMode(m);
  }, []);

  useEffect(() => {
    if (settingsLoaded) setHudMin(settings.compactHud);
  }, [settings.compactHud, settingsLoaded]);

  const bump = useCallback(() => setBump((b) => (b + 1) % 1000000), []);

  useEffect(() => {
    setSettings(readSettings());
    setSettingsLoaded(true);
  }, []);

  useEffect(() => {
    if (!settingsLoaded) return;
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (error) {
      console.error("Не удалось сохранить параметры убежища.", error);
    }
    updateAudioLevels(settings);
    const g = gameRef.current;
    if (g) g.autoJump = settings.autoJump;
  }, [settings, settingsLoaded]);

  const updateSetting = <K extends keyof GameSettings>(key: K, value: GameSettings[K]) =>
    setSettings((current) => ({ ...current, [key]: value }));

  const selectItem = (g: Game, id: string) => {
    g.sel = id;
    g.rect = null;
    if (id === "pipetool" || id === "cabletool") {
      const nextMode = id === "pipetool" ? "pipe" : "wire";
      if (modeRef.current !== nextMode) setModeSafe(nextMode);
      else g.mode = nextMode;
    } else if (modeRef.current === "pipe" || modeRef.current === "wire") {
      setModeSafe("build");
    }
  };

  const resetSettings = () => {
    setSettings(DEFAULT_SETTINGS);
    const g = gameRef.current;
    if (g) g.autoJump = false;
  };

  const newRound = useCallback(() => {
    gameRef.current = createGame();
    gameRef.current.autoJump = settings.autoJump;
    (window as unknown as { __g?: unknown }).__g = gameRef.current; // дев-хук для тестов/отладки
    setShopOpen(false);
    setHelpOpen(false);
    setPaused(false);
    setSpeed(1);
    setBriefMoney(0);
    setScreen("brief");
  }, [settings.autoJump]);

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
      const dpr = Math.min(2, (window.devicePixelRatio || 1) * settings.quality);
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
      const renderScale = Math.min(2, (window.devicePixelRatio || 1) * settings.quality);
      ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
      const shake = g.shake;
      if (!settings.screenShake) g.shake = 0;
      draw(ctx, g, now);
      g.shake = shake;
      const latestMsg = g.msgs[g.msgs.length - 1];
      if (latestMsg && latestMsg.id !== lastSoundMsgRef.current) {
        lastSoundMsgRef.current = latestMsg.id;
        if (latestMsg.kind === "bad" || latestMsg.kind === "warn") playSound("warning");
        else if (latestMsg.kind === "good") playSound("confirm");
      }
      rafRef.current = requestAnimationFrame(loop);
    };
    const wheelH = (e: WheelEvent) => {
      const gg = gameRef.current;
      if (!gg) return;
      e.preventDefault();
      gg.cam.z = clamp(gg.cam.z * (e.deltaY < 0 ? 1.12 : 0.9), 0.16, 2.6);
    };
    canvas.addEventListener("wheel", wheelH, { passive: false });

    // сенсорное управление: жесты.
    // перемещение — кнопками (◀ ▶ ▼ слева, ↑ справа); палец — только прицел;
    // СТРОЙ: короткий тап — поставить блок; КОП: удержание — копать;
    // ЭЛ/ТРУБ: тапы — маршрут; два пальца — щипок-зум
    const touchToWorld = (t: Touch) => {
      const gg = gameRef.current;
      if (!gg) return;
      const r = canvas.getBoundingClientRect();
      gg.input.mx = t.clientX - r.left;
      gg.input.my = t.clientY - r.top;
      gg.input.wx = gg.cam.x + (gg.input.mx - r.width / 2) / (TILE * gg.cam.z);
      gg.input.wy = gg.cam.y + (gg.input.my - r.height / 2) / (TILE * gg.cam.z);
    };
    let pinch: { d0: number; z0: number } | null = null;
    let touchT0 = 0; // время начала касания — для различения тапа и ведения пальца
    const onTouchStart = (e: TouchEvent) => {
      const gg = gameRef.current;
      if (!gg) return;
      e.preventDefault();
      if (e.touches.length >= 2) {
        const a = e.touches[0], b = e.touches[1];
        pinch = { d0: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z0: gg.cam.z };
        gg.input.mouseDown = false;
        gg.rect = null; // щипок отменяет растягивание
        return;
      }
      const t = e.changedTouches[0];
      if (!t) return;
      touchT0 = performance.now();
      touchToWorld(t);
      const m = modeRef.current;
      if (m === "dig") {
        playSound("dig");
        if (gg.sel === "shotgun") shootOnce(gg);
        gg.input.mouseDown = true;
      } else if (m === "wire" || m === "pipe") {
        // прокладка сетей: первый тап — начало, второй — подтверждение с оплатой
        if (gg.route) confirmRoute(gg);
        else startRoute(gg, gg.input.wx ?? 0, gg.input.wy ?? 0);
        gg.input.mouseDown = false;
      } else {
        gg.input.mouseDown = false; // прицел уже обновлён в touchToWorld
        if (rectItemOk(gg.sel) && gg.mode === "build") {
          const x = Math.floor(gg.input.wx ?? 0), y = Math.floor(gg.input.wy ?? 0);
          gg.rect = { x0: x, y0: y, x1: x, y1: y }; // начинаем растягивать прямоугольник
        }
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
        if (pinch.d0 > 4) gg.cam.z = clamp(pinch.z0 * (d / pinch.d0), 0.16, 2.6);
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
      if (m === "build" && gg.rect) {
        touchToWorld(t);
        gg.rect.x1 = Math.floor(gg.input.wx ?? 0);
        gg.rect.y1 = Math.floor(gg.input.wy ?? 0);
        return;
      }
      if (m === "build") touchToWorld(t); // палец ведёт прицел (курсор/предпросмотр блока)
    };
    const onTouchEnd = (e: TouchEvent) => {
      const gg = gameRef.current;
      if (!gg) return;
      if (e.touches.length < 2) pinch = null;
      if (e.touches.length === 0) {
        gg.input.mouseDown = false;
        const rect = gg.rect;
        gg.rect = null;
        const t = e.changedTouches[0];
        if (t) touchToWorld(t);
        if (rect) {
          const w = Math.abs(rect.x1 - rect.x0) + 1, h = Math.abs(rect.y1 - rect.y0) + 1;
          if (w * h > 1 && rectItemOk(gg.sel)) {
            placeRect(gg, gg.sel as ItemId, rect.x0, rect.y0, rect.x1, rect.y1);
            playSound("build");
          } else {
            const m = gg.mode;
            if (gg.sel === "shotgun" && m === "build") shootOnce(gg);
            else if (m === "build" && gg.sel !== "hand" && ITEMS[gg.sel as ItemId]?.place) {
              placeAt(gg, gg.input.wx ?? 0, gg.input.wy ?? 0);
              playSound("build");
            }
          }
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
  }, [screen, bump, settings.quality, settings.screenShake]);

  const startGame = useCallback(() => {
    accRef.current = 0;
    lastRef.current = 0;
    playSound("confirm");
    setAmbience(settings.ambience);
    setScreen("game");
  }, [settings.ambience]);

  // клавиатура
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (rebinding) {
        e.preventDefault();
        if (e.code === "Escape") { setRebinding(null); return; }
        setSettings((current) => ({ ...current, bindings: { ...current.bindings, [rebinding]: e.code } }));
        setRebinding(null);
        playSound("confirm");
        return;
      }
        if (settingsOpen) {
          if (e.code === "Escape") setSettingsOpen(false);
          return;
        }
        const g = gameRef.current;
        if (!g || screen !== "game") return;
      const action = (Object.keys(settings.bindings) as ControlAction[])
        .find((key) => settings.bindings[key] === e.code);
      if (action) {
        switch (action) {
          case "left": g.input.l = true; break;
          case "right": g.input.r = true; break;
          case "jump": g.input.u = true; break;
          case "down": g.input.d = true; break;
          case "interact": interact(g); playSound("click"); bump(); break;
          case "shop": setShopOpen((v) => !v); break;
          case "help": setHelpOpen((v) => !v); break;
          case "build": setModeSafe("build"); break;
          case "dig": setModeSafe("dig"); break;
        }
        if (["left", "right", "jump", "down"].includes(action)) e.preventDefault();
        return;
      }
      if (e.code === "ArrowLeft") { g.input.l = true; e.preventDefault(); return; }
      if (e.code === "ArrowRight") { g.input.r = true; e.preventDefault(); return; }
      if (e.code === "KeyW" || e.code === "ArrowUp") { g.input.u = true; e.preventDefault(); return; }
      if (e.code === "ArrowDown") { g.input.d = true; e.preventDefault(); return; }
      switch (e.code) {
        case "Escape":
          if (settingsOpen) setSettingsOpen(false);
          else if (shopOpen) setShopOpen(false);
          else if (helpOpen) setHelpOpen(false);
          else if (g.route) cancelRoute(g);
          else if (g.rect) g.rect = null;
          else setPaused((v) => !v);
          break;
        default:
          if (e.code.startsWith("Digit")) {
            const n = parseInt(e.code.slice(5), 10);
            const hot = hotbarItems(g);
            if (n >= 1 && n <= hot.length) { selectItem(g, hot[n - 1]); bump(); }
          }
      }
    };
    const onUp = (e: KeyboardEvent) => {
      const g = gameRef.current;
      if (!g) return;
      switch (e.code) {
        default:
          if (e.code === settings.bindings.left || e.code === "ArrowLeft") g.input.l = false;
          if (e.code === settings.bindings.right || e.code === "ArrowRight") g.input.r = false;
          if (e.code === settings.bindings.jump || e.code === "KeyW" || e.code === "ArrowUp") g.input.u = false;
          if (e.code === settings.bindings.down || e.code === "ArrowDown") g.input.d = false;
      }
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
    };
  }, [screen, shopOpen, helpOpen, settingsOpen, settings.bindings, rebinding, bump, setModeSafe]);

  const mousePos = (e: React.MouseEvent) => {
    const g = gameRef.current;
    const canvas = canvasRef.current;
    if (!g || !canvas) return;
    const r = canvas.getBoundingClientRect();
    g.input.mx = e.clientX - r.left;
    g.input.my = e.clientY - r.top;
    // тянем прямоугольник за курсором
    if (g.rect) {
      const wx = g.cam.x + (g.input.mx - r.width / 2) / (TILE * g.cam.z);
      const wy = g.cam.y + (g.input.my - r.height / 2) / (TILE * g.cam.z);
      g.rect.x1 = Math.floor(wx);
      g.rect.y1 = Math.floor(wy);
    }
  };

  const onCanvasDown = (e: React.MouseEvent) => {
    const g = gameRef.current;
    if (!g || screen !== "game") return;
    mousePos(e);
    if (e.button === 2) {
      // в ЭЛ/ТРУБ ПКМ отменяет маршрут, иначе — взаимодействие
      if ((g.mode === "wire" || g.mode === "pipe") && g.route) cancelRoute(g);
      else { interact(g); playSound("click"); }
      bump();
      return;
    }
    g.input.mouseDown = true;
    if (g.mode === "wire" || g.mode === "pipe") {
      playSound("build");
      // прокладка сетей: первый клик — начало трассы, второй — подтверждение с оплатой
      if (g.route) confirmRoute(g);
      else startRoute(g, g.input.wx ?? 0, g.input.wy ?? 0);
    } else if (g.mode === "build") {
      if (g.sel === "shotgun") shootOnce(g);
      else if (rectItemOk(g.sel)) {
        // начинаем растягивать прямоугольник (одиночный клик — клетка)
        const x = Math.floor(g.input.wx ?? 0), y = Math.floor(g.input.wy ?? 0);
        g.rect = { x0: x, y0: y, x1: x, y1: y };
      } else if (g.sel !== "hand" && ITEMS[g.sel as ItemId]?.place) {
        placeAt(g, g.input.wx ?? 0, g.input.wy ?? 0);
        playSound("build");
      }
    } else if (g.mode === "dig") playSound("dig");
    bump();
  };
  const onCanvasUp = () => {
    const g = gameRef.current;
    if (!g) return;
    g.input.mouseDown = false;
    const rect = g.rect;
    g.rect = null;
    if (rect && g.mode === "build") {
      const w = Math.abs(rect.x1 - rect.x0) + 1, h = Math.abs(rect.y1 - rect.y0) + 1;
      if (w * h > 1 && rectItemOk(g.sel)) {
        placeRect(g, g.sel as ItemId, rect.x0, rect.y0, rect.x1, rect.y1);
        playSound("build");
        bump();
      } else if (w * h === 1 && g.sel !== "hand" && ITEMS[g.sel as ItemId]?.place) {
        // одиночный клик — ставим блок с проверкой опоры как раньше
        placeAt(g, g.input.wx ?? 0, g.input.wy ?? 0);
        playSound("build");
        bump();
      }
    }
  };

  const buyItem = (g: Game, id: ItemId, qty: number) => {
    if (!buy(g, id, qty)) return;
    if (id === "pipetool" || id === "cabletool") selectItem(g, id);
    playSound("confirm");
    bump();
  };

  // ---------- экраны ----------
  const g = gameRef.current;

  if (screen === "menu") {
    return (
      <main className="main menu-bg">
        <div className="menu">
          <div className="menu-hero">
            <div className="menu-tag"><span className="status-light" /> ПОЛЕВОЙ ШТАБ · СВЯЗЬ УСТАНОВЛЕНА</div>
            <h1 className="title">ПОСЛЕДНИЙ<br /><span>БАСТИОН</span></h1>
            <p className="subtitle">До бедствия — пять дней. Постройте убежище, подготовьте запасы и переживите то, что придёт следом.</p>
            <button className="btn btn-primary btn-big menu-start" onClick={() => { playSound("confirm"); newRound(); }}>
              <span>▶</span> НОВЫЙ ВЫЕЗД
            </button>
            <button className="btn menu-settings-open" onClick={() => { playSound("click"); setSettingsOpen(true); }}>⚙ ПАРАМЕТРЫ УБЕЖИЩА</button>
            <div className="menu-callout"><span className="menu-callout-mark">!</span><span><b>Сводка ожидает</b><br />Обстановка будет определена перед началом раунда.</span></div>
          </div>
          <aside className="menu-brief">
            <div className="menu-section-title"><span>01</span> ПОЛОЖЕНИЕ</div>
            <div className="menu-feature"><span className="feature-mark">⌖</span><div><b>Подготовка на месте</b><p>Исследуйте участок, копайте и возводите укрытие вручную — блок за блоком.</p></div></div>
            <div className="menu-feature"><span className="feature-mark">◈</span><div><b>Снабжение ограничено</b><p>Капитал и цены меняются. Распределите средства между материалами, инструментами и запасами.</p></div></div>
            <div className="menu-feature"><span className="feature-mark">⛨</span><div><b>Укрытие должно держать</b><p>Учитывайте прочность опор, герметичность и доступ к воде, воздуху и теплу.</p></div></div>
            <div className="menu-section-title menu-controls-title"><span>02</span> ПАМЯТКА ОПЕРАТОРА</div>
            <div className="menu-key-grid">
              <span><kbd>{formatBinding(settings.bindings.left)} / {formatBinding(settings.bindings.right)}</kbd> движение</span>
              <span><kbd>{formatBinding(settings.bindings.jump)}</kbd> прыжок</span>
              <span><kbd>{formatBinding(settings.bindings.build)} / {formatBinding(settings.bindings.dig)}</kbd> стройка / копание</span>
              <span><kbd>{formatBinding(settings.bindings.interact)}</kbd> взаимодействие</span>
              <span><kbd>{formatBinding(settings.bindings.shop)}</kbd> снабжение</span><span><kbd>Esc</kbd> пауза</span>
            </div>
          </aside>
        </div>
        {settingsOpen && <SettingsDialog settings={settings} setSettings={setSettings} rebinding={rebinding} setRebinding={setRebinding} onReset={resetSettings} onClose={() => { setSettingsOpen(false); setRebinding(null); }} />}
      </main>
    );
  }

  if (screen === "brief" && g) {
    const d = g.disaster;
    return (
      <main className="main menu-bg">
        <div className="brief">
          <div className="brief-warning">СИГНАЛ ГРАЖДАНСКОЙ ОБОРОНЫ</div>
          <div className="disaster-card" style={{ borderColor: d.accent, boxShadow: `0 0 40px ${d.accent}22` }}>
            <div className="disaster-icon" style={{ color: d.accent }}>{d.icon}</div>
            <h2 className="disaster-name">{d.name}</h2>
            <p className="disaster-desc">{d.desc}</p>
            <div className="disaster-threat"><b>Оценка угрозы:</b> {d.threat}</div>
            <div className="disaster-meta">
              <span>Уровень риска: <b style={{ color: d.accent }}>{"★".repeat(d.difficulty)} {DIFF_LABEL[d.difficulty]}</b></span>
              <span>Расчётный срок: <b>{d.surviveDays} дней</b></span>
            </div>
            <div className="tips">
              <div className="tips-title">Инструктаж штаба:</div>
              {d.tips.map((t, i) => <div key={i} className="tip">• {t}</div>)}
            </div>
          </div>
          <div className="brief-budget">
            <span className="brief-budget-label">Ресурсный резерв:</span>
            <span className="brief-budget-value">{fmtMoney(briefMoney)} ₽</span>
            <span className="brief-budget-sub">На подготовку — {PREP_DAYS} дней до удара</span>
          </div>
          <button className="btn btn-primary btn-big" onClick={startGame}>ПРИСТУПИТЬ К ОБУСТРОЙСТВУ</button>
        </div>
      </main>
    );
  }

  if (!g) return null;

  // ---------- игровой экран ----------
  const p = g.player;
  const d = g.disaster;
  const stocks = stockTotals(g);
  const depth = Math.round((g.surf[clamp(Math.floor(p.x), 0, g.W - 1)] - (p.y - 9)) / 10);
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
          <button className="chip hud-toggle" onClick={() => { const compact = !hudMin; setHudMin(compact); updateSetting("compactHud", compact); }} title={hudMin ? "Развернуть сводку" : "Свернуть сводку"}>{hudMin ? "▾" : "▴"}</button>
        </div>
        {!hudMin && (
          <div className="hud-row">
                {bar("СОСТ", p.hp, "#ef5350", p.hp < 30)}
                {bar("ПРОВ", p.hunger, "#ffb74d", p.hunger < 25)}
                {bar("ВОДА", p.thirst, "#4fc3f7", p.thirst < 25)}
                {bar("ТЕПЛО", p.warm, "#ff8a65", p.warm < 30)}
                {d.rad ? bar("ДОЗА", p.dose, "#9ccc65", p.dose > 60) : null}
                {p.breath < 1 ? bar("ВОЗД", p.breath * 100, "#80deea") : null}
            <div className="chip">
              На складе: {Math.floor(stocks.food)} сут / {Math.floor(stocks.water)} л · Дрова {g.inv.wood ?? 0}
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
            onClick={() => { selectItem(g, id); playSound("click"); bump(); }}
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
        <button className="btn btn-small" onClick={() => setShopOpen(true)}>{touchMode ? "B" : "B · Снабжение"}</button>
        <button className="btn btn-small" onClick={() => setHelpOpen(true)}>{touchMode ? "H" : "H · Инструкция"}</button>
        <button className="btn btn-small" onClick={() => { setSettingsOpen(true); setPaused(true); playSound("click"); }}>⚙</button>
        <button className="btn btn-small" onClick={() => setPaused((v) => !v)} aria-label={paused ? "Продолжить" : "Пауза"}>{paused ? "▶" : "II"}</button>
        {speed !== 1 && <button className={`btn btn-small ${speed === 1 ? "sel" : ""}`} onClick={() => setSpeed(1)}>1×</button>}
        <button className={`btn btn-small ${speed === 3 ? "sel" : ""}`} onClick={() => setSpeed(3)}>3×</button>
        <button className={`btn btn-small ${speed === 8 ? "sel" : ""}`} onClick={() => setSpeed(8)}>8×</button>
        {canSleep(g) && !g.sleep && <button className="btn btn-small btn-sleep" onClick={() => { interact(g); bump(); }}>Отдых</button>}
      </div>

      {/* режимы стройки */}
      <div className="mode-row">
        {MODES.map((m) => (
          <button
            key={m.id}
            className={`mbtn ${mode === m.id ? "mbtn-on" : ""} mbtn-${m.id}`}
            onClick={() => { setModeSafe(m.id); bump(); }}
            title={`${m.hint} (${formatBinding(settings.bindings[m.id])})`}
          >
            <span className="mbtn-key">{formatBinding(settings.bindings[m.id])}</span>{m.label}
          </button>
        ))}
      </div>

      {/* сенсорное управление */}
      {touchMode && !paused && !over && (
        <>
          {/* перемещение: слева — крестовина, удержание = идти/спускаться */}
          <div className="move-pad">
            <button
              className="tbtn"
              aria-label="влево"
              onPointerDown={(e) => { e.preventDefault(); g.input.l = true; try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* синтетика/отрыв */ } }}
              onPointerUp={() => { g.input.l = false; }}
              onPointerCancel={() => { g.input.l = false; }}
              onLostPointerCapture={() => { g.input.l = false; }}
            >◀</button>
            <button
              className="tbtn"
              aria-label="вниз"
              onPointerDown={(e) => { e.preventDefault(); g.input.d = true; try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* синтетика/отрыв */ } }}
              onPointerUp={() => { g.input.d = false; }}
              onPointerCancel={() => { g.input.d = false; }}
              onLostPointerCapture={() => { g.input.d = false; }}
            >▼</button>
            <button
              className="tbtn"
              aria-label="вправо"
              onPointerDown={(e) => { e.preventDefault(); g.input.r = true; try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* синтетика/отрыв */ } }}
              onPointerUp={() => { g.input.r = false; }}
              onPointerCancel={() => { g.input.r = false; }}
              onLostPointerCapture={() => { g.input.r = false; }}
            >▶</button>
          </div>
          <div className="touch-btns">
            <button className="tbtn" onClick={() => { interact(g); playSound("click"); bump(); }}>E</button>
            <button className="tbtn" onClick={() => setShopOpen((v) => !v)}>B</button>
            <button className="tbtn tbtn-jump" onPointerDown={(e) => { e.preventDefault(); g.input.u = true; try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* синтетика/отрыв */ } }} onPointerUp={() => { g.input.u = false; }} onPointerCancel={() => { g.input.u = false; }} onLostPointerCapture={() => { g.input.u = false; }}>↑</button>
            <div className="mode-grid">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  className={`tbtn tbtn-mode ${mode === m.id ? "tbtn-on" : ""}`}
                  onClick={() => { setModeSafe(m.id); bump(); }}
                  title={m.hint}
                >{m.id === "build" ? "СТРОЙКА" : m.label}</button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* магазин */}
      {shopOpen && (
        <div className="shop">
          <div className="shop-head">
            <div className="shop-title">ПОЛЕВОЕ СНАБЖЕНИЕ {g.priceMul > 1 ? `· цены ${Math.round(g.priceMul * 100)}%` : ""}</div>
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
                      <div className="shop-item-price">{fmtMoney(price)} ₽{itemPer(id) > 1 ? <span className="shop-unit"> / {itemPer(id) === 1000 ? "м³" : itemPer(id) >= 10 ? "1 м" : "шт"}</span> : ""}</div>
                      <div className="shop-item-btns">
                        {(() => {
                          const per = itemPer(id);
                          // материалы «за метр» — покупка целыми метрами; сыпучие — как раньше
                          const opts = per === 1000 ? [100, 1000] : per >= 10 ? [per, per * 10] : [1, 10];
                          const lbl = (n: number) => per >= 10 && per !== 1000 ? (n === per ? "1 м" : "10 м") : `×${n}`;
                          return opts.map((n) => {
                            const can = g.money >= Math.ceil(priceOf(g, id) * n / per);
                            return (
                              <button key={n} className="btn btn-tiny" disabled={!can} onClick={() => buyItem(g, id, n)}>{lbl(n)}</button>
                            );
                          });
                        })()}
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
            <h2>Инструкция выжившего</h2>
            <div className="help-grid">
              <div><b>Управление оператором</b><br />A/D — движение, W/пробел — прыжок, S — вниз или спуск по лестнице.<br />
                ЛКМ — действие курсором: копать / ставить блок / стрелять<br />
                ПКМ или E — двери и устройства под курсором<br />
                Z/X — строительство / копание. Выберите кабелеукладчик или трубоукладчик в хотбаре, чтобы начать прокладку.<br />
                B — снабжение, 1–9 — быстрый слот, колесо — масштаб, Esc — пауза<br />
                На сенсорном экране: кнопки ◀ ▶ ▼ слева и ↑ справа — движение и прыжок,<br />
                тап по полю — прицел/поставить блок, удержание в режиме КОП — работать инструментом,<br />
                щипок двумя пальцами — зум</div>
              <div><b>Обустройство убежища</b><br />
                Копайте котлован (лопата — земля, кирка — камень). Стены, крыша и вход ставятся вручную.<br />
                Дверь ставится на 2 м высоты, открывается на E. Люк — полная герметичность.<br />
                Камень из выработанной породы — бесплатный стройматериал.<br />
                Внутри сплошной породы вы не задохнётесь, но и живёте в выкопанном воздухе.</div>
              <div><b>Прочность и размеры</b><br />
                У материалов реальный вес: бетон — 2,4 т/блок, сталь — 7,85 т, свинец — 11,3 т.<br />
                Дерево и стекло несут мало; насыпная земля — всего 3,5 т: серьёзную кладку на неё не ставят.<br />
                Перекрытие держит пролёт: доски — до 3 м, кирпич — 2 м, бетон — 4 м, сталь — 5 м.<br />
                Подвес к потолку проверяет прочность потолка: бетон на дощатом навесе его продавит.<br />
                Перегруженный блок (свыше 55% предела) покрывается рыжими трещинами — усильте опору.<br />
                Сломайте опору — всё, что висело в воздухе, рухнет (материалы теряются).<br />
                Кабель, воздуховод, лампа, аптечка и радио — тонкий крепёж, кубометр не занимают.</div>
              <div><b>Энергия и вентиляция</b><br />
                Выберите кабелеукладчик или трубоукладчик, укажите две точки и подтвердите маршрут. Кабель укладывается по стенам и потолку, воздуховод проходит сквозь стены (сверление дороже).<br />
                Оплата — за каждый метр после подтверждения. Воздуховод должен выйти на открытое небо.<br />
                Если денег не хватает, линия обрывается на том месте, где они закончились — там загорится отметка. Достроите позже.
                Демонтаж киркой/лопатой возвращает деньги за метры.<br />
                Фильтр без воздуховода не очистит воздух; без питания фильтр и обогреватель — ящики.<br />
                Панель днём и на открытом небе; генератору нужно топливо (заправка — E).</div>
              <div><b>Жизнеобеспечение</b><br />
                Еда и вода тратятся автоматически, если рядом (7 м) ящик/цистерна.<br />
                Под водой запас воздуха ~9 секунд — следите за шкалой «Воздух».<br />
                Падение с высоты травмирует: ставьте лестницы у котлованов.<br />
                Враги реалистичны: теряют цель из виду и бродят, раненые мародёры отступают, бьют по слабым местам стен.<br />
                Герметичная комната + фильтр с трубой = чистый воздух при радиации, газе и заразе.<br />
                Кровать позволяет спать до утра (E рядом с ней).</div>
            </div>
            <button className="btn btn-primary" onClick={() => setHelpOpen(false)}>ПРИНЯТО</button>
          </div>
        </div>
      )}

      {/* сон */}
      {g.sleep && (
        <div className="sleep-overlay" onClick={() => { g.sleep = false; }}>
          <div className="sleep-text">ОТДЫХ… (НАЖМИТЕ, ЧТОБЫ ПРОСНУТЬСЯ)</div>
        </div>
      )}

      {/* пауза */}
      {paused && !over && (
        <div className="modal-back">
          <div className="modal">
            <h2>Штабная пауза</h2>
            <div className="modal-btns">
              <button className="btn btn-primary" onClick={() => setPaused(false)}>ВЕРНУТЬСЯ К РАБОТЕ</button>
              <button className="btn" onClick={() => { setPaused(false); setHelpOpen(true); }}>ИНСТРУКЦИЯ</button>
              <button className="btn" onClick={() => { setPaused(false); setSettingsOpen(true); }}>ПАРАМЕТРЫ ШТАБА</button>
              <button className="btn" onClick={newRound}>НОВЫЙ ВЫЕЗД</button>
            </div>
          </div>
        </div>
      )}

      {settingsOpen && <SettingsDialog settings={settings} setSettings={setSettings} rebinding={rebinding} setRebinding={setRebinding} onReset={resetSettings} onClose={() => { setSettingsOpen(false); setRebinding(null); }} />}

      {/* итоги */}
      {over && (
        <div className="modal-back">
          <div className="modal result">
            <div className="result-tag" style={{ color: g.win ? "#81c784" : "#ef5350" }}>
              {g.win ? "УБЕЖИЩЕ УСТОЯЛО" : "СВЯЗЬ ПРЕРВАНА"}
            </div>
            <h2 className="result-title">{g.win ? "Бастион устоял" : deathTitle(g.cause)}</h2>
            <p className="result-sub">
              {g.win
                ? `${d.name} отступила. Вы пережили все ${d.surviveDays} дней.`
                : `Причина: ${g.cause}. ${d.name} не прощает ошибок.`}
            </p>
            <div className="result-grid">
              <div className="result-cell"><div className="result-num">{fmtMoney(g.money)}</div><div className="result-cap">остаток ₽</div></div>
              <div className="result-cell"><div className="result-num">{fmtMoney(g.stats.spent)}</div><div className="result-cap">расход ₽</div></div>
              <div className="result-cell"><div className="result-num">{Math.max(0, Math.round(p.hp))}</div><div className="result-cap">состояние</div></div>
              <div className="result-cell"><div className="result-num">{g.stats.kills}</div><div className="result-cap">угроз устранено</div></div>
              <div className="result-cell"><div className="result-num">{g.stats.dug}</div><div className="result-cap">м³ выработано</div></div>
              <div className="result-cell"><div className="result-num">{g.stats.placed}</div><div className="result-cap">блоков установлено</div></div>
            </div>
            <div className="modal-btns">
              <button className="btn btn-primary" onClick={newRound}>НОВЫЙ ВЫЕЗД</button>
              <button className="btn" onClick={() => setScreen("menu")}>В ПОЛЕВОЙ ШТАБ</button>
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
  hand: "Рука", pickaxe: "Кирка", axe: "Топор", jackhammer: "Отбойник", drill: "Дрель", shotgun: "Дробовик",
  dirt: "Земля", stone: "Камень", sand: "Песок", sandbag: "Мешки", planks: "Доски", brick: "Кирпич", concrete: "Бетон",
  steel: "Сталь", lead: "Свинец", glass: "Стекло", proflist: "Профлист", sheet: "Гидроизол", insul: "Минвата",
  mesh: "Рабица", barbed: "Колючка",
  ladder: "Лестница", laddersteel: "Ст.лестница", propwood: "Подпорка", propsteel: "Стойка", wire: "Кабель", pipe: "Воздуховод",
  door: "Дверь", steeldoor: "Ст.дверь", hatch: "Люк", lamp: "Лампа", lampem: "Авр.свет", floodlight: "Прожектор",
  camera: "Камера", heater: "Обогрев", heater2: "Теплопушка",
  filter: "Фильтр", generator: "Ген-р", solar: "Панель", solar2: "Панель×4", windgen: "Ветряк", well: "Скважина",
  airtank: "Баллон", watertank: "Цистерна",
  foodcrate: "Провизия", storefood: "Стеллаж", bed: "Кровать", radio: "Радио", campfire: "Костёр", stove: "Печь",
  medkit: "Аптечка", fuel: "Топливо", gasmask: "Противогаз", helmet: "Каска", iodine: "Йод",
};

function slotLabel(id: string): string {
  return SLOT_LABELS[id] ?? ITEMS[id as ItemId]?.name ?? id;
}

function formatBinding(code: string): string {
  return code.replace(/^Key/, "").replace(/^Digit/, "").replace("Space", "ПРОБЕЛ").replace("Arrow", "").toUpperCase();
}

function SettingsDialog({
  settings, setSettings, rebinding, setRebinding, onReset, onClose,
}: {
  settings: GameSettings;
  setSettings: React.Dispatch<React.SetStateAction<GameSettings>>;
  rebinding: ControlAction | null;
  setRebinding: (action: ControlAction | null) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const update = <K extends keyof GameSettings>(key: K, value: GameSettings[K]) =>
    setSettings((current) => ({ ...current, [key]: value }));
  return (
    <div className="modal-back" onClick={onClose}>
      <section className="modal settings-modal" onClick={(e) => e.stopPropagation()}>
        <button className="settings-close btn btn-small" onClick={onClose} aria-label="Закрыть параметры">✕</button>
        <div className="settings-kicker">ПОЛЕВОЙ ШТАБ · КОНФИГУРАЦИЯ</div>
        <h2>Параметры убежища</h2>
        <div className="settings-columns">
          <section className="settings-section">
            <h3>Акустика убежища</h3>
            {([
              ["master", "Общая громкость"],
              ["music", "Фоновый гул"],
              ["effects", "Сигналы и действия"],
            ] as const).map(([key, label]) => (
              <label className="setting-range" key={key}>
                <span>{label}<b>{Math.round(settings[key] * 100)}%</b></span>
                <input type="range" min="0" max="1" step="0.05" value={settings[key]} onChange={(e) => update(key, Number(e.target.value))} />
              </label>
            ))}
            <label className="setting-toggle"><span>Полная тишина</span><input type="checkbox" checked={settings.muted} onChange={(e) => update("muted", e.target.checked)} /></label>
            <label className="setting-toggle"><span>Фоновая атмосфера</span><input type="checkbox" checked={settings.ambience} onChange={(e) => { update("ambience", e.target.checked); setAmbience(e.target.checked); playSound("click"); }} /></label>
          </section>
          <section className="settings-section">
            <h3>Система наблюдения</h3>
            <label className="setting-range">
              <span>Чёткость изображения<b>{settings.quality < 0.9 ? "ЭКОНОМ" : settings.quality > 1 ? "УЛУЧШЕННАЯ" : "СТАНДАРТ"}</b></span>
              <input type="range" min="0.75" max="1.5" step="0.25" value={settings.quality} onChange={(e) => update("quality", Number(e.target.value))} />
            </label>
            <label className="setting-toggle"><span>Тряска камеры</span><input type="checkbox" checked={settings.screenShake} onChange={(e) => update("screenShake", e.target.checked)} /></label>
            <label className="setting-toggle"><span>Компактный HUD</span><input type="checkbox" checked={settings.compactHud} onChange={(e) => update("compactHud", e.target.checked)} /></label>
            <label className="setting-toggle"><span>Автопрыжок у препятствий</span><input type="checkbox" checked={settings.autoJump} onChange={(e) => update("autoJump", e.target.checked)} /></label>
          </section>
        </div>
        <section className="settings-section settings-controls">
          <h3>Управление оператора</h3>
          <div className="binding-list">
            {(Object.keys(CONTROL_LABELS) as ControlAction[]).map((action) => (
              <div className="binding-row" key={action}>
                <span>{CONTROL_LABELS[action]}</span>
                <button className={`btn btn-small ${rebinding === action ? "sel" : ""}`} onClick={() => setRebinding(action)}>
                  {rebinding === action ? "НАЖМИТЕ КЛАВИШУ" : formatBinding(settings.bindings[action])}
                </button>
              </div>
            ))}
          </div>
          <p className="settings-hint">На сенсорном экране движение задаётся касанием, прыжок — отдельной кнопкой.</p>
        </section>
        <div className="modal-btns settings-actions">
          <button className="btn" onClick={onReset}>СТАНДАРТНЫЕ ПАРАМЕТРЫ</button>
          <button className="btn btn-primary" onClick={() => { onClose(); playSound("confirm"); }}>ЗАКРЫТЬ ШТАБ</button>
        </div>
      </section>
    </div>
  );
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
