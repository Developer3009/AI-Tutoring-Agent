import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

from app.schemas import Lesson


class LessonStore:
    def __init__(self, database_path: Path) -> None:
        self.database_path = database_path.expanduser()
        self.database_path.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as connection:
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS lessons (
                    id TEXT PRIMARY KEY,
                    topic TEXT NOT NULL,
                    level TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    body TEXT NOT NULL
                )
                """
            )
            connection.execute(
                "CREATE INDEX IF NOT EXISTS idx_lessons_created_at "
                "ON lessons(created_at DESC)"
            )

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        connection = sqlite3.connect(self.database_path, timeout=10)
        connection.row_factory = sqlite3.Row
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    def save(self, lesson: Lesson) -> None:
        with self._connect() as connection:
            connection.execute(
                """
                INSERT INTO lessons (id, topic, level, created_at, body)
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    lesson.id,
                    lesson.topic,
                    lesson.level,
                    lesson.created_at,
                    lesson.model_dump_json(),
                ),
            )

    def get(self, lesson_id: str) -> Lesson | None:
        with self._connect() as connection:
            row = connection.execute(
                "SELECT body FROM lessons WHERE id = ?", (lesson_id,)
            ).fetchone()
        if row is None:
            return None
        return Lesson.model_validate_json(row["body"])

    def list_recent(self, limit: int = 10) -> list[dict[str, str]]:
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT id, topic, level, created_at
                FROM lessons
                ORDER BY created_at DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
        return [dict(row) for row in rows]
