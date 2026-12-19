# Roadmap

## Phase 1 — MVP: deterministic visual learning (no AI)

**Outcome:** A student can explore gradient descent and a small neural network
using live, mathematically computed views. Concept content is curated and
bundled with the app. No LLM or search API is used.

The following tasks are ordered by dependency and sized to roughly 1–2 hours
each. “Done” is a concrete check, not just code being written.

| # | Task | Depends on | Done test |
|---|---|---|---|
| 1 | Define the app shell and a single concept route. | — | `npm run dev` opens the app shell and the concept route renders without console errors. |
| 2 | Implement the concept-spec schema and a typed validation result. | 1 | Valid and invalid fixture specs produce the expected pass/fail result; unknown source IDs fail validation. |
| 3 | Add curated gradient-descent and 2-4-1 network fixtures. | 2 | Both fixtures validate and are selectable from a small concept list. |
| 4 | Define the visualization-module contract and registry. | 2 | A supported view resolves to its module; an unsupported view shows an explicit error state. |
| 5 | Implement bounded formula parsing and evaluation in the math engine. | 2 | `x^2 + 3*y^2` returns known values; unsupported symbols and non-finite results are rejected by tests. |
| 6 | Implement and test gradient calculation for the quadratic. | 5 | At `(x,y)=(2,1)`, the computed gradient is `(4,6)` within a numeric tolerance. |
| 7 | Implement the gradient-descent iteration trace. | 6 | From `(2,1)` with learning rate `0.1`, one step is `(1.6,0.4)` and the objective decreases; invalid rates are rejected. |
| 8 | Generate bounded surface and contour samples. | 5, 7 | Sampling returns correctly dimensioned finite arrays for the chosen domain and respects its sample-count cap. |
| 9 | Render the 3D loss surface and optimization path. | 4, 8 | Surface and path appear in the browser; orbit/zoom works; disabling WebGL gives a visible fallback. |
| 10 | Render the 2D contour and loss plots with Plotly. | 4, 7, 8 | Contour includes the same path points as the 3D view, and the loss plot values match the engine trace. |
| 11 | Add Zustand runtime controls for learning rate, start point, and playback. | 7, 9, 10 | Changing a control recalculates both views from the engine; reset restores fixture defaults. |
| 12 | Build a minimal TensorFlow.js 2-4-1 training loop. | 2, 3 | A small fixed example trains in-browser, reports finite loss values, and releases tensors after stopping. |
| 13 | Render the neural-network diagram and training-loss curve. | 4, 12 | The diagram has 2 input, 4 hidden, and 1 output unit; chart points match reported training loss. |
| 14 | Connect narration steps and citation/illustrative labels. | 2, 3, 9, 10, 13 | Selecting a step highlights the corresponding explanation; sourced labels open the matching source claim and illustrative values are visibly labeled. |
| 15 | Add keyboard, responsive, and reduced-motion behavior to MVP controls. | 9–14 | Main controls work without a mouse, layout works at mobile width, and reduced-motion preference disables nonessential animation. |
| 16 | Run the production build and end-to-end smoke checks. | 1–15 | `npm run build` succeeds and smoke checks cover both learning paths, invalid specs, and the WebGL fallback. |

## Phase 2 — LLM + web search + citations pipeline

**Outcome:** A backend can research a topic and propose a concept-spec JSON
with source claims. The browser validates and renders that data through the
existing module registry; it does not execute generated code.

- Add a server-side provider boundary for an LLM and a web-search API.
- Keep provider credentials on the server; do not expose keys in Vite client
  variables.
- Ask the LLM for the documented concept-spec shape and source-linked claims.
- Validate schema, source references, bounds, and supported module kinds
  before a proposal is returned.
- Show source URLs, titles, and claims beside relevant labels and narration;
  distinguish generated proposals from reviewed/approved material.
- Add failure handling and tests for malformed specs, missing sources,
  unreachable providers, and unsupported concepts.

## Phase 3 — More modules and diagram upload

**Outcome:** Expand the catalog while preserving the same tested
spec-to-module boundary.

- Add further deterministic visualization modules using the established
  engine/rendering split.
- Define upload limits and accepted diagram formats; treat files as untrusted
  input and explain how uploaded material is used.
- Let a learner upload a diagram as reference material for a concept workflow;
  do not imply that an uploaded image itself is a validated mathematical
  model.
- Add module-specific validation, accessible alternatives, and regression
  tests before publishing each new module.

## Phase 4 — Teacher features

**Outcome:** Teachers can curate and share reviewed learning experiences.

- Author, edit, and organize lesson sequences from approved concept specs.
- Add teacher review and publication controls for research-backed content.
- Support sharing lesson links and classroom-ready presentation mode.
- Evaluate whether class management or learner progress features are needed;
  do not collect student data without a clear product need and privacy review.
