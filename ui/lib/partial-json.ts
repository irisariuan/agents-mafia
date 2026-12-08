// Reads a model's JSON reply while it is still arriving, e.g. `{"assessment":"P3 is lying","speech":"Hel`
// gives { assessment: "P3 is lying", speech: "Hel" }. Strings that are cut off come back as far as
// they go; numbers, true/false/null and nested values only once complete. Text around the object
// (a ```json fence, a sentence before it) is skipped.

export interface PartialResult {
  value: Record<string, unknown>;
  /** Keys whose value is still being written. */
  open: Set<string>;
  /** Whether any JSON object was found at all. */
  found: boolean;
}

export function parsePartialJson(text: string): PartialResult {
  const out: PartialResult = { value: {}, open: new Set(), found: false };
  const start = text.indexOf("{");
  if (start < 0) return out;
  out.found = true;
  const p = new Parser(text, start + 1);
  p.object(out.value, out.open);
  return out;
}

class Parser {
  constructor(
    private s: string,
    public i: number,
  ) {}

  private ws() {
    while (this.i < this.s.length && /\s/.test(this.s[this.i]!)) this.i++;
  }

  private get done() {
    return this.i >= this.s.length;
  }

  /** Fills `into` with the members read so far. Returns true if the object closed. */
  object(into: Record<string, unknown>, open?: Set<string>): boolean {
    for (;;) {
      this.ws();
      if (this.done) return false;
      const c = this.s[this.i];
      if (c === "}") {
        this.i++;
        return true;
      }
      if (c === ",") {
        this.i++;
        continue;
      }
      if (c !== '"') return false;
      const key = this.string();
      if (!key.closed) return false;
      this.ws();
      if (this.s[this.i] !== ":") return false;
      this.i++;
      this.ws();
      if (this.done) return false;
      const v = this.value();
      if (v.has) into[key.text] = v.value;
      if (!v.closed) {
        if (v.has) open?.add(key.text);
        return false;
      }
    }
  }

  private value(): { value?: unknown; has: boolean; closed: boolean } {
    const c = this.s[this.i];
    if (c === '"') {
      const r = this.string();
      return { value: r.text, has: true, closed: r.closed };
    }
    if (c === "{") {
      this.i++;
      const o: Record<string, unknown> = {};
      const closed = this.object(o);
      return { value: o, has: closed, closed };
    }
    if (c === "[") {
      this.i++;
      const a: unknown[] = [];
      for (;;) {
        this.ws();
        if (this.done) return { has: false, closed: false };
        if (this.s[this.i] === "]") {
          this.i++;
          return { value: a, has: true, closed: true };
        }
        if (this.s[this.i] === ",") {
          this.i++;
          continue;
        }
        const v = this.value();
        if (!v.closed) return { has: false, closed: false };
        a.push(v.value);
      }
    }
    const m = /^(true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(this.s.slice(this.i));
    if (!m) return { has: false, closed: false };
    const end = this.i + m[0].length;
    // A number at the very end may still be growing.
    if (end >= this.s.length && /\d$/.test(m[0])) return { has: false, closed: false };
    this.i = end;
    return { value: JSON.parse(m[0]), has: true, closed: true };
  }

  private string(): { text: string; closed: boolean } {
    this.i++; // opening quote
    let out = "";
    while (this.i < this.s.length) {
      const c = this.s[this.i]!;
      if (c === '"') {
        this.i++;
        return { text: out, closed: true };
      }
      if (c !== "\\") {
        out += c;
        this.i++;
        continue;
      }
      const n = this.s[this.i + 1];
      if (n === undefined) break;
      if (n === "u") {
        const hex = this.s.slice(this.i + 2, this.i + 6);
        if (hex.length < 4) break;
        out += String.fromCharCode(parseInt(hex, 16));
        this.i += 6;
        continue;
      }
      out += ({ n: "\n", t: "\t", r: "\r", b: "\b", f: "\f" } as Record<string, string>)[n] ?? n;
      this.i += 2;
    }
    this.i = this.s.length;
    return { text: out, closed: false };
  }
}

/** The reply's field names (what the model writes) mapped to the names the brain log uses. */
const FIELD_NAMES: Record<string, string> = { assessment: "thinking", raise_hand: "raiseHand", long_speech: "longSpeech", second_target: "target2" };

/** A reply in the brain log's shape: assessment becomes thinking, snake_case moves become camelCase. */
export function replyFields(text: string): { fields: Record<string, unknown>; open: Set<string>; found: boolean } {
  const r = parsePartialJson(text);
  const fields: Record<string, unknown> = {};
  const open = new Set<string>();
  for (const [k, v] of Object.entries(r.value)) {
    const name = FIELD_NAMES[k] ?? k;
    fields[name] = v;
    if (r.open.has(k)) open.add(name);
  }
  return { fields, open, found: r.found };
}
