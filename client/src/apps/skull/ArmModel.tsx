import { useMemo, useState } from "react";
import { Quaternion, Vector3 } from "three";
import type { ThreeEvent } from "@react-three/fiber";
import type { SkullZoneId } from "./content";

type Vec = [number, number, number];

const BONE = "#e9dfc9";
const JOINT = "#8fb8ff";
const ACTIVE = "#ff9f0a";
const HOVER = "#fff3d6";
const UP = new Vector3(0, 1, 0);

/** Os = cylindre low-poly (7 faces) tendu entre deux points, avec épiphyses légèrement plus larges. */
function Bone({ from, to, radius, color }: { from: Vec; to: Vec; radius: number; color: string }) {
  const { position, quaternion, length } = useMemo(() => {
    const a = new Vector3(...from);
    const b = new Vector3(...to);
    const dir = b.clone().sub(a);
    return {
      position: a.clone().add(b).multiplyScalar(0.5),
      quaternion: new Quaternion().setFromUnitVectors(UP, dir.clone().normalize()),
      length: dir.length(),
    };
  }, [from, to]);
  return (
    <group position={position} quaternion={quaternion}>
      <mesh>
        <cylinderGeometry args={[radius * 0.8, radius * 0.8, length * 0.82, 7]} />
        <meshStandardMaterial color={color} flatShading roughness={0.75} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[0, (side * length * 0.42) as number, 0]}>
          <icosahedronGeometry args={[radius * 1.15, 0]} />
          <meshStandardMaterial color={color} flatShading roughness={0.75} />
        </mesh>
      ))}
    </group>
  );
}

function Joint({ at, radius, color, scale = [1, 1, 1] }: { at: Vec; radius: number; color: string; scale?: Vec }) {
  return (
    <mesh position={at} scale={scale}>
      <icosahedronGeometry args={[radius, 1]} />
      <meshStandardMaterial color={color} flatShading roughness={0.4} transparent opacity={0.85} />
    </mesh>
  );
}

/** Rayons des doigts (z), du pouce à l'auriculaire. */
const FINGER_Z = [-0.62, -0.3, -0.04, 0.22, 0.46];
const META_LEN = [0.55, 0.95, 0.98, 0.88, 0.78];
/** Proximale, moyenne, distale : rapports proches de la suite (8:5:3). */
const PHALANX = [
  [0.48, 0.32],
  [0.55, 0.34, 0.22],
  [0.6, 0.37, 0.24],
  [0.56, 0.35, 0.22],
  [0.44, 0.27, 0.19],
];

function chain(start: Vec, dir: Vec, lengths: number[], gap = 0.04): [Vec, Vec][] {
  const d = new Vector3(...dir).normalize();
  const segments: [Vec, Vec][] = [];
  let cursor = new Vector3(...start);
  for (const length of lengths) {
    const end = cursor.clone().addScaledVector(d, length);
    segments.push([cursor.toArray() as Vec, end.toArray() as Vec]);
    cursor = end.clone().addScaledVector(d, gap);
  }
  return segments;
}

/** Modèle original stylisé : épaule → humérus → coude → radius/ulna → poignet → carpe → métacarpe → phalanges. */
export function ArmModel({
  selected,
  onSelect,
}: {
  selected: SkullZoneId | null;
  onSelect: (id: SkullZoneId) => void;
}) {
  const [hovered, setHovered] = useState<SkullZoneId | null>(null);
  const tint = (id: SkullZoneId, base: string) => (selected === id ? ACTIVE : hovered === id ? HOVER : base);

  const zone = (id: SkullZoneId) => ({
    onClick: (event: ThreeEvent<MouseEvent>) => {
      event.stopPropagation();
      onSelect(id);
    },
    onPointerOver: (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation();
      setHovered(id);
      document.body.style.cursor = "pointer";
    },
    onPointerOut: () => {
      setHovered((current) => (current === id ? null : current));
      document.body.style.cursor = "";
    },
  });

  const { metacarpals, fingers } = useMemo(() => {
    const metas: [Vec, Vec][] = [];
    const phalanges: [Vec, Vec][] = [];
    FINGER_Z.forEach((z, i) => {
      const thumb = i === 0;
      const base: Vec = thumb ? [2.55, -0.05, -0.38] : [2.62, 0, z * 0.55];
      const dir: Vec = thumb ? [0.62, 0, -0.78] : [1, 0, z * 0.22];
      const [meta] = chain(base, dir, [META_LEN[i]]);
      metas.push(meta);
      const start = new Vector3(...meta[1]).addScaledVector(new Vector3(...dir).normalize(), 0.05).toArray() as Vec;
      phalanges.push(...chain(start, dir, PHALANX[i]));
    });
    return { metacarpals: metas, fingers: phalanges };
  }, []);

  const carpals = useMemo<Vec[]>(() => {
    const result: Vec[] = [];
    for (let row = 0; row < 2; row++) for (let i = 0; i < 4; i++) result.push([2.05 + row * 0.27, 0, -0.39 + i * 0.26]);
    return result;
  }, []);

  return (
    <group position={[-0.2, 0, 0.6]} rotation={[0, 0.18, 0]} scale={0.95}>
      <group {...zone("shoulder")}>
        <Joint at={[-4.35, 0, 0]} radius={0.42} color={tint("shoulder", JOINT)} />
      </group>
      <group {...zone("arm")}>
        <Bone from={[-4.05, 0, 0]} to={[-1.25, 0, 0]} radius={0.17} color={tint("arm", BONE)} />
      </group>
      <group {...zone("elbow")}>
        <Joint at={[-1.0, 0, 0]} radius={0.3} color={tint("elbow", JOINT)} />
      </group>
      <group {...zone("forearm")}>
        <Bone from={[-0.75, 0.02, -0.15]} to={[1.7, 0, -0.2]} radius={0.12} color={tint("forearm", BONE)} />
        <Bone from={[-0.8, -0.02, 0.15]} to={[1.68, 0, 0.18]} radius={0.1} color={tint("forearm", BONE)} />
      </group>
      <group {...zone("wrist")}>
        <Joint at={[1.85, 0, 0]} radius={0.3} scale={[0.55, 0.6, 1.5]} color={tint("wrist", JOINT)} />
      </group>
      <group {...zone("carpals")}>
        {carpals.map((at) => (
          <mesh key={at.join(",")} position={at}>
            <dodecahedronGeometry args={[0.11, 0]} />
            <meshStandardMaterial color={tint("carpals", BONE)} flatShading roughness={0.75} />
          </mesh>
        ))}
      </group>
      <group {...zone("metacarpals")}>
        {metacarpals.map(([from, to]) => (
          <Bone key={from.join(",")} from={from} to={to} radius={0.07} color={tint("metacarpals", BONE)} />
        ))}
      </group>
      <group {...zone("fingers")}>
        {fingers.map(([from, to]) => (
          <Bone key={from.join(",")} from={from} to={to} radius={0.055} color={tint("fingers", BONE)} />
        ))}
      </group>
    </group>
  );
}
