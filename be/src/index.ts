require("dotenv").config();
import express from "express";
import path from "path";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { BASE_PROMPT, getSystemPrompt } from "./prompts";
import {basePrompt as nodeBasePrompt} from "./defaults/node";
import {basePrompt as reactBasePrompt} from "./defaults/react";
import cors from "cors";

const API_VERSIONS = ["v1beta", "v1"] as const;
const MODEL_CANDIDATES = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-preview-05-20",
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash-lite-preview-06-17",
  "gemini-2.5-pro",
  "gemini-2.5-pro-preview-06-05",
  "gemini-2.0-flash",
  "gemini-2.0-flash-001",
  "gemini-2.0-flash-lite",
  "gemini-1.5-flash-latest",
  "gemini-1.5-flash-001",
  "gemini-1.5-flash",
  "gemini-1.5-flash-8b-latest",
  "gemini-1.5-flash-8b",
] as const;

async function callGemini(key: string, apiVersion: string, model: string, prompt: string, systemInstruction?: string) {
  const base = `https://generativelanguage.googleapis.com/${apiVersion}/models`;
  const modelPath = model.startsWith("models/") ? model : `models/${model}`;
  const url = `${base}/${modelPath}:generateContent?key=${encodeURIComponent(key)}`;
  const body: any = {
    contents: [
      {
        parts: [{ text: prompt }],
      },
    ],
    generationConfig: { temperature: 0.3 },
  };
  if (systemInstruction) {
    body.systemInstruction = systemInstruction;
  }
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let data: any = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    const code = data?.error?.code || res.status;
    const msg = data?.error?.message || `Gemini API error ${res.status}`;
    return { ok: false, status: res.status, code, error: msg } as const;
  }
  const textOut = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
  if (!textOut) {
    return { ok: false, status: 200, code: "empty", error: "Empty response" } as const;
  }
  return { ok: true, text: textOut } as const;
}

async function callGeminiWithSDK(key: string, model: string, prompt: string, systemInstruction?: string) {
  const genAI = new GoogleGenerativeAI(key);
  const modelConfig: any = { model };
  if (systemInstruction) {
    modelConfig.systemInstruction = systemInstruction;
  }
  const aiModel = genAI.getGenerativeModel(modelConfig);
  const response = await aiModel.generateContent(prompt);
  const text = response.response.text();
  if (!text) throw new Error("Empty response");
  return text;
}

function isQuotaOrRateLimit(msg: string): boolean {
  return /429|quota|rate.?limit|too many requests/i.test(msg);
}

function isRetryableModelError(msg: string): boolean {
  return /not found|404|unsupported/i.test(msg);
}

/** Map Gemini template classifier output to stack choice. */
function parseStackChoice(answer: string): "react" | "node" | null {
  const normalized = answer.trim().toLowerCase();
  if (/\breact\b/.test(normalized)) return "react";
  if (/\bnode\b/.test(normalized)) return "node";
  return null;
}

async function getGeminiResponse(prompt: string, systemInstruction?: string): Promise<string> {
  const key = process.env.GEMINI_API_KEY || "";
  if (!key) {
    const err = new Error("Missing GEMINI_API_KEY. Add it to be/.env (see be/.env.example).");
    (err as any).statusCode = 503;
    throw err;
  }

  let lastError = "Unknown error";

  for (const model of MODEL_CANDIDATES) {
    try {
      return await callGeminiWithSDK(key, model, prompt, systemInstruction);
    } catch (e: any) {
      const msg = e?.message || String(e);
      if (isQuotaOrRateLimit(msg)) {
        const err = new Error(
          "Gemini API quota exceeded. Wait a minute and retry, or check billing at https://ai.google.dev/"
        );
        (err as any).statusCode = 429;
        throw err;
      }
      if (isRetryableModelError(msg)) {
        lastError = msg;
        continue;
      }
      throw e;
    }
  }

  for (const ver of API_VERSIONS) {
    for (const model of MODEL_CANDIDATES) {
      const r = await callGemini(key, ver, model, prompt, systemInstruction);
      if (r.ok) return r.text as string;
      const errMsg = r.error as string;
      if (isQuotaOrRateLimit(errMsg) || r.status === 429) {
        const err = new Error(
          "Gemini API quota exceeded. Wait a minute and retry, or check billing at https://ai.google.dev/"
        );
        (err as any).statusCode = 429;
        throw err;
      }
      if (r.status === 404 || r.code === 400) {
        lastError = errMsg;
        continue;
      }
      throw new Error(errMsg);
    }
  }

  const err = new Error(lastError);
  (err as any).statusCode = 502;
  throw err;
}

function sendApiError(res: express.Response, e: unknown) {
  const message = e instanceof Error ? e.message : String(e);
  const statusCode =
    typeof e === "object" && e !== null && "statusCode" in e
      ? Number((e as { statusCode: number }).statusCode) || 500
      : 500;
  console.error("[API]", message);
  res.status(statusCode).json({ message });
}

const app = express();
app.use(cors());
app.use(express.json());

// Enable Cross-Origin Isolation headers required by WebContainers in production
app.use((req, res, next) => {
  res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  next();
});

// Serve frontend static build assets
const distPath = path.join(__dirname, "../../frontend/dist");
app.use(express.static(distPath));

app.post("/template", async (req, res) => {
    try {
        const prompt = req.body?.prompt;
        if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
            res.status(400).json({ message: "Missing prompt in request body" });
            return;
        }

        const answer = await getGeminiResponse(
            prompt.trim(),
            "Return either node or react based on what do you think this project should be. Only return a single word either 'node' or 'react'. Do not return anything extra"
        );

        const stack = parseStackChoice(answer) ?? "react";

        if (stack === "react") {
            res.json({
                prompts: [BASE_PROMPT, `Here is an artifact that contains all files of the project visible to you.\nConsider the contents of ALL files in the project.\n\n${reactBasePrompt}\n\nHere is a list of files that exist on the file system but are not being shown to you:\n\n  - .gitignore\n  - package-lock.json\n`],
                uiPrompts: [reactBasePrompt]
            });
            return;
        }

        res.json({
            prompts: [`Here is an artifact that contains all files of the project visible to you.\nConsider the contents of ALL files in the project.\n\n${reactBasePrompt}\n\nHere is a list of files that exist on the file system but are not being shown to you:\n\n  - .gitignore\n  - package-lock.json\n`],
            uiPrompts: [nodeBasePrompt]
        });
    } catch (e) {
        sendApiError(res, e);
    }
});

app.post("/chat", async (req, res) => {
    try {
        const messages = req.body?.messages;
        if (!Array.isArray(messages) || messages.length === 0) {
            res.status(400).json({ message: "Missing messages in request body" });
            return;
        }

        const prompt = messages.map((msg: any) => `${msg.role}: ${msg.content}`).join("\n");
        const response = await getGeminiResponse(prompt, getSystemPrompt());

        console.log(response);

        res.json({
            response: response
        });
    } catch (e) {
        sendApiError(res, e);
    }
});

// SPA Fallback for client-side routing
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/template") || req.path.startsWith("/chat")) {
    return next();
  }
  res.sendFile(path.join(distPath, "index.html"), (err) => {
    if (err) {
      next();
    }
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});

