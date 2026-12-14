// ============================================================
// ПОСЛЕДНИЙ БАСТИОН — side view. Данные: тайлы, предметы, цены.
// 1 клетка = 10 см (M2T = 10 клеток в метре). Цены — в рублях:
// для сыпучих/листовых материалов цена указана за м³ (per = 1000 клеток),
// для штучных — за штуку.
// ============================================================

export const TILE = 14; // базовый размер клетки, px (мельче сетка — точнее стройка)
export const M2T = 10; // клеток в 1 метре (клетка = 10 см)
export const WORLD_W = 2000; // = 200 м
export const WORLD_H = 1000; // = 100 м глубины

export const PREP_DAYS = 5;

// ---------- тайлы (числовые id) ----------
export const T = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  BEDROCK: 4,
  WATER: 5,
  TREE: 6, // ствол
  LEAF: 7, // листва
  PLANKS: 8,
  BRICK: 9,
  CONCRETE: 10,
  STEEL: 11,
  LEAD: 12,
  GLASS: 13,
  STONEBLOCK: 14, // каменная кладка (из выкопанного камня)
  LADDER: 15,
  WIRE: 16,
  DOOR: 17, // деревянная дверь (2 клетки)
  STEELDOOR: 18, // стальная дверь (2 клетки)
  HATCH: 19, // герметичный люк
  LAMP: 20,
  HEATER: 21,
  FILTER: 22,
  GENERATOR: 23,
  SOLAR: 24,
  WATERTANK: 25,
  FOODCRATE: 26,
  BED: 27,
  MEDBOX: 28,
  RADIO: 29,
  CAMPFIRE: 30,
  STOVE: 31,
  PIPE: 32, // воздуховод (монтажный слой, клетки не занимает)
  PROP_WOOD: 33, // подпорка деревянная — несущая, но проходимая
  PROP_STEEL: 34, // телескопическая стойка — несущая, но проходимая
  SANDBAG: 35, // мешки с песком
  SAND: 36, // песок (засыпка)
  PROFLIST: 37, // профлист (лёгкая кровля/обшивка)
  INSUL: 38, // минеральная вата
  MESH: 39, // сетка-рабица
  BARBED: 40, // колючая проволока
  LADDER_STEEL: 41, // стальная лестница
  SHEET: 42, // гидроизоляция (рулон)
  CAMERA: 43, // камера наблюдения (крепёж)
  LAMP_EM: 44, // аварийный светильник (крепёж, без питания)
  FLOODLIGHT: 45, // прожектор (крепёж, мощный свет)
  AIRTANK: 46, // баллон воздуха
  WELL: 47, // скважина
  STOREFOOD: 48, // продуктовый стеллаж
  SOLAR2: 49, // солнечная батарея ×4
  WINDGEN: 50, // ветрогенератор
  HEATER2: 51, // тепловая пушка
} as const;

export interface TileDef {
  name: string;
  solid: boolean;
  transparent: boolean; // пропускает свет
  airtight: boolean; // блокирует воздух (участие в герметизации)
  shield: number; // ед. радиационной защиты
  hp: number;
  dig: number; // сек копания силой 1.0 (лопатой)
  climb?: boolean;
  device?: string;
  item?: string; // что падает в инвентарь при разрушении
  desc?: string;
  mass?: number; // кг: для обычных блоков — на блок 1 м³ (в клетке 10 см — делим на 1000), для unit:"cell" — на клетку
  cap?: number; // несущая способность блока 1 м³ (unit:"cell" — клетки), кг (Infinity — грунт/порода)
  span?: number; // макс. вылет без опоры снизу, м (unit:"cell" — клеток); 0 — только под опорой
  unit?: "cell"; // значения mass/cap/span/hp/shield заданы сразу на клетку 10 см
  foot?: [number, number]; // габарит устройства в клетках [ширина, высота] (якорь — левый нижний угол)
  hurt?: number; // урон в секунду телам внутри клетки (колючка)
}

const t = (
  name: string,
  o: Partial<TileDef> & { hp: number; dig: number },
): TileDef => ({
  name,
  solid: true,
  transparent: false,
  airtight: true,
  shield: 0,
  mass: 0,
  cap: 0,
  span: 0,
  ...o,
});

export const DEFS: Record<number, TileDef> = {};
DEFS[T.AIR] = t("Воздух", { hp: 0, dig: 0, solid: false, transparent: true, airtight: false });
DEFS[T.GRASS] = t("Дёрн", { hp: 18, dig: 0.9, shield: 0.8, transparent: false, item: "dirt", mass: 1500, cap: Infinity, span: 0 });
DEFS[T.DIRT] = t("Земля", { hp: 20, dig: 1.0, shield: 0.8, item: "dirt", mass: 1650, cap: Infinity, span: 0 });
DEFS[T.STONE] = t("Камень", { hp: 60, dig: 3.0, shield: 1.2, item: "stone", mass: 2600, cap: Infinity, span: 0 });
DEFS[T.BEDROCK] = t("Скальное основание", { hp: 9e9, dig: 9e9, mass: 1e9, cap: Infinity, span: 0 });
DEFS[T.WATER] = t("Вода", { hp: 0, dig: 0, solid: false, transparent: true, airtight: false });
DEFS[T.TREE] = t("Ствол дерева", { hp: 26, dig: 1.4, airtight: false, shield: 0.3, item: "wood", transparent: false, mass: 650, cap: 900, span: 0 });
DEFS[T.LEAF] = t("Листва", { hp: 6, dig: 0.3, solid: false, transparent: true, airtight: false, item: "wood", mass: 40, cap: 0, span: 0 });
DEFS[T.PLANKS] = t("Дощатая стена", { hp: 34, dig: 1.0, shield: 0.3, item: "planks", mass: 520, cap: 3200, span: 3 });
DEFS[T.BRICK] = t("Кирпичная кладка", { hp: 70, dig: 1.9, shield: 1.0, item: "brick", mass: 1800, cap: 60000, span: 2 });
DEFS[T.CONCRETE] = t("Бетон", { hp: 120, dig: 3.4, shield: 1.7, item: "concrete", mass: 2400, cap: 120000, span: 4 });
DEFS[T.STEEL] = t("Стальной лист", { hp: 240, dig: 4.6, shield: 2.2, item: "steel", mass: 7850, cap: 200000, span: 5 });
DEFS[T.LEAD] = t("Свинцовая защита", { hp: 160, dig: 4.2, shield: 4.0, item: "lead", mass: 11340, cap: 100000, span: 1 });
DEFS[T.GLASS] = t("Бронестекло", { hp: 40, dig: 1.2, transparent: true, shield: 0.1, item: "glass", mass: 2500, cap: 800, span: 1 });
DEFS[T.STONEBLOCK] = t("Каменная кладка", { hp: 80, dig: 2.6, shield: 1.2, item: "stoneblock", mass: 2300, cap: 70000, span: 3 });
// лестницы — реальный пролет 40 см шириной, 1 м высотой; ставятся свободно,
// растягиваются по вертикали и сливаются в один элемент
DEFS[T.LADDER] = t("Лестница", { hp: 12, dig: 0.5, solid: false, transparent: true, airtight: false, climb: true, item: "ladder", mass: 15, cap: 0, span: 0, foot: [4, 10] });
DEFS[T.WIRE] = t("Электрокабель", { hp: 8, dig: 0.3, solid: false, transparent: true, airtight: false, item: "wire", mass: 4, cap: 0, span: 0 });
// двери/люк — НЕ несущие элементы (рама воспринимает нагрузку сама); габарит — реальный размер
DEFS[T.DOOR] = t("Дверь деревянная", { hp: 55, dig: 1.2, shield: 0.3, item: "door", device: "door", mass: 45, cap: 0, span: 0, foot: [9, 20] });
DEFS[T.STEELDOOR] = t("Дверь стальная", { hp: 200, dig: 2.8, shield: 1.6, item: "steeldoor", device: "door", mass: 120, cap: 0, span: 0, foot: [9, 20] });
DEFS[T.HATCH] = t("Герметичный люк", { hp: 380, dig: 3.2, shield: 2.5, item: "hatch", device: "hatch", mass: 300, cap: 0, span: 0, foot: [9, 9] });
DEFS[T.LAMP] = t("Лампа", { hp: 14, dig: 0.4, solid: false, transparent: true, airtight: false, item: "lamp", device: "lamp", mass: 2, cap: 0, span: 0 });
DEFS[T.HEATER] = t("Обогреватель", { hp: 40, dig: 0.9, solid: false, transparent: true, airtight: false, item: "heater", device: "heater", mass: 25, cap: 0, span: 0, foot: [4, 6] });
DEFS[T.FILTER] = t("Вентиляционный фильтр", { hp: 70, dig: 1.6, solid: false, transparent: true, airtight: false, item: "filter", device: "filter", mass: 120, cap: 0, span: 0, foot: [5, 5] });
DEFS[T.GENERATOR] = t("Дизель-генератор", { hp: 120, dig: 2.0, solid: false, transparent: true, airtight: false, item: "generator", device: "generator", mass: 320, cap: 0, span: 0, foot: [6, 5] });
DEFS[T.SOLAR] = t("Солнечная панель", { hp: 60, dig: 1.4, solid: false, transparent: true, airtight: false, item: "solar", device: "solar", mass: 22, cap: 0, span: 0, foot: [10, 6] });
DEFS[T.WATERTANK] = t("Цистерна воды", { hp: 80, dig: 1.5, solid: false, transparent: true, airtight: false, item: "watertank", device: "watertank", mass: 340, cap: 0, span: 0, foot: [4, 7] });
DEFS[T.FOODCRATE] = t("Ящик с провизией", { hp: 50, dig: 1.1, solid: false, transparent: true, airtight: false, item: "foodcrate", device: "foodcrate", mass: 60, cap: 0, span: 0, foot: [5, 4] });
DEFS[T.BED] = t("Кровать", { hp: 30, dig: 0.8, solid: false, transparent: true, airtight: false, item: "bed", device: "bed", mass: 45, cap: 0, span: 0, foot: [5, 15] });
DEFS[T.MEDBOX] = t("Аптечка", { hp: 20, dig: 0.5, solid: false, transparent: true, airtight: false, item: "medkit", device: "medbox", mass: 8, cap: 0, span: 0 });
DEFS[T.RADIO] = t("Радиостанция", { hp: 25, dig: 0.6, solid: false, transparent: true, airtight: false, item: "radio", device: "radio", mass: 7, cap: 0, span: 0 });
DEFS[T.CAMPFIRE] = t("Костёр", { hp: 10, dig: 0.4, solid: false, transparent: true, airtight: false, item: "campfire", device: "campfire", mass: 15, cap: 0, span: 0, foot: [6, 3] });
DEFS[T.STOVE] = t("Дровяная печь", { hp: 90, dig: 1.8, solid: false, transparent: true, airtight: false, item: "stove", device: "stove", mass: 250, cap: 0, span: 0, foot: [5, 7] });
DEFS[T.PIPE] = t("Воздуховод", { hp: 10, dig: 0.25, solid: false, transparent: true, airtight: false, item: "pipe", mass: 6, cap: 0, span: 0 });
// ---------- новые материалы и устройства (значения mass/cap/span/hp/shield — сразу на клетку 10 см) ----------
// подпорки — реальные сечения: дерево 20×100 см, стальная стойка 10×100 см;
// проходимые, работают на сжатие, при наращивании длины сливаются в один элемент
DEFS[T.PROP_WOOD] = t("Подпорка деревянная", { hp: 40, dig: 0.6, solid: false, transparent: true, airtight: false, item: "propwood", mass: 6, cap: 2600, span: 0, unit: "cell", foot: [2, 10], desc: "Стояк 20×100 см: несёт перекрытие (~2,6 т), а пройти сквозь неё можно свободно. Растягивается по длине — подпорки сливаются в одну стойку." });
DEFS[T.PROP_STEEL] = t("Телескопическая стойка", { hp: 90, dig: 1.6, solid: false, transparent: true, airtight: false, item: "propsteel", mass: 14, cap: 9000, span: 0, unit: "cell", foot: [1, 10], desc: "Раздвижная домкратная стойка 10×100 см под потолок. Проходимая, держит до 9 т; растягивается, сливаются в одну." });
DEFS[T.SANDBAG] = t("Мешки с песком", { hp: 22, dig: 0.5, item: "sandbag", mass: 15, cap: 35, span: 0, unit: "cell", shield: 0.12, desc: "Насыпная защита: против пуль и осколков, но несущая способность низкая." });
DEFS[T.SAND] = t("Песок (засыпка)", { hp: 16, dig: 0.7, item: "sand", mass: 1600, cap: 3500, span: 0, desc: "Свободная засыпка, копается лопатой. Слабая, но дешёвая." });
DEFS[T.PROFLIST] = t("Профлист", { hp: 30, dig: 0.9, item: "proflist", mass: 3, cap: 500, span: 80, unit: "cell", shield: 0.2, desc: "Стальной гофролист: лёгкая кровля и обшивка с большим пролётом." });
DEFS[T.INSUL] = t("Минеральная вата", { hp: 6, dig: 0.3, item: "insul", mass: 1, cap: 40, span: 30, unit: "cell", desc: "Утеплитель: держит тепло внутри убежища, не герметичен." });
DEFS[T.MESH] = t("Сетка-рабица", { hp: 18, dig: 0.4, item: "mesh", mass: 4, cap: 300, span: 40, unit: "cell", transparent: true, airtight: false, desc: "Ограждение: не пропускает никого, но свет и вид проходят." });
DEFS[T.BARBED] = t("Колючая проволока", { hp: 14, dig: 0.25, solid: false, transparent: true, airtight: false, item: "barbed", mass: 2, cap: 0, span: 0, unit: "cell", hurt: 3, desc: "Ранит всех, кто лезет сквозь. Ставьте на пути врагов." });
DEFS[T.LADDER_STEEL] = t("Стальная лестница", { hp: 50, dig: 1.5, solid: false, transparent: true, airtight: false, climb: true, item: "laddersteel", mass: 3, cap: 0, span: 0, unit: "cell", foot: [4, 10] });
DEFS[T.SHEET] = t("Гидроизоляция", { hp: 10, dig: 0.3, item: "sheet", mass: 1, cap: 80, span: 20, unit: "cell", shield: 0.01, desc: "Рулонная мембрана: тонкий герметичный слой от воды и сырости." });
DEFS[T.CAMERA] = t("Камера наблюдения", { hp: 10, dig: 0.3, solid: false, transparent: true, airtight: false, item: "camera", device: "camera", mass: 2, cap: 0, span: 0, unit: "cell" });
DEFS[T.LAMP_EM] = t("Аварийный светильник", { hp: 12, dig: 0.3, solid: false, transparent: true, airtight: false, item: "lampem", device: "lampem", mass: 3, cap: 0, span: 0, unit: "cell" });
DEFS[T.FLOODLIGHT] = t("Прожектор", { hp: 20, dig: 0.4, solid: false, transparent: true, airtight: false, item: "floodlight", device: "floodlight", mass: 5, cap: 0, span: 0, unit: "cell" });
DEFS[T.AIRTANK] = t("Баллон воздуха", { hp: 60, dig: 1.2, solid: false, transparent: true, airtight: false, item: "airtank", device: "airtank", mass: 40, cap: 0, span: 0, unit: "cell", foot: [4, 8] });
DEFS[T.WELL] = t("Скважина", { hp: 200, dig: 4.0, solid: false, transparent: true, airtight: false, item: "well", device: "well", mass: 120, cap: 0, span: 0, unit: "cell", foot: [5, 6] });
DEFS[T.STOREFOOD] = t("Продуктовый стеллаж", { hp: 55, dig: 1.0, solid: false, transparent: true, airtight: false, item: "storefood", device: "storefood", mass: 90, cap: 0, span: 0, unit: "cell", foot: [7, 6] });
DEFS[T.SOLAR2] = t("Солнечная батарея ×4", { hp: 100, dig: 2.2, solid: false, transparent: true, airtight: false, item: "solar2", device: "solar2", mass: 80, cap: 0, span: 0, unit: "cell", foot: [10, 6] });
DEFS[T.WINDGEN] = t("Ветрогенератор", { hp: 130, dig: 2.4, solid: false, transparent: true, airtight: false, item: "windgen", device: "windgen", mass: 90, cap: 0, span: 0, unit: "cell", foot: [3, 16] });
DEFS[T.HEATER2] = t("Тепловая пушка", { hp: 60, dig: 1.1, solid: false, transparent: true, airtight: false, item: "heater2", device: "heater2", mass: 30, cap: 0, span: 0, unit: "cell", foot: [5, 7] });

export const tileName = (id: number): string => DEFS[id]?.name ?? "?";

// ---------- предметы и магазин ----------
export type ItemId =
  | "pickaxe" | "axe" | "jackhammer" | "drill" | "shotgun" | "ammo"
  | "dirt" | "stone" | "sand" | "sandbag" | "planks" | "brick" | "concrete" | "steel" | "lead" | "glass"
  | "proflist" | "insul" | "sheet" | "mesh" | "barbed"
  | "ladder" | "laddersteel" | "propwood" | "propsteel" | "wire" | "pipe"
  | "cabletool" | "pipetool"
  | "door" | "steeldoor" | "hatch"
  | "lamp" | "lampem" | "floodlight" | "camera" | "heater" | "heater2" | "filter" | "generator" | "solar" | "solar2" | "windgen" | "fuel"
  | "watertank" | "airtank" | "well" | "foodcrate" | "storefood" | "bed" | "medkit" | "radio"
  | "campfire" | "stove" | "wood"
  | "gasmask" | "dosimeter" | "helmet" | "iodine" | "bottle" | "ration";

export interface ItemDef {
  id: ItemId;
  name: string;
  price: number; // 0 — не продаётся; для материалов — за м³ (per=1000), для штучных — за штуку
  place?: number; // тайл, который ставит
  cat: "tool" | "mat" | "door" | "power" | "life" | "weapon" | "misc";
  desc: string;
  unit?: string;
  vol?: number; // реальный объём единицы, м³
  mount?: boolean; // крепится к стене/потолку, не занимает клетку
  per?: number; // сколько клеток приходит за 1 единицу цены (по умолчанию 1)
}

export const ITEMS: Record<ItemId, ItemDef> = {
  // инструменты
  pickaxe: { id: "pickaxe", name: "Кирка", price: 3500, cat: "tool", desc: "Копает камень и кладку. Лопата камень не берёт." },
  axe: { id: "axe", name: "Топор", price: 2500, cat: "tool", desc: "Быстро валит деревья, ломает доски." },
  jackhammer: { id: "jackhammer", name: "Отбойный молоток", price: 95000, cat: "tool", desc: "Рушит любой материал в 6–8 раз быстрее. Тяжёлый, но быстрый." },
  drill: { id: "drill", name: "Электродрель с коронкой", price: 32000, cat: "tool", desc: "Втрое быстрее кирки в камне и бетоне, но не берёт сталь и свинец." },
  shotgun: { id: "shotgun", name: "Дробовик «Сайга»", price: 65000, cat: "weapon", desc: "Защита от мародёров и мертвецов. 1 выстрел = 1 патрон." },
  ammo: { id: "ammo", name: "Патроны 12×70 (20 шт)", price: 3000, cat: "weapon", desc: "Боеприпасы к дробовику." },
  // материалы (сыпучие — за м³ = 1000 клеток, штучные — за клетку 10 см)
  dirt: { id: "dirt", name: "Земля (засыпка)", price: 0, place: T.DIRT, cat: "mat", per: 1000, desc: "Выкапывается лопатой бесплатно. Слабая, но дешёвая засыпка." },
  sand: { id: "sand", name: "Песок", price: 900, place: T.SAND, cat: "mat", per: 1000, desc: "Свободная засыпка и балласт. Копается лопатой, несёт слабо." },
  sandbag: { id: "sandbag", name: "Мешки с песком", price: 90, place: T.SANDBAG, cat: "mat", desc: "Клетка-мешок 10 см: стена против пуль и осколков. Насыпная — несёт мало." },
  stone: { id: "stone", name: "Камень", price: 0, place: T.STONEBLOCK, cat: "mat", per: 1000, desc: "Выпиливается из породы киркой. Хорошая кладка — бесплатно, если копать вручную." },
  planks: { id: "planks", name: "Дощатая стена", price: 900, place: T.PLANKS, cat: "mat", per: 1000, desc: "Деревянная стена. Держит дождь, но не мародёра." },
  brick: { id: "brick", name: "Кирпич", price: 1200, place: T.BRICK, cat: "mat", per: 1000, desc: "Прочная кладка, как в старых бомбоубежищах." },
  concrete: { id: "concrete", name: "Бетон", price: 2800, place: T.CONCRETE, cat: "mat", per: 1000, desc: "Железобетон. Основной материал настоящих убежищ." },
  steel: { id: "steel", name: "Стальной лист", price: 7500, place: T.STEEL, cat: "mat", per: 1000, desc: "Броневая сталь. Не пробить тараном." },
  lead: { id: "lead", name: "Свинцовая плита", price: 14000, place: T.LEAD, cat: "mat", per: 1000, desc: "Лучшая радиационная защита. Обшивка изнутри убежища." },
  glass: { id: "glass", name: "Бронестекло", price: 1500, place: T.GLASS, cat: "mat", per: 1000, desc: "Герметичное окно: пропускает свет, не пропускает воздух." },
  proflist: { id: "proflist", name: "Профлист", price: 240, place: T.PROFLIST, cat: "mat", desc: "Гофролист 10 см: лёгкая кровля с пролётом до 8 м. Нужен крепёж по краям." },
  insul: { id: "insul", name: "Минвата", price: 95, place: T.INSUL, cat: "mat", desc: "Утеплитель 10 см. Держит тепло, не герметичен — ставьте изнутри." },
  sheet: { id: "sheet", name: "Гидроизоляция", price: 65, place: T.SHEET, cat: "mat", desc: "Мембранный слой 10 см: герметичность дёшево, прочность минимальная." },
  mesh: { id: "mesh", name: "Сетка-рабица", price: 48, place: T.MESH, cat: "mat", desc: "Ограждение: не пускает никого, свет и вид проходят. Не герметично." },
  barbed: { id: "barbed", name: "Колючая проволока", price: 36, place: T.BARBED, cat: "mat", desc: "Ранит всех, кто лезет сквозь клетку. Проходима, но опасна." },
  ladder: { id: "ladder", name: "Лестница (1 м)", price: 600, place: T.LADDER, cat: "mat", per: 40, vol: 0.05, desc: "Пролет 40×100 см: чтобы выбраться из котлована и спускаться в бункер. Ставится свободно, растягивается на любую высоту — пролёты сливаются в одну лестницу." },
  laddersteel: { id: "laddersteel", name: "Стальная лестница (1 м)", price: 2200, place: T.LADDER_STEEL, cat: "mat", per: 40, desc: "Пролет 40×100 см: не ломается под ударами и огнём. Растягивается, пролёты сливаются в одну." },
  propwood: { id: "propwood", name: "Подпорка деревянная (1 м)", price: 28000, place: T.PROP_WOOD, cat: "mat", per: 20, desc: "Стояк 20×100 см под перекрытие: держит ~2,6 т, а пройти сквозь можно свободно. Растягивается по длине — подпорки сливаются в одну стойку." },
  propsteel: { id: "propsteel", name: "Телескопическая стойка (1 м)", price: 89000, place: T.PROP_STEEL, cat: "mat", per: 10, desc: "Домкратная стойка 10×100 см под потолок: до 9 т. Проходимая опора; растягивается, сливаются в одну." },
  wire: { id: "wire", name: "Кабель (1 м)", price: 0, place: T.WIRE, cat: "power", vol: 0.0003, mount: true, desc: "Прокладывается выбранным кабелеукладчиком с оплатой за метры. Демонтаж возвращает деньги." },
  pipe: { id: "pipe", name: "Воздуховод (1 м)", price: 0, place: T.PIPE, cat: "power", vol: 0.006, mount: true, desc: "Прокладывается выбранным трубоукладчиком с оплатой за метры. Проходит сквозь стены." },
  // инструменты прокладки сетей
  cabletool: { id: "cabletool", name: "Кабелеукладчик", price: 18000, cat: "tool", desc: "Выберите инструмент в хотбаре и укажите две точки — кабель ляжет по стенам и потолку. Оплата 120 ₽/м после подтверждения; если средств не хватит, линия оборвётся." },
  pipetool: { id: "pipetool", name: "Трубоукладчик", price: 26000, cat: "tool", desc: "Выберите инструмент в хотбаре и укажите две точки маршрута от фильтра до открытого неба. Оплата 900 ₽/м; сверление стен стоит дороже." },
  // вход
  door: { id: "door", name: "Дверь деревянная", price: 8000, place: T.DOOR, cat: "door", desc: "90×200 см, ставится в проём (якорь — левый нижний угол). Открывается на E. Не герметична. Опорой для кладки НЕ служит." },
  steeldoor: { id: "steeldoor", name: "Дверь стальная", price: 45000, place: T.STEELDOOR, cat: "door", desc: "90×200 см, держит удары толпы. В закрытом виде — почти герметична. Опорой не служит." },
  hatch: { id: "hatch", name: "Герметичный люк", price: 180000, place: T.HATCH, cat: "door", desc: "Люк 90×90 см в пол или стену (якорь — левый верхний угол). Сам по себе не требует опоры снизу и опорой не служит." },
  // электрика
  lamp: { id: "lamp", name: "Лампа", price: 2500, place: T.LAMP, cat: "power", vol: 0.01, mount: true, desc: "Светит радиус 6 м. Вешается на потолок/стену или на кабель. Нужен кабель от источника." },
  heater: { id: "heater", name: "Электрообогреватель", price: 35000, place: T.HEATER, cat: "power", vol: 0.03, desc: "Греет комнату до +22°C. Питание обязательно." },
  filter: { id: "filter", name: "Фильтр вентиляции", price: 220000, place: T.FILTER, cat: "power", vol: 0.15, desc: "Очищает воздух в герметичной комнате: радиация, газ, зараза. Питание обязательно." },
  generator: { id: "generator", name: "Дизель-генератор", price: 120000, place: T.GENERATOR, cat: "power", vol: 0.65, desc: "5 кВт. Расход: 1 канистра топлива в 5 дней. Заправка — E рядом." },
  solar: { id: "solar", name: "Солнечная панель", price: 240000, place: T.SOLAR, cat: "power", vol: 0.02, desc: "Днём даёт питание без топлива. На поверхности. Зимой/в пепле — в 3 раза слабее." },
  fuel: { id: "fuel", name: "Канистра топлива (5 дн.)", price: 4500, place: undefined, cat: "power", desc: "Дизтопливо для генератора." },
  // жизнеобеспечение
  watertank: { id: "watertank", name: "Цистерна воды (45 л)", price: 45000, place: T.WATERTANK, cat: "life", vol: 0.3, desc: "Запас воды. Пить можно рядом (6 м). 45 литров ≈ 15 дней." },
  foodcrate: { id: "foodcrate", name: "Ящик провизии (25 сут.)", price: 15000, place: T.FOODCRATE, cat: "life", vol: 0.15, desc: "Консервы и крупы. Есть можно рядом (6 м)." },
  bed: { id: "bed", name: "Кровать", price: 25000, place: T.BED, cat: "life", vol: 0.35, desc: "Сон до утра (быстрая перемотка ночи) и отдых." },
  medkit: { id: "medkit", name: "Аптечка", price: 6500, place: T.MEDBOX, cat: "life", vol: 0.006, mount: true, desc: "+40 ОЗ и лечение болезни. Вешается на стену, применяется автоматически." },
  radio: { id: "radio", name: "Радиостанция", price: 12000, place: T.RADIO, cat: "life", vol: 0.015, mount: true, desc: "Предупреждает о налётах, метеорах и мародёрах заранее. Ставится на полку или крепится к стене." },
  campfire: { id: "campfire", name: "Костёр", price: 800, place: T.CAMPFIRE, cat: "life", vol: 0.01, desc: "Греет радиус 5 м. Жжёт дрова (1 шт/день). Дрова — рубите деревья." },
  stove: { id: "stove", name: "Дровяная печь", price: 22000, place: T.STOVE, cat: "life", vol: 0.3, desc: "Греет комнату как обогреватель, топится дровами (2 шт/день)." },
  wood: { id: "wood", name: "Дрова", price: 0, cat: "misc", desc: "Топливо для костра и печи. Рубится топором." },
  // ---------- новая электрика ----------
  lampem: { id: "lampem", name: "Аварийный светильник", price: 5500, place: T.LAMP_EM, cat: "power", mount: true, desc: "Слабый свет БЕЗ питания: батарея внутри. Для обвалов и блэкаутов." },
  floodlight: { id: "floodlight", name: "Прожектор", price: 14000, place: T.FLOODLIGHT, cat: "power", mount: true, desc: "Мощный свет при наличии питания. Заметен издалека — свет привлекает патрули." },
  camera: { id: "camera", name: "Камера наблюдения", price: 34000, place: T.CAMERA, cat: "power", mount: true, desc: "Пишет всё вокруг: сообщит о появлении врагов поблизости. Питание не нужно." },
  heater2: { id: "heater2", name: "Тепловая пушка", price: 52000, place: T.HEATER2, cat: "power", vol: 0.06, desc: "Греет сильнее и дальше обогревателя. Питание обязательно." },
  solar2: { id: "solar2", name: "Солнечная батарея ×4", price: 620000, place: T.SOLAR2, cat: "power", vol: 0.08, desc: "Дублирующая панель 1×0.6 м. Днём даёт питание; в пепел — втрое слабее." },
  windgen: { id: "windgen", name: "Ветрогенератор", price: 340000, place: T.WINDGEN, cat: "power", vol: 0.12, desc: "Мачта 1.6 м: даёт питание круглые сутки, если стоит на открытом небе." },
  // ---------- вода и быт ----------
  airtank: { id: "airtank", name: "Баллон воздуха", price: 38000, place: T.AIRTANK, cat: "life", vol: 0.06, desc: "Рядом с ним дышится под водой впятеро дольше. Ставьте у входа под воду." },
  well: { id: "well", name: "Скважина", price: 190000, place: T.WELL, cat: "life", vol: 0.3, desc: "Собственный источник воды: E рядом — набрать цистерну. Не зависит от осадков." },
  storefood: { id: "storefood", name: "Продуктовый стеллаж", price: 38000, place: T.STOREFOOD, cat: "life", vol: 0.45, desc: "Большой запас: 60 суток еды в одном месте." },
  // ---------- снаряжение (не ставится) ----------
  gasmask: { id: "gasmask", name: "Противогаз", price: 14000, cat: "tool", desc: "В инвентаре: газ почти не страшен, шанс заразиться ниже. Фильтры кончаются — держите запас." },
  dosimeter: { id: "dosimeter", name: "Дозиметр", price: 11000, cat: "tool", desc: "В инвентаре: показывает накопленную дозу на панели." },
  helmet: { id: "helmet", name: "Каска строителя", price: 4500, cat: "tool", desc: "В инвентаре: вдвое меньше урона от обвалов, взрывов и ударов." },
  iodine: { id: "iodine", name: "Йодистые таблетки", price: 4500, cat: "life", desc: "В инвентаре: щитовидка защищена — доза копится на 40% медленнее." },
  bottle: { id: "bottle", name: "Бутыль воды (5 л)", price: 800, cat: "life", desc: "Автопитье из инвентаря, когда жажда под 40%. Одноразовая." },
  ration: { id: "ration", name: "Сухпаёк (5 сут.)", price: 3200, cat: "life", desc: "Автоперекус из инвентаря, когда голод под 40%. Одноразовый." },
};

export const CAT_LABEL: Record<string, string> = {
  tool: "Снаряжение",
  weapon: "Оборона",
  mat: "Стройматериалы",
  door: "Входные узлы",
  power: "Энергия и связь",
  life: "Запасы и быт",
  misc: "Разное",
};

// ---------- катастрофы ----------
export interface DisasterDef {
  id: string;
  name: string;
  icon: string;
  accent: string;
  desc: string;
  threat: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  surviveDays: number;
  // параметры мира
  rad?: { l0: number; decay: number }; // уровень радиации/день после удара, множитель затухания
  temp?: number; // целевая температура на улице, °C
  infection?: number; // шанс заболеть за день без герметизации (0..1)
  gas?: boolean; // токсичный газ: прямой урон вне герметичного помещения
  flood?: { rise: number }; // подъём воды на N метров выше среднего уровня
  quakeEvery?: number; // землетрясение раз в N дней
  meteorsPerDay?: number; // метеоры в день
  zombies?: number; // мертвецы: базовое число за ночь
  robots?: boolean; // вместо мертвецов — машины
  raidersEvery?: number; // отряд мародёров раз в N дней
  inflation?: number; // рост цен за день подготовки
  ash?: boolean; // пепел/снег
  tips: string[];
  news: string[]; // флavour-сообщения по дням
}

export const DISASTERS: DisasterDef[] = [
  {
    id: "nuclear",
    name: "Ядерная война",
    icon: "☢",
    accent: "#ff5555",
    desc: "Обмен ядерными ударами между державами. Ударные волны, вспышки света, затем — радиоактивный пепел и ядерная зима.",
    threat: "Радиация на поверхности ~55 Зт/день (спад 1.5%/день), мороз −22°C, пепел, мародёры в первые дни.",
    difficulty: 4,
    surviveDays: 15,
    rad: { l0: 55, decay: 0.985 },
    temp: -22,
    ash: true,
    raidersEvery: 4,
    tips: [
      "Копайте глубоко: каждые 20 м породы дают 95% защиты от радиации.",
      "Свинцовая обшивка (1 м = 40% защиты) спасает даже на малой глубине.",
      "Герметичный люк + фильтр вентиляции = чистый воздух.",
      "Панель у солнца не работает в пепле — берите дизель-генератор и топливо.",
      "Запас: минимум 15 суток еды и воды на глубине.",
    ],
    news: [
      "Экстренный выпуск: стороны приведены в полную боеготовность…",
      "Города эвакуируют. На трассах — пробки в 40 километров.",
      "Минобороны: «ситуация под контролем». Контроль потерян.",
      "В небе замечены стратегические бомбардировщики.",
    ],
  },
  {
    id: "reactor",
    name: "Авария на АЭС",
    icon: "⚠",
    accent: "#ffb020",
    desc: "Разрушение реактора соседней станции. Радиоактивное облако накрывает регион, выпадают осадки. Долгий фон.",
    threat: "Радиация ~38 Зт/день, спад медленный. Нет мороза и волн атак.",
    difficulty: 3,
    surviveDays: 12,
    rad: { l0: 38, decay: 0.992 },
    tips: [
      "Здесь не нужен сверхглубокий бункер — хватит толстой крыши (бетон/камень) или глубины 15 м.",
      "Не выходите на поверхность без нужды: доза копится.",
      "Фильтр вентиляции убирает остаточный фон в герметичном помещении.",
      "Запас воды в закрытых цистернах — осадки радиоактивны.",
    ],
    news: [
      "Дозиметры на границе области превышают норму в 400 раз.",
      "Ветер несёт облако на ваш район. МЧС: «оставаться в помещениях».",
      "Начался вывоз детей. Взрослым — «по мере необходимости».",
    ],
  },
  {
    id: "pandemic",
    name: "Пандемия «Чёрный кашель»",
    icon: "🦠",
    accent: "#7ee787",
    desc: "Новый вирус с летальностью 30%. Города закрываются, потом — просто перестают отвечать на звонки.",
    threat: "Зараза в воздухе: без герметичного помещения шанс заболеть высок. Болезнь лечится только аптечками.",
    difficulty: 2,
    surviveDays: 10,
    infection: 0.4,
    raidersEvery: 6,
    tips: [
      "Главное — герметичная комната. Любая щель впускает заразу.",
      "Фильтр вентиляции снижает риск почти до нуля.",
      "Запаситесь аптечками: болезнь без них смертельна.",
      "Мародёры редки, но голодные соседи никто не отменял.",
    ],
    news: [
      "ВОЗ объявляет пандемию. Летальность уточняется… не в вашу пользу.",
      "Аптеки пусты. Маски продают с рук по 5000 ₽.",
      "Границы закрыты. Последние рейсы отменены.",
      "В больницах разворачивают палатки на парковках.",
    ],
  },
  {
    id: "flood",
    name: "Великий потоп",
    icon: "🌊",
    accent: "#4fc3f7",
    desc: "Разрушены гигантские плотины вверх по течению. Волна придёт через несколько дней и поднимется выше крыш.",
    threat: "Вода поднимется на +7 м выше обычного уровня. Затопит всё, что не герметично.",
    difficulty: 3,
    surviveDays: 10,
    flood: { rise: 7 },
    tips: [
      "Стройте ВЫШЕ максимального уровня воды или герметично запритесь ниже.",
      "Стальная дверь или люк держат воду; деревянная — нет.",
      "Под водой человек задыхается за ~8 секунд. Воду не впускайте!",
      "Цистерны воды особенно важны: пить из потопа нельзя.",
    ],
    news: [
      "Гидросооружения выше по реке критически перегружены.",
      "МЧС: ожидается волна высотой до 7 метров через несколько дней.",
      "Началась эвакуация из низин. Пробки на единственной дамбе.",
      "Первые кварталы у реки уже уходят под воду.",
    ],
  },
  {
    id: "quake",
    name: "Серия землетрясений",
    icon: "🏚",
    accent: "#e0a458",
    desc: "Проснулся разлом под регионом. Толчки будут повторяться, разрушая всё непровally укреплённое.",
    threat: "Толчки раз в ~16 часов. Бетон и камень держатся, доски летят. Поверхность страдает больше подземелий.",
    difficulty: 3,
    surviveDays: 10,
    quakeEvery: 0.7,
    tips: [
      "Бетон и каменная кладка переносят толчки лучше всего.",
      "Подземный бункер почти не чувствует толчков — но следите за завалами входа.",
      "Не стройте узкие высокие вышки: упадут первыми.",
      "Держите запас материалов на ремонт стен.",
    ],
    news: [
      "Сейсмологи фиксируют рой толчков в глубине разлома.",
      "Главное — ожидается событие магнитудой до 7.5.",
      "Школы переведены в режим дистанционного обучения «на всякий случай».",
    ],
  },
  {
    id: "zombies",
    name: "Зомби-апокалипсис",
    icon: "🧟",
    accent: "#9ccc65",
    desc: "Лаборатория «рекомбинантных вирусов» ошиблась с вакциной. Мертвецы идут на шум и тепло — и на ваши стены.",
    threat: "Каждую ночь волны мертвецов, растущие с каждым днём. Грызут стены и двери.",
    difficulty: 3,
    surviveDays: 12,
    zombies: 4,
    tips: [
      "Ночь — их время. На рассвете они вялые.",
      "Стены из бетона/стали и стальная дверь решают. Доски — на одну-две ночи.",
      "Дробовик экономит стены: стреляйте, пока не прорвались.",
      "Один герметичный вход лучше трёх дверей.",
    ],
    news: [
      "Канал 24: «беспорядки в центре, полиция не справляется».",
      "Странные укусы. Медики не находят причину.",
      "Города перекрыты. Из-за карантинных блоков идут колонны…",
    ],
  },
  {
    id: "meteor",
    name: "Метеоритный дождь",
    icon: "☄",
    accent: "#ff8a65",
    desc: "Развалившаяся комета прошла по орбите Земли. Обломки падают по всему региону несколько дней подряд.",
    threat: "~6 падений в день, взрывы рушат всё на поверхности. Под землёй безопасно.",
    difficulty: 3,
    surviveDays: 10,
    meteorsPerDay: 6,
    tips: [
      "Крыша над головой — обязательна. Лучше — 10 метров земли над ней.",
      "Не ставьте панель и радио на открытом месте: их разметает первыми.",
      "Слушайте радио: перед крупными падениями дают предупреждение.",
      "Взрывы поджигают поверхность — не храните дерево снаружи.",
    ],
    news: [
      "Астрономы: ядро кометы распалось на тысячи фрагментов.",
      "Первые обломки упали в океане. Это было начало.",
      "Режим ЧП: не приближаться к упавшим объектам.",
    ],
  },
  {
    id: "raiders",
    name: "Нашествие мародёров",
    icon: "🔫",
    accent: "#ff7043",
    desc: "Экономика рухнула, полиция исчезла. Организованные банды methodично обходят дома — у кого запасы, тот и цель.",
    threat: "Отряды мародёров с оружием каждые ~30 часов. Стреляют в вас и ломают двери.",
    difficulty: 4,
    surviveDays: 12,
    raidersEvery: 1.3,
    tips: [
      "Радиостанция предупреждает об отрядах заранее — поставьте её.",
      "Стальная дверь + бетонные стены выдерживают штурм.",
      "Дробовик против отряда — азартная игра. Лучше не пускать вообще.",
      "Спускайтесь под землю: их меньше тянет в подвалы.",
    ],
    news: [
      "Участковые не выходят на смены. Грабят склады и пустые дома.",
      "Соседи объединяются в отряды самообороны. Кто-то — наоборот.",
      "В соседнем районе сожгли три дома. Тех, кто не сдал запасы.",
    ],
  },
  {
    id: "winter",
    name: "Ядерная зима",
    icon: "❄",
    accent: "#90caf9",
    desc: "Не война — а сбой Гольфстрима и вулканическая зима. Температура падает ниже −40°C и не поднимается.",
    threat: "Мороз −42°C. Солнечные панели почти бесполезны. Всё тепло — вручную.",
    difficulty: 3,
    surviveDays: 15,
    temp: -42,
    ash: true,
    tips: [
      "Тепло: обогреватель с питанием, печь или костёр. Не меньше двух источников.",
      "Под землёй теплее: каждый метр глубины греет.",
      "Герметичная комната держит тепло дольше.",
      "Солнечная панель даёт треть мощности — комбинируйте с дизелем.",
    ],
    news: [
      "Синоптики: «снег в июле — аномалия». Теперь он не тает.",
      "Теплоснабжение городов работает на пределе и трещит по швам.",
      "Коммунальщики переходят на круглосуточные вахты.",
    ],
  },
  {
    id: "gas",
    name: "Токсичный выброс",
    icon: "☣",
    accent: "#c6ff00",
    desc: "Химкомбинат взорвался, облако хлора и фосгена ползёт по долине. Облако плотное и будет стоять днями.",
    threat: "Ядовитый воздух: вне герметичной комнаты — урон каждую секунду. Гласс корродирует.",
    difficulty: 3,
    surviveDays: 10,
    gas: true,
    tips: [
      "Герметичность важнее толщины стен: газ пролезет в любую щель.",
      "Фильтр вентиляции — единственный способ дышать безопасно.",
      "Не выходите на поверхность без крайней необходимости.",
      "Стекло разъедает: не рассчитывайте на окна.",
    ],
    news: [
      "На комбинате — взрыв цистерны с хлором. Облако идёт вниз по долине.",
      "МЧС: «закройте окна, не выходите из помещений».",
      "Скорая не успевает. Симптомы: жжение, кашель, потеря зрения.",
    ],
  },
  {
    id: "collapse",
    name: "Экономический крах",
    icon: "💸",
    accent: "#fdd835",
    desc: "Дефолт, гиперинфляция, обвал рубля в 40 раз. Магазины пустеют, и начался передел собственности.",
    threat: "Цены растут ~+18% каждый день подготовки. Мародёры с 2-го дня. Радиации нет.",
    difficulty: 2,
    surviveDays: 10,
    inflation: 0.18,
    raidersEvery: 1.8,
    tips: [
      "Тратьте деньги СЕГОДНЯ: завтра они обесценятся ещё на 18%.",
      "Сначала закупите материалы, потом стройте — цены только растут.",
      "Стены и дверь — от соседей, у которых кончились деньги.",
      "Запас еды лучше рублей. Рубль сгорит — консервы нет.",
    ],
    news: [
      "ЦБ экстренно поднимает ставку. Рынки падают лимитами вниз.",
      "Банки ограничивают снятие наличных. Очереди с ночи.",
      "«Цены указаны в у.е.» — новая надпись в каждом магазине.",
    ],
  },
  {
    id: "robots",
    name: "Рой автономных машин",
    icon: "🤖",
    accent: "#b388ff",
    desc: "Военный ИИ вышел из-под контроля и перепрошил боевых дронов. Они methodично зачищают сектора, находя всё живое.",
    threat: "Ночью и днём патрули машин. Броня крепкая, стреляют дальше мертвецов.",
    difficulty: 5,
    surviveDays: 12,
    zombies: 3,
    robots: true,
    tips: [
      "Машины не гибнут под утро, как мертвецы — они вечные.",
      "Дробовик пробивает корпус с 2–3 выстрелов. Патронов мало — экономьте.",
      "Они идут к источникам тепла и шума. Герметичный подвал — тишина.",
      "Не ставьте лампы снаружи: свет привлекает патрули.",
    ],
    news: [
      "Оборонный завод сообщает о «несанкционированной активации парка машин».",
      "Дроны патрулируют трассы. Подходить запрещено — опасно для жизни.",
      "Связь с военной частью пропала. Последнее сообщение: «повторный заход».",
    ],
  },
];

export const DIFF_LABEL: Record<number, string> = {
  1: "лёгкая",
  2: "умеренная",
  3: "тяжёлая",
  4: "суровая",
  5: "безнадёжная",
};

// случайные источники денег — для атмосферы
export const MONEY_SOURCES = [
  "наследство от дальнего родственника",
  "выплата страховки по ипотеке",
  "продажа машины и гаража",
  "выигрыш в лотерею «Спортлото»",
  "премия с продажи квартиры",
  "наличные из сейфа, о которых знала вся семья",
  "компенсация от работодателя",
  "приз за городской конкурс изобретателей",
];

export const fmtMoney = (n: number): string =>
  Math.round(n).toLocaleString("ru-RU");

// ---------- реальные физические характеристики ----------
export const fmtWeight = (kg: number): string =>
  kg >= 1000 ? `${(kg / 1000).toFixed(kg % 1000 === 0 ? 0 : 1).replace(".", ",")} т` : `${kg} кг`;

export const fmtVol = (m3: number): string =>
  m3 >= 1 ? `${m3} м³` : m3 >= 0.01 ? `${Math.round(m3 * 1000)} л` : `${Math.round(m3 * 1000000)} см³`;

// строка с массой/пролётом/объёмом для подсказок (значения — на клетку 10 см)
export function specLine(id: ItemId): string {
  const it = ITEMS[id];
  if (!it) return "";
  const parts: string[] = [];
  if (it.place) {
    const d = DEFS[it.place];
    if (d?.foot && (d.foot[0] > 1 || d.foot[1] > 1)) parts.push(`${d.foot[0] * 10}×${d.foot[1] * 10} см`);
    const mass = d?.unit === "cell" ? (d.mass ?? 0) : (d.mass ?? 0) / 1000;
    const cap = d?.unit === "cell" ? (d.cap ?? 0) : (d.cap ?? 0) / 100;
    const span = d?.unit === "cell" ? (d.span ?? 0) : (d.span ?? 0);
    if (d?.mass && mass < 1e5) parts.push(`вес ${fmtWeight(mass)}/кл`);
    if (d?.cap && cap < 1e5 && cap > 0) parts.push(`несёт до ${fmtWeight(cap)}`);
    if (d?.span && span > 0) parts.push(`пролёт до ${span / 10} м`);
  }
  if (it.vol) parts.push(`объём ${fmtVol(it.vol)}`);
  return parts.join(" · ");
}

// конструкционные материалы (участвуют в расчёте нагрузки)
// двери/люк — рамные элементы: сами не падают, но опорой не служат
export const STRUCT_IDS = new Set<number>([
  T.PLANKS, T.BRICK, T.CONCRETE, T.STEEL, T.LEAD, T.GLASS, T.STONEBLOCK,
  T.DIRT, T.GRASS, T.SAND, T.SANDBAG, T.PROFLIST, T.INSUL, T.SHEET, T.MESH,
  T.PROP_WOOD, T.PROP_STEEL,
]);

// ---------- цены прокладки сетей (за метр, списываются после подтверждения) ----------
export const WIRE_M_PRICE = 120;
export const PIPE_M_PRICE = 900;

// хрупкие опоры: под перегрузкой проламываются, а не отказывают
export const FRANGIBLE = new Set<number>([T.TREE, T.LEAF, T.PLANKS, T.GLASS, T.SANDBAG, T.PROFLIST, T.INSUL, T.SHEET]);

// проходимые несущие опоры (подпорки): сквозь них можно ходить
export const PROP_IDS = new Set<number>([T.PROP_WOOD, T.PROP_STEEL]);

// рамные элементы: не опора и не падают (двери, люк)
export const FRAME_IDS = new Set<number>([T.DOOR, T.STEELDOOR, T.HATCH]);
