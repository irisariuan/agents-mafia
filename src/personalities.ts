// Personality presets: the speaking styles AI players are given at random. The host can add, edit
// and remove them; they are kept in a JSON file next to the memories. Styles only shape how a
// player talks, never what it knows or how it plays.
import { randomBytes } from "node:crypto";
import { chmod, mkdir, rename } from "node:fs/promises";
import { dirname } from "node:path";
import { MAX_STYLE_CHARS, SPEAKING_STYLES, cleanStyle } from "./engine/game.ts";

export const DEFAULT_PERSONALITY_FILE = "personalities.local.json";
export const MAX_PERSONALITIES = 100;

export interface Personality {
  id: string;
  text: string;
}

/** The built-in presets, with stable ids. */
export function defaultPersonalities(): Personality[] {
  return SPEAKING_STYLES.map((text, i) => ({ id: `d${i + 1}`, text }));
}

/** A personality from a request: one line of text, not empty, not too long. */
export function parsePersonality(v: unknown): string {
  const text = typeof v === "string" ? cleanStyle(v) : "";
  if (!text) throw new Error("A personality needs some text.");
  if (typeof v === "string" && v.trim().length > MAX_STYLE_CHARS) throw new Error(`A personality can be at most ${MAX_STYLE_CHARS} characters.`);
  return text;
}

export class PersonalityStore {
  private items: Personality[] = defaultPersonalities();
  private loaded = false;
  private writing: Promise<void> = Promise.resolve();

  /** path null keeps presets in this process only (tests). */
  constructor(readonly path: string | null = DEFAULT_PERSONALITY_FILE) {}

  async load(): Promise<this> {
    if (this.loaded) return this;
    this.loaded = true;
    if (!this.path) return this;
    const f = Bun.file(this.path);
    if (!(await f.exists())) return this;
    try {
      const data = (await f.json()) as { personalities?: Personality[] };
      if (Array.isArray(data.personalities)) {
        this.items = data.personalities
          .filter((p) => p && typeof p.id === "string" && typeof p.text === "string" && cleanStyle(p.text))
          .map((p) => ({ id: p.id, text: cleanStyle(p.text) }))
          .slice(0, MAX_PERSONALITIES);
      }
    } catch (e) {
      throw new Error(`Could not read personalities from ${this.path}: ${e instanceof Error ? e.message : e}`);
    }
    return this;
  }

  /** Read the file again, for changes another process made. */
  async reload(): Promise<this> {
    if (!this.path) return this;
    await this.writing;
    this.loaded = false;
    this.items = defaultPersonalities();
    return this.load();
  }

  list(): Personality[] {
    return this.items.map((p) => ({ ...p }));
  }

  texts(): string[] {
    return this.items.map((p) => p.text);
  }

  async add(text: unknown): Promise<Personality> {
    const t = parsePersonality(text);
    if (this.items.length >= MAX_PERSONALITIES) throw new Error(`There can be at most ${MAX_PERSONALITIES} personalities.`);
    const p = { id: randomBytes(5).toString("hex"), text: t };
    this.items.push(p);
    await this.save();
    return { ...p };
  }

  async update(id: string, text: unknown): Promise<boolean> {
    const p = this.items.find((x) => x.id === id);
    if (!p) return false;
    p.text = parsePersonality(text);
    await this.save();
    return true;
  }

  async remove(id: string): Promise<boolean> {
    const before = this.items.length;
    this.items = this.items.filter((p) => p.id !== id);
    if (this.items.length === before) return false;
    await this.save();
    return true;
  }

  /** Back to the built-in list. */
  async reset(): Promise<void> {
    this.items = defaultPersonalities();
    await this.save();
  }

  private save(): Promise<void> {
    const path = this.path;
    if (!path) return Promise.resolve();
    const body = JSON.stringify({ personalities: this.items }, null, 2);
    this.writing = this.writing.then(async () => {
      await mkdir(dirname(path), { recursive: true });
      const tmp = `${path}.${process.pid}.tmp`;
      await Bun.write(tmp, body);
      await rename(tmp, path);
      await chmod(path, 0o600).catch(() => {});
    });
    return this.writing;
  }
}

/**
 * A personality from the CLI or a config: "#3" is preset 3 of the list, anything else is the text itself.
 * Empty means random.
 */
export function resolvePersonality(v: string, presets: string[]): string {
  const s = v.trim();
  const m = /^#(\d+)$/.exec(s);
  if (!m) return s ? parsePersonality(s) : "";
  const p = presets[Number(m[1]) - 1];
  if (!p) throw new Error(`There is no personality #${m[1]}; there are ${presets.length}.`);
  return p;
}
