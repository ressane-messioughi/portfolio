import { Component, Suspense, useState, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Bone as BoneIcon, Circle, Info } from "lucide-react";
import { cn } from "@/components/ui";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { SidebarHeading } from "../shared/MacSidebar";
import { ArmModel } from "./ArmModel";
import { JOINTS, useSkullSettings, type SkullZoneId } from "./content";

/** WebGL indisponible : message plutôt qu'une fenêtre vide. */
class WebGlBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <p className="grid h-full place-items-center px-6 text-center text-[13px] text-white/70">
        La 3D n'est pas disponible sur cet appareil. Les zones restent consultables dans la liste.
      </p>
    ) : (
      this.props.children
    );
  }
}

const count = (n: number | null) => (n === null ? "—" : String(n));

export default function SkullApp() {
  const skull = useSkullSettings();
  const reducedMotion = usePrefersReducedMotion();
  const [selectedId, setSelectedId] = useState<SkullZoneId | null>("arm");
  const selected = skull.zones.find((zone) => zone.id === selectedId) ?? null;
  const totalBones = skull.zones.reduce((sum, zone) => sum + (zone.bones ?? 0), 0);
  const musclesKnown = skull.zones.some((zone) => zone.muscles !== null);
  const totalMuscles = skull.zones.reduce((sum, zone) => sum + (zone.muscles ?? 0), 0);

  return (
    <div className="@container h-full" data-testid="skull-app">
      <div className="grid h-full grid-cols-1 @[600px]:grid-cols-[220px_minmax(0,1fr)]">
        <aside
          className="hidden min-h-0 flex-col overflow-y-auto px-2.5 pt-1 pb-3 @[600px]:flex"
          aria-label="Zones du bras"
        >
          <SidebarHeading>Os et articulations</SidebarHeading>
          <ul className="flex flex-col gap-0.5">
            {skull.zones.map((zone) => {
              const joint = JOINTS.includes(zone.id);
              const active = zone.id === selectedId;
              return (
                <li key={zone.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(zone.id)}
                    aria-pressed={active}
                    data-testid={`skull-zone-${zone.id}`}
                    className={cn(
                      "flex h-[26px] w-full cursor-pointer items-center gap-2 rounded-[6px] px-2 text-left text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-mac-blue/70",
                      active ? "bg-white/[0.13] text-white" : "text-white/85 hover:bg-white/[0.06]",
                    )}
                  >
                    {joint ? (
                      <Circle size={12} className="text-[#8fb8ff]" aria-hidden="true" />
                    ) : (
                      <BoneIcon size={13} className="text-[#e9dfc9]" aria-hidden="true" />
                    )}
                    <span className="flex-1 truncate">{zone.label}</span>
                    {zone.bones !== null && (
                      <span className="text-[11.5px] text-white/60 tabular-nums">{zone.bones}</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mt-auto rounded-[8px] bg-white/[0.05] px-2.5 py-2 text-[12px] text-white/70 ring-1 ring-white/[0.06]">
            <p>
              Os représentés : <span className="font-semibold text-white tabular-nums">{totalBones}</span>
            </p>
            <p>
              Muscles :{" "}
              <span className="font-semibold text-white tabular-nums">{musclesKnown ? totalMuscles : "—"}</span>
            </p>
          </div>
        </aside>

        <section
          className="relative min-h-0 overflow-hidden bg-[radial-gradient(ellipse_at_center,#2a2d36_0%,#141518_75%)]"
          aria-label={skull.title}
          data-theme="dark"
        >
          <header className="pointer-events-none absolute inset-x-0 top-0 z-10 px-5 pt-4">
            <h1 className="text-[20px] font-bold tracking-tight text-white">{skull.title}</h1>
            {skull.intro && <p className="mt-0.5 max-w-lg text-[13px] text-white/70">{skull.intro}</p>}
          </header>
          <label className="absolute top-3 right-3 z-10 @[600px]:hidden">
            <span className="sr-only">Zone</span>
            <select
              value={selectedId ?? ""}
              onChange={(event) => setSelectedId(event.target.value as SkullZoneId)}
              className="h-7 cursor-pointer rounded-[6px] bg-white/[0.12] px-2 text-[12.5px] text-white outline-none focus-visible:ring-2 focus-visible:ring-mac-blue"
              data-testid="skull-zone-select"
            >
              {skull.zones.map((zone) => (
                <option key={zone.id} value={zone.id}>
                  {zone.label}
                </option>
              ))}
            </select>
          </label>

          <WebGlBoundary>
            <Canvas
              frameloop="demand"
              dpr={[1, 2]}
              camera={{ position: [0.4, 7.2, 8.4], fov: 48 }}
              aria-hidden="true"
              data-testid="skull-canvas"
            >
              <ambientLight intensity={0.55} />
              <directionalLight position={[4, 6, 5]} intensity={1.4} />
              <directionalLight position={[-5, -2, -4]} intensity={0.35} color="#8fb8ff" />
              <Suspense fallback={null}>
                <ArmModel selected={selectedId} onSelect={setSelectedId} />
              </Suspense>
              <OrbitControls
                enablePan={false}
                minDistance={4}
                maxDistance={16}
                enableDamping={!reducedMotion}
                makeDefault
              />
            </Canvas>
          </WebGlBoundary>

          {selected && (
            <div
              className="absolute bottom-10 left-4 w-[min(320px,calc(100%-32px))] rounded-[12px] bg-[rgb(44_44_46/0.82)] px-4 py-3 shadow-[0_10px_30px_rgb(0_0_0/0.45)] ring-1 ring-white/12 backdrop-blur-2xl"
              aria-live="polite"
              data-testid="skull-info"
            >
              <p className="text-[15px] font-semibold text-white">{selected.label}</p>
              {selected.fibonacci && (
                <p className="mt-0.5 text-[12px] font-medium text-[#ffb340]">{selected.fibonacci}</p>
              )}
              {selected.text && (
                <p className="mt-1.5 text-[12.5px] leading-snug whitespace-pre-line text-white/80">{selected.text}</p>
              )}
              <dl className="mt-2.5 grid grid-cols-2 gap-2 text-center">
                <div className="rounded-[8px] bg-white/[0.06] py-1.5">
                  <dt className="text-[11px] text-white/60">Os</dt>
                  <dd className="text-[17px] font-semibold text-white tabular-nums" data-testid="skull-bones">
                    {count(selected.bones)}
                  </dd>
                </div>
                <div className="rounded-[8px] bg-white/[0.06] py-1.5">
                  <dt className="text-[11px] text-white/60">Muscles</dt>
                  <dd className="text-[17px] font-semibold text-white tabular-nums" data-testid="skull-muscles">
                    {count(selected.muscles)}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          <p
            className="absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-1 text-[11px] text-white/80 backdrop-blur"
            data-testid="skull-disclaimer"
          >
            <Info size={12} aria-hidden="true" /> {skull.disclaimer}
          </p>
          <p className="absolute bottom-3 left-4 text-[11px] text-white/60 select-none">
            Faites glisser pour tourner, molette pour zoomer.
          </p>
        </section>
      </div>
    </div>
  );
}
