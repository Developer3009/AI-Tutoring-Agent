export type SourceRef = {
  marker: string;
  title: string;
  url: string;
  excerpt: string;
};

export type OrbitSceneSpec = {
  template: "orbit_system";
  params: {
    center_label: string;
    bodies: Array<{
      name: string;
      color: string;
      orbit_radius: number;
      size: number;
    }>;
  };
};

export type WaveSceneSpec = {
  template: "wave_sim";
  params: {
    amplitude: number;
    frequency: number;
    phase: number;
    label: string;
  };
};

export type ConceptGraphSceneSpec = {
  template: "concept_graph";
  params: {
    nodes: Array<{ id: string; label: string }>;
    edges: Array<{ source: string; target: string; label: string }>;
  };
};

export type SceneSpec =
  | OrbitSceneSpec
  | WaveSceneSpec
  | ConceptGraphSceneSpec;

export type LessonSection = {
  position: number;
  title: string;
  objective: string;
  content_md: string;
  scene: SceneSpec;
  narration_steps: Array<{ text: string; action: Record<string, unknown> }>;
};

export type Lesson = {
  id: string;
  topic: string;
  level: "school" | "undergrad" | "advanced";
  status: "complete";
  summary: string;
  sections: LessonSection[];
  sources: SourceRef[];
  created_at: string;
};

export type RecentLesson = {
  id: string;
  topic: string;
  level: string;
  created_at: string;
};
