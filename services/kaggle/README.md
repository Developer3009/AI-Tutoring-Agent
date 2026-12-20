# Kaggle model endpoint (development)

The app and its database run on the user's computer. Kaggle runs only the model.
This is a development/demo connection, not a public production hosting setup.

## Notebook setup

1. Create a Kaggle notebook with Internet enabled and an NVIDIA GPU runtime.
   The initial endpoint uses CUDA/vLLM; it does not run on a TPU runtime.
2. Add a Kaggle Secret named `KAGGLE_API_KEY`. Use a long random value and do
   not print it in notebook output.
3. Install a vLLM build compatible with the notebook's Python, CUDA, and GPU
   runtime. Then start the OpenAI-compatible server:

   ```python
   import os
   import subprocess
   import sys
   from kaggle_secrets import UserSecretsClient

   api_key = UserSecretsClient().get_secret("KAGGLE_API_KEY")
   model = "Qwen/Qwen2.5-3B-Instruct"

   server = subprocess.Popen([
       "vllm", "serve", model,
       "--dtype", "half",
       "--max-model-len", "4096",
       "--gpu-memory-utilization", "0.88",
       "--port", "8000",
       "--api-key", api_key,
   ])
   ```

   For a runnable, end-to-end Kaggle notebook that checks the GPU, loads
   `HF_TOKEN` and `KAGGLE_API_KEY` from Kaggle Secrets, starts vLLM, tests JSON
   generation, and opens a temporary tunnel, use [`KAGGLE_LLM.ipynb`](../../KAGGLE_LLM.ipynb).

   This uses vLLM's documented OpenAI-compatible `vllm serve` command. Check
   [the official serving guide](https://docs.vllm.ai/en/latest/serving/openai_compatible_server/)
   if the installed vLLM version changes its options.

4. In another notebook cell, install and run Cloudflare `cloudflared` using
   Cloudflare's official Linux instructions. Start a temporary tunnel to
   `http://127.0.0.1:8000`:

   ```bash
   cloudflared tunnel --url http://127.0.0.1:8000
   ```

5. Copy the generated `https://....trycloudflare.com` URL into the local
   project's `.env` as `KAGGLE_LLM_URL`, and set `KAGGLE_MODEL` to
   `Qwen/Qwen2.5-3B-Instruct`. `KAGGLE_API_KEY` in the local `.env` must match
   the Kaggle Secret used by vLLM. Restart the local API.

The temporary URL changes when the notebook restarts. Stop the notebook when
you are done. The tunnel URL and API key are credentials: do not publish them,
commit them, or paste them into the frontend.

Kaggle runtime packages and GPU availability vary. If vLLM cannot install or
start in the selected runtime, the API will report the model as unavailable;
do not assume that a GPU notebook can also run this CUDA-based endpoint on TPU.
