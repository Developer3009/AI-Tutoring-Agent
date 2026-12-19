# Project Brief

## Goal

Build an educational web app that makes difficult-to-imagine concepts easier to
understand through live, mathematically computed visualizations. The first
learning path focuses on gradient descent and small neural networks. The
visuals are rendered by tested application modules from explicit data, not
generated images.

In a later phase, a research pipeline will find sources and propose a
structured concept specification with citations. The app will validate that
specification and pass it to the same trusted visualization modules.

## Target users

- **Primary:** University and college students learning mathematics, machine
  learning, or related technical subjects.
- **Also:** Teachers and instructors who want a visual aid for explaining
  these topics.

The initial experience should work for learners who know basic algebra and are
new to optimization or neural networks. It should make assumptions and
parameter choices visible rather than presenting a visualization as a black
box.

## Core features

- Interactive 2D and 3D views computed from mathematical definitions.
- A gradient-descent learning path with adjustable learning rate, starting
  point, and iteration count; show the surface, path, and loss over time.
- A small neural-network learning path with a visible network structure and
  live training progress.
- Step-by-step narration connected to the state shown in each visualization.
- Clear distinction between sourced facts and illustrative values, with
  citations available beside relevant labels and explanations.
- A validated concept-spec format that selects compatible, pre-built
  visualization modules.
- Later: web research and LLM-assisted concept-spec authoring, with citations
  retained through validation and rendering.

## Non-goals

- Generating images or scenes with an image-generation model.
- Executing arbitrary code supplied in a concept specification.
- Replacing a full machine-learning, mathematics, or learning-management
  platform.
- Supporting every scientific concept, model architecture, or chart type in
  the initial release.
- Treating LLM-generated explanations or citations as authoritative without
  validation and review.
- Building teacher administration, class management, grading, or student
  analytics into the initial release.

## Five biggest risks and mitigations

1. **A visualization could teach incorrect mathematics.** Keep numerical
   computation in a testable engine separate from rendering; verify known
   examples and invariants; compare displayed values with computed values; and
   label simplifications.
2. **Research output could misstate a claim or attach an irrelevant citation.**
   Preserve the source URL, title, and supported claim; associate citations
   with the exact labels or narration they support; validate source references;
   and require review for generated specs before publication.
3. **Untrusted specs, formulas, or uploaded material could cause unsafe
   behavior.** Parse formulas with a restricted math expression evaluator,
   never execute generated code, validate schemas and numerical bounds, keep
   future API credentials on the server, and treat uploaded content as
   untrusted input.
4. **3D rendering and browser-based training could be slow or unreliable on
   student devices.** Bound sample counts and model sizes, clean up GPU
   resources, keep computations incremental, test on modest hardware, and
   provide a useful 2D or static-data fallback when WebGL is unavailable.
5. **The experience could be inaccessible or cognitively overwhelming.**
   Pair visuals with text, keyboard-operable controls, readable contrast and
   labels, reduced-motion support, and short narration steps; test with
   keyboard and screen-reader workflows.
