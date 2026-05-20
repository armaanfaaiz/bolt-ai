# Website Builder AI

AI-assisted website builder (React + Vite frontend, Express + Gemini backend, WebContainer preview).

## Setup

1. Copy `be/.env.example` to `be/.env` and set `GEMINI_API_KEY`.
2. From this folder:

```bash
npm install
cd be && npm install && cd ../frontend && npm install && cd ..
npm run dev
```

3. Open the Vite URL shown in the terminal (e.g. `http://localhost:5173`).

## Scripts

- `npm run dev` — starts backend (port 3000) and frontend together.
