"use client";

/**
 * 3D Sanal Atölye — iki katlı endüstriyel loft: tuğla duvarlar, demir çerçeveli fabrika pencereleri,
 * çelik kirişler, ortada ağacın yükseldiği yuvarlak ortak masa, sprey duvar yazısı, asma katta konsey.
 * Departmanlar kapalı odalar yerine açık köşelerde; her köşenin kendi eşyası var.
 * Tüm renk/ışık değerleri theme/*.ts içindeki `scene` paletinden gelir.
 */
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { StudioTheme, AgentStatus } from "@/theme/types";
import { planStudio, MEZZ_Y, CELL_W, CELL_D, GAP, type RoomSpot, type DeskSpot } from "@/components/studio/layout";
import { shortRoomName, type Agent, type Department } from "@/components/studio/types";
import { useActivityLabel } from "@/components/studio/useActivity";
import { RoomTag } from "@/components/studio/RoomTag";
import { woodPlanks, bricks, concrete } from "./textures";
import Graffiti from "./Graffiti";

interface Props {
  /** Arkada bir atmosfer katmanı varsa zemin şeffaf olur */
  transparentBg?: boolean;
  theme: StudioTheme;
  departments: Department[];
  agents: Agent[];
  statuses: Record<string, AgentStatus>;
  selectedAgentId: string | null;
  onSelectAgent: (id: string | null) => void;
  /** Atölye Odağı: öne alınan odalar */
  focusRooms?: string[];
  /** Karşılama kartı önizlemesi: lambaları parlayacak, kameranın odaklanacağı odalar */
  highlight?: string[] | null;
  /** Alttaki karşılama paneli açıkken odaları ekranın üst yarısına taşı */
  highlightLift?: boolean;
}

/** İlk kare projekte edilene kadar etiketler ekran dışında bekler. */
const OFFSCREEN = { transform: "translate3d(-9999px, -9999px, 0)" };

type LabelItem = { key: string; pos: [number, number, number] };

export default function Atolye3D(props: Props) {
  const activityLabel = useActivityLabel();
  const { theme, statuses, selectedAgentId } = props;
  const focusKey = (props.focusRooms ?? []).join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const plan = useMemo(() => planStudio(props.departments, props.agents, props.focusRooms ?? []), [props.departments, props.agents, focusKey]);
  const s = theme.scene;
  const [hoverId, setHoverId] = useState<string | null>(null);
  const labelEls = useRef(new Map<string, HTMLElement>());

  // Etiketler 3D sahnenin üstündeki sade bir DOM katmanında; konumları her karede projekte edilir.
  const labelItems = useMemo<LabelItem[]>(
    () =>
      plan.rooms.flatMap((r) => [
        { key: `oda:${r.dept.id}`, pos: [r.x - r.w / 2 + 0.4, r.y + 0.05, r.z + r.d / 2 - 0.2] as [number, number, number] },
        ...r.desks.map((d) => ({ key: `ajan:${d.agent.id}`, pos: [d.x, r.y + 2.25, d.z - 0.7] as [number, number, number] })),
      ]),
    [plan],
  );
  const bindLabel = (key: string) => (el: HTMLElement | null) => {
    if (el) labelEls.current.set(key, el);
    else labelEls.current.delete(key);
  };

  return (
    <div className="relative h-full w-full">
    <Canvas
      shadows
      dpr={[1, 1.75]}
      orthographic
      camera={{ position: [24, 22, 24], zoom: 30, near: 0.1, far: 200 }}
      onPointerMissed={() => props.onSelectAgent(null)}
      gl={{ antialias: true, alpha: !!props.transparentBg, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
      style={{ background: props.transparentBg ? "transparent" : s.background }}
    >
      {!props.transparentBg && <color attach="background" args={[s.background]} />}
      <fog attach="fog" args={[s.fog.color, s.fog.near, s.fog.far]} />
      <FitCamera width={plan.totalW + 6} depth={plan.totalD + 6} centerZ={plan.centerZ} />

      <ambientLight color={s.ambient.color} intensity={s.ambient.intensity} />
      <hemisphereLight args={[s.hemisphere.sky, s.hemisphere.ground, s.hemisphere.intensity]} />
      <directionalLight
        castShadow
        color={s.sun.color}
        intensity={s.sun.intensity}
        position={s.sun.position}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={22}
        shadow-camera-bottom={-22}
        shadow-camera-far={80}
      />

      <Building theme={theme} plan={plan} />
      <Atrium theme={theme} plan={plan} />
      {plan.corners.map((c, i) => (
        <Corner key={i} theme={theme} c={c} />
      ))}
      {plan.rooms.map((room) => (
        <Room key={room.dept.id} room={room} {...props} hoverId={hoverId} onHover={setHoverId} />
      ))}
      <LabelProjector items={labelItems} els={labelEls} />
      <FocusCamera plan={plan} highlight={props.highlight ?? null} lift={!!props.highlightLift} />

      <OrbitControls
        makeDefault
        target={[0, 0.8, plan.centerZ]}
        enableDamping
        minZoom={14}
        maxZoom={90}
        minPolarAngle={0.55}
        maxPolarAngle={1.1}
        minAzimuthAngle={0.15}
        maxAzimuthAngle={1.4}
        screenSpacePanning
      />
    </Canvas>

    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {plan.rooms.map((r) => {
        const lit = !!props.highlight?.includes(r.dept.id);
        return (
          <div key={r.dept.id} ref={bindLabel(`oda:${r.dept.id}`)} className="absolute left-0 top-0 will-change-transform" style={OFFSCREEN}>
            <RoomTag dept={r.dept} upper={r.upper} lit={lit} />
          </div>
        );
      })}
      {plan.rooms.flatMap((r) =>
        r.desks.map((d) => {
          const status = statuses[d.agent.id] ?? "idle";
          const show = hoverId === d.agent.id || selectedAgentId === d.agent.id || status !== "idle";
          return (
            <div key={d.agent.id} ref={bindLabel(`ajan:${d.agent.id}`)} className="absolute left-0 top-0 will-change-transform" style={OFFSCREEN}>
              <div
                className={`balon -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md bg-panel/95 px-2 py-1 text-center text-xs text-ink shadow-lg shadow-black/40 transition-opacity duration-300 ${
                  show ? "opacity-100" : "opacity-0"
                }`}
              >
                <div className="font-serif text-[13px]">{d.agent.name}</div>
                <div className="flex items-center justify-center gap-1 text-[11px] text-ink-muted">
                  <span
                    className={`size-1.5 rounded-full ${status === "thinking" || status === "working" ? "animate-nefes" : ""}`}
                    style={{ background: theme.status[status] }}
                  />
                  <span className={status === "working" ? "italic text-ochre" : ""}>{activityLabel(d.agent.department, status)}</span>
                </div>
              </div>
            </div>
          );
        }),
      )}
    </div>
    </div>
  );
}

/** Dünya koordinatlarındaki etiket noktalarını her karede ekran koordinatına çevirir (React render'ı tetiklemeden). */
function LabelProjector({ items, els }: { items: LabelItem[]; els: React.RefObject<Map<string, HTMLElement>> }) {
  const { camera, size } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    for (const it of items) {
      const el = els.current?.get(it.key);
      if (!el) continue;
      v.set(it.pos[0], it.pos[1], it.pos[2]).project(camera);
      const x = ((v.x + 1) / 2) * size.width;
      const y = ((1 - v.y) / 2) * size.height;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    }
  });
  return null;
}

/**
 * Karşılama önizlemesi: seçili odaların ortasına kamerayı yumuşakça kaydırır ve yaklaştırır;
 * önizleme bitince eski kadraja döner ve kontrolü kullanıcıya bırakır.
 */
function FocusCamera({ plan, highlight, lift }: { plan: Plan; highlight: string[] | null; lift: boolean }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;
  const home = useRef<{ target: THREE.Vector3; zoom: number } | null>(null);
  const active = useRef(false);
  const goal = useMemo(() => {
    const rooms = highlight?.length ? plan.rooms.filter((r) => highlight.includes(r.dept.id)) : [];
    if (!rooms.length) return null;
    const c = new THREE.Vector3();
    rooms.forEach((r) => c.add(new THREE.Vector3(r.x, r.y + 0.8, r.z)));
    c.divideScalar(rooms.length);
    const spread = Math.max(...rooms.map((r) => Math.hypot(r.x - c.x, r.z - c.z))) + CELL_W;
    return { target: c, spread };
  }, [plan, highlight]);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const up = useMemo(() => new THREE.Vector3(), []);
  const shifted = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    if (goal && !home.current && controls) home.current = { target: controls.target.clone(), zoom: camera.zoom };
    active.current = true;
  }, [goal, controls, camera]);

  useFrame((_, dt) => {
    if (!controls || !active.current) return;
    const baseZoom = home.current?.zoom ?? camera.zoom;
    const zoomGoal = goal ? THREE.MathUtils.clamp(baseZoom * ((plan.totalW + plan.totalD) / (goal.spread * 2.6)), baseZoom, Math.min(90, baseZoom * 1.4)) : baseZoom;
    let dest = goal ? goal.target : home.current?.target;
    if (!dest) return;
    if (goal && lift) {
      // Karşılama paneli ekranın alt kısmını kaplar: odaları ekranın üst yarısına taşı
      const cam = camera as THREE.OrthographicCamera;
      const visH = (cam.top - cam.bottom) / zoomGoal;
      up.setFromMatrixColumn(cam.matrixWorld, 1);
      dest = shifted.copy(goal.target).addScaledVector(up, -visH * 0.2);
    }
    const k = 1 - Math.exp(-dt * 3.2);
    tmp.subVectors(dest, controls.target).multiplyScalar(k);
    controls.target.add(tmp);
    camera.position.add(tmp);
    (camera as THREE.OrthographicCamera).zoom += (zoomGoal - camera.zoom) * k;
    camera.updateProjectionMatrix();
    controls.update();
    if (!goal && tmp.length() < 0.002 && Math.abs(zoomGoal - camera.zoom) < 0.05) {
      active.current = false;
      home.current = null;
    }
  });
  return null;
}

/** Pencere boyutu değiştikçe tüm atölyeyi kadraja sığdırır. */
function FitCamera({ width, depth, centerZ }: { width: number; depth: number; centerZ: number }) {
  const { camera, size } = useThree();
  useEffect(() => {
    // İzometrik bakışta zeminin ekrandaki kapladığı alan ~ (w+d)*0.71 genişlik, (w+d)*0.45 yükseklik
    const span = width + depth;
    const zoom = Math.min(size.width / (span * 0.74), size.height / (span * 0.56));
    camera.zoom = THREE.MathUtils.clamp(zoom, 14, 70);
    camera.lookAt(0, 0.8, centerZ);
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height, width, depth, centerZ]);
  return null;
}

/* ------------------------------ Bina (endüstriyel loft) ------------------------------ */

type Plan = ReturnType<typeof planStudio>;

function loft(theme: StudioTheme) {
  const m = theme.scene.materials;
  return {
    brick: m.brick ?? "#8e4a33",
    mortar: m.mortar ?? "#b5a289",
    steel: m.steel ?? "#26231f",
    concrete: m.concrete ?? "#6e655a",
    foliage: m.foliage ?? m.plant,
  };
}

const WALL_H = 9;

function Building({ theme, plan }: { theme: StudioTheme; plan: Plan }) {
  const m = theme.scene.materials;
  const L = loft(theme);
  const W = plan.totalW + 3;
  const D = plan.totalD + 3;
  const backZ = plan.centerZ - D / 2;
  const leftX = -W / 2;
  const frontZ = plan.centerZ + D / 2;

  const floorTex = useMemo(() => {
    const t = concrete(L.concrete);
    t.repeat.set(W / 6, D / 6);
    return t;
  }, [L.concrete, W, D]);
  const brickBack = useMemo(() => {
    const t = bricks(L.brick, L.mortar, 19);
    t.repeat.set(W / 4.5, WALL_H / 4.5);
    return t;
  }, [L.brick, L.mortar, W]);
  const brickLeft = useMemo(() => {
    const t = bricks(L.brick, L.mortar, 29);
    t.repeat.set(D / 4.5, WALL_H / 4.5);
    return t;
  }, [L.brick, L.mortar, D]);
  const mezzTex = useMemo(() => {
    const t = woodPlanks(m.mezzanine, m.floorAlt, { planks: 6, seed: 5 });
    t.repeat.set(plan.totalW / 5, 1);
    return t;
  }, [m.mezzanine, m.floorAlt, plan.totalW]);

  const mezzRooms = plan.rooms.filter((r) => r.upper);
  const mezzZ = mezzRooms[0]?.z ?? backZ + 3;
  const mezzD = mezzRooms[0]?.d ?? 5;
  const mezzFront = mezzZ + mezzD / 2 + 0.2;

  const groundBack = mezzFront + GAP;
  const colZs = [groundBack + CELL_D + GAP / 2, groundBack + 2 * CELL_D + GAP * 1.5];
  const beamZs = [mezzFront, ...colZs, frontZ - 1.2];

  return (
    <group>
      {/* Cilalı beton zemin */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, plan.centerZ]} receiveShadow>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial map={floorTex} roughness={0.55} metalness={0.05} />
      </mesh>

      {/* Tuğla duvarlar */}
      <mesh position={[0, WALL_H / 2, backZ]} receiveShadow>
        <boxGeometry args={[W, WALL_H, 0.4]} />
        <meshStandardMaterial map={brickBack} roughness={0.95} />
      </mesh>
      <mesh position={[leftX, WALL_H / 2, plan.centerZ]} receiveShadow>
        <boxGeometry args={[0.4, WALL_H, D]} />
        <meshStandardMaterial map={brickLeft} roughness={0.95} />
      </mesh>
      {/* Duvar başlığı: çelik kuşak */}
      <mesh position={[0, WALL_H + 0.08, backZ]}>
        <boxGeometry args={[W, 0.16, 0.5]} />
        <meshStandardMaterial color={L.steel} metalness={0.5} roughness={0.5} />
      </mesh>
      <mesh position={[leftX, WALL_H + 0.08, plan.centerZ]}>
        <boxGeometry args={[0.5, 0.16, D]} />
        <meshStandardMaterial color={L.steel} metalness={0.5} roughness={0.5} />
      </mesh>

      {/* Demir çerçeveli fabrika pencereleri: arka duvarda asma kat üstü, sol duvarın arka yarısında */}
      {[-0.41, 0.41].map((f, i) => (
        <FactoryWindow key={`b${i}`} theme={theme} position={[f * W, 6.6, backZ + 0.22]} w={3.4} h={3.6} />
      ))}
      {/* Arka duvar, asma katın üstü: büyük, okunur grafiti */}
      <Graffiti theme={theme} width={W * 0.6} height={3.7} position={[0, 6.55, backZ + 0.215]} />
      {[-0.36, -0.08].map((f, i) => (
        <group key={`l${i}`}>
          <FactoryWindow theme={theme} position={[leftX + 0.22, 5.2, plan.centerZ + f * D]} rotationY={Math.PI / 2} w={4.6} h={6.2} />
          <group position={[leftX + 0.2, 0, plan.centerZ + f * D]}>
            <LightShaft color={theme.scene.sun.color} />
          </group>
        </group>
      ))}

      {/* Sol duvarın ön yarısı: sprey yazı, çocuk ve kelebekler */}
      <Graffiti theme={theme} mode="figure" width={Math.min(12, D * 0.42)} height={6.0} position={[leftX + 0.21, 4.4, plan.centerZ + D * 0.27]} rotationY={Math.PI / 2} />

      {/* Tavan: çelik I-kirişler ve kolonlar */}
      {/* Kirişler yalnızca arkada: önde sahneyi kesmesinler */}
      {beamZs.slice(0, 1).map((z, i) => (
        <IBeam key={`bz${i}`} color={L.steel} from={[leftX, WALL_H - 0.35, z]} to={[W / 2, WALL_H - 0.35, z]} />
      ))}
      <IBeam color={L.steel} from={[leftX + 0.4, WALL_H - 0.35, backZ]} to={[leftX + 0.4, WALL_H - 0.35, frontZ]} small />

      {/* Asarak inen Edison ampulleri */}
      {plan.rooms
        .filter((r) => !r.upper)
        .map((r) => (
          <Pendant key={r.dept.id} theme={theme} x={r.x} z={r.z} drop={WALL_H - 3.4} />
        ))}
      {[-1, 0, 1].map((k) => (
        <Pendant key={`a${k}`} theme={theme} x={plan.atrium.x + k * 1.6} z={plan.atrium.z + 1.9} drop={WALL_H - 4.4} />
      ))}

      {/* Asma kat: ahşap döşeme, çelik taşıyıcılar, siyah demir korkuluk */}
      {mezzRooms.length > 0 && (
        <group>
          <mesh position={[0, MEZZ_Y - 0.14, mezzZ]} castShadow receiveShadow>
            <boxGeometry args={[plan.totalW + 0.6, 0.28, mezzD + 0.4]} />
            <meshStandardMaterial map={mezzTex} roughness={0.7} />
          </mesh>
          <mesh position={[0, MEZZ_Y - 0.42, mezzFront - 0.1]}>
            <boxGeometry args={[plan.totalW + 0.6, 0.28, 0.2]} />
            <meshStandardMaterial color={L.steel} metalness={0.5} roughness={0.5} />
          </mesh>
          {[-0.5, -0.17, 0.17, 0.5].map((f, i) => (
            <mesh key={i} position={[f * plan.totalW, (MEZZ_Y - 0.28) / 2, mezzFront - 0.1]} castShadow>
              <boxGeometry args={[0.18, MEZZ_Y - 0.28, 0.18]} />
              <meshStandardMaterial color={L.steel} metalness={0.55} roughness={0.45} />
            </mesh>
          ))}
          <mesh position={[0, MEZZ_Y + 1.0, mezzFront]}>
            <boxGeometry args={[plan.totalW + 0.6, 0.06, 0.06]} />
            <meshStandardMaterial color={L.steel} metalness={0.6} roughness={0.4} />
          </mesh>
          <mesh position={[0, MEZZ_Y + 0.12, mezzFront]}>
            <boxGeometry args={[plan.totalW + 0.6, 0.04, 0.04]} />
            <meshStandardMaterial color={L.steel} metalness={0.6} roughness={0.4} />
          </mesh>
          {Array.from({ length: Math.round(plan.totalW / 0.45) + 1 }, (_, i) => (
            <mesh key={i} position={[-plan.totalW / 2 - 0.2 + i * 0.45, MEZZ_Y + 0.55, mezzFront]}>
              <boxGeometry args={[0.025, 0.9, 0.025]} />
              <meshStandardMaterial color={L.steel} metalness={0.6} roughness={0.4} />
            </mesh>
          ))}
          <IronStairs theme={theme} x={plan.totalW / 2 + 1.1} zTop={mezzFront} />
        </group>
      )}
    </group>
  );
}

/** Çok kayıtlı, ince siyah demir çerçeveli fabrika penceresi */
function FactoryWindow({ theme, position, rotationY = 0, w, h }: { theme: StudioTheme; position: [number, number, number]; rotationY?: number; w: number; h: number }) {
  const L = loft(theme);
  const cols = Math.max(3, Math.round(w / 0.75));
  const rows = Math.max(3, Math.round(h / 0.75));
  return (
    <group position={position} rotation-y={rotationY}>
      <mesh>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial color={theme.scene.materials.window} toneMapped={false} />
      </mesh>
      {Array.from({ length: cols + 1 }, (_, i) => (
        <mesh key={`v${i}`} position={[-w / 2 + (i * w) / cols, 0, 0.03]}>
          <boxGeometry args={[i === 0 || i === cols ? 0.12 : 0.045, h, 0.05]} />
          <meshStandardMaterial color={L.steel} metalness={0.5} roughness={0.5} />
        </mesh>
      ))}
      {Array.from({ length: rows + 1 }, (_, i) => (
        <mesh key={`h${i}`} position={[0, -h / 2 + (i * h) / rows, 0.03]}>
          <boxGeometry args={[w, i === 0 || i === rows ? 0.12 : 0.045, 0.05]} />
          <meshStandardMaterial color={L.steel} metalness={0.5} roughness={0.5} />
        </mesh>
      ))}
    </group>
  );
}

/** I profilli çelik kiriş (iki başlık + gövde) */
function IBeam({ color, from, to, small }: { color: string; from: [number, number, number]; to: [number, number, number]; small?: boolean }) {
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  const len = Math.hypot(dx, dz);
  const ang = Math.atan2(dx, dz);
  const k = small ? 0.7 : 1;
  return (
    <group position={[(from[0] + to[0]) / 2, from[1], (from[2] + to[2]) / 2]} rotation-y={ang}>
      {[0.22 * k, -0.22 * k].map((y, i) => (
        <mesh key={i} position={[0, y, 0]}>
          <boxGeometry args={[0.32 * k, 0.05, len]} />
          <meshStandardMaterial color={color} metalness={0.55} roughness={0.45} />
        </mesh>
      ))}
      <mesh>
        <boxGeometry args={[0.06, 0.44 * k, len]} />
        <meshStandardMaterial color={color} metalness={0.55} roughness={0.45} />
      </mesh>
    </group>
  );
}

/** Kablodan sarkan, sıcak yanan Edison ampulü ve küçük metal şapka */
function Pendant({ theme, x, z, drop }: { theme: StudioTheme; x: number; z: number; drop: number }) {
  const L = loft(theme);
  const y = WALL_H - 0.35 - drop;
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, y + drop / 2, 0]}>
        <cylinderGeometry args={[0.012, 0.012, drop, 4]} />
        <meshBasicMaterial color={L.steel} />
      </mesh>
      <mesh position={[0, y + 0.12, 0]}>
        <coneGeometry args={[0.2, 0.22, 14, 1, true]} />
        <meshStandardMaterial color={L.steel} metalness={0.6} roughness={0.4} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, y - 0.02, 0]}>
        <sphereGeometry args={[0.08, 12, 10]} />
        <meshBasicMaterial color={theme.scene.lamp.color} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** Siyah çelik yan kirişli, ahşap basamaklı demir merdiven */
function IronStairs({ theme, x, zTop }: { theme: StudioTheme; x: number; zTop: number }) {
  const L = loft(theme);
  const n = 10;
  const run = 0.3;
  const rise = MEZZ_Y / n;
  const len = Math.hypot(n * run, MEZZ_Y);
  const ang = Math.atan2(MEZZ_Y, n * run);
  return (
    <group position={[x, 0, zTop]}>
      {Array.from({ length: n }, (_, i) => (
        <mesh key={i} position={[0, (i + 1) * rise - 0.03, n * run - (i + 0.5) * run]} castShadow receiveShadow>
          <boxGeometry args={[1.15, 0.06, 0.28]} />
          <meshStandardMaterial color={theme.scene.materials.deskTop} roughness={0.7} />
        </mesh>
      ))}
      {[-0.6, 0.6].map((sx, i) => (
        <group key={i}>
          <mesh position={[sx, MEZZ_Y / 2, (n * run) / 2]} rotation-x={ang}>
            <boxGeometry args={[0.06, 0.22, len]} />
            <meshStandardMaterial color={L.steel} metalness={0.55} roughness={0.45} />
          </mesh>
          <mesh position={[sx, MEZZ_Y / 2 + 0.95, (n * run) / 2]} rotation-x={ang}>
            <boxGeometry args={[0.04, 0.04, len]} />
            <meshStandardMaterial color={L.steel} metalness={0.6} roughness={0.4} />
          </mesh>
          {[0.15, 0.5, 0.85].map((t, k) => (
            <mesh key={k} position={[sx, MEZZ_Y * (1 - t) + 0.5, n * run * t]}>
              <boxGeometry args={[0.03, 0.95, 0.03]} />
              <meshStandardMaterial color={L.steel} metalness={0.6} roughness={0.4} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

/** Pencereden içeri düşen, toz zerreli hissi veren yarı saydam ışık huzmesi. */
function LightShaft({ color }: { color: string }) {
  const mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.05,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    [color],
  );
  return (
    <mesh position={[3.6, 2.6, 0.4]} rotation={[0, 0, -0.95]} material={mat}>
      <planeGeometry args={[8.5, 2.8]} />
    </mesh>
  );
}

/* ------------------------------ Avlu: ağaç + yuvarlak ortak masa ------------------------------ */

function Atrium({ theme, plan }: { theme: StudioTheme; plan: Plan }) {
  const L = loft(theme);
  const m = theme.scene.materials;
  const { x, z, r } = plan.atrium;
  const sway = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (sway.current) sway.current.rotation.z = Math.sin(clock.elapsedTime * 0.35) * 0.012;
  });
  const leaves = useMemo(() => {
    const out: { p: [number, number, number]; s: number; c: string }[] = [];
    const rand = (() => {
      let s = 77;
      return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
    })();
    const greens = [L.foliage, m.plant, "#6f8f45", "#4d6a34"];
    for (let i = 0; i < 46; i++) {
      const a = rand() * Math.PI * 2;
      const rad = 0.6 + rand() * 2.6;
      const y = 4.6 + rand() * 3.1 - rad * 0.25;
      out.push({ p: [Math.cos(a) * rad, y, Math.sin(a) * rad], s: 0.55 + rand() * 0.6, c: greens[i % greens.length] });
    }
    return out;
  }, [L.foliage, m.plant]);
  const tableR = Math.min(2.3, r - 0.5);
  return (
    <group position={[x, 0, z]}>
      {/* yuvarlak kilim */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.012, 0]} receiveShadow>
        <circleGeometry args={[r, 48]} />
        <meshStandardMaterial color={m.rug} roughness={1} transparent opacity={0.7} />
      </mesh>
      {/* yuvarlak ortak masa, gövde ortasından geçer */}
      <mesh position={[0, 0.76, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[tableR, tableR, 0.08, 48]} />
        <meshStandardMaterial color={m.deskTop} roughness={0.55} />
      </mesh>
      <mesh position={[0, 0.38, 0]}>
        <cylinderGeometry args={[tableR * 0.55, tableR * 0.6, 0.74, 24, 1, true]} />
        <meshStandardMaterial color={L.steel} metalness={0.4} roughness={0.6} side={THREE.DoubleSide} />
      </mesh>
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        const rr = tableR + 0.45;
        return (
          <group key={i} position={[Math.cos(a) * rr, 0, Math.sin(a) * rr]}>
            <mesh position={[0, 0.5, 0]} castShadow>
              <cylinderGeometry args={[0.2, 0.2, 0.07, 14]} />
              <meshStandardMaterial color={i % 3 ? m.chair : theme.ui.ochre} roughness={0.8} />
            </mesh>
            <mesh position={[0, 0.25, 0]}>
              <cylinderGeometry args={[0.03, 0.08, 0.5, 6]} />
              <meshStandardMaterial color={L.steel} metalness={0.5} />
            </mesh>
          </group>
        );
      })}
      {/* masadaki kahve fincanları ve eskiz kâğıtları */}
      {[0, 1.7, 3.4, 5].map((a, i) => (
        <mesh key={i} position={[Math.cos(a) * tableR * 0.75, 0.84, Math.sin(a) * tableR * 0.75]} rotation-y={a}>
          <boxGeometry args={[0.36, 0.01, 0.26]} />
          <meshStandardMaterial color={m.paper} roughness={1} />
        </mesh>
      ))}
      {/* Ağaç: gövde, dallar, yaprak kümeleri (asma kat hizasını aşar) */}
      <group ref={sway}>
        <mesh position={[0, 2.2, 0]} castShadow>
          <cylinderGeometry args={[0.22, 0.42, 4.4, 10]} />
          <meshStandardMaterial color="#5a4030" roughness={0.95} />
        </mesh>
        {[
          [0.6, 4.6, 0.2, -0.7, 0.3],
          [-0.5, 4.9, -0.3, 0.6, -0.5],
          [0.1, 5.4, 0.6, 0.2, 0.9],
          [-0.2, 5.1, -0.7, -0.3, -0.9],
        ].map(([bx, by, bz, rz, rx], i) => (
          <mesh key={i} position={[bx, by, bz]} rotation={[rx, 0, rz]} castShadow>
            <cylinderGeometry args={[0.07, 0.16, 1.9, 7]} />
            <meshStandardMaterial color="#5a4030" roughness={0.95} />
          </mesh>
        ))}
        {leaves.map((l, i) => (
          <mesh key={i} position={l.p} castShadow>
            <icosahedronGeometry args={[l.s, 0]} />
            <meshStandardMaterial color={l.c} roughness={0.85} flatShading />
          </mesh>
        ))}
      </group>
      {/* ağacın dibinde tuğla saksı halkası */}
      <mesh position={[0, 0.82, 0]}>
        <torusGeometry args={[0.55, 0.06, 8, 24]} />
        <meshStandardMaterial color={L.brick} roughness={0.9} />
      </mesh>
      <pointLight position={[0, 3.1, 0]} color={theme.scene.lamp.color} intensity={theme.scene.lamp.intensity * 0.9} distance={7} decay={1.6} />
    </group>
  );
}

/* ------------------------------ Boş köşeler: dinlenme ve prodüksiyon ------------------------------ */

function Corner({ theme, c }: { theme: StudioTheme; c: Plan["corners"][number] }) {
  const m = theme.scene.materials;
  const L = loft(theme);
  if (c.kind === "lounge") {
    return (
      <group position={[c.x, 0, c.z]}>
        <mesh rotation-x={-Math.PI / 2} rotation-z={0.12} position={[0, 0.012, 0]} receiveShadow>
          <planeGeometry args={[c.w - 2.2, c.d - 2.4]} />
          <meshStandardMaterial color={theme.ui.sage} roughness={1} transparent opacity={0.6} />
        </mesh>
        <Sofa x={-0.6} z={-1.2} rot={0.1} color="#7a3b2c" theme={theme} />
        <Armchair x={2.0} z={0.4} rot={-1.2} color={theme.ui.ochre} theme={theme} />
        <mesh position={[0.2, 0.3, 0.2]} castShadow>
          <cylinderGeometry args={[0.6, 0.6, 0.06, 24]} />
          <meshStandardMaterial color={m.deskTop} roughness={0.6} />
        </mesh>
        <mesh position={[0.2, 0.15, 0.2]}>
          <cylinderGeometry args={[0.05, 0.05, 0.3, 8]} />
          <meshStandardMaterial color={L.steel} />
        </mesh>
        <FloorLamp x={-2.6} z={-1.4} theme={theme} />
        <Bookshelf x={-c.w / 2 + 0.8} z={c.d / 2 - 1.2} theme={theme} seed={4} rot={Math.PI / 2} />
        <Plant x={2.8} z={-2.0} color={L.foliage} big />
        <Plant x={-3.0} z={2.2} color={m.plant} />
      </group>
    );
  }
  return (
    <group position={[c.x, 0, c.z]}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.012, 0]} receiveShadow>
        <planeGeometry args={[c.w - 2.4, c.d - 2.6]} />
        <meshStandardMaterial color="#2c2a28" roughness={1} transparent opacity={0.55} />
      </mesh>
      <Softbox x={-2.4} z={-1.6} rot={0.7} theme={theme} />
      <Softbox x={2.4} z={-1.4} rot={-0.7} theme={theme} />
      <CameraRig x={0} z={1.4} theme={theme} />
      <MonitorWall x={2.6} z={1.6} rot={-0.9} theme={theme} />
      <Armchair x={-0.2} z={-1.6} rot={0} color="#3d4a52" theme={theme} />
      <Bookshelf x={-c.w / 2 + 0.8} z={0.8} theme={theme} seed={8} rot={Math.PI / 2} />
      <Plant x={-3.0} z={2.3} color={L.foliage} big />
    </group>
  );
}

/* ------------------------------ Departman köşesi ------------------------------ */

function Room({
  room,
  theme,
  statuses,
  selectedAgentId,
  onSelectAgent,
  hoverId,
  onHover,
  highlight,
  focusRooms,
}: Props & { room: RoomSpot; hoverId: string | null; onHover: (id: string | null) => void }) {
  const m = theme.scene.materials;
  const deptColor = theme.departments[room.dept.id] ?? m.rug;
  const busy = room.desks.some((d) => statuses[d.agent.id] && statuses[d.agent.id] !== "idle");
  const lit = !!highlight?.includes(room.dept.id);
  const featured = !!focusRooms?.includes(room.dept.id);
  // Önizlemede lamba yumuşakça parlar (her karede hedefe doğru)
  const lamp = useRef<THREE.PointLight>(null);
  const rug = useRef<THREE.MeshStandardMaterial>(null);
  const base = theme.scene.lamp.intensity * (busy ? 1.4 : featured ? 1.2 : 1);
  useFrame((_, dt) => {
    const k = 1 - Math.exp(-dt * 4);
    if (lamp.current) lamp.current.intensity += ((lit ? base * 2.6 : base) - lamp.current.intensity) * k;
    if (rug.current) rug.current.opacity += ((lit ? 0.9 : 0.5) - rug.current.opacity) * k;
  });
  const round = !room.upper && room.dept.id.length % 2 === 0;
  const tilt = ((room.dept.id.charCodeAt(0) % 5) - 2) * 0.05;

  return (
    <group position={[0, room.y, 0]}>
      {/* Kilim: departmanın rengi; köşeye göre yuvarlak ya da hafif çapraz */}
      <mesh position={[room.x, 0.012, room.z + 0.2]} rotation-x={-Math.PI / 2} rotation-z={round ? 0 : tilt} receiveShadow>
        {round ? <circleGeometry args={[Math.min(room.w, room.d) / 2 - 0.5, 40]} /> : <planeGeometry args={[room.w - 1.4, room.d - 1.6]} />}
        <meshStandardMaterial ref={rug} color={deptColor} roughness={1} transparent opacity={0.5} />
      </mesh>

      <pointLight
        ref={lamp}
        position={[room.x, 2.6, room.z + 0.3]}
        color={theme.scene.lamp.color}
        intensity={base}
        distance={theme.scene.lamp.distance + room.w * 0.4}
        decay={1.6}
      />

      <DeptKit room={room} theme={theme} />

      {room.desks.map((d) => (
        <Desk
          key={d.agent.id}
          spot={d}
          theme={theme}
          variant={deskVariant(room.dept.id)}
          status={statuses[d.agent.id] ?? "idle"}
          selected={selectedAgentId === d.agent.id}
          hover={hoverId === d.agent.id}
          onHover={(h) => onHover(h ? d.agent.id : null)}
          onSelect={() => onSelectAgent(d.agent.id)}
        />
      ))}
    </group>
  );
}

type DeskVariant = "drafting" | "monitor" | "typewriter" | "laptop";
function deskVariant(dept: string): DeskVariant {
  if (/visual|anim|gorsel|art/.test(dept)) return "drafting";
  if (/audio|ses|music|service|tech|servis/.test(dept)) return "monitor";
  if (/writer|senaryo|edebiyat/.test(dept)) return "typewriter";
  return "laptop";
}

/** Departmana özgü köşe eşyaları: masalar aynı kalırken mekân karakter kazanır */
function DeptKit({ room, theme }: { room: RoomSpot; theme: StudioTheme }) {
  const m = theme.scene.materials;
  const L = loft(theme);
  const id = room.dept.id;
  const bx = room.x - room.w / 2;
  const fz = room.z - room.d / 2;
  if (room.upper) {
    return (
      <group>
        <mesh position={[room.x, 0.74, room.z - 0.9]} castShadow receiveShadow>
          <cylinderGeometry args={[1.0, 1.0, 0.07, 32]} />
          <meshStandardMaterial color={m.deskTop} roughness={0.55} />
        </mesh>
        <mesh position={[room.x, 0.37, room.z - 0.9]}>
          <cylinderGeometry args={[0.08, 0.25, 0.74, 10]} />
          <meshStandardMaterial color={L.steel} />
        </mesh>
        <Whiteboard x={room.x - room.w * 0.32} z={fz + 0.5} rot={0.25} theme={theme} />
        <Plant x={room.x + room.w / 2 - 0.6} z={fz + 0.6} color={L.foliage} big />
        <Armchair x={room.x + room.w * 0.3} z={fz + 0.9} rot={-0.5} color={theme.ui.ochre} theme={theme} />
      </group>
    );
  }
  if (/writer/.test(id))
    return (
      <group>
        <Bookshelf x={bx + 0.7} z={fz + 0.5} theme={theme} seed={3} tall />
        <Bookshelf x={bx + 2.0} z={fz + 0.5} theme={theme} seed={5} tall />
        <Armchair x={room.x + room.w / 2 - 1.0} z={fz + 1.0} rot={-0.6} color="#6b3a2a" theme={theme} />
        <FloorLamp x={room.x + room.w / 2 - 0.4} z={fz + 0.4} theme={theme} />
      </group>
    );
  if (/visual/.test(id))
    return (
      <group>
        <Easel x={bx + 0.9} z={fz + 0.9} rot={0.5} theme={theme} hue={0} />
        <Easel x={room.x + room.w / 2 - 0.9} z={fz + 0.9} rot={-0.5} theme={theme} hue={1} />
        <Plant x={room.x} z={fz + 0.5} color={L.foliage} />
      </group>
    );
  if (/magazine/.test(id))
    return (
      <group>
        <mesh position={[room.x, 0.9, fz + 0.65]} castShadow receiveShadow>
          <boxGeometry args={[room.w * 0.55, 0.07, 0.9]} />
          <meshStandardMaterial color={m.deskTop} roughness={0.6} />
        </mesh>
        {[-0.4, -0.15, 0.15, 0.4].map((f, i) => (
          <mesh key={i} position={[room.x + f * room.w * 0.55, 0.97 + (i % 2) * 0.03, fz + 0.65]} rotation-y={f}>
            <boxGeometry args={[0.45, 0.06 + (i % 2) * 0.06, 0.32]} />
            <meshStandardMaterial color={i % 2 ? m.paper : theme.ui.ochre} roughness={1} />
          </mesh>
        ))}
        {[-0.26, 0.26].map((f, i) => (
          <mesh key={`l${i}`} position={[room.x + f * room.w, 0.45, fz + 0.65]}>
            <boxGeometry args={[0.07, 0.9, 0.8]} />
            <meshStandardMaterial color={L.steel} />
          </mesh>
        ))}
        <Bookshelf x={room.x + room.w / 2 - 0.7} z={fz + 0.5} theme={theme} seed={7} />
      </group>
    );
  if (/audio/.test(id))
    return (
      <group>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[room.x + s * (room.w / 2 - 0.7), 0.75, fz + 0.55]} castShadow>
            <boxGeometry args={[0.6, 1.5, 0.5]} />
            <meshStandardMaterial color="#1f1b18" roughness={0.7} />
          </mesh>
        ))}
        {[-1, 1].flatMap((s) =>
          [0.45, 1.05].map((y) => (
            <mesh key={`${s}${y}`} position={[room.x + s * (room.w / 2 - 0.7), y, fz + 0.81]} rotation-x={Math.PI / 2}>
              <cylinderGeometry args={[y > 1 ? 0.1 : 0.2, y > 1 ? 0.1 : 0.2, 0.02, 20]} />
              <meshStandardMaterial color="#3a332d" metalness={0.3} />
            </mesh>
          )),
        )}
        {/* akustik paneller */}
        {[-0.5, 0, 0.5].map((f, i) => (
          <mesh key={`p${i}`} position={[room.x + f * 1.4, 1.5, fz + 0.32]}>
            <boxGeometry args={[0.6, 1.0, 0.08]} />
            <meshStandardMaterial color={i === 1 ? theme.ui.ochre : "#4b3f36"} roughness={1} />
          </mesh>
        ))}
      </group>
    );
  if (/production/.test(id))
    return (
      <group>
        <Whiteboard x={room.x - 1.2} z={fz + 0.6} rot={0.15} theme={theme} />
        <Whiteboard x={room.x + 1.6} z={fz + 0.8} rot={-0.3} theme={theme} />
        <Plant x={room.x + room.w / 2 - 0.6} z={fz + 0.6} color={L.foliage} big />
      </group>
    );
  if (/service/.test(id))
    return (
      <group>
        <ServerRack x={bx + 0.7} z={fz + 0.5} theme={theme} />
        <ServerRack x={bx + 1.5} z={fz + 0.5} theme={theme} />
        <Plant x={room.x + room.w / 2 - 0.6} z={fz + 0.6} color={L.foliage} />
      </group>
    );
  return (
    <group>
      <Bookshelf x={bx + 0.8} z={fz + 0.5} theme={theme} seed={room.dept.id.length} />
      <Plant x={room.x + room.w / 2 - 0.6} z={fz + 0.6} color={L.foliage} />
    </group>
  );
}

/* ------------------------------ Eşyalar ------------------------------ */

function Bookshelf({ x, z, theme, seed, rot = 0, tall }: { x: number; z: number; theme: StudioTheme; seed: number; rot?: number; tall?: boolean }) {
  const m = theme.scene.materials;
  const L = loft(theme);
  const shelves = tall ? 5 : 3;
  const books = useMemo(() => {
    const palette = [m.rug, m.plant, m.paper, theme.ui.ochre, m.windowFrame, theme.ui.sage, "#a33a2c"];
    const out: { x: number; y: number; h: number; c: string }[] = [];
    let s = seed * 9301 + 49297;
    const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    for (let shelf = 0; shelf < shelves; shelf++)
      for (let i = 0; i < 6; i++) if (r() > 0.12) out.push({ x: -0.45 + i * 0.17 + r() * 0.03, y: 0.3 + shelf * 0.55, h: 0.3 + r() * 0.16, c: palette[Math.floor(r() * palette.length)] });
    return out;
  }, [m, theme.ui, seed, shelves]);
  const H = shelves * 0.55 + 0.1;
  return (
    <group position={[x, 0, z]} rotation-y={rot}>
      {/* siyah çelik iskelet + ahşap raflar */}
      {[-0.6, 0.6].map((sx) => (
        <mesh key={sx} position={[sx, H / 2, 0]} castShadow>
          <boxGeometry args={[0.04, H, 0.36]} />
          <meshStandardMaterial color={L.steel} metalness={0.5} />
        </mesh>
      ))}
      {Array.from({ length: shelves + 1 }, (_, i) => (
        <mesh key={i} position={[0, 0.08 + i * 0.55, 0]} receiveShadow>
          <boxGeometry args={[1.22, 0.04, 0.36]} />
          <meshStandardMaterial color={m.deskTop} roughness={0.7} />
        </mesh>
      ))}
      {books.map((b, i) => (
        <mesh key={i} position={[b.x, b.y + b.h / 2 - 0.2, 0.02]}>
          <boxGeometry args={[0.13, b.h, 0.24]} />
          <meshStandardMaterial color={b.c} roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

function Plant({ x, z, color, big }: { x: number; z: number; color: string; big?: boolean }) {
  const k = big ? 1.7 : 1;
  return (
    <group position={[x, 0, z]} scale={k}>
      <mesh position={[0, 0.22, 0]} castShadow>
        <cylinderGeometry args={[0.2, 0.15, 0.44, 12]} />
        <meshStandardMaterial color="#9a5a3a" roughness={0.9} />
      </mesh>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <mesh key={i} position={[Math.cos(i * 1.3) * 0.14, 0.6 + i * 0.1, Math.sin(i * 1.3) * 0.14]} castShadow>
          <icosahedronGeometry args={[0.24 - i * 0.02, 0]} />
          <meshStandardMaterial color={color} roughness={0.85} flatShading />
        </mesh>
      ))}
    </group>
  );
}

function Sofa({ x, z, rot, color, theme }: { x: number; z: number; rot: number; color: string; theme: StudioTheme }) {
  const L = loft(theme);
  return (
    <group position={[x, 0, z]} rotation-y={rot}>
      <mesh position={[0, 0.3, 0]} castShadow>
        <boxGeometry args={[2.4, 0.32, 0.9]} />
        <meshStandardMaterial color={color} roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.65, -0.38]} castShadow>
        <boxGeometry args={[2.4, 0.5, 0.2]} />
        <meshStandardMaterial color={color} roughness={0.9} />
      </mesh>
      {[-1.15, 1.15].map((ax) => (
        <mesh key={ax} position={[ax, 0.5, 0]} castShadow>
          <boxGeometry args={[0.18, 0.4, 0.9]} />
          <meshStandardMaterial color={color} roughness={0.9} />
        </mesh>
      ))}
      <mesh position={[0, 0.07, 0]}>
        <boxGeometry args={[2.3, 0.14, 0.8]} />
        <meshStandardMaterial color={L.steel} />
      </mesh>
    </group>
  );
}

function Armchair({ x, z, rot, color, theme }: { x: number; z: number; rot: number; color: string; theme: StudioTheme }) {
  const L = loft(theme);
  return (
    <group position={[x, 0, z]} rotation-y={rot}>
      <mesh position={[0, 0.32, 0]} castShadow>
        <boxGeometry args={[0.85, 0.3, 0.8]} />
        <meshStandardMaterial color={color} roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.72, -0.34]} rotation-x={-0.15} castShadow>
        <boxGeometry args={[0.85, 0.6, 0.14]} />
        <meshStandardMaterial color={color} roughness={0.85} />
      </mesh>
      {[-0.42, 0.42].map((ax) => (
        <mesh key={ax} position={[ax, 0.5, 0]}>
          <boxGeometry args={[0.1, 0.3, 0.75]} />
          <meshStandardMaterial color={color} roughness={0.85} />
        </mesh>
      ))}
      {[-0.35, 0.35].flatMap((lx) =>
        [-0.3, 0.3].map((lz) => (
          <mesh key={`${lx}${lz}`} position={[lx, 0.09, lz]}>
            <cylinderGeometry args={[0.025, 0.02, 0.18, 6]} />
            <meshStandardMaterial color={L.steel} />
          </mesh>
        )),
      )}
    </group>
  );
}

function FloorLamp({ x, z, theme }: { x: number; z: number; theme: StudioTheme }) {
  const L = loft(theme);
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.03, 0]}>
        <cylinderGeometry args={[0.18, 0.2, 0.05, 16]} />
        <meshStandardMaterial color={L.steel} metalness={0.5} />
      </mesh>
      <mesh position={[0, 0.85, 0]}>
        <cylinderGeometry args={[0.015, 0.015, 1.7, 6]} />
        <meshStandardMaterial color={L.steel} />
      </mesh>
      <mesh position={[0, 1.75, 0]}>
        <cylinderGeometry args={[0.16, 0.26, 0.3, 16, 1, true]} />
        <meshStandardMaterial color={theme.scene.materials.paper} emissive={theme.scene.lamp.color} emissiveIntensity={0.7} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

const CANVAS_COLORS = [
  ["#c8322a", "#e0a23a", "#2f4f5c"],
  ["#3e8a8a", "#e8dcc4", "#8c4a32"],
];
function Easel({ x, z, rot, theme, hue }: { x: number; z: number; rot: number; theme: StudioTheme; hue: number }) {
  const m = theme.scene.materials;
  const [a, b, c] = CANVAS_COLORS[hue % CANVAS_COLORS.length];
  return (
    <group position={[x, 0, z]} rotation-y={rot}>
      {[-0.32, 0.32].map((lx) => (
        <mesh key={lx} position={[lx, 0.95, 0]} rotation-z={lx > 0 ? -0.12 : 0.12}>
          <boxGeometry args={[0.05, 1.9, 0.05]} />
          <meshStandardMaterial color={m.desk} />
        </mesh>
      ))}
      <mesh position={[0, 0.85, -0.4]} rotation-x={0.35}>
        <boxGeometry args={[0.05, 1.8, 0.05]} />
        <meshStandardMaterial color={m.desk} />
      </mesh>
      <mesh position={[0, 1.3, 0.05]} rotation-x={-0.12}>
        <boxGeometry args={[0.95, 0.75, 0.04]} />
        <meshStandardMaterial color={m.paper} />
      </mesh>
      {/* tuvaldeki soyut lekeler */}
      <mesh position={[-0.18, 1.38, 0.08]} rotation-x={-0.12}>
        <circleGeometry args={[0.2, 20]} />
        <meshStandardMaterial color={a} />
      </mesh>
      <mesh position={[0.2, 1.22, 0.08]} rotation-x={-0.12}>
        <planeGeometry args={[0.35, 0.22]} />
        <meshStandardMaterial color={b} />
      </mesh>
      <mesh position={[0.05, 1.5, 0.081]} rotation-x={-0.12}>
        <planeGeometry args={[0.6, 0.05]} />
        <meshStandardMaterial color={c} />
      </mesh>
    </group>
  );
}

const POSTIT = ["#f2d14b", "#f08a6c", "#8fd0c2", "#f5a9c8", "#b7e07a"];
function Whiteboard({ x, z, rot, theme }: { x: number; z: number; rot: number; theme: StudioTheme }) {
  const L = loft(theme);
  const notes = useMemo(() => {
    const out: { x: number; y: number; c: string; r: number }[] = [];
    let s = Math.round((x + 50) * 100);
    const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    for (let i = 0; i < 14; i++) out.push({ x: -0.75 + r() * 1.5, y: -0.4 + r() * 0.8, c: POSTIT[i % POSTIT.length], r: (r() - 0.5) * 0.3 });
    return out;
  }, [x]);
  return (
    <group position={[x, 0, z]} rotation-y={rot}>
      {[-0.95, 0.95].map((lx) => (
        <mesh key={lx} position={[lx, 0.85, 0]}>
          <boxGeometry args={[0.05, 1.7, 0.05]} />
          <meshStandardMaterial color={L.steel} metalness={0.5} />
        </mesh>
      ))}
      <mesh position={[0, 1.4, 0]} castShadow>
        <boxGeometry args={[1.9, 1.1, 0.04]} />
        <meshStandardMaterial color="#f3f1ea" roughness={0.4} />
      </mesh>
      {notes.map((n, i) => (
        <mesh key={i} position={[n.x, 1.4 + n.y, 0.025]} rotation-z={n.r}>
          <planeGeometry args={[0.16, 0.16]} />
          <meshStandardMaterial color={n.c} roughness={0.9} />
        </mesh>
      ))}
      {/* çizilmiş akış okları */}
      <mesh position={[0, 1.4, 0.022]} rotation-z={0.1}>
        <planeGeometry args={[1.2, 0.015]} />
        <meshBasicMaterial color="#2a2a2a" />
      </mesh>
    </group>
  );
}

function Softbox({ x, z, rot, theme }: { x: number; z: number; rot: number; theme: StudioTheme }) {
  const L = loft(theme);
  return (
    <group position={[x, 0, z]} rotation-y={rot}>
      {[0, 2.1, 4.2].map((a) => (
        <mesh key={a} position={[Math.cos(a) * 0.3, 0.3, Math.sin(a) * 0.3]} rotation={[Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5]}>
          <boxGeometry args={[0.03, 0.7, 0.03]} />
          <meshStandardMaterial color={L.steel} />
        </mesh>
      ))}
      <mesh position={[0, 1.15, 0]}>
        <cylinderGeometry args={[0.025, 0.025, 1.4, 6]} />
        <meshStandardMaterial color={L.steel} />
      </mesh>
      <group position={[0, 1.9, 0]} rotation-x={0.25}>
        <mesh>
          <boxGeometry args={[0.9, 0.65, 0.5]} />
          <meshStandardMaterial color="#141210" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0, 0.26]}>
          <planeGeometry args={[0.84, 0.6]} />
          <meshBasicMaterial color="#fff4e0" toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

function CameraRig({ x, z, theme }: { x: number; z: number; theme: StudioTheme }) {
  const L = loft(theme);
  return (
    <group position={[x, 0, z]} rotation-y={Math.PI}>
      {[0, 2.1, 4.2].map((a) => (
        <mesh key={a} position={[Math.cos(a) * 0.25, 0.55, Math.sin(a) * 0.25]} rotation={[Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3]}>
          <boxGeometry args={[0.03, 1.15, 0.03]} />
          <meshStandardMaterial color={L.steel} />
        </mesh>
      ))}
      <mesh position={[0, 1.25, 0.05]}>
        <boxGeometry args={[0.32, 0.26, 0.5]} />
        <meshStandardMaterial color="#1a1816" metalness={0.3} roughness={0.5} />
      </mesh>
      <mesh position={[0, 1.27, 0.38]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.1, 0.12, 0.25, 16]} />
        <meshStandardMaterial color="#0f0e0d" metalness={0.4} />
      </mesh>
    </group>
  );
}

function MonitorWall({ x, z, rot, theme }: { x: number; z: number; rot: number; theme: StudioTheme }) {
  const L = loft(theme);
  return (
    <group position={[x, 0, z]} rotation-y={rot}>
      <mesh position={[0, 0.75, 0]}>
        <boxGeometry args={[0.06, 1.5, 0.06]} />
        <meshStandardMaterial color={L.steel} />
      </mesh>
      {[
        [-0.42, 1.45],
        [0.42, 1.45],
        [0, 1.95],
      ].map(([mx, my], i) => (
        <group key={i} position={[mx, my, 0]}>
          <mesh>
            <boxGeometry args={[0.8, 0.48, 0.05]} />
            <meshStandardMaterial color="#111" />
          </mesh>
          <mesh position={[0, 0, 0.03]}>
            <planeGeometry args={[0.74, 0.42]} />
            <meshBasicMaterial color={["#e0a23a", "#3e8a8a", "#c8322a"][i]} toneMapped={false} transparent opacity={0.75} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function ServerRack({ x, z, theme }: { x: number; z: number; theme: StudioTheme }) {
  const L = loft(theme);
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.95, 0]} castShadow>
        <boxGeometry args={[0.7, 1.9, 0.6]} />
        <meshStandardMaterial color={L.steel} metalness={0.5} roughness={0.5} />
      </mesh>
      {Array.from({ length: 8 }, (_, i) => (
        <mesh key={i} position={[0.2, 0.35 + i * 0.2, 0.31]}>
          <planeGeometry args={[0.05, 0.03]} />
          <meshBasicMaterial color={i % 3 ? "#7bd88f" : "#e0a23a"} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

/* ------------------------------ Masa + Ajan ------------------------------ */

function Desk({
  spot,
  theme,
  variant,
  status,
  selected,
  hover,
  onHover,
  onSelect,
}: {
  spot: DeskSpot;
  theme: StudioTheme;
  variant: DeskVariant;
  status: AgentStatus;
  selected: boolean;
  hover: boolean;
  onHover: (h: boolean) => void;
  onSelect: () => void;
}) {
  const m = theme.scene.materials;
  const deptColor = theme.departments[spot.agent.department] ?? theme.ui.accent;
  const deskTex = useMemo(() => {
    const t = woodPlanks(m.deskTop, m.desk, { planks: 4, seed: spot.agent.id.length + 2, size: 256 });
    t.repeat.set(1, 0.6);
    return t;
  }, [m.deskTop, m.desk, spot.agent.id]);

  useEffect(() => {
    if (!hover) return;
    document.body.style.cursor = "pointer";
    return () => {
      document.body.style.cursor = "";
    };
  }, [hover]);

  return (
    <group
      position={[spot.x, 0, spot.z]}
      rotation-y={spot.rot}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(true);
      }}
      onPointerOut={() => onHover(false)}
    >
      {/* Seçim halkası */}
      {(selected || hover) && (
        <mesh rotation-x={-Math.PI / 2} position={[0, 0.02, -0.3]}>
          <ringGeometry args={[0.95, 1.08, 48]} />
          <meshBasicMaterial color={selected ? theme.ui.accent : theme.ui.paper} transparent opacity={selected ? 0.95 : 0.5} />
        </mesh>
      )}

      {/* Masa (çizim masası eğik) */}
      <mesh position={[0, variant === "drafting" ? 0.86 : 0.74, variant === "drafting" ? 0.05 : 0]} rotation-x={variant === "drafting" ? -0.32 : 0} castShadow receiveShadow>
        <boxGeometry args={[1.55, 0.07, 0.8]} />
        <meshStandardMaterial map={deskTex} roughness={0.55} />
      </mesh>
      <DeskTool variant={variant} theme={theme} />
      {[
        [-0.7, -0.33],
        [0.7, -0.33],
        [-0.7, 0.33],
        [0.7, 0.33],
      ].map(([lx, lz], i) => (
        <mesh key={i} position={[lx, 0.36, lz]} castShadow>
          <boxGeometry args={[0.06, 0.72, 0.06]} />
          <meshStandardMaterial color={m.desk} />
        </mesh>
      ))}
      {/* Kâğıtlar ve defter */}
      <mesh position={[0.25, variant === "drafting" ? 0.9 : 0.785, 0.08]} rotation-x={variant === "drafting" ? -0.32 : 0} rotation-y={0.18} receiveShadow>
        <boxGeometry args={[0.42, 0.012, 0.3]} />
        <meshStandardMaterial color={m.paper} roughness={1} />
      </mesh>
      <mesh position={[-0.18, 0.79, 0.12]} rotation-y={-0.3}>
        <boxGeometry args={[0.3, 0.03, 0.22]} />
        <meshStandardMaterial color={deptColor} roughness={0.9} />
      </mesh>
      {/* Masa lambası */}
      <group position={[-0.55, 0.78, -0.22]}>
        <mesh position={[0, 0.02, 0]}>
          <cylinderGeometry args={[0.09, 0.11, 0.04, 16]} />
          <meshStandardMaterial color={m.windowFrame} metalness={0.4} roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.22, 0]}>
          <cylinderGeometry args={[0.012, 0.012, 0.4, 6]} />
          <meshStandardMaterial color={m.windowFrame} />
        </mesh>
        <LampHead status={status} theme={theme} />
      </group>

      {/* Sandalye */}
      <group position={[0, 0, -0.75]}>
        <mesh position={[0, 0.45, 0]} castShadow>
          <boxGeometry args={[0.55, 0.06, 0.5]} />
          <meshStandardMaterial color={m.chair} />
        </mesh>
        <mesh position={[0, 0.8, -0.24]} castShadow>
          <boxGeometry args={[0.55, 0.65, 0.06]} />
          <meshStandardMaterial color={m.chair} />
        </mesh>
        {[
          [-0.23, -0.2],
          [0.23, -0.2],
          [-0.23, 0.2],
          [0.23, 0.2],
        ].map(([lx, lz], i) => (
          <mesh key={i} position={[lx, 0.22, lz]}>
            <boxGeometry args={[0.04, 0.44, 0.04]} />
            <meshStandardMaterial color={m.chair} />
          </mesh>
        ))}
      </group>

      <Figure color={deptColor} skin={m.skin} status={status} theme={theme} />

    </group>
  );
}

/** Masanın üstündeki iş aleti: monitör, daktilo, dizüstü (çizim masasında yok) */
function DeskTool({ variant, theme }: { variant: DeskVariant; theme: StudioTheme }) {
  const L = loft(theme);
  if (variant === "monitor")
    return (
      <group position={[0.1, 0.78, 0.22]}>
        <mesh position={[0, 0.06, 0]}>
          <boxGeometry args={[0.2, 0.03, 0.14]} />
          <meshStandardMaterial color={L.steel} />
        </mesh>
        <mesh position={[0, 0.32, 0]}>
          <boxGeometry args={[0.78, 0.44, 0.04]} />
          <meshStandardMaterial color="#121110" />
        </mesh>
        <mesh position={[0, 0.32, -0.025]} rotation-y={Math.PI}>
          <planeGeometry args={[0.72, 0.38]} />
          <meshBasicMaterial color="#3e8a8a" toneMapped={false} transparent opacity={0.8} />
        </mesh>
      </group>
    );
  if (variant === "typewriter")
    return (
      <group position={[0.05, 0.8, 0.12]}>
        <mesh>
          <boxGeometry args={[0.42, 0.1, 0.3]} />
          <meshStandardMaterial color="#2b2622" metalness={0.3} roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.1, 0.1]} rotation-x={-0.4}>
          <boxGeometry args={[0.3, 0.16, 0.01]} />
          <meshStandardMaterial color={theme.scene.materials.paper} />
        </mesh>
      </group>
    );
  if (variant === "laptop")
    return (
      <group position={[0.05, 0.78, 0.05]}>
        <mesh>
          <boxGeometry args={[0.42, 0.015, 0.3]} />
          <meshStandardMaterial color="#8d8a86" metalness={0.6} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.14, 0.15]} rotation-x={0.25}>
          <boxGeometry args={[0.42, 0.28, 0.01]} />
          <meshStandardMaterial color="#8d8a86" metalness={0.6} roughness={0.35} />
        </mesh>
      </group>
    );
  return null;
}

/**
 * Masa lambası başlığı + masaya düşen sıcak ışık havuzu.
 * Gerçek ışık eklemek yerine (zayıf GPU dostu) emissive başlık ve katkılı (additive) bir ışık lekesi kullanılır:
 * ajan düşünürken/yazarken yumuşakça yanar, hafifçe titrer; bitince söner.
 */
const glowTexture = (() => {
  let tex: THREE.CanvasTexture | null = null;
  return () => {
    if (tex) return tex;
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, "rgba(255,255,255,0.95)");
    grd.addColorStop(0.35, "rgba(255,255,255,0.45)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    tex = new THREE.CanvasTexture(c);
    return tex;
  };
})();

function LampHead({ status, theme }: { status: AgentStatus; theme: StudioTheme }) {
  const head = useRef<THREE.MeshStandardMaterial>(null);
  const pool = useRef<THREE.MeshBasicMaterial>(null);
  const bulb = useRef<THREE.MeshBasicMaterial>(null);
  const level = useRef(0);
  const tex = useMemo(() => glowTexture(), []);
  const target = status === "working" ? 1 : status === "thinking" ? 0.75 : status === "waiting_approval" ? 0.45 : status === "done" ? 0.55 : 0;
  useFrame(({ clock }, dt) => {
    level.current += (target - level.current) * Math.min(1, dt * 2.2);
    const t = clock.elapsedTime;
    const flicker = status === "working" ? 1 + Math.sin(t * 9.1) * 0.04 + Math.sin(t * 23.7) * 0.03 : 1;
    const l = level.current * flicker;
    if (head.current) head.current.emissiveIntensity = 0.45 + l * 1.6;
    if (pool.current) pool.current.opacity = l * 0.55;
    if (bulb.current) bulb.current.opacity = 0.25 + l * 0.75;
  });
  return (
    <>
      <mesh position={[0.05, 0.42, 0.04]} rotation-x={0.5}>
        <coneGeometry args={[0.12, 0.16, 16, 1, true]} />
        <meshStandardMaterial ref={head} color={theme.ui.ochre} emissive={theme.scene.lamp.color} emissiveIntensity={0.45} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0.07, 0.37, 0.08]}>
        <sphereGeometry args={[0.035, 10, 8]} />
        <meshBasicMaterial ref={bulb} color={theme.scene.lamp.color} transparent opacity={0.25} toneMapped={false} />
      </mesh>
      {/* Masaya düşen ışık havuzu */}
      <mesh rotation-x={-Math.PI / 2} position={[0.45, 0.016, 0.18]}>
        <planeGeometry args={[1.5, 1.1]} />
        <meshBasicMaterial
          ref={pool}
          map={tex}
          color={theme.scene.lamp.color}
          transparent
          opacity={0}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
    </>
  );
}

/** Masada oturan stilize figür + başının üstünde canlı durum feneri. */
function Figure({ color, skin, status, theme }: { color: string; skin: string; status: AgentStatus; theme: StudioTheme }) {
  const body = useRef<THREE.Group>(null);
  const orb = useRef<THREE.Mesh>(null);
  const orbMat = useRef<THREE.MeshStandardMaterial>(null);
  const phase = useMemo(() => Math.random() * Math.PI * 2, []);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase;
    const active = status === "thinking" || status === "working";
    if (body.current) {
      body.current.rotation.x = active ? 0.18 + Math.sin(t * 3) * 0.04 : 0.08 + Math.sin(t * 0.8) * 0.015;
    }
    if (orb.current) orb.current.position.y = 1.85 + Math.sin(t * (active ? 4 : 1.2)) * (active ? 0.06 : 0.02);
    if (orbMat.current) orbMat.current.emissiveIntensity = active ? 1.2 + Math.sin(t * 5) * 0.8 : status === "idle" ? 0.25 : 1.1;
  });

  return (
    <group position={[0, 0, -0.72]}>
      <group ref={body} position={[0, 0.5, 0]}>
        <mesh position={[0, 0.38, 0]} castShadow>
          <capsuleGeometry args={[0.2, 0.42, 4, 12]} />
          <meshStandardMaterial color={color} roughness={0.85} />
        </mesh>
        <mesh position={[0, 0.88, 0.02]} castShadow>
          <sphereGeometry args={[0.16, 20, 16]} />
          <meshStandardMaterial color={skin} roughness={0.8} />
        </mesh>
        {/* kollar masaya uzanır */}
        {[-0.22, 0.22].map((ax, i) => (
          <mesh key={i} position={[ax, 0.35, 0.22]} rotation-x={-1.1} castShadow>
            <capsuleGeometry args={[0.06, 0.32, 4, 8]} />
            <meshStandardMaterial color={color} roughness={0.85} />
          </mesh>
        ))}
      </group>
      <mesh ref={orb} position={[0, 1.85, 0]}>
        <sphereGeometry args={[0.09, 16, 12]} />
        <meshStandardMaterial ref={orbMat} color={theme.status[status]} emissive={theme.status[status]} emissiveIntensity={0.4} />
      </mesh>
    </group>
  );
}
