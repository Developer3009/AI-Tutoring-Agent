# Architecture

## Principles

- A concept spec is validated data, never executable code.
- A visualization module accepts a validated spec and produces a typed scene
  description for a renderer.
- Mathematical computation is deterministic and testable without React,
  Three.js, or Plotly.
- Rendering is a separate concern: React Three Fiber/drei render 3D scenes and
  Plotly renders 2D charts.
- Citations travel with the claims and labels they support.
- Phase 1 uses curated local specs; the research pipeline is a later,
  server-side capability.

## Proposed folder structure

```text
Teacher/
├── docs/
│   └── concept-spec.md
├── public/
├── src/
│   ├── app/
│   │   ├── App.tsx
│   │   └── routes.tsx
│   ├── components/
│   │   ├── CitationBadge.tsx
│   │   ├── SourcePanel.tsx
│   │   └── controls/
│   ├── concepts/
│   │   ├── catalog/
│   │   ├── schema/
│   │   └── fixtures/
│   ├── engine/
│   │   ├── expressions/
│   │   ├── optimization/
│   │   ├── neural-network/
│   │   └── sampling/
│   ├── state/
│   ├── visualizations/
│   │   ├── contract.ts
│   │   ├── registry.ts
│   │   ├── shared/
│   │   ├── gradient-descent/
│   │   └── neural-network/
│   ├── types/
│   └── main.tsx
├── package.json
└── vite.config.ts

# Later, kept out of the Phase 1 browser bundle:
server/
├── api/
├── research/
└── providers/
```

`engine/` is framework-independent TypeScript. It owns parsing and evaluating
allowed formulas, gradient-descent steps, TensorFlow.js training operations,
and data sampling. It returns plain numbers and typed data structures.

`visualizations/` adapts those engine results into scene descriptions and
renders them. A Three.js renderer should not calculate gradients; an engine
function should not create JSX or depend on a canvas.

`concepts/` owns schema validation, curated examples, and the concept catalog.
`state/` owns transient interactive state in Zustand. `components/` contains
shared interface elements, including citation presentation.

## Visualization module contract

Each module registers a supported view kind, checks whether it can render the
validated concept, computes a typed scene model, and renders that model. The
following is a design sketch, not implemented code:

```ts
interface VisualizationModule<
  Spec extends ValidatedConceptSpec,
  SceneModel,
> {
  viewKind: ViewKind;
  supports(spec: ValidatedConceptSpec): spec is Spec;
  buildScene(spec: Spec, runtime: RuntimeParameters): SceneModel;
  render(scene: SceneModel): React.ReactNode;
}
```

`buildScene` calls pure functions in `engine/` and returns plain data: sampled
surface vertices, contour lines, optimization path points, loss values, or
network nodes and edges. The render method maps that data to React Three
Fiber/drei or Plotly components. This keeps the common contract “validated
spec in, scene out” while allowing each view to have a precise model type.

The registry maps each requested `views[].kind` to one module. It rejects
unknown or unsupported views with a visible validation/error state; it must
not silently substitute a different visualization.

## Concept-spec flow

1. **Select input:** In Phase 1, load a curated JSON fixture. In Phase 2, the
   research service returns a proposed JSON concept spec.
2. **Validate:** Validate the spec shape, supported view kinds, numeric limits,
   parameter provenance, and all source references. Perform additional
   semantic checks, such as weight-matrix dimensions, in the relevant engine
   adapter.
3. **Normalize:** Convert validated values to the app's internal
   `ValidatedConceptSpec` representation. Keep the original source records
   available; do not allow the UI to mutate the stored spec.
4. **Choose modules:** The registry resolves the requested views and checks
   that each module supports the definition kind.
5. **Compute:** Modules call independent math/ML engine functions to calculate
   the necessary sample data, optimization trace, or training outputs.
6. **Render:** Scene models are rendered as 3D scenes or 2D charts. Zustand
   holds runtime controls (for example, learning rate, selected step, and
   play/pause state), not the source of truth for mathematical algorithms.
7. **Explain and cite:** Narration and labels render their source references
   next to the relevant claim; selecting a citation opens the source panel.

### Text data-flow diagram

```text
Curated JSON (Phase 1) ───────────────┐
                                      ├─> schema + semantic validation
LLM/search service (Phase 2)          │      │
  └─> proposed concept-spec JSON ─────┘      ├─ invalid -> visible errors
                                             v
                                  ValidatedConceptSpec
                                             │
                                  requested view kinds
                                             v
                                       module registry
                                             │
                 ┌───────────────────────────┴────────────────────┐
                 v                                                v
       gradient-descent module                          neural-network module
                 │                                                │
                 └──────────────> pure engine functions <─────────┘
                                  mathjs / TensorFlow.js
                                             │
                                   typed scene model data
                                             v
                             R3F/drei scene or Plotly chart
                                             │
                               labels + narration + citations
                                             v
                                 learner interaction (Zustand)
```

## Math and ML engine boundaries

- **Formula evaluation:** `engine/expressions/` parses supported expressions
  with mathjs. Apply an explicit allowlist, finite numeric bounds, and
  supported-variable checks. Never use `eval` or run formula strings as
  JavaScript.
- **Gradient descent:** `engine/optimization/` computes gradients and produces
  an iteration trace independent of display code. Unit tests cover a known
  function such as `f(x,y)=x²+3y²`, including its gradient and expected
  descent behavior for a defined learning rate and start point.
- **Neural networks:** `engine/neural-network/` defines model construction,
  training inputs, and metric outputs with TensorFlow.js. Fix random seeds
  where feasible for repeatable tests, dispose tensors, and keep model size
  limits in the validated spec.
- **Sampling:** `engine/sampling/` generates bounded data for surfaces,
  contours, and chart traces. It returns data arrays; rendering code owns
  visual encodings and camera/layout configuration.

## State and rendering

Zustand stores ephemeral UI state: selected concept/view, user-adjusted
parameters, current narration step, training/play state, and computed
progress. The validated concept definition remains immutable; runtime
overrides are kept distinct and are revalidated before computation.

React Three Fiber with drei handles 3D surfaces, path markers, camera controls,
and network diagrams. Plotly.js handles 2D contour plots and loss curves. Both
consume the same engine results where possible, so chart labels and values
remain consistent across views.

## Citation attachment

Each source has a stable `id`, URL, title, and the claim it supports.
Sourced parameters, narration steps, and view annotations refer to sources by
ID. The scene-model annotation type should carry the `sourceIds` from the
specification through to the rendered label.

- A sourced label displays a citation marker; opening it shows the linked
  source title, URL, and supported claim.
- An illustrative parameter is explicitly labeled “Illustrative” and does
  not imply that a source endorses its chosen value.
- A claim with multiple sources can show multiple citations.
- Validate every referenced ID and render URLs as links, never as injected
  HTML. Unknown references are validation errors, not silently dropped
  citations.

## Later research service boundary

In Phase 2, a separate backend service should own LLM and search-provider
credentials and return only a proposed concept spec plus source metadata. The
browser sends the result through the same validator and module registry as
curated content. The service must not return executable visualization code.
Provider adapters should be isolated so the initial LLM and search vendors can
be changed without altering the concept schema or renderer.
