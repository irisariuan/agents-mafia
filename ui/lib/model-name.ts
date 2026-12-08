// Short, readable model names for the players list: "anthropic/claude-sonnet-5-5-20261001" reads as
// "Sonnet 5.5", "openai/gpt-5-mini" as "GPT-5 mini". The full id stays available as a tooltip.

const cap = (w: string) => (w ? w[0]!.toUpperCase() + w.slice(1) : w);

/** A short name for an agent label ("provider/model", "bot/scripted", "human/Name"); unknown shapes come back as the model id. */
export function shortModel(label: string): string {
  const slash = label.indexOf("/");
  const provider = slash >= 0 ? label.slice(0, slash) : "";
  let id = slash >= 0 ? label.slice(slash + 1) : label;
  if (provider === "bot") return "Bot";
  if (provider === "human") return id;
  // Hosted ids can carry their own vendor prefix ("anthropic/claude-…" on routers, "models/gemini-…").
  id = id.replace(/^.*\//, "");
  // Drop dates, versions and tags that don't help tell models apart.
  id = id
    .replace(/[-@:](20\d{2}-?\d{2}-?\d{2}|\d{8}|latest|v\d+(:\d+)?)$/i, "")
    .replace(/[-@:](20\d{2}-?\d{2}-?\d{2}|\d{8}|latest)$/i, "");
  let m: RegExpExecArray | null;
  // claude-sonnet-5-5, claude-opus-4-1
  if ((m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?$/i.exec(id))) return `${cap(m[1]!)} ${m[2]}${m[3] ? `.${m[3]}` : ""}`;
  // claude-3-5-sonnet (older naming)
  if ((m = /^claude-(\d+)(?:-(\d{1,2}))?-([a-z]+)$/i.exec(id))) return `${cap(m[3]!)} ${m[1]}${m[2] ? `.${m[2]}` : ""}`;
  // gpt-5, gpt-4o-mini, gpt-4.1-nano
  if ((m = /^gpt-([\w.]+?)(?:-(.+))?$/i.exec(id))) return `GPT-${m[1]}${m[2] ? ` ${m[2].replace(/-/g, " ")}` : ""}`;
  // o3, o4-mini
  if (/^o\d(-|$)/i.test(id)) return id.replace(/-/g, " ");
  // gemini-2.5-pro, llama-3.3-70b-instruct, mistral-large …
  if (/^[a-z]+-\d/i.test(id) || /^[a-z]+-[a-z]+$/i.test(id)) return id.split("-").map((w, i) => (i === 0 ? cap(w) : /^[a-z]+$/.test(w) ? cap(w) : w)).join(" ");
  return id;
}
