import httpx

from app.config import Settings


class ModelUnavailableError(Exception):
    pass


class OpenAICompatibleClient:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    async def complete_json(self, system_prompt: str, user_prompt: str) -> str:
        base_url = self.settings.kaggle_llm_url.strip().rstrip("/")
        api_key = self.settings.kaggle_api_key.get_secret_value()
        if not base_url or not api_key:
            raise ModelUnavailableError(
                "The Kaggle model is not configured. Set KAGGLE_LLM_URL and "
                "KAGGLE_API_KEY in the local .env file, then restart the API."
            )
        if not base_url.startswith(("https://", "http://")):
            raise ModelUnavailableError(
                "KAGGLE_LLM_URL must be an HTTP or HTTPS URL."
            )

        versioned_url = base_url if base_url.endswith("/v1") else f"{base_url}/v1"
        headers = {"Authorization": f"Bearer {api_key}"}
        payload = {
            "model": self.settings.kaggle_model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": 0.2,
            "max_tokens": 3600,
            "response_format": {"type": "json_object"},
        }

        try:
            async with httpx.AsyncClient(
                timeout=httpx.Timeout(120.0, connect=10.0),
                follow_redirects=False,
            ) as client:
                response = await client.post(
                    f"{versioned_url}/chat/completions",
                    headers=headers,
                    json=payload,
                )
                response.raise_for_status()
                content = response.json()["choices"][0]["message"]["content"]
        except httpx.TimeoutException as error:
            raise ModelUnavailableError(
                "The Kaggle model did not respond before the 120-second timeout."
            ) from error
        except httpx.HTTPStatusError as error:
            raise ModelUnavailableError(
                f"The Kaggle model returned HTTP {error.response.status_code}. "
                "Check the notebook server, model name, and API key."
            ) from error
        except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as error:
            raise ModelUnavailableError(
                "Could not read a valid chat completion from the Kaggle model. "
                "Check that the endpoint provides the OpenAI-compatible API."
            ) from error

        if not isinstance(content, str) or not content.strip():
            raise ModelUnavailableError(
                "The Kaggle model returned an empty lesson response."
            )
        return content.strip()
