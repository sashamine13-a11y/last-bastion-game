"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import type { Game } from "@/lib/game/engine";
import {
  GRID_W,
  GRID_H,
  TILE,
  TICK_MS,
  createGame,
  startSurvival,
  simTick,
  place,
  demolish,
  canPlace,
  defOf,
  powerBalance,
  shelterCap,
  randomBudget,
  randomDisaster,
} from "@/lib/game/engine";
import type { BuildingDef } from "@/lib/game/data";
import { BUILDINGS, DEF_BY_ID, DIFF_LABEL } from "@/lib/game/data";
import { draw } from "@/lib/game/render";

type Screen = "menu" | "brief" | "build" | "sim" | "over";

export default function Game() {
  const [screen, setScreen] = useState<Screen>("menu");
  const [, setBump] = useState(0);
  const [selected, setSelected] = useState<string | null>(null); // id постройки или "demolish"
  const [speed, setSpeed] = useState(1);
  const [paused, setPaused] = useState(false);
  const [briefMoney, setBriefMoney] = useState(0);

  const gameRef = useRef<Game | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoverRef = useRef<{ x: number; y: number } | null>(null);
  const rafRef = useRef<number>(0);
  const accRef = useRef<number>(0);
  const lastRef = useRef<number>(0);
  const pausedRef = useRef(false);
  const speedRef = useRef(1);

  pausedRef.current = paused;
  speedRef.current = speed;

  const bump = useCallback(() => setBump((b) => (b + 1) % 1000000), []);

  // --- новый раунд ---
  const newRound = useCallback(() => {
    const dis = randomDisaster();
    const money = randomBudget();
    gameRef.current = createGame(dis, money);
    setSelected(null);
    setPaused(false);
    setSpeed(1);
    setBriefMoney(0);
    setScreen("brief");
  }, []);

  // анимация бюджета в брифинге
  useEffect(() => {
    if (screen !== "brief" || !gameRef.current) return;
    const target = gameRef.current.money;
    let cur = 0;
    const step = Math.max(10, Math.round(target / 30));
    const t = setInterval(() => {
      cur += step;
      if (cur >= target) {
        cur = target;
        clearInterval(t);
      }
      setBriefMoney(cur);
    }, 35);
    return () => clearInterval(t);
  }, [screen]);

  // --- игровой цикл ---
  useEffect(() => {
    if (screen === "menu") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const loop = (now: number) => {
      const g = gameRef.current;
      if (!g) return;
      const dt = Math.min(100, now - (lastRef.current || now));
      lastRef.current = now;

      if (screen === "sim" && !pausedRef.current) {
        accRef.current += dt * speedRef.current;
        let ticks = 0;
        while (accRef.current >= TICK_MS && ticks < 5) {
          accRef.current -= TICK_MS;
          ticks++;
          simTick(g);
        }
        if (ticks > 0) bump();
        if (g.phase === "over") {
          setScreen("over");
        }
      }
      draw(ctx, g, {
        hover: hoverRef.current,
        ghost:
          screen === "build" && selected && selected !== "demolish"
            ? DEF_BY_ID[selected]
            : null,
        demolishMode: screen === "build" && selected === "demolish",
        time: now,
      });
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [screen, selected, bump]);

  // сброс аккумулятора при паузе/смене экрана
  useEffect(() => {
    accRef.current = 0;
    lastRef.current = 0;
  }, [screen, paused, speed]);

  // Esc — снять выбор
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const cellFromEvent = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const sx = ((e.clientX - rect.left) / rect.width) * GRID_W;
    const sy = ((e.clientY - rect.top) / rect.height) * GRID_H;
    const x = Math.floor(sx);
    const y = Math.floor(sy);
    if (x < 0 || y < 0 || x >= GRID_W || y >= GRID_H) return null;
    return { x, y };
  };

  const onCanvasMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    hoverRef.current = cellFromEvent(e);
  };
  const onCanvasLeave = () => {
    hoverRef.current = null;
  };
  const onCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const g = gameRef.current;
    if (!g || g.phase !== "build") return;
    const cell = cellFromEvent(e);
    if (!cell) return;
    if (selected === "demolish") {
      demolish(g, cell.x, cell.y);
      bump();
      return;
    }
    if (selected) {
      const def = DEF_BY_ID[selected];
      place(g, def, cell.x, cell.y);
      bump();
    }
  };

  // --- рендер экранов ---
  const g = gameRef.current;

  if (screen === "menu") {
    return (
      <main className="main">
        <div className="menu">
          <div className="menu-icons">🏙️ → 💀 → 🏰</div>
          <h1 className="title">ПОСЛЕДНИЙ БАСТИОН</h1>
          <p className="subtitle">
            Случайное бедствие. Случайный бюджет. Одна попытка построить убежище
            и выжить.
          </p>
          <div className="rules">
            <div className="rule">
              <span className="rule-ico">🎲</span>
              <span>
                Каждая игра — новое <b>бедствие</b> из 12 видов: от зомби и
                ядерной войны до саранчи и экономического коллапса.
              </span>
            </div>
            <div className="rule">
              <span className="rule-ico">💰</span>
              <span>
                Вам дают <b>случайный бюджет</b> $500–1500. Хватит ли его на
                еду, воду и оборону?
              </span>
            </div>
            <div className="rule">
              <span className="rule-ico">🏗️</span>
              <span>
                Стройте базу на сетке 18×11: стены, турели, фермы, бункер,
                лаборатория и другие 14 построек.
              </span>
            </div>
            <div className="rule">
              <span className="rule-ico">👥</span>
              <span>
                Спасите как можно больше из <b>24 поселенцев</b>. Ваш итог —
                выжившие, очки и звёзды.
              </span>
            </div>
          </div>
          <button className="btn btn-primary btn-big" onClick={newRound}>
            🎲 НОВАЯ ИГРА
          </button>
        </div>
      </main>
    );
  }

  if (screen === "brief" && g) {
    const d = g.disaster;
    return (
      <main className="main">
        <div className="brief">
          <div className="brief-warning">⚠️ ВНИМАНИЕ ⚠️</div>
          <div className="brief-label">Зафиксировано бедствие:</div>
          <div
            className="disaster-card"
            style={{ borderColor: d.accent, boxShadow: `0 0 30px ${d.accent}33` }}
          >
            <div className="disaster-icon" style={{ color: d.accent }}>
              {d.icon}
            </div>
            <h2 className="disaster-name">{d.name}</h2>
            <p className="disaster-desc">{d.desc}</p>
            <div className="disaster-threat">
              <b>Угроза:</b> {d.threat}
            </div>
            <div className="disaster-meta">
              <span>
                Сложность:{" "}
                <b style={{ color: d.accent }}>
                  {"★".repeat(d.difficulty)} {DIFF_LABEL[d.difficulty]}
                </b>
              </span>
              <span>
                Длительность: <b>~{d.duration} тиков</b>
              </span>
            </div>
            <div className="tips">
              <div className="tips-title">Разведка сообщает:</div>
              {d.tips.map((t, i) => (
                <div key={i} className="tip">
                  • {t}
                </div>
              ))}
            </div>
          </div>
          <div className="brief-budget">
            <span className="brief-budget-label">Ваш бюджет:</span>
            <span className="brief-budget-value">
              💰 ${briefMoney.toLocaleString("ru-RU")}
            </span>
            <span className="brief-budget-sub">
              👥 24 поселенца ждут ваших распоряжений
            </span>
          </div>
          <button
            className="btn btn-primary btn-big"
            onClick={() => setScreen("build")}
          >
            🏗️ К СТРОЙКЕ
          </button>
        </div>
      </main>
    );
  }

  if (!g) return null;

  const pb = powerBalance(g);
  const cap = shelterCap(g);

  const shopCat = (cat: string, label: string) => (
    <>
      <div className="shop-cat">{label}</div>
      <div className="shop-grid">
        {BUILDINGS.filter((b) => b.cat === cat).map((b) => {
          const afford = g.money >= b.cost;
          const isSel = selected === b.id;
          return (
            <button
              key={b.id}
              className={`shop-item ${isSel ? "sel" : ""} ${
                afford ? "" : "poor"
              }`}
              onClick={() => setSelected(isSel ? null : b.id)}
              title={`${b.desc}\n${b.stats.join(" · ")}\nЦена: $${b.cost}`}
            >
              <span className="shop-ico">{b.icon}</span>
              <span className="shop-name">{b.name}</span>
              <span className="shop-cost">${b.cost}</span>
            </button>
          );
        })}
      </div>
    </>
  );

  if (screen === "build") {
    return (
      <main className="main">
        <div className="game-head">
          <div className="chip chip-disaster" style={{ borderColor: g.disaster.accent }}>
            {g.disaster.icon} {g.disaster.name}
          </div>
          <div className="chip">💰 ${g.money}</div>
          <div className="chip">👥 {Math.round(g.pop)}</div>
          <div className="chip">🍞 {Math.floor(g.food)}</div>
          <div className="chip">💧 {Math.floor(g.water)}</div>
          <div className="chip">
            ⚡ {pb.supply}/{pb.demand}
          </div>
          <div className="chip">🛡️ {cap}</div>
        </div>
        <div className="game-area">
          <canvas
            ref={canvasRef}
            width={GRID_W * TILE}
            height={GRID_H * TILE}
            className="board"
            onMouseMove={onCanvasMove}
            onMouseLeave={onCanvasLeave}
            onClick={onCanvasClick}
          />
          <div className="shop">
            <div className="shop-title">СТРОЙКА — выберите объект</div>
            {shopCat("def", "🛡️ Оборона")}
            {shopCat("life", "🍞 Жизнеобеспечение")}
            {shopCat("tech", "⚙️ Технологии")}
            <button
              className={`shop-item demolish ${selected === "demolish" ? "sel" : ""}`}
              onClick={() =>
                setSelected(selected === "demolish" ? null : "demolish")
              }
              title="Снести постройку и вернуть 50% стоимости"
            >
              <span className="shop-ico">🔨</span>
              <span className="shop-name">Снос</span>
              <span className="shop-cost">+50%</span>
            </button>
          </div>
        </div>
        <div className="game-foot">
          <details className="tips-inline">
            <summary>❓ Подсказки разведки</summary>
            <div>{g.disaster.tips.join(" · ")}</div>
          </details>
          <button
            className="btn btn-primary"
            onClick={() => {
              startSurvival(g);
              accRef.current = 0;
              lastRef.current = 0;
              setSelected(null);
              setScreen("sim");
            }}
          >
            ▶ ГОТОВО — НАЧАТЬ ВЫЖИВАНИЕ
          </button>
        </div>
      </main>
    );
  }

  // sim / over
  const progress = Math.min(1, g.tick / g.disaster.duration);

  return (
    <main className="main">
      <div className="game-head">
        <div className="chip chip-disaster" style={{ borderColor: g.disaster.accent }}>
          {g.disaster.icon} {g.disaster.name}
        </div>
        <div className="chip">
          📅 Тик {g.tick}/{g.disaster.duration}
        </div>
        <div className="chip">👥 {Math.round(g.pop)}</div>
        <div className="chip">🍞 {Math.floor(g.food)}</div>
        <div className="chip">💧 {Math.floor(g.water)}</div>
        <div className="chip">
          ⚡ {pb.supply}/{pb.demand}
        </div>
        <div className="chip">🛡️ {cap}</div>
        {g.attackers.length > 0 && (
          <div className="chip chip-danger">🚨 {g.attackers.length}</div>
        )}
        {screen === "sim" && (
          <div className="sim-controls">
            <button className="btn btn-small" onClick={() => setPaused(!paused)}>
              {paused ? "▶" : "⏸"}
            </button>
            <button
              className={`btn btn-small ${speed === 1 ? "sel" : ""}`}
              onClick={() => setSpeed(1)}
            >
              1×
            </button>
            <button
              className={`btn btn-small ${speed === 2 ? "sel" : ""}`}
              onClick={() => setSpeed(2)}
            >
              2×
            </button>
            <button
              className={`btn btn-small ${speed === 4 ? "sel" : ""}`}
              onClick={() => setSpeed(4)}
            >
              4×
            </button>
          </div>
        )}
      </div>
      <div className="progress">
        <div className="progress-fill" style={{ width: `${progress * 100}%` }} />
      </div>
      <div className="game-area">
        <canvas
          ref={canvasRef}
          width={GRID_W * TILE}
          height={GRID_H * TILE}
          className="board"
        />
        <div className="log">
          <div className="log-title">ХРОНИКА</div>
          {g.log
            .slice(-9)
            .reverse()
            .map((m) => (
              <div key={m.id} className="log-line" style={{ color: m.color }}>
                {m.msg}
              </div>
            ))}
        </div>
      </div>

      {screen === "over" && g.results && (
        <div className="modal-back">
          <div className="modal">
            <div className="result-stars">
              {"★".repeat(g.results.stars)}
              {"☆".repeat(3 - g.results.stars)}
            </div>
            <h2
              className="result-title"
              style={{ color: g.results.stars > 0 ? "#9cf5b8" : "#ff8484" }}
            >
              {g.results.title}
            </h2>
            <p className="result-sub">{g.results.subtitle}</p>
            <div className="result-grid">
              <div className="result-cell">
                <div className="result-num">{g.results.survivors}</div>
                <div className="result-cap">выживших из 24</div>
              </div>
              <div className="result-cell">
                <div className="result-num">{g.results.score}</div>
                <div className="result-cap">очков</div>
              </div>
              <div className="result-cell">
                <div className="result-num">{g.results.kills}</div>
                <div className="result-cap">врагов убито</div>
              </div>
              <div className="result-cell">
                <div className="result-num">{g.results.destroyed}</div>
                <div className="result-cap">построек потеряно</div>
              </div>
              <div className="result-cell">
                <div className="result-num">${g.results.moneyLeft}</div>
                <div className="result-cap">не потрачено</div>
              </div>
            </div>
            <div className="breakdown">
              {g.results.breakdown.map((b, i) => (
                <div key={i} className={b.good ? "br-good" : "br-bad"}>
                  {b.good ? "✔" : "✖"} {b.text}
                </div>
              ))}
            </div>
            <div className="modal-btns">
              <button className="btn btn-primary" onClick={newRound}>
                🎲 ЕЩЁ РАУНД
              </button>
              <button className="btn" onClick={() => setScreen("menu")}>
                В МЕНЮ
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
