from typing import Annotated, Any, Literal, Union

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    HttpUrl,
    StringConstraints,
    model_validator,
)


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


Topic = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=3, max_length=160),
]


class LessonRequest(StrictModel):
    topic: Topic
    level: Literal["school", "undergrad", "advanced"] = "undergrad"


class SourceRef(StrictModel):
    marker: str = Field(pattern=r"^S[1-9]\d*$")
    title: str = Field(min_length=1, max_length=300)
    url: HttpUrl
    excerpt: str = Field(min_length=1, max_length=5000)


class OrbitBody(StrictModel):
    name: str = Field(min_length=1, max_length=40)
    color: str = Field(pattern=r"^#[0-9A-Fa-f]{6}$")
    orbit_radius: float = Field(ge=0.5, le=5)
    size: float = Field(gt=0.04, le=0.5)


class OrbitParams(StrictModel):
    center_label: str = Field(default="Central body", max_length=40)
    bodies: list[OrbitBody] = Field(min_length=1, max_length=8)


class OrbitScene(StrictModel):
    template: Literal["orbit_system"]
    params: OrbitParams


class WaveParams(StrictModel):
    amplitude: float = Field(ge=0.2, le=2)
    frequency: float = Field(ge=0.2, le=8)
    phase: float = Field(ge=-6.28, le=6.28)
    label: str = Field(default="Wave", max_length=40)


class WaveScene(StrictModel):
    template: Literal["wave_sim"]
    params: WaveParams


class GraphNode(StrictModel):
    id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,24}$")
    label: str = Field(min_length=1, max_length=50)


class GraphEdge(StrictModel):
    source: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,24}$")
    target: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,24}$")
    label: str = Field(default="", max_length=40)


class ConceptGraphParams(StrictModel):
    nodes: list[GraphNode] = Field(min_length=2, max_length=10)
    edges: list[GraphEdge] = Field(min_length=1, max_length=16)

    @model_validator(mode="after")
    def edges_reference_existing_nodes(self) -> "ConceptGraphParams":
        node_ids = {node.id for node in self.nodes}
        if len(node_ids) != len(self.nodes):
            raise ValueError("Concept graph node IDs must be unique.")
        if any(
            edge.source not in node_ids or edge.target not in node_ids
            for edge in self.edges
        ):
            raise ValueError("Concept graph edges must reference existing nodes.")
        return self


class ConceptGraphScene(StrictModel):
    template: Literal["concept_graph"]
    params: ConceptGraphParams


SceneSpec = Annotated[
    Union[OrbitScene, WaveScene, ConceptGraphScene],
    Field(discriminator="template"),
]


class NarrationStep(StrictModel):
    text: str = Field(min_length=1, max_length=240)
    action: dict[str, Any] = Field(default_factory=dict)


class LessonSection(StrictModel):
    position: int = Field(ge=1)
    title: str = Field(min_length=1, max_length=120)
    objective: str = Field(min_length=1, max_length=240)
    content_md: str = Field(min_length=1, max_length=12000)
    scene: SceneSpec
    narration_steps: list[NarrationStep] = Field(default_factory=list, max_length=8)


class LessonDraft(StrictModel):
    summary: str = Field(min_length=1, max_length=1000)
    sections: list[LessonSection] = Field(min_length=2, max_length=6)


class Lesson(StrictModel):
    id: str
    topic: str
    level: Literal["school", "undergrad", "advanced"]
    status: Literal["complete"] = "complete"
    summary: str
    sections: list[LessonSection]
    sources: list[SourceRef] = Field(min_length=1, max_length=4)
    created_at: str
