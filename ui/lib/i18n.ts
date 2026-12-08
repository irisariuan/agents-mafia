import { useSyncExternalStore } from "react";
import { UI } from "./strings.ts";

// Interface languages: code, native name, and the BCP 47 tag for the lang attribute.
export const UI_LANGS: [code: string, label: string, tag: string][] = [
  ["en", "English", "en"],
  ["zh", "简体中文", "zh-Hans"],
  ["zh-TW", "繁體中文（台灣）", "zh-Hant-TW"],
  ["ja", "日本語", "ja"],
  ["ko", "한국어", "ko"],
];

const STORE = "werewolf.uiLang";

/** Picks a supported interface language for a browser or game language code. */
export function matchLang(code: string | null | undefined): string | null {
  const c = String(code || "").toLowerCase();
  if (/^zh[-_](tw|hk|mo|hant)/.test(c)) return "zh-TW";
  if (c.startsWith("zh")) return "zh";
  const base = c.split(/[-_]/)[0] ?? "";
  return UI[base] ? base : null;
}

/** BCP 47 tag for a language code, for lang attributes and date formatting ("" if unknown). */
export function langTag(code: string | null | undefined): string {
  const hit = UI_LANGS.find(([c]) => c === code);
  if (hit) return hit[2];
  const m = matchLang(code);
  return m ? (UI_LANGS.find(([c]) => c === m)?.[2] ?? "") : "";
}

function detectLang(): string {
  try {
    const saved = localStorage.getItem(STORE);
    if (saved && UI[saved]) return saved;
  } catch {}
  if (typeof navigator === "undefined") return "en";
  for (const l of navigator.languages || [navigator.language]) {
    const m = matchLang(l);
    if (m) return m;
  }
  return "en";
}

let uiLang = detectLang();
const listeners = new Set<() => void>();

export function getLang(): string {
  return uiLang;
}

export function setLang(code: string) {
  if (!UI[code] || code === uiLang) return;
  uiLang = code;
  try {
    localStorage.setItem(STORE, code);
  } catch {}
  if (typeof document !== "undefined") document.documentElement.lang = langTag(code);
  for (const l of listeners) l();
}

/** Re-renders the component when the interface language changes, and returns it. */
export function useLang(): string {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => uiLang,
    () => uiLang,
  );
}

export type Params = Record<string, string | number | null | undefined>;

export function t(key: string, params: Params = {}): string {
  const s = UI[uiLang]?.[key] ?? UI.en?.[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? `{${k}}`));
}

/** True when the interface language has its own string for a key. */
export function hasString(key: string): boolean {
  return !!UI[uiLang]?.[key];
}

export const roleName = (r: string) => t("role_" + r);
/** A role's short description in the interface language. */
export const roleDesc = (r: string) => t("roledesc_" + r);
/** A preset's name in the interface language (falls back to the server's English name). */
export const presetName = (key: string, fallback: string) => (hasString("preset_" + key) || UI.en?.["preset_" + key] ? t("preset_" + key) : fallback);
/** A preset's roles, e.g. "Werewolf ×3, Villager ×4, Seer ×1", in the interface language. */
export const presetRoles = (roles: Record<string, number> | undefined) =>
  Object.entries(roles ?? {})
    .filter(([, n]) => n)
    .map(([r, n]) => `${roleName(r)} ×${n}`)
    .join(t("listSep"));
/** Game text as plain words, for screen reader announcements: glossary terms ([[seer]]) become their names, @P3 becomes P3. */
export const plainText = (text: string) =>
  text.replace(/\[\[([a-z_]+)\]\]/g, (m, id: string) => (UI.en?.["term_" + id] ? t("term_" + id) : m)).replace(/@(P\d{1,2})\b/g, "$1");
/** A game language's name in the interface language; a language typed by hand keeps the server's name or its code. */
export const gameLangName = (code: string, fallback?: string) => (UI.en?.["gamelang_" + code] ? t("gamelang_" + code) : fallback || code);
export const teamName = (team: string) => t(team === "wolves" ? "wolves" : team === "neutral" ? "neutral" : "village");

/** The moderator's instructions for a turn, in the interface language when we have them. */
export function turnPrompt(request: { promptKey?: string; prompt: string }): string {
  return request.promptKey && hasString(request.promptKey) ? t(request.promptKey) : request.prompt;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleString(langTag(uiLang) || undefined, { dateStyle: "medium", timeStyle: "short" });
}

if (typeof document !== "undefined") document.documentElement.lang = langTag(uiLang);
