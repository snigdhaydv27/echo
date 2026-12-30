# Echo

[Open Echo](https://echo-chat-snigdha.vercel.app) · Next.js, TypeScript, Tailwind and FastAPI

Echo is a personal chat app inspired by [Talaash](https://github.com/imrofayel/Talaash). Search or resume saved conversations, switch themes, render Markdown and code, copy answers, or export the current chat as Markdown. Use Enter to send and Shift+Enter for a new line.

## Free chat options

- **SmolLM2 · Browser** runs locally on the visitor’s device with Transformers.js. First use fetches approximately 390 MB of weights plus the runtime. Browser caching, available memory, CPU speed and network reliability affect startup. It is a small model best suited to simple prompts. Stopping a request discards its answer, but an in-progress browser computation may continue.
- **OpenRouter** offers automatic free routing and a changing catalog of free text models. Add an optional personal key in Settings. It stays in tab memory and is sent directly to OpenRouter. Reloading clears it. Selected prompts, recent history and saved facts are sent to the provider. Rate limits and model availability vary.
- **Qwen · Local** uses a separate Python runtime and a larger model on your own computer. Installation is below.

## Manual deployment

Echo runs on [Vercel Hobby](https://echo-chat-snigdha.vercel.app) and [Render Free](https://echo-backend-6n38.onrender.com/health). GitHub Actions runs tests and builds on push. It does not deploy.

1. Push the release to the main branch on GitHub. Open the echo-backend web service in My Workspace on Render. Leave Auto-Deploy off and choose **Manual Deploy → Deploy latest commit**. Verify the deployed commit and check [/health](https://echo-backend-6n38.onrender.com/health) and [/api/models](https://echo-backend-6n38.onrender.com/api/models). Free services can sleep when idle. The frontend falls back to the public model catalog.
2. Render uses Python with root directory `backend`, build command `pip install -r requirements.txt` and start command `uvicorn main:app --host 0.0.0.0 --port $PORT`. Set ECHO_PROVIDER to openrouter and CORS_ORIGINS to https://echo-chat-snigdha.vercel.app.
3. The Vercel project echo-chat-snigdha uses Next.js with NEXT_PUBLIC_API_URL set to https://echo-backend-6n38.onrender.com. For new frontend code, deploy the frontend directory to that project. From a linked frontend directory run `vercel --prod`. A dashboard redeploy reuses the source from the selected deployment.
4. Leave OPENROUTER_API_KEY unset on public servers. In that configuration Render serves the catalog and browser inference runs on the visitor's device. Personal OpenRouter requests go directly to the provider. The optional /api/chat endpoint needs a configured server model. Add authentication and rate limits before sharing a server key. Keep secrets in backend/.env or Render environment variables, never in frontend variables.

## Fresh installation

Use Python 3.11–3.13 and Node.js 22 or newer. Run from the repository root in PowerShell.

```powershell
python -m venv backend/venv
.\backend\venv\Scripts\Activate.ps1
python -m pip install -r backend/requirements.txt
npm.cmd ci --prefix frontend
```

For local inference, install the CPU runtime and download the model once. The downloader needs about 2.3 GB free during installation. It verifies the SHA-256 checksum before enabling the model. Rerun it to resume interrupted transfers.

```powershell
python -m pip install llama-cpp-python==0.3.35 --extra-index-url https://abetlen.github.io/llama-cpp-python/whl/cpu
python backend/download_model.py

```

If pip cannot find a wheel for your platform, building llama-cpp-python requires a C++ compiler and CMake. The model comes from [Qwen on Hugging Face](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF). Its weights and local credentials are excluded from Git.

## Run separately

Run each command in a separate terminal from the root, with the Python environment activated for the API.

```sh
python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000
npm --prefix frontend run dev -- --hostname 127.0.0.1 --port 3000
```

For a production build, use `npm --prefix frontend run build` then `npm --prefix frontend start`. Set NEXT_PUBLIC_API_URL in frontend/.env.local before building for another backend. Set CORS_ORIGINS in backend/.env to comma-separated frontend origins without trailing slashes or spaces. The API has no authentication. Keep it on loopback or add access controls and rate limits before public use.

## Conversation data

Chats and up to 20 extracted facts are stored unencrypted in browser local storage, shared by anyone using that browser profile and origin. Use the same URL each time. Echo sends up to four recent exchanges plus saved facts. The browser model uses a shorter context. Use “Remember that …” to save a fact. Local Qwen also attempts automatic extraction. Facts can be inaccurate. Clear chat removes the selected transcript. Forget facts removes shared facts while keeping transcripts. Previous unscoped Chroma data in backend/agent_memory is left untouched and unused.

## Verification

```powershell
python -m pip install httpx
python -m unittest discover -s backend -v
cd frontend
npm.cmd run lint
npm.cmd run build
```

With the frontend running on 127.0.0.1:3000 and Google Chrome installed, run `npx playwright test` in frontend. To include live inference, start the API and set `$env:ECHO_LIVE="1"` before running the tests. Set $env:ECHO_BROWSER="1" to test on-device generation with a fresh browser download.
