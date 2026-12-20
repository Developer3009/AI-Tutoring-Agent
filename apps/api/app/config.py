from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

REPOSITORY_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=REPOSITORY_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        env_ignore_empty=True,
    )

    kaggle_llm_url: str = ""
    kaggle_api_key: SecretStr = SecretStr("")
    kaggle_model: str = "Qwen/Qwen2.5-7B-Instruct"
    tavily_api_key: SecretStr = SecretStr("")
    visualtutor_database_path: Path = (
        Path.home() / ".local/share/visualtutor/lessons.sqlite3"
    )
