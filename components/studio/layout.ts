/**
 * Atölye kat planı (endüstriyel loft): 3D ve 2D görünüm aynı yerleşimi paylaşır.
 * Ortada ağacın yükseldiği bir avlu (yuvarlak ortak masa) vardır; zemin kat departmanları
 * duvar kapanmış odalar yerine avlunun çevresindeki açık "köşelere" yerleşir. Boş kalan köşeler
 * dinlenme ve prodüksiyon köşesi olur. Üst kat (floor 2) departmanları arkadaki asma kattadır.
 * Masalar ızgaraya dizilmez: departmanın çalışma biçimine göre kümelenir ve hafifçe döner.
 */
import type { Agent, Department } from "./types";

export interface DeskSpot {
  agent: Agent;
  x: number; // dünya koordinatı (masa merkezi)
  z: number;
  /** Y ekseninde dönüş (radyan); 0 = kameraya dönük */
  rot: number;
}

/** Departmansız boş köşeler: dinlenme ve prodüksiyon (ışık, tripod, ekran) */
export interface CornerSpot {
  kind: "lounge" | "production";
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface RoomSpot {
  dept: Department;
  upper: boolean;
  x: number;
  z: number;
  y: number;
  w: number;
  d: number;
  desks: DeskSpot[];
}

export const CELL_W = 7.6;
export const CELL_D = 6.4;
export const GAP = 0.5;
export const COLS = 3;
export const MEZZ_D = 5.6;
export const MEZZ_Y = 2.6;

/** 3x3 ızgaranın merkez dışı yuvaları: önce arka sıra (asma kat altı), sonra yanlar, en son ön sıra */
const SLOTS: [number, number][] = [
  [0, 0], [1, 0], [2, 0],
  [0, 1], [2, 1],
  [0, 2], [2, 2], [1, 2],
];

/** Atölye Odağı'nda öne alınan odaların gideceği hücreler: kameraya en yakın ön sıra, sonra yanlar */
const FRONT: [number, number][] = [
  [0, 2], [2, 2], [0, 1], [2, 1], [1, 2],
];

export function planStudio(departments: Department[], agents: Agent[], priority: string[] = []) {
  const ground = departments.filter((d) => d.floor < 2);
  const upper = departments.filter((d) => d.floor >= 2);
  const totalW = COLS * CELL_W + (COLS - 1) * GAP;
  // 8'den fazla zemin departmanı olursa önde yeni sıralar açılır
  const extra = Math.max(0, ground.length - SLOTS.length);
  const rows = 3 + Math.ceil(extra / COLS);
  const groundD = rows * CELL_D + (rows - 1) * GAP;
  const cellX = (col: number) => -totalW / 2 + CELL_W / 2 + col * (CELL_W + GAP);
  const cellZ = (row: number) => -groundD / 2 + CELL_D / 2 + row * (CELL_D + GAP);

  const rooms: RoomSpot[] = [];
  const slots = [...SLOTS];
  for (let r = 3; r < rows; r++) for (let c = 0; c < COLS; c++) slots.push([c, r]);
  // Öne alınan odalar ön hücrelere, diğerleri sıradaki boş hücrelere
  const key = (c: [number, number]) => `${c[0]},${c[1]}`;
  const taken = new Set<string>();
  const slotOf = new Map<string, [number, number]>();
  ground
    .filter((d) => priority.includes(d.id))
    .sort((a, b) => priority.indexOf(a.id) - priority.indexOf(b.id))
    .forEach((d, i) => {
      const c = FRONT[i];
      if (c) {
        slotOf.set(d.id, c);
        taken.add(key(c));
      }
    });
  const rest = slots.filter((c) => !taken.has(key(c)));
  let ri = 0;
  ground.forEach((dept) => {
    const [col, row] = slotOf.get(dept.id) ?? rest[ri++];
    rooms.push({ dept, upper: false, x: cellX(col), z: cellZ(row), y: 0, w: CELL_W, d: CELL_D, desks: [] });
  });
  const free = rest.slice(ri).filter((c) => SLOTS.some((x) => key(x) === key(c)));
  const corners: CornerSpot[] = free.map(([col, row], i) => ({
    kind: i === free.length - 1 || col === 2 ? "production" : "lounge",
    x: cellX(col),
    z: cellZ(row),
    w: CELL_W,
    d: CELL_D,
  }));
  if (corners.length > 1 && corners.every((c) => c.kind === "production")) corners[0].kind = "lounge";

  // Asma kat: zemin katın arkasında, tüm genişlik boyunca; birden çok üst kat departmanı yan yana bölünür.
  const mezzZ = -groundD / 2 - GAP - MEZZ_D / 2;
  upper.forEach((dept, i) => {
    const w = (totalW - (upper.length - 1) * GAP) / upper.length;
    const x = -totalW / 2 + w / 2 + i * (w + GAP);
    rooms.push({ dept, upper: true, x, z: mezzZ, y: MEZZ_Y, w, d: MEZZ_D, desks: [] });
  });

  for (const room of rooms) {
    const list = agents.filter((a) => (a.roomId || a.department) === room.dept.id);
    room.desks = placeDesks(list, room);
  }

  return {
    rooms,
    corners,
    /** Ortadaki ağaç ve yuvarlak ortak masa */
    atrium: { x: cellX(1), z: cellZ(1), r: Math.min(CELL_W, CELL_D) / 2 - 0.4 },
    totalW,
    totalD: groundD + GAP + MEZZ_D,
    centerZ: (groundD / 2 + (-groundD / 2 - GAP - MEZZ_D)) / 2,
  };
}

function hash(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}

function placeDesks(list: Agent[], room: RoomSpot): DeskSpot[] {
  const n = list.length;
  if (!n) return [];
  const jitter = (a: Agent, k: number) => (((hash(a.id + k) % 1000) / 1000) - 0.5);
  // Asma kat (konsey): yuvarlak strateji masasının çevresinde yay şeklinde
  if (room.upper) {
    const span = Math.min(Math.PI * 0.9, 0.55 * n);
    return list.map((agent, i) => {
      const a = n === 1 ? 0 : -span / 2 + (span * i) / (n - 1);
      const R = Math.min(room.w * 0.32, 3.2);
      return { agent, x: room.x + Math.sin(a) * R, z: room.z - 0.2 + Math.cos(a) * 0.9 - 0.4, rot: -a * 0.6 };
    });
  }
  // Zemin: küçük kümeler (2'li yüz yüze ya da L), her masa hafif açılı — devlet dairesi sırası yok
  const cols = n <= 2 ? n : n <= 4 ? 2 : 3;
  const rows = Math.ceil(n / cols);
  const sx = (room.w - 1.6) / cols;
  const sz = Math.min(2.5, (room.d - 1.8) / rows);
  const style = hash(room.dept.id) % 3;
  return list.map((agent, i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const inRow = Math.min(cols, n - r * cols);
    const offset = (cols - inRow) * sx * 0.5;
    const stagger = style === 1 && r % 2 ? sx * 0.35 : 0;
    const fan = style === 2 ? (c - (inRow - 1) / 2) * -0.32 : 0;
    return {
      agent,
      x: room.x - room.w / 2 + 0.8 + sx / 2 + c * sx + offset + stagger + jitter(agent, 1) * 0.35,
      z: room.z - ((rows - 1) * sz) / 2 + r * sz + 0.45 + jitter(agent, 2) * 0.3,
      rot: fan + jitter(agent, 3) * 0.5,
    };
  });
}
