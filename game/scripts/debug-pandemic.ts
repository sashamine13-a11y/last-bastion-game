// Отладка пандемии
import { createGame, startSurvival, simTick, place } from "../lib/game/engine";
import { DISASTERS, DEF_BY_ID } from "../lib/game/data";

function run(plan: string[], money: number, label: string) {
  const dis = DISASTERS.find((d) => d.id === "pandemic")!;
  const g = createGame(dis, money);
  g.money = money;
  let px = 2;
  let py = 1;
  for (const id of plan) {
    const def = DEF_BY_ID[id];
    let placed = false;
    for (let attempt = 0; attempt < 200 && !placed; attempt++) {
      if (px + def.w > 17) {
        px = 2;
        py++;
      }
      if (py + def.h > 10) {
        py = 1;
        px = 2;
      }
      const ok = !g.buildings.some((b) => {
        const d = DEF_BY_ID[b.id];
        return (
          px < b.x + d.w && px + def.w > b.x && py < b.y + d.h && py + def.h > b.y
        );
      });
      if (ok) {
        place(g, def, px, py);
        placed = true;
        px += def.w + 1;
      } else {
        px++;
      }
    }
  }
  startSurvival(g);
  while (g.phase !== "over") simTick(g);
  console.log(
    `${label}: survivors=${g.results?.survivors} causes=${JSON.stringify(
      Object.fromEntries(Object.entries(g.stats.causeKill).map(([k, v]) => [k, Math.round(v)]))
    )} buildings=${g.buildings.length} destroyed=${g.stats.destroyed} cure=${g.stats.cureDone}`
  );
}

run(["generator", "farm", "tank", "medbay", "storage", "wall"], 1100, "с медпунктом ");
run(["farm", "tank", "storage", "shelter", "wall", "wall"], 700, "дешёвая        ");
run(["generator", "farm", "lab", "tank", "storage"], 1200, "с лабораторией ");
