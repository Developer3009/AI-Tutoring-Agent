"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

import type {
  ConceptGraphSceneSpec,
  SceneSpec,
  WaveSceneSpec,
} from "../lib/types";

const OrbitScene = dynamic(() => import("./scenes/orbit-scene"), {
  ssr: false,
  loading: () => (
    <div className="scene-canvas scene-3d" role="status">
      Loading 3D model…
    </div>
  ),
});

type Props = { scene: SceneSpec; title: string };

export default function SceneViewer({ scene, title }: Props) {
  const [playing, setPlaying] = useState(false);

  return (
    <section className="scene-panel" aria-label={`Interactive model: ${title}`}>
      <header className="scene-header">
        <span>Interactive model</span>
        <small>{scene.template.replaceAll("_", " ")}</small>
      </header>
      {scene.template === "orbit_system" ? (
        <OrbitScene
          scene={scene}
          playing={playing}
          onPlayingChange={setPlaying}
        />
      ) : scene.template === "wave_sim" ? (
        <WaveScene
          scene={scene}
          playing={playing}
          onPlayingChange={setPlaying}
        />
      ) : (
        <ConceptGraphSceneView
          scene={scene}
          title={title}
        />
      )}
    </section>
  );
}

function WaveScene({
  scene,
  playing,
  onPlayingChange,
}: {
  scene: WaveSceneSpec;
  playing: boolean;
  onPlayingChange: (value: boolean) => void;
}) {
  const [amplitude, setAmplitude] = useState(scene.params.amplitude);
  const [frequency, setFrequency] = useState(scene.params.frequency);
  const [phase, setPhase] = useState(scene.params.phase);

  const points = Array.from({ length: 121 }, (_, index) => {
    const x = 35 + (index / 120) * 570;
    const angle = (index / 120) * Math.PI * 2 * frequency + phase;
    const y = 130 - Math.sin(angle) * amplitude * 48;
    return `${index === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(" ");

  return (
    <>
      <div className="scene-canvas">
        <svg
          className="wave-svg"
          viewBox="0 0 640 260"
          role="img"
          aria-label={`${scene.params.label}, amplitude ${amplitude.toFixed(1)}, frequency ${frequency.toFixed(1)}`}
        >
          <line className="wave-axis" x1="35" y1="130" x2="605" y2="130" />
          <line className="wave-axis" x1="35" y1="39" x2="35" y2="221" />
          <path className="wave-path" d={points} />
          <text className="wave-label" x="540" y="153">
            distance
          </text>
          <text className="wave-label" x="12" y="33">
            y
          </text>
        </svg>
      </div>
      <div className="scene-controls">
        <button
          type="button"
          onClick={() => onPlayingChange(!playing)}
          aria-pressed={playing}
        >
          {playing ? "Pause phase" : "Animate phase"}
        </button>
        <label className="range-control">
          Amplitude
          <input
            type="range"
            min="0.2"
            max="2"
            step="0.1"
            value={amplitude}
            onChange={(event) => setAmplitude(Number(event.target.value))}
          />
        </label>
        <label className="range-control">
          Frequency
          <input
            type="range"
            min="0.2"
            max="8"
            step="0.1"
            value={frequency}
            onChange={(event) => setFrequency(Number(event.target.value))}
          />
        </label>
      </div>
      <p className="scene-caption">
        Adjust the controls to compare how amplitude changes wave height and
        frequency changes the number of cycles.
      </p>
      <WaveAnimation playing={playing} onPhaseChange={setPhase} />
    </>
  );
}

function WaveAnimation({
  playing,
  onPhaseChange,
}: {
  playing: boolean;
  onPhaseChange: (phase: (current: number) => number) => void;
}) {
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      onPhaseChange((current) => (current + 0.08) % (Math.PI * 2));
    }, 60);
    return () => window.clearInterval(timer);
  }, [onPhaseChange, playing]);
  return null;
}

function ConceptGraphSceneView({
  scene,
  title,
}: {
  scene: ConceptGraphSceneSpec;
  title: string;
}) {
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const centerX = 320;
  const centerY = 132;
  const radius = 94;
  const positions = new Map(
    scene.params.nodes.map((node, index) => {
      const angle = (2 * Math.PI * index) / scene.params.nodes.length - Math.PI / 2;
      return [
        node.id,
        {
          x: centerX + Math.cos(angle) * radius,
          y: centerY + Math.sin(angle) * radius,
        },
      ];
    }),
  );

  return (
    <>
      <div className="scene-canvas">
        <svg
          className="graph-svg"
          viewBox="0 0 640 280"
          role="img"
          aria-label={`Concept relationships for ${title}`}
        >
          {scene.params.edges.map((edge, index) => {
            const start = positions.get(edge.source);
            const end = positions.get(edge.target);
            if (!start || !end) return null;
            const midX = (start.x + end.x) / 2;
            const midY = (start.y + end.y) / 2;
            return (
              <g key={`${edge.source}-${edge.target}-${index}`}>
                <line
                  className="graph-edge"
                  x1={start.x}
                  y1={start.y}
                  x2={end.x}
                  y2={end.y}
                />
                {edge.label && (
                  <text className="graph-edge-label" x={midX} y={midY - 5}>
                    {edge.label}
                  </text>
                )}
              </g>
            );
          })}
          {scene.params.nodes.map((node) => {
            const position = positions.get(node.id);
            if (!position) return null;
            return (
              <g key={node.id} transform={`translate(${position.x} ${position.y})`}>
                <circle className="graph-node" r="37" />
                <text className="graph-node-label" y="4">
                  {node.label.length > 14
                    ? `${node.label.slice(0, 13)}…`
                    : node.label}
                </text>
              </g>
            );
          })}
        </svg>
        <div className="graph-legend" aria-label="Select a concept">
          {scene.params.nodes.map((node) => (
            <button
              type="button"
              key={node.id}
              aria-pressed={selectedNode === node.id}
              onClick={() =>
                setSelectedNode((current) => (current === node.id ? null : node.id))
              }
            >
              {node.label}
            </button>
          ))}
        </div>
      </div>
      <p className="scene-caption" aria-live="polite">
        {selectedNode
          ? scene.params.nodes.find((node) => node.id === selectedNode)?.label
          : "Select a concept to focus it. Lines show the relationships described in this lesson."}
      </p>
    </>
  );
}
