// Coin3D — an interactive 3D SOL coin for the Live SOL proof card.
// React Three Fiber + Three.js (both MIT; three 0.187.0,
// @react-three/fiber 8.17.10). A black cylinder + the three flat brand
// bars as thin boxes on its face (teal → violet → purple, the official
// mark, flat — never a gradient), slow rotation + pointer parallax via
// useFrame. True 3D rotation is the one thing SVG cannot do, and this is
// the only R3F use on the page (the blob field is a generated image —
// work log §0c — so R3F owns the coin only, no effect soup).
// Performance: DPR capped [1, 1.5]; the canvas renders ONLY while the
// card is on screen (IntersectionObserver); reduced motion → the caller
// renders the static CoinSticker instead.
// COIN UNIFICATION (fix round, P2-2): this component already IS the sketch
// coin — black disc (#0e1219) + the three flat official bars (teal →
// violet → purple) — so no change was needed here; CoinSticker (figures.tsx)
// was changed to match it, and JumpArc's end-disc already matched. The
// mUSDC coin is deliberately NOT this treatment (distinct blue $ coin).
import { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

function Coin({ pointer }: { pointer: { x: number; y: number } }) {
  const g = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (!g.current) return;
    const t = state.clock.elapsedTime;
    g.current.rotation.y = Math.sin(t * 0.4) * 0.45 + pointer.x * 0.5;
    g.current.rotation.x = pointer.y * 0.3;
  });
  return (
    <group ref={g}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[1, 1, 0.22, 48]} />
        <meshStandardMaterial color="#0e1219" roughness={0.35} metalness={0.15} />
      </mesh>
      {/* The three Solana bars, flat, on the coin face (z = 0.12). */}
      <mesh position={[0, 0.34, 0.12]}>
        <boxGeometry args={[1.05, 0.2, 0.02]} />
        <meshStandardMaterial color="#14f195" roughness={0.4} />
      </mesh>
      <mesh position={[0, 0, 0.12]}>
        <boxGeometry args={[1.05, 0.2, 0.02]} />
        <meshStandardMaterial color="#7c5cff" roughness={0.4} />
      </mesh>
      <mesh position={[0, -0.34, 0.12]}>
        <boxGeometry args={[1.05, 0.2, 0.02]} />
        <meshStandardMaterial color="#9945ff" roughness={0.4} />
      </mesh>
    </group>
  );
}

export function Coin3D({ size = 120 }: { size?: number }) {
  const [visible, setVisible] = useState(true);
  const [pointer, setPointer] = useState({ x: 0, y: 0 });
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.02 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={wrapRef}
      aria-hidden="true"
      style={{ width: size, height: size, margin: '0 auto' }}
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setPointer({ x: (e.clientX - r.left) / r.width - 0.5, y: (e.clientY - r.top) / r.height - 0.5 });
      }}
      onPointerLeave={() => setPointer({ x: 0, y: 0 })}
    >
      <Canvas
        dpr={[1, 1.5]}
        frameloop={visible ? 'always' : 'never'}
        camera={{ position: [0, 0, 3.4], fov: 40 }}
        gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
        style={{ width: '100%', height: '100%' }}
      >
        <ambientLight intensity={1.2} />
        <directionalLight position={[4, 6, 6]} intensity={1.2} />
        <Coin pointer={pointer} />
      </Canvas>
    </div>
  );
}
