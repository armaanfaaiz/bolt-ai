/**
 * In dev, default to same-origin so Vite can proxy to the API (see vite.config.ts).
 * Override with VITE_BACKEND_URL, e.g. http://localhost:3000 for a remote API.
 */
export const BACKEND_URL =
  (import.meta.env.VITE_BACKEND_URL as string | undefined)?.replace(/\/$/, "") ??
  (import.meta.env.DEV ? "" : "http://localhost:3000");