"use client";

import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";

import SceneViewer from "./components/scene-viewer";
import type { Lesson, RecentLesson, SourceRef } from "./lib/types";

const API_BASE =
  (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api/v1").replace(
    /\/$/,
    "",
  );

type ConnectionState = "checking" | "connected" | "needs-config" | "unavailable";
type LessonLevel = Lesson["level"];
const LESSON_LEVELS: readonly LessonLevel[] = [
  "school",
  "undergrad",
  "advanced",
];

function isLessonLevel(value: string): value is LessonLevel {
  return LESSON_LEVELS.some((levelOption) => levelOption === value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isLesson(value: unknown): value is Lesson {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.topic === "string" &&
    typeof value.summary === "string" &&
    Array.isArray(value.sections) &&
    Array.isArray(value.sources)
  );
}

function isRecentLesson(value: unknown): value is RecentLesson {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.topic === "string" &&
    typeof value.level === "string" &&
    typeof value.created_at === "string"
  );
}

function getErrorMessage(body: unknown, fallback: string): string {
  if (!isRecord(body) || !("detail" in body)) return fallback;
  if (typeof body.detail === "string") return body.detail;
  if (Array.isArray(body.detail)) {
    const messages = body.detail
      .map((item) =>
        isRecord(item) && typeof item.msg === "string" ? item.msg : null,
      )
      .filter((message): message is string => message !== null);
    if (messages.length) return messages.join(" ");
  }
  return fallback;
}

async function apiRequest<T>(
  path: string,
  init: RequestInit,
  validate: (value: unknown) => value is T,
): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, init);
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      getErrorMessage(body, `The local API returned HTTP ${response.status}.`),
    );
  }
  if (!validate(body)) {
    throw new Error("The local API returned data in an unexpected format.");
  }
  return body;
}

function fetchRecentLessons(signal?: AbortSignal): Promise<RecentLesson[]> {
  return apiRequest("/lessons?limit=8", { signal }, isRecentList);
}

function isHealth(value: unknown): value is { model_configured: boolean } {
  return isRecord(value) && typeof value.model_configured === "boolean";
}

function isRecentList(value: unknown): value is RecentLesson[] {
  return Array.isArray(value) && value.every(isRecentLesson);
}

export default function Studio() {
  const [topic, setTopic] = useState("");
  const [level, setLevel] = useState<LessonLevel>("undergrad");
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [activeSection, setActiveSection] = useState(0);
  const [recent, setRecent] = useState<RecentLesson[]>([]);
  const [connection, setConnection] = useState<ConnectionState>("checking");
  const [isLoading, setIsLoading] = useState(false);
  const [loadingLessonId, setLoadingLessonId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const activeLessonSection = useMemo(
    () => lesson?.sections[activeSection] ?? null,
    [activeSection, lesson],
  );

  useEffect(() => {
    const controller = new AbortController();
    void apiRequest(
      "/health",
      { signal: controller.signal },
      isHealth,
    )
      .then((health) => {
        setConnection(health.model_configured ? "connected" : "needs-config");
      })
      .catch(() => {
        if (!controller.signal.aborted) setConnection("unavailable");
      });
    void fetchRecentLessons(controller.signal)
      .then((items) => setRecent(items))
      .catch((requestError: unknown) => {
        if (controller.signal.aborted) return;
        setHistoryError(
          requestError instanceof Error
            ? requestError.message
            : "Could not load saved lessons.",
        );
      });
    return () => controller.abort();
  }, []);

  async function handleGenerate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsLoading(true);
    setLesson(null);
    setActiveSection(0);
    try {
      const generated = await apiRequest(
        "/lessons",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ topic: topic.trim(), level }),
        },
        isLesson,
      );
      setLesson(generated);
      setConnection("connected");
      try {
        setRecent(await fetchRecentLessons());
        setHistoryError(null);
      } catch (historyRequestError) {
        setHistoryError(
          historyRequestError instanceof Error
            ? historyRequestError.message
            : "Could not refresh saved lessons.",
        );
      }
    } catch (requestError) {
      const message =
        requestError instanceof Error
          ? requestError.message
          : "The lesson could not be generated.";
      setError(message);
      if (message.includes("KAGGLE_LLM_URL") || message.includes("model")) {
        setConnection("needs-config");
      }
    } finally {
      setIsLoading(false);
    }
  }

  async function openSavedLesson(id: string) {
    setLoadingLessonId(id);
    setError(null);
    try {
      const saved = await apiRequest(
        `/lessons/${encodeURIComponent(id)}`,
        {},
        isLesson,
      );
      setLesson(saved);
      setTopic(saved.topic);
      setLevel(saved.level);
      setActiveSection(0);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not open the saved lesson.",
      );
    } finally {
      setLoadingLessonId(null);
    }
  }

  const connectionText: Record<ConnectionState, string> = {
    checking: "Checking local service",
    connected: "Model endpoint configured",
    "needs-config": "Model setup needed",
    unavailable: "API unavailable",
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="brand" href="/" aria-label="VisualTutor home">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="21" height="21" fill="none">
              <circle cx="12" cy="12" r="2.2" fill="currentColor" />
              <ellipse
                cx="12"
                cy="12"
                rx="9"
                ry="4.3"
                stroke="currentColor"
                strokeWidth="1.5"
              />
              <ellipse
                cx="12"
                cy="12"
                rx="9"
                ry="4.3"
                stroke="currentColor"
                strokeWidth="1.5"
                transform="rotate(60 12 12)"
              />
            </svg>
          </span>
          <span className="brand-name">
            visual<span>tutor</span>
          </span>
        </Link>
        <div className="topbar-right">
          <span className="connection" data-state={connection}>
            <span className="connection-dot" aria-hidden="true" />
            {connectionText[connection]}
          </span>
          <span className="topbar-tag">Local learning studio</span>
        </div>
      </header>

      <main className="workspace">
        <section className="intro" aria-labelledby="page-title">
          <div>
            <p className="eyebrow">Learn it. See it. Understand it.</p>
            <h1 id="page-title">Make a complex idea click.</h1>
            <p className="intro-copy">
              Create a source-backed lesson, then explore the idea through a
              visual model you can interact with.
            </p>
          </div>
          <div className="local-note">
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              width="15"
              height="15"
              fill="none"
            >
              <path
                d="M8 1.8 13 3.7v3.8c0 3.1-2.2 5.3-5 6.7-2.8-1.4-5-3.6-5-6.7V3.7L8 1.8Z"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
              <path
                d="m5.7 7.8 1.5 1.5 3.1-3.1"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Saved history stays on this device
          </div>
        </section>

        <div className="workspace-grid">
          <aside className="panel form-panel" aria-label="Lesson controls">
            <form onSubmit={handleGenerate}>
              <div className="form-panel-inner">
                <div className="form-panel-heading">
                  <h2 className="panel-heading">Build a lesson</h2>
                  <p className="panel-subtitle">
                    Choose a topic and level. Your lesson will include sources
                    and a safe, interactive visual.
                  </p>
                </div>
                <div className="field">
                  <label htmlFor="topic">What do you want to understand?</label>
                  <input
                    id="topic"
                    name="topic"
                    type="text"
                    minLength={3}
                    maxLength={160}
                    placeholder="e.g. How do black holes form?"
                    value={topic}
                    onChange={(event) => setTopic(event.target.value)}
                    required
                  />
                  <span className="field-hint">
                    Be specific for more focused research.
                  </span>
                </div>
                <div className="field">
                  <label htmlFor="level">Learning level</label>
                  <select
                    id="level"
                    name="level"
                    value={level}
                    onChange={(event) => {
                      if (isLessonLevel(event.target.value)) {
                        setLevel(event.target.value);
                      }
                    }}
                  >
                    <option value="school">School</option>
                    <option value="undergrad">Undergraduate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </div>
                {error && (
                  <div className="error-box" role="alert">
                    {error}
                  </div>
                )}
                {connection === "needs-config" && !error && (
                  <div className="notice-box" role="status">
                    Add your Kaggle endpoint and key to the local <code>.env</code>{" "}
                    file, then restart the API.
                  </div>
                )}
                {connection === "unavailable" && !error && (
                  <div className="notice-box" role="status">
                    Start the FastAPI service on port 8000 to create and open
                    lessons.
                  </div>
                )}
                <div className="submit-row">
                  <button
                    className="primary-button"
                    type="submit"
                    disabled={isLoading || connection === "unavailable"}
                  >
                    {isLoading ? (
                      <>
                        <span className="spinner" aria-hidden="true" />
                        Researching your topic…
                      </>
                    ) : (
                      <>
                        <span aria-hidden="true">＋</span>
                        Generate lesson
                      </>
                    )}
                  </button>
                </div>
                <p className="field-hint">
                  Your topic and retrieved excerpts are sent to your configured
                  Kaggle model. Saved lesson history remains local.
                </p>
              </div>
            </form>

            <section className="recent" aria-labelledby="recent-title">
              <h3 className="recent-title" id="recent-title">
                Recent lessons
              </h3>
              {historyError ? (
                <p className="field-hint">{historyError}</p>
              ) : recent.length ? (
                <div className="recent-list">
                  {recent.map((item) => (
                    <button
                      className="recent-item"
                      type="button"
                      key={item.id}
                      disabled={loadingLessonId !== null}
                      onClick={() => void openSavedLesson(item.id)}
                    >
                      <span className="recent-dot" aria-hidden="true" />
                      <span>{item.topic}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="field-hint">Your saved lessons will appear here.</p>
              )}
            </section>
          </aside>

          <div className="content-column">
            {isLoading ? (
              <section className="panel loading-state" aria-live="polite">
                <div>
                  <span className="loading-orbit" aria-hidden="true" />
                  <h2>Putting the pieces together</h2>
                  <p>
                    Searching sources, drafting the lesson, and checking its
                    citations and visual model.
                  </p>
                </div>
              </section>
            ) : lesson && activeLessonSection ? (
              <LessonView
                lesson={lesson}
                activeSection={activeSection}
                onSectionChange={setActiveSection}
                section={activeLessonSection}
              />
            ) : (
              <section className="panel empty-state">
                <div className="empty-inner">
                  <div className="empty-visual" aria-hidden="true">
                    <svg viewBox="0 0 72 72" width="63" height="63" fill="none">
                      <path
                        d="M14 48.5 28 24l9 15 7-11 14 20.5H14Z"
                        stroke="currentColor"
                        strokeWidth="2.3"
                        strokeLinejoin="round"
                      />
                      <circle cx="49" cy="19" r="5" stroke="currentColor" strokeWidth="2.3" />
                      <path
                        d="M20 56h32"
                        stroke="currentColor"
                        strokeWidth="2.3"
                        strokeLinecap="round"
                      />
                    </svg>
                  </div>
                  <h2>Your next “aha” moment starts here</h2>
                  <p>
                    Enter a topic to build a cited lesson with an interactive
                    diagram or 3D model. Generated visuals use built-in
                    templates, never executable AI code.
                  </p>
                </div>
              </section>
            )}
            <p className="footer-note">
              Research sources are shown with each lesson. Always verify
              important information with the linked references.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}

function LessonView({
  lesson,
  activeSection,
  onSectionChange,
  section,
}: {
  lesson: Lesson;
  activeSection: number;
  onSectionChange: (index: number) => void;
  section: Lesson["sections"][number];
}) {
  return (
    <article className="panel result-panel">
      <header className="result-header">
        <div className="result-meta">
          <span>Research-backed lesson</span>
          <span aria-hidden="true">·</span>
          <span>{lesson.level}</span>
          <span aria-hidden="true">·</span>
          <span>{lesson.sections.length} sections</span>
        </div>
        <h2>{lesson.topic}</h2>
        <p className="result-summary">{lesson.summary}</p>
      </header>

      <div className="lesson-layout">
        <nav className="section-nav" aria-label="Lesson sections">
          <p className="section-nav-title">Lesson outline</p>
          {lesson.sections.map((item, index) => (
            <button
              className="section-button"
              key={item.position}
              type="button"
              aria-current={index === activeSection ? "step" : undefined}
              onClick={() => onSectionChange(index)}
            >
              <span className="section-number">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span>{item.title}</span>
            </button>
          ))}
        </nav>

        <section className="lesson-section" aria-live="polite">
          <h3 className="panel-heading">{section.title}</h3>
          <p className="objective">
            <strong>Learning objective</strong>
            {section.objective}
          </p>
          <div className="lesson-body">
            {section.content_md
              .split(/\n\s*\n/)
              .filter(Boolean)
              .map((paragraph, index) => (
                <p key={`${section.position}-${index}`}>
                  <CitedText text={paragraph} sources={lesson.sources} />
                </p>
              ))}
          </div>
          <SceneViewer
            key={`${lesson.id}-${section.position}`}
            scene={section.scene}
            title={section.title}
          />
        </section>
      </div>

      <section className="source-panel" aria-labelledby="sources-title">
        <h3 id="sources-title">Sources used in this lesson</h3>
        <div className="source-list">
          {lesson.sources.map((source) => (
            <SourceCard key={source.marker} source={source} />
          ))}
        </div>
      </section>
    </article>
  );
}

function CitedText({
  text,
  sources,
}: {
  text: string;
  sources: SourceRef[];
}) {
  return text.split(/(\[\[S\d+\]\])/g).map((part, index) => {
    const source = sources.find((item) => `[[${item.marker}]]` === part);
    if (!source) return <span key={index}>{part}</span>;
    return (
      <a
        key={index}
        href={source.url}
        target="_blank"
        rel="noreferrer"
        aria-label={`Source ${source.marker}: ${source.title}`}
      >
        [{source.marker}]
      </a>
    );
  });
}

function SourceCard({ source }: { source: SourceRef }) {
  return (
    <article className="source-card">
      <div className="source-card-header">
        <span className="source-marker">{source.marker}</span>
        <a
          className="source-link"
          href={source.url}
          target="_blank"
          rel="noreferrer"
        >
          {source.title}
        </a>
      </div>
      <p>{source.excerpt}</p>
    </article>
  );
}
