# Instructions for AI Coding Agents

## Project conventions

- Use TypeScript with strict mode enabled. Preserve strict compiler settings and
  fix type errors rather than weakening the configuration.
- Keep mathematical and engine logic pure and separate from React components
  and rendering code. Engine functions should take explicit inputs and return
  results without UI, network, or hidden state dependencies.
- Every engine function must have unit tests covering its behavior, including
  relevant edge cases. Update or add tests whenever engine logic changes.
- Do not hardcode values in application logic when those values belong in a
  concept spec. Read definitions, parameters, views, narration, and source
  metadata from validated specs; keep only genuine implementation defaults in
  code.

## Change workflow

- Keep changes focused on the user's requested task. Ask before making changes
  outside that scope.
- Explain the reason and intended use of any proposed new dependency before
  adding it to a manifest or installing it. Prefer existing project
  dependencies when they meet the requirement.
- Keep commits small and focused, with each commit representing a coherent
  change. Do not combine unrelated work in one commit.
- Run the smallest relevant tests, lint, or build checks for each change and
  report what was run and any failures.
