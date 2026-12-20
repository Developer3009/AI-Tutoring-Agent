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
          <span className="topbar-tag">
            <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="none">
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
            Private workspace
          </span>
        </div>
      </header>

      <main className="workspace">
        <section className="intro" aria-labelledby="page-title">
          <div className="hero-copy">
            <p className="eyebrow">
              <span className="eyebrow-signal" aria-hidden="true" />
              VisualTutor <span aria-hidden="true">/</span> Learning studio
            </p>
            <h1 id="page-title">
              Understand the idea.
              <br />
              <span>See how it works.</span>
            </h1>
            <p className="intro-copy">
              Turn a question into a researched lesson, then explore the
              concept through an interactive visual model.
            </p>
            <div className="hero-points" aria-label="Studio features">
              <span>
                <svg aria-hidden="true" viewBox="0 0 16 16" width="15" height="15" fill="none">
                  <path
                    d="M3 2.5h6.5L13 6v7.5H3V2.5Z"
                    stroke="currentColor"
                    strokeWidth="1.3"
                    strokeLinejoin="round"
                  />
                  <path d="M9.5 2.8V6H13M5.2 8.6h5.6M5.2 10.8h4.2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
                </svg>
                Research-backed
              </span>
              <span>
                <svg aria-hidden="true" viewBox="0 0 16 16" width="15" height="15" fill="none">
                  <circle cx="8" cy="8" r="2" stroke="currentColor" strokeWidth="1.3" />
                  <ellipse cx="8" cy="8" rx="6" ry="2.8" stroke="currentColor" strokeWidth="1.2" />
                  <ellipse cx="8" cy="8" rx="6" ry="2.8" stroke="currentColor" strokeWidth="1.2" transform="rotate(60 8 8)" />
                </svg>
                Interactive 2D / 3D
              </span>
            </div>
          </div>
          <div className="hero-visual" aria-hidden="true">
            <svg className="hero-orbit" viewBox="0 0 420 270" fill="none">
              <defs>
                <radialGradient id="hero-core" cx="0" cy="0" r="1" gradientTransform="matrix(0 82 -82 0 210 135)" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#C5B8FF" />
                  <stop offset="1" stopColor="#7458F6" />
                </radialGradient>
                <linearGradient id="hero-orbit-line" x1="67" x2="351" y1="134" y2="135" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#8B7AFF" stopOpacity=".12" />
                  <stop offset=".5" stopColor="#AFA3FF" stopOpacity=".8" />
                  <stop offset="1" stopColor="#56D9D2" stopOpacity=".2" />
                </linearGradient>
              </defs>
              <ellipse cx="210" cy="135" stroke="url(#hero-orbit-line)" strokeWidth="1.2" rx="141" ry="51" />
              <ellipse cx="210" cy="135" stroke="#A79BFF" strokeOpacity=".36" strokeWidth="1" rx="113" ry="81" transform="rotate(-35 210 135)" />
              <ellipse cx="210" cy="135" stroke="#80D8D5" strokeOpacity=".32" strokeWidth="1" rx="113" ry="81" transform="rotate(35 210 135)" />
              <path d="M74 151c37-46 88-72 136-72 57 0 109 26 136 72" stroke="#A99EFF" strokeOpacity=".18" strokeDasharray="3 7" />
              <circle cx="210" cy="135" r="39" fill="url(#hero-core)" fillOpacity=".18" />
              <circle cx="210" cy="135" r="24" fill="url(#hero-core)" />
              <circle cx="210" cy="135" r="9" fill="#F6F4FF" fillOpacity=".92" />
              <circle cx="351" cy="135" r="8" fill="#65DED7" />
              <circle cx="120" cy="71" r="6" fill="#B2A5FF" />
              <circle cx="168" cy="216" r="5" fill="#A99EFF" />
              <circle cx="285" cy="75" r="4" fill="#80DED8" />
              <circle cx="74" cy="151" r="3" fill="#D1C9FF" />
            </svg>
            <span className="hero-chip hero-chip-top">
              <span className="hero-chip-dot" />
              Concept mapped
            </span>
            <span className="hero-chip hero-chip-bottom">QUESTION <span aria-hidden="true">→</span> INSIGHT</span>
          </div>
          <div className="local-note">
            <span className="local-note-dot" aria-hidden="true" />
            Saved lesson history stays on this device
          </div>
        </section>

        <div className="workspace-grid">
          <aside className="panel form-panel" aria-label="Lesson controls">
            <form onSubmit={handleGenerate}>
              <div className="form-panel-inner">
                <div className="form-panel-heading">
                  <p className="panel-kicker"><span>01</span> Start with a question</p>
                  <h2 className="panel-heading">Build a lesson</h2>
                  <p className="panel-subtitle">
                    A clear explanation, grounded in sources and made visual.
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
                <div className="topic-suggestions" aria-label="Example topics">
                  <span>Try</span>
                  <button type="button" onClick={() => setTopic("How do black holes form?")}>
                    Black holes
                  </button>
                  <button type="button" onClick={() => setTopic("How do neural networks learn?")}>
                    Neural networks
                  </button>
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
              <div className="recent-heading">
                <h3 className="recent-title" id="recent-title">Recent lessons</h3>
                <span className="recent-count">{recent.length}</span>
              </div>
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
                      <span className="recent-item-mark" aria-hidden="true">
                        <svg viewBox="0 0 18 18" width="17" height="17" fill="none">
                          <path d="M4 3.5h7l3 3v8H4v-11Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
                          <path d="M11 3.8v3h3M6.5 9h5M6.5 11.5h3.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                        </svg>
                      </span>
                      <span className="recent-item-copy">
                        <span className="recent-item-title">{item.topic}</span>
                        <span className="recent-item-meta">{item.level} level</span>
                      </span>
                      <span className="recent-arrow" aria-hidden="true">↗</span>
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
                    <svg viewBox="0 0 230 190" width="230" height="190" fill="none">
                      <path d="M52 96 113 53l66 42M52 96l62 54 65-55M113 53v97" stroke="#BDB4F9" strokeWidth="1.5" strokeDasharray="4 5" />
                      <circle cx="113" cy="53" r="22" fill="#F2F0FF" stroke="#9D8AF8" strokeWidth="1.5" />
                      <circle cx="52" cy="96" r="17" fill="#F2FAFA" stroke="#6BBDBB" strokeWidth="1.5" />
                      <circle cx="179" cy="95" r="17" fill="#F5F2FF" stroke="#9D8AF8" strokeWidth="1.5" />
                      <circle cx="114" cy="150" r="20" fill="#F2F0FF" stroke="#9D8AF8" strokeWidth="1.5" />
                      <circle cx="113" cy="53" r="5" fill="#8068ED" />
                      <circle cx="52" cy="96" r="4" fill="#4BABA9" />
                      <circle cx="179" cy="95" r="4" fill="#8068ED" />
                      <circle cx="114" cy="150" r="4" fill="#8068ED" />
                      <rect x="76" y="13" width="74" height="20" rx="10" fill="white" />
                      <text x="113" y="26" textAnchor="middle" fill="#6657A8" fontSize="8" fontWeight="700" letterSpacing="1.2">CORE IDEA</text>
                      <rect x="4" y="124" width="73" height="20" rx="10" fill="white" />
                      <text x="40.5" y="137" textAnchor="middle" fill="#4B8584" fontSize="8" fontWeight="700" letterSpacing="1">SOURCE</text>
                      <rect x="153" y="125" width="73" height="20" rx="10" fill="white" />
                      <text x="189.5" y="138" textAnchor="middle" fill="#6657A8" fontSize="8" fontWeight="700" letterSpacing="1">VISUAL</text>
                    </svg>
                  </div>
                  <p className="empty-kicker">A better way to learn</p>
                  <h2>Your next “aha” moment starts here</h2>
                  <p>
                    Enter a topic and get a cited lesson with an interactive
                    diagram or 3D model. Every visual uses a safe built-in
                    template.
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
          <span className="result-badge">
            <span className="result-badge-dot" aria-hidden="true" />
            Research-backed lesson
          </span>
          <span className="result-tag">{lesson.level} level</span>
          <span className="result-tag">{lesson.sections.length} sections</span>
        </div>
        <h2>{lesson.topic}</h2>
        <p className="result-summary">{lesson.summary}</p>
      </header>

      <div className="lesson-layout">
        <nav className="section-nav" aria-label="Lesson sections">
          <div className="section-nav-heading">
            <p className="section-nav-title">Lesson path</p>
            <span>{String(activeSection + 1).padStart(2, "0")} / {String(lesson.sections.length).padStart(2, "0")}</span>
          </div>
          <div className="section-progress" aria-hidden="true">
            <span style={{ width: `${((activeSection + 1) / lesson.sections.length) * 100}%` }} />
          </div>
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
          <p className="lesson-section-kicker">
            SECTION {String(activeSection + 1).padStart(2, "0")}
            <span aria-hidden="true">/</span>
            {String(lesson.sections.length).padStart(2, "0")}
          </p>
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
          <nav className="lesson-pagination" aria-label="Lesson navigation">
            <button
              type="button"
              className="secondary-button"
              disabled={activeSection === 0}
              onClick={() => onSectionChange(activeSection - 1)}
            >
              <span aria-hidden="true">←</span> Previous
            </button>
            <span>Section {activeSection + 1} of {lesson.sections.length}</span>
            <button
              type="button"
              className="secondary-button"
              disabled={activeSection === lesson.sections.length - 1}
              onClick={() => onSectionChange(activeSection + 1)}
            >
              Next section <span aria-hidden="true">→</span>
            </button>
          </nav>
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
