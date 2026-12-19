"use client";

import { OrbitControls } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useRef, useState } from "react";
import type { Mesh } from "three";

import type { OrbitSceneSpec } from "../../lib/types";

export default function OrbitScene({
  scene,
  playing,
  onPlayingChange,
}: {
  scene: OrbitSceneSpec;
  playing: boolean;
  onPlayingChange: (value: boolean) => void;
}) {
  const [speed, setSpeed] = useState(1);
  const [webglAvailable, setWebglAvailable] = useState<boolean | null>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const canvas = document.createElement("canvas");
      setWebglAvailable(canvas.getContext("webgl2") !== null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <>
      <div className="scene-canvas scene-3d">
        {webglAvailable === null ? (
          <div className="scene-loading" role="status">
            Checking browser graphics…
          </div>
        ) : webglAvailable ? (
          <Canvas
            camera={{ position: [0, 4.5, 8], fov: 42 }}
            dpr={[1, 1.5]}
            aria-label={`3D orbital model centered on ${scene.params.center_label}`}
          >
            <color attach="background" args={["#fbfbff"]} />
            <ambientLight intensity={1.4} />
            <pointLight position={[4, 5, 4]} intensity={16} color="#fff4d6" />
            <pointLight position={[-5, -2, -4]} intensity={5} color="#aaa0ff" />
            <mesh>
              <sphereGeometry args={[0.42, 32, 24]} />
              <meshStandardMaterial
                color="#ffc95c"
                emissive="#ab6e17"
                emissiveIntensity={0.45}
              />
            </mesh>
            {scene.params.bodies.map((body, index) => (
              <OrbitingBody
                key={`${body.name}-${index}`}
                body={body}
                index={index}
                playing={playing}
                speed={speed}
              />
            ))}
            <OrbitControls
              enableDamping
              minDistance={4}
              maxDistance={13}
              maxPolarAngle={Math.PI * 0.82}
            />
          </Canvas>
        ) : (
          <OrbitFallback scene={scene} />
        )}
      </div>
      {webglAvailable && (
        <div className="scene-controls">
          <button
            type="button"
            onClick={() => onPlayingChange(!playing)}
            aria-pressed={playing}
          >
            {playing ? "Pause orbits" : "Animate orbits"}
          </button>
          <label className="range-control">
            Orbit speed
            <input
              type="range"
              min="0.2"
              max="2"
              step="0.1"
              value={speed}
              onChange={(event) => setSpeed(Number(event.target.value))}
            />
          </label>
        </div>
      )}
      {webglAvailable && (
        <p className="scene-caption">
          Drag to rotate and use the mouse wheel to zoom. This is a conceptual
          model, not a scale-accurate astronomical simulation.
        </p>
      )}
    </>
  );
}

function OrbitFallback({
  scene,
}: {
  scene: OrbitSceneSpec;
}) {
  const centerX = 320;
  const centerY = 135;

  return (
    <div className="scene-canvas">
      <svg
        className="graph-svg"
        viewBox="0 0 640 290"
        role="img"
        aria-label={`2D fallback orbit diagram centered on ${scene.params.center_label}`}
      >
        {scene.params.bodies.map((body, index) => {
          const radius = 25 + body.orbit_radius * 20;
          const angle = (index / scene.params.bodies.length) * Math.PI * 2;
          return (
            <g key={`${body.name}-${index}`}>
              <circle
                cx={centerX}
                cy={centerY}
                r={radius}
                fill="none"
                stroke="#dcd9eb"
                strokeWidth="1.5"
              />
              <circle
                cx={centerX + Math.cos(angle) * radius}
                cy={centerY + Math.sin(angle) * radius}
                r={Math.max(5, body.size * 31)}
                fill={body.color}
              />
              <text
                className="graph-edge-label"
                x={centerX + Math.cos(angle) * radius}
                y={centerY + Math.sin(angle) * radius - 12}
              >
                {body.name}
              </text>
            </g>
          );
        })}
        <circle cx={centerX} cy={centerY} r="11" fill="#ffc95c" />
        <text className="graph-edge-label" x={centerX} y={centerY + 28}>
          {scene.params.center_label}
        </text>
      </svg>
      <p className="scene-caption">
        WebGL is unavailable in this browser, so the orbital relationships are
        shown as a 2D diagram.
      </p>
    </div>
  );
}

function OrbitingBody({
  body,
  index,
  playing,
  speed,
}: {
  body: OrbitSceneSpec["params"]["bodies"][number];
  index: number;
  playing: boolean;
  speed: number;
}) {
  const meshRef = useRef<Mesh>(null);
  const phase = index * 1.4;

  useFrame(({ clock }) => {
    if (!meshRef.current || !playing) return;
    const angle = clock.getElapsedTime() * speed * (0.25 + 0.08 * index) + phase;
    meshRef.current.position.x = Math.cos(angle) * body.orbit_radius;
    meshRef.current.position.z = Math.sin(angle) * body.orbit_radius;
  });

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[body.orbit_radius, 0.008, 8, 96]} />
        <meshBasicMaterial color="#dcd9eb" />
      </mesh>
      <mesh
        ref={meshRef}
        position={[body.orbit_radius, 0, 0]}
        scale={body.size}
      >
        <sphereGeometry args={[1, 24, 18]} />
        <meshStandardMaterial color={body.color} roughness={0.7} />
      </mesh>
    </group>
  );
}
