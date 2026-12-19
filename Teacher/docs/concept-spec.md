# Concept Spec JSON Design

This is a proposed data contract for the visualization app. It is not yet
implemented. The spec describes a concept, its mathematical or network
definition, adjustable parameters, views, narration, and sources. It contains
data only; it must never contain executable JavaScript, JSX, or shader code.

## Design rules

- `schemaVersion` makes future migrations explicit.
- `conceptId` is a stable, lowercase identifier.
- `definition` is a discriminated union: a mathematical function or a neural
  network.
- Every adjustable item in `parameters` has `status: "sourced"` or
  `status: "illustrative"`.
- A sourced parameter must include one or more `sourceIds`; illustrative
  parameters must not claim source backing.
- Sources have stable IDs so labels and narration can cite them.
- `views` list the pre-built modules to display. Specs cannot introduce new
  renderers.
- Narration and view annotations may link to sources using `sourceIds`.

## Proposed TypeScript types

The following is a design proposal only; do not add it to application source
until implementation begins.

```ts
type Level = "beginner" | "intermediate" | "advanced";
type ViewKind =
  | "surface-3d"
  | "contour-2d"
  | "trajectory-2d"
  | "loss-curve"
  | "network-graph";

type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

interface Source {
  id: string;
  url: string;
  title: string;
  claim: string;
}

interface IllustrativeParameter {
  name: string;
  value: JsonValue;
  status: "illustrative";
  unit?: string;
  description?: string;
}

interface SourcedParameter {
  name: string;
  value: JsonValue;
  status: "sourced";
  sourceIds: string[];
  unit?: string;
  description?: string;
}

type Parameter = IllustrativeParameter | SourcedParameter;

interface FunctionDefinition {
  kind: "function";
  expression: string;
  variables: string[];
}

type Activation = "identity" | "relu" | "tanh" | "sigmoid";

interface NetworkDefinition {
  kind: "network";
  layers: Array<{
    name: string;
    units: number;
    activation: Activation;
  }>;
  loss: "mean-squared-error";
}

interface ConceptView {
  kind: ViewKind;
  title: string;
  sourceIds?: string[];
}

interface NarrationStep {
  id: string;
  text: string;
  sourceIds?: string[];
}

interface ConceptSpec {
  schemaVersion: "1.0";
  conceptId: string;
  title: string;
  level: Level;
  definition: FunctionDefinition | NetworkDefinition;
  parameters: Parameter[];
  views: ConceptView[];
  narrationSteps: NarrationStep[];
  sources: Source[];
}
```

For network tensor parameters, use clear names such as `weights.0to1`,
`biases.1`, and `weights.1to2`. A weight matrix for a transition from layer
`i` to `i + 1` is row-major with shape
`[units in layer i + 1][units in layer i]`. This convention must be tested by
the network engine. Input examples, targets, learning rate, and epoch count
belong in `parameters`.

## Proposed Zod validator

This is a proposal, not implemented code. It assumes a future `zod`
dependency. A second semantic-validation pass should check network tensor
shapes, parameter names required by each definition, resource limits, and
whether requested views support the definition kind.

```ts
import { z } from "zod";

const viewKinds = [
  "surface-3d",
  "contour-2d",
  "trajectory-2d",
  "loss-curve",
  "network-graph",
] as const;

type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number().finite(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ]),
);

const sourceSchema = z.object({
  id: z.string().min(1),
  url: z.string().url().refine((value) => value.startsWith("https://")),
  title: z.string().min(1),
  claim: z.string().min(1),
});

const parameterSchema = z.discriminatedUnion("status", [
  z.object({
    name: z.string().min(1),
    value: jsonValueSchema,
    status: z.literal("illustrative"),
    unit: z.string().optional(),
    description: z.string().optional(),
  }),
  z.object({
    name: z.string().min(1),
    value: jsonValueSchema,
    status: z.literal("sourced"),
    sourceIds: z.array(z.string().min(1)).min(1),
    unit: z.string().optional(),
    description: z.string().optional(),
  }),
]);

const functionDefinitionSchema = z.object({
  kind: z.literal("function"),
  expression: z.string().min(1),
  variables: z.array(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]*$/)).min(1),
});

const networkDefinitionSchema = z.object({
  kind: z.literal("network"),
  layers: z
    .array(
      z.object({
        name: z.string().min(1),
        units: z.number().int().min(1).max(64),
        activation: z.enum(["identity", "relu", "tanh", "sigmoid"]),
      }),
    )
    .min(2)
    .max(8),
  loss: z.literal("mean-squared-error"),
});

const conceptSpecSchema = z
  .object({
    schemaVersion: z.literal("1.0"),
    conceptId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    title: z.string().min(1),
    level: z.enum(["beginner", "intermediate", "advanced"]),
    definition: z.discriminatedUnion("kind", [
      functionDefinitionSchema,
      networkDefinitionSchema,
    ]),
    parameters: z.array(parameterSchema),
    views: z.array(
      z.object({
        kind: z.enum(viewKinds),
        title: z.string().min(1),
        sourceIds: z.array(z.string().min(1)).optional(),
      }),
    ),
    narrationSteps: z.array(
      z.object({
        id: z.string().min(1),
        text: z.string().min(1),
        sourceIds: z.array(z.string().min(1)).optional(),
      }),
    ),
    sources: z.array(sourceSchema),
  })
  .superRefine((spec, context) => {
    const sourceIds = new Set(spec.sources.map((source) => source.id));
    if (sourceIds.size !== spec.sources.length) {
      context.addIssue({
        code: "custom",
        message: "Source IDs must be unique.",
        path: ["sources"],
      });
    }

    const references = [
      ...spec.parameters.flatMap((parameter) =>
        parameter.status === "sourced" ? parameter.sourceIds : [],
      ),
      ...spec.views.flatMap((view) => view.sourceIds ?? []),
      ...spec.narrationSteps.flatMap((step) => step.sourceIds ?? []),
    ];

    for (const id of references) {
      if (!sourceIds.has(id)) {
        context.addIssue({
          code: "custom",
          message: `Unknown source ID: ${id}`,
          path: ["sources"],
        });
      }
    }
  });

type ValidatedConceptSpec = z.infer<typeof conceptSpecSchema>;
```

## Example: gradient descent on `f(x,y)=x²+3y²`

The function and run settings are intentionally chosen for demonstration.
They are marked illustrative values; the cited source backs the general
gradient-descent update described in the narration, not these chosen values.

```json
{
  "schemaVersion": "1.0",
  "conceptId": "gradient-descent-quadratic",
  "title": "Gradient descent on an uneven quadratic",
  "level": "beginner",
  "definition": {
    "kind": "function",
    "expression": "x^2 + 3*y^2",
    "variables": ["x", "y"]
  },
  "parameters": [
    {
      "name": "learningRate",
      "value": 0.1,
      "status": "illustrative",
      "description": "Step size used for each update."
    },
    {
      "name": "startPoint",
      "value": [2, 1],
      "status": "illustrative",
      "description": "Initial (x, y) position."
    },
    {
      "name": "iterations",
      "value": 20,
      "status": "illustrative",
      "unit": "steps"
    },
    {
      "name": "xRange",
      "value": [-3, 3],
      "status": "illustrative",
      "description": "Visible x interval for the surface and contour views."
    },
    {
      "name": "yRange",
      "value": [-3, 3],
      "status": "illustrative",
      "description": "Visible y interval for the surface and contour views."
    }
  ],
  "views": [
    {
      "kind": "surface-3d",
      "title": "Loss surface"
    },
    {
      "kind": "contour-2d",
      "title": "Contour and descent path"
    },
    {
      "kind": "loss-curve",
      "title": "Function value by iteration"
    }
  ],
  "narrationSteps": [
    {
      "id": "gradient-direction",
      "text": "At each step, gradient descent moves opposite the gradient; the learning rate controls the step size.",
      "sourceIds": ["deep-learning-optimization"]
    },
    {
      "id": "uneven-curvature",
      "text": "This illustrative function is steeper in y than in x, so the two coordinates can change at different rates."
    },
    {
      "id": "approach-minimum",
      "text": "Follow the marker and compare its path with the decreasing function value."
    }
  ],
  "sources": [
    {
      "id": "deep-learning-optimization",
      "url": "https://www.deeplearningbook.org/contents/optimization.html",
      "title": "Deep Learning: Optimization for Training Deep Models",
      "claim": "Gradient-based optimization updates parameters using information from the gradient of the objective."
    }
  ]
}
```

## Example: 2-4-1 neural network

The layer sizes, activation choices, weights, biases, training example, and
training settings below are an illustrative toy setup. The source supports
the general multilayer-perceptron context, not the specific numeric values.

```json
{
  "schemaVersion": "1.0",
  "conceptId": "small-neural-network-2-4-1",
  "title": "A small 2-4-1 neural network",
  "level": "intermediate",
  "definition": {
    "kind": "network",
    "layers": [
      {
        "name": "input",
        "units": 2,
        "activation": "identity"
      },
      {
        "name": "hidden",
        "units": 4,
        "activation": "tanh"
      },
      {
        "name": "output",
        "units": 1,
        "activation": "sigmoid"
      }
    ],
    "loss": "mean-squared-error"
  },
  "parameters": [
    {
      "name": "weights.0to1",
      "value": [
        [0.2, -0.1],
        [0.4, 0.3],
        [-0.3, 0.2],
        [0.1, 0.5]
      ],
      "status": "illustrative",
      "description": "Initial weights from the two input units to four hidden units."
    },
    {
      "name": "biases.1",
      "value": [0.05, 0, -0.05, 0.1],
      "status": "illustrative",
      "description": "Initial biases for the hidden layer."
    },
    {
      "name": "weights.1to2",
      "value": [[0.3, -0.2, 0.4, 0.1]],
      "status": "illustrative",
      "description": "Initial weights from the four hidden units to the output unit."
    },
    {
      "name": "biases.2",
      "value": [0],
      "status": "illustrative",
      "description": "Initial bias for the output layer."
    },
    {
      "name": "learningRate",
      "value": 0.1,
      "status": "illustrative"
    },
    {
      "name": "trainingInput",
      "value": [0.7, -0.2],
      "status": "illustrative"
    },
    {
      "name": "targetOutput",
      "value": [1],
      "status": "illustrative"
    },
    {
      "name": "epochs",
      "value": 10,
      "status": "illustrative",
      "unit": "epochs"
    }
  ],
  "views": [
    {
      "kind": "network-graph",
      "title": "Network structure",
      "sourceIds": ["deep-learning-mlp"]
    },
    {
      "kind": "loss-curve",
      "title": "Training loss"
    }
  ],
  "narrationSteps": [
    {
      "id": "forward-pass",
      "text": "Each layer transforms its inputs using learned weights, biases, and an activation function.",
      "sourceIds": ["deep-learning-mlp"]
    },
    {
      "id": "update-weights",
      "text": "Training adjusts the illustrative weights and biases to reduce the selected loss."
    },
    {
      "id": "inspect-loss",
      "text": "Use the loss curve to inspect how this short illustrative run changes the model output."
    }
  ],
  "sources": [
    {
      "id": "deep-learning-mlp",
      "url": "https://www.deeplearningbook.org/contents/mlp.html",
      "title": "Deep Learning: Deep Feedforward Networks",
      "claim": "A multilayer perceptron is a feedforward neural network composed of layers of units."
    }
  ]
}
```

## Validation and rendering notes

- Validate shape and source references before a spec enters the module
  registry.
- Bound expression length, variable count, iteration count, layer count, and
  tensor dimensions before running calculations.
- Parse and evaluate the function through a restricted mathjs interface;
  never evaluate arbitrary JavaScript from a spec.
- Validate that every sourced parameter has at least one valid source ID and
  that illustrative parameters do not cite sources as evidence for their
  chosen values.
- A label or narration item uses its `sourceIds` to display citation markers
  and open the matching source claim. Labels for illustrative values should
  instead be marked “Illustrative.”
- Keep the original spec and rendered runtime state separate so changing a
  slider cannot silently rewrite the evidence or source claim.
