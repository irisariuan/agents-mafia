#!/usr/bin/env bun
import { glossaryPlain } from "./engine/glossary.ts";
import { mkdir } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import type { RetryPolicy } from "./agents/llm.ts";
import type { FailureChoice, HostFailure } from "./engine/game.ts";
import { networkInterfaces, tmpdir, userInfo } from "node:os";
import { join } from "node:path";
import { LANGUAGES, PRESETS, balanceWarnings, parseRoleCounts, totalPlayers, DEFAULT_RULES, SHERIFF_VOTE_SECRECY } from "./engine/config.ts";
import { hasModeratorTranslation } from "./engine/i18n.ts";
import { ROLES, ROLE_NAMES } from "./engine/roles.ts";
import type { GameEvent, Rules, SheriffVoteSecrecy } from "./engine/types.ts";
import { parseModelRef } from "./providers/registry.ts";
import { basename } from "node:path";
import type { GameResult } from "./engine/game.ts";
import { DEFAULT_PERSONALITY_FILE, PersonalityStore, resolvePersonality } from "./personalities.ts";
import { DEFAULT_MEMORIES_EACH, DEFAULT_MEMORY_FILE, MemoryStore, collectReflections, parseWriters, reflectOnReplay, replaySeats, type MemorySettings, type Reflection } from "./memory.ts";
import { activePool, agentFromLabel, buildGame, loadConfig, makeRegistry, parsePool, poolProblems, resolveRoles, type Overrides } from "./setup.ts";
import { NAME_CHOICES, isNameChoice } from "./engine/names.ts";
import { formatUsd, resultCost } from "./providers/pricing.ts";

const HELP = `werewolf - a Werewolf (Mafia) game played by LLM agents

Usage:
  bun run werewolf <command> [options]

Commands:
  ui          Open the web app: set up providers and keys, pick models, run, watch and replay games
  play        Play one game in the terminal
  serve       Host game rooms in the browser that people on other machines join with a code or link
  batch       Play many games and print win rates (use with --bots to test the engine)
  models      List models from each configured provider
  setups      Show role presets by player count
  roles       Show all roles
  languages   Show language codes for --language
  memories    List saved experience memories (--clear to delete them all, --delete <id> for one)
  personalities  List personality presets; --add <text>, --set <n>=<text>, --delete <n>, --reset
  reflect     Write lessons from a finished game's log: reflect <file> [--memory-writers <n|all>] [--player P3]

Options for play and batch:
  --config <file>        Game config (JSON). See configs/
  --preset <6|8|9|10|12> Start from a preset (default 12)
  --players <n>          Use the preset for n players
  --roles <spec>         Set role counts, e.g. werewolf=3,villager=4,seer=1,witch=1,hunter=1
                         Merged over the preset; use role=0 to remove a role
  --language <code>      Language the agents speak, e.g. en, zh, ja, or any language name
  --names <list>         Player names: auto (match --language, the default), en, zh, zh-TW, ja, ko,
                         or mixed (names from every list). Seats named in the config keep their names
  --model <ref>          provider/model for every seat; repeat to mix models across seats
  --pool <spec>          Fill the AI seats from a model pool, shuffled at game start:
                         provider/model=count[:effort][:fast], comma separated, e.g.
                         anthropic/claude-haiku-5-5=3,anthropic/claude-opus-5-5=5:high
                         For play the counts must add up to the number of seats. In serve rooms
                         they are proportions: extra seats draw from the pool at random
  --bots                 Use scripted bots for every seat (no API keys needed)
  --seed <n>             Random seed, for replays
  --rule <key=value>     Override a rule, e.g. --rule winCondition=parity --rule deathReveal=role
  --say-tokens <n>       Extra speeches each player may make per conversation (0 = no limit)
  --no-follow-ups        Don't ask players if they want to say more after each round
  --anonymous-votes      Secret day votes: only the tally is announced (the replay still has every ballot)
  --anonymous-sheriff-votes <follow|on|off>
                         Secret sheriff election votes (default follow: same as --anonymous-votes)
  --sheriff              Day 1 sheriff election (the sheriff's vote counts 1.5; badge passes on death)
  --no-wolf-skip-kill    Wolves must kill someone each night (default: they may vote "none", 空刀)
  --no-wolf-self-knife   Wolves may not attack a fellow wolf or themselves (default: they may, 自刀)
  --show-say-tokens      Everyone sees everyone's remaining say tokens (default: only their own)
  --retries <n>          Automatic retries for a failed model request (default 4), then you are asked
  --retry-delay <ms>     First retry delay, doubling each time with jitter (default 1000)
  --retry-max-delay <ms> Longest retry delay (default 30000); a longer Retry-After still wins
  --native-thinking      Show each model's own thinking summary in the brain log (Anthropic,
                         OpenAI reasoning models). Never shared with other players.
  --fast                 Fast output mode where the model takes it (Claude Opus 5.5, Fable 5.2;
                         OpenAI models with the fast tier). Faster replies, about 2x the price.
  --out <dir>            Where to save the game log (default games/)
  --show-private         Also print wolf chat, night actions and private results
  --show-brains          Also print each player's private assessment (and thinking summary)
  --quiet                Print only the result
  --memories <n>         Give saved lessons from past games to n randomly chosen AI players (default 0)
  --memories-each <n>    How many lessons each of them gets (default 3)
  --memory-writers <n|all>  How many AI players write lessons when the game ends (default 3; 0 for none).
                         The winners' MVP comes first, the rest are random. Saved to the memory file.
  --no-reflect           Same as --memory-writers 0
  --memory-file <file>   Where memories are kept (default memories.local.json)
  --personality <n>=<text|#k>  Personality for AI player n (in model order): your own text, or preset #k
                         from \`werewolf personalities\`. Repeatable. Others get a random preset.
  --personality-file <file>  Where personality presets are kept (default personalities.local.json)
  -n <count>             Games to play (batch only, default 100)

Options for serve (plus the play options above):
  --humans <n>           Seats open to people in the first room (default 1); the rest are LLM agents or bots
  --port <n>             Port (default 3000)
  --host <addr>          Address to listen on (default 0.0.0.0, every network; 127.0.0.1 for this computer only)
  --public-url <url>     Base URL for invite links, e.g. a tunnel (default: this computer's LAN address)
  --turn-seconds <n>     Time limit per move for people (default 300, 0 for none)
  --auto-start           Start as soon as all human seats are filled
  --open                 Let anyone who can reach the server create rooms (their AI seats use your API keys)
  --no-ai-takeover       Don't let an AI play the seat of someone who leaves or disconnects mid-game
  --no-seat-takeover     Don't let people without a seat take over AI seats between rounds
  --takeover-seconds <n> How long someone may be disconnected before an AI plays for them (default 60)
  --takeover-model <ref> Model for those stand-ins (default: the model most AI seats use; "bot" for the scripted bot)
  --max-rooms <n>        Rooms open at once (default 50)
  --dev                  Serve the pages with hot reload while you edit ui/ (also for ui)
  --prebuilt[=dir]       Serve the pages from a production build (bun run build; default dist/web) (also for ui)
  --run-dir <dir>        Folder for the game processes' sockets and logs (also for ui; default in the temp folder)
  --in-process           Run games inside the web server instead of one process each (also for ui)

Each game runs in its own process. Restarting the server (SIGTERM, a crash, or the dev runner
reloading src/) leaves games running, and the next server on the same port picks them up again.
Ctrl-C closes every room. Code changes only apply to games started after them.

Options for ui:
  --port <n>             Port (default 3000)
  --host <addr>          Address to listen on (default 0.0.0.0)
  --public-url <url>     Base URL for invite links
  --config <file>        Start with providers and a default model from this config
  --out <dir>            Where game logs are saved and replays are read (default games/)
  --memory-file <file>   Where memories are kept (default memories.local.json)
  --personality-file <file>  Where personality presets are kept (default personalities.local.json)

Options for models:
  --config <file>        Use providers from this config
  --provider <name>      Only this provider
  --json                 Print JSON
`;

function parseArgs(argv: string[]) {
  const flags: Record<string, string[]> = {};
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a.startsWith("--") || a === "-n") {
      const key = a.replace(/^-+/, "");
      const eq = key.indexOf("=");
      if (eq > 0) {
        (flags[key.slice(0, eq)] ??= []).push(key.slice(eq + 1));
      } else if (["bots", "show-private", "show-brains", "quiet", "json", "help", "auto-start", "no-follow-ups", "show-say-tokens", "anonymous-votes", "sheriff", "no-wolf-skip-kill", "no-wolf-self-knife", "no-reflect", "clear", "reset", "native-thinking", "fast", "open", "dev", "prebuilt", "in-process", "no-ai-takeover", "no-seat-takeover"].includes(key)) {
        (flags[key] ??= []).push("true");
      } else {
        (flags[key] ??= []).push(argv[++i] ?? "");
      }
    } else positional.push(a);
  }
  const one = (k: string) => flags[k]?.[flags[k]!.length - 1];
  const has = (k: string) => !!flags[k];
  return { positional, flags, one, has };
}

function parseRuleOverrides(list: string[] = []): Partial<Rules> {
  const out: Record<string, unknown> = {};
  for (const item of list) {
    const [k, v] = item.split("=");
    if (!k || v === undefined || !(k in DEFAULT_RULES)) {
      throw new Error(`Bad --rule "${item}". Known rules: ${Object.keys(DEFAULT_RULES).join(", ")}`);
    }
    const def = DEFAULT_RULES[k as keyof Rules];
    if (k === "anonymousSheriffVotes" && !SHERIFF_VOTE_SECRECY.includes(v as never)) throw new Error(`Bad --rule "${item}". anonymousSheriffVotes is one of: ${SHERIFF_VOTE_SECRECY.join(", ")}`);
    if (k === "playerNames" && !isNameChoice(v)) throw new Error(`Bad --rule "${item}". playerNames is one of: ${NAME_CHOICES.join(", ")}`);
    out[k] = typeof def === "number" ? Number(v) : typeof def === "boolean" ? v === "true" : v;
  }
  return out as Partial<Rules>;
}

function overridesFrom(args: ReturnType<typeof parseArgs>): Overrides {
  return {
    preset: args.one("preset"),
    players: args.one("players") ? Number(args.one("players")) : undefined,
    roles: args.one("roles") ? parseRoleCounts(args.one("roles")!) : undefined,
    language: args.one("language"),
    models: args.flags.model,
    ...(args.flags.pool ? { modelPool: parsePool(args.flags.pool.join(",")) } : {}),
    bots: args.has("bots"),
    showThinking: args.has("native-thinking") || undefined,
    fast: args.has("fast") || undefined,
    retry: retryFrom(args),
    seed: args.one("seed") ? Number(args.one("seed")) : undefined,
    rules: {
      ...parseRuleOverrides(args.flags.rule),
      ...(args.one("say-tokens") !== undefined ? { sayTokens: Number(args.one("say-tokens")) } : {}),
      ...(args.has("no-follow-ups") ? { followUps: false } : {}),
      ...(args.has("show-say-tokens") ? { showSayTokens: true } : {}),
      ...(args.has("anonymous-votes") ? { anonymousVotes: true } : {}),
      ...(args.has("sheriff") ? { sheriff: true } : {}),
      ...(args.one("anonymous-sheriff-votes") !== undefined ? { anonymousSheriffVotes: sheriffSecrecyArg(args.one("anonymous-sheriff-votes")!) } : {}),
      ...(args.has("no-wolf-skip-kill") ? { wolfSkipKill: false } : {}),
      ...(args.has("no-wolf-self-knife") ? { wolfSelfKnife: false } : {}),
      ...(args.one("names") !== undefined ? { playerNames: nameChoiceArg(args.one("names")!) } : {}),
    },
  };
}

function sheriffSecrecyArg(v: string): SheriffVoteSecrecy {
  const x = v === "true" ? "on" : v === "false" ? "off" : v;
  if (!SHERIFF_VOTE_SECRECY.includes(x as SheriffVoteSecrecy)) throw new Error(`--anonymous-sheriff-votes must be one of: ${SHERIFF_VOTE_SECRECY.join(", ")}`);
  return x as SheriffVoteSecrecy;
}

function nameChoiceArg(v: string): string {
  if (!isNameChoice(v)) throw new Error(`--names must be one of: ${NAME_CHOICES.join(", ")}`);
  return v;
}

function retryFrom(args: ReturnType<typeof parseArgs>) {
  const num = (k: string) => {
    const v = args.one(k);
    if (v === undefined) return undefined;
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) throw new Error(`--${k} must be a number of 0 or more`);
    return n;
  };
  const r = { retries: num("retries"), baseDelayMs: num("retry-delay"), maxDelayMs: num("retry-max-delay") };
  return Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)) as Partial<RetryPolicy>;
}

/**
 * When a model request still fails after the automatic retries, ask the person at the terminal.
 * Prompts one at a time (several players can fail at once). With no terminal, the seat makes its default move.
 */
function terminalFailureHandler(): ((f: HostFailure) => Promise<FailureChoice>) | undefined {
  if (!process.stdin.isTTY) return undefined;
  let queue: Promise<unknown> = Promise.resolve();
  return (f) => {
    const ask = queue.then(async () => {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      try {
        console.log(`\n${COLORS.red}${f.name} (${f.player}) could not get a reply from ${f.model} for "${f.kind}" after ${f.attempts} request${f.attempts === 1 ? "" : "s"}.${COLORS.reset}`);
        console.log(`${COLORS.dim}${f.error}${f.retryable ? "" : " (retrying on its own won't help)"}${COLORS.reset}`);
        for (;;) {
          const a = (await rl.question("[r]etry, [s]kip with the default move, or [q]uit the game? ")).trim().toLowerCase();
          if (a === "r" || a === "retry") return "retry" as const;
          if (a === "s" || a === "skip" || a === "") return "skip" as const;
          if (a === "q" || a === "quit" || a === "stop") return "stop" as const;
        }
      } finally {
        rl.close();
      }
    });
    queue = ask.catch(() => undefined);
    return ask;
  };
}

function memoryWriters(args: ReturnType<typeof parseArgs>): number {
  if (args.has("no-reflect")) return 0;
  return parseWriters(args.one("memory-writers"));
}

function printReflections(result: GameResult, reflections: Reflection[], path: string | null) {
  if (!reflections.length) return;
  console.log(`\n${COLORS.bold}Lessons saved to ${path}${COLORS.reset}`);
  for (const r of reflections) {
    const p = result.players.find((x) => x.id === r.player)!;
    console.log(`${COLORS.bold}${p.name} (${p.id}) ${p.role}${r.pickedAs === "winner" ? ", winners' pick" : ""}${COLORS.reset}: ${r.lesson ?? `${COLORS.red}no lesson (${r.error})`}${COLORS.reset}`);
  }
}

function memorySettings(args: ReturnType<typeof parseArgs>): MemorySettings {
  const n = (k: string, def: number) => {
    const v = args.one(k);
    if (v === undefined) return def;
    const x = Number(v);
    if (!Number.isInteger(x) || x < 0) throw new Error(`--${k} must be a whole number of 0 or more`);
    return x;
  };
  return { agents: n("memories", 0), each: n("memories-each", DEFAULT_MEMORIES_EACH) };
}

async function personalityStore(args: ReturnType<typeof parseArgs>): Promise<PersonalityStore> {
  return new PersonalityStore(args.one("personality-file") ?? DEFAULT_PERSONALITY_FILE).load();
}

/**
 * Personality presets (random picks come from them) and --personality <n>=<text|#preset> for AI player n,
 * counted in model order (AI players keep their personality wherever they end up sitting).
 */
async function withPersonalities(args: ReturnType<typeof parseArgs>, o: Overrides): Promise<Overrides> {
  const presets = (await personalityStore(args)).texts();
  const personalities: string[] = [];
  for (const item of args.flags.personality ?? []) {
    const m = /^(\d+)=(.*)$/s.exec(item.trim());
    if (!m || Number(m[1]) < 1) throw new Error(`Bad --personality "${item}". Use <AI player number>=<text or #preset>, e.g. 2=#5 or 3="dry and sarcastic".`);
    personalities[Number(m[1]) - 1] = resolvePersonality(m[2]!, presets);
  }
  return { ...o, personalityPool: presets, ...(personalities.length ? { personalities } : {}) };
}

async function memoryStore(args: ReturnType<typeof parseArgs>): Promise<MemoryStore> {
  return new MemoryStore(args.one("memory-file") ?? DEFAULT_MEMORY_FILE).load();
}

const COLORS = { dim: "\x1b[2m", red: "\x1b[31m", cyan: "\x1b[36m", yellow: "\x1b[33m", reset: "\x1b[0m", bold: "\x1b[1m" };

function printEvent(e: GameEvent, showPrivate: boolean, language = "en") {
  const v = e.visibility;
  if (v.kind !== "public" && !showPrivate) return;
  const tag = v.kind === "team" ? `${COLORS.red}[wolves] ` : v.kind === "players" ? `${COLORS.cyan}[private ${v.ids.join(",")}] ` : v.kind === "moderator" ? `${COLORS.dim}[moderator] ` : "";
  const style = e.type === "phase" || e.type === "death" || e.type === "game_over" ? COLORS.bold : "";
  console.log(`${tag}${style}${glossaryPlain(e.text, language)}${COLORS.reset}`);
}

async function cmdPlay(args: ReturnType<typeof parseArgs>) {
  const config = await loadConfig(args.one("config"));
  const o = await withPersonalities(args, overridesFrom(args));
  const settings = memorySettings(args);
  const writers = memoryWriters(args);
  const store = settings.agents > 0 || writers > 0 ? await memoryStore(args) : undefined;
  if (store && settings.agents > 0) o.memories = { pool: store.list(), settings };
  // A model pool for a game at the terminal must fill every seat exactly.
  const pool = activePool(config, o);
  if (pool.length && !o.models?.length) {
    const problems = poolProblems(pool, totalPlayers(resolveRoles(config, o).roles));
    if (problems.length) throw new Error(problems.join(" "));
  }
  const { game, registry, seats } = buildGame(config, o);
  const quiet = args.has("quiet");
  const onFailure = terminalFailureHandler();
  if (onFailure) game.onFailure(onFailure);

  // Check credentials up front so a missing key fails fast.
  const providers = new Set(seats.filter((s) => !s.startsWith("bot/")).map((s) => parseModelRef(s).provider));
  for (const p of providers) {
    if (!registry.hasCredentials(p)) {
      const env = registry.configs[p]?.apiKeyEnv;
      throw new Error(`No API key for provider "${p}". Set ${env ?? "its API key"} or use --bots.`);
    }
  }

  if (!quiet) {
    console.log(`${COLORS.bold}Werewolf: ${totalPlayers(game.roles)} players, seed ${game.seed}, language ${game.rules.language}${COLORS.reset}`);
    if (!hasModeratorTranslation(game.rules.language)) {
      console.log(`${COLORS.dim}(Moderator announcements are in English; players will speak ${game.rules.language}.)${COLORS.reset}`);
    }
    for (const w of balanceWarnings(game.roles, game.rules)) console.log(`${COLORS.yellow}Warning: ${w}${COLORS.reset}`);
    console.log(`${COLORS.dim}Seats: ${seats.map((s, i) => `P${i + 1}=${s}`).join(", ")}${COLORS.reset}\n`);
    const showPrivate = args.has("show-private");
    game.log.onEvent((e) => printEvent(e, showPrivate, game.rules.language));
  }
  const result = await game.run();
  if (!quiet && result.memoriesGiven) {
    const given = Object.entries(result.memoriesGiven);
    console.log(`${COLORS.dim}Memories handed out: ${given.map(([id, m]) => `${id} got ${m.length}`).join(", ")}${COLORS.reset}`);
  }
  const outDir = args.one("out") ?? "games";
  const file = `${outDir}/game-${new Date().toISOString().replace(/[:.]/g, "-")}-seed${result.seed}.json`;
  if (writers > 0 && store) {
    result.reflections = await collectReflections(game, result, store, { writers, source: basename(file) });
    if (!quiet) printReflections(result, result.reflections, store.path);
  }

  if (args.has("show-brains")) {
    console.log(`\n${COLORS.bold}Brains${COLORS.reset}`);
    for (const p of result.players) {
      console.log(`\n${COLORS.bold}${p.name} (${p.id}) ${p.role} [${p.agent}]${COLORS.reset}`);
      for (const b of result.brains[p.id]!.entries) {
        console.log(`${COLORS.dim}day ${b.day} ${b.kind}${b.fallback ? " (fallback)" : ""}${b.error ? ` error: ${b.error}` : ""}${COLORS.reset}`);
        if (b.thinking) console.log(`  ${b.thinking.replace(/\n/g, "\n  ")}`);
        if (b.nativeThinking) console.log(`  ${COLORS.dim}[model thinking summary] ${b.nativeThinking.replace(/\n/g, "\n  ")}${COLORS.reset}`);
      }
    }
  }

  await mkdir(outDir, { recursive: true });
  await Bun.write(file, JSON.stringify(result, null, 2));
  const cost = resultCost(result);
  const fallbacks = Object.values(result.brains).flatMap((b) => b.entries).filter((e) => e.fallback).length;
  const unpriced = cost.unpricedTokens ? ` + ${cost.unpricedTokens} tokens with no known price` : "";
  console.log(`\nWinner: ${result.winner} after ${result.days} days. Tokens in/out: ${cost.inputTokens}/${cost.outputTokens}. Cost: ${formatUsd(cost.usd)}${unpriced}. Fallback moves: ${fallbacks}.`);
  if (cost.byModel.length > 1) for (const m of cost.byModel) console.log(`  ${m.key}: ${formatUsd(m.usd)}${m.unpricedTokens ? ` + ${m.unpricedTokens} unpriced tokens` : ""}`);
  console.log(`Saved ${file}. Open /viewer in the web app (bun run werewolf ui) and load it to replay with private views.`);
}

/** Addresses on this computer's networks that friends on the same network can open. */
function lanUrls(port: number): string[] {
  const out: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === "IPv4" && !a.internal) out.push(`http://${a.address}:${port}`);
  }
  return out;
}

function listenOptions(args: ReturnType<typeof parseArgs>) {
  const port = Number(args.one("port") ?? 3000);
  const hostname = args.one("host") ?? "0.0.0.0";
  const local = /^(127\.|localhost$|::1$)/.test(hostname);
  const lan = local ? [] : lanUrls(port);
  return { port, hostname, lan, publicUrl: args.one("public-url") };
}

/** Where game worker processes keep their sockets: one folder per command and port, so a restarted server finds its games. */
function workerSettings(args: ReturnType<typeof parseArgs>, kind: string, port: number) {
  if (args.has("in-process")) return undefined;
  let user = "user";
  try {
    user = userInfo().username.replace(/[^\w.-]/g, "") || user;
  } catch {}
  return { runDir: args.one("run-dir") ?? join(tmpdir(), `werewolf-${user}`, `${kind}-${port}`) };
}

/** Ctrl-C closes every room. Anything else that ends the server (SIGTERM, the dev runner restarting it) leaves games running. */
function onExit(shutdown: () => Promise<void>, rooms: { size: number; usesWorkers: boolean }) {
  let since = 0;
  process.on("SIGINT", async () => {
    // A second Ctrl-C a moment later quits at once. (One press can arrive twice under the dev runner.)
    if (since) {
      if (Date.now() - since > 1000) process.exit(130);
      return;
    }
    since = Date.now();
    if (rooms.size) console.log(`\nClosing ${rooms.size} room${rooms.size === 1 ? "" : "s"}.`);
    await Promise.race([shutdown(), Bun.sleep(5000)]);
    process.exit(130);
  });
  process.on("SIGTERM", () => {
    if (rooms.usesWorkers && rooms.size) console.log(`Leaving ${rooms.size} game${rooms.size === 1 ? "" : "s"} running for the next server.`);
    process.exit(143);
  });
}

async function cmdServe(args: ReturnType<typeof parseArgs>) {
  const { RoomServer } = await import("./server.ts");
  const config = await loadConfig(args.one("config"));
  const overrides = await withPersonalities(args, overridesFrom(args));
  const turnSeconds = args.one("turn-seconds") !== undefined ? Number(args.one("turn-seconds")) || null : 300;
  // Check credentials for the agent seats before anyone joins.
  const probe = buildGame(config, { ...overrides, seed: 1 });
  for (const p of new Set(probe.seats.filter((s) => !s.startsWith("bot/")).map((s) => parseModelRef(s).provider))) {
    if (!probe.registry.hasCredentials(p)) throw new Error(`No API key for provider "${p}". Set ${probe.registry.configs[p]?.apiKeyEnv} or use --bots.`);
  }
  const { port, hostname, lan, publicUrl } = listenOptions(args);
  // Rooms people create later use the same models and rules, but pick their own table size and language.
  const { preset: _p, players: _n, roles: _r, language: _l, seed: _s, ...roomOverrides } = overrides;
  // Every room on this server hands out and collects memories the same way.
  const memory = { store: await memoryStore(args), settings: memorySettings(args), writers: memoryWriters(args) };
  const standIn = {
    enabled: !args.has("no-ai-takeover"),
    ...(args.one("takeover-seconds") !== undefined ? { seconds: Number(args.one("takeover-seconds")) } : {}),
    ...(args.one("takeover-model") ? { model: args.one("takeover-model") } : {}),
  };
  const server = new RoomServer({
    config,
    overrides: roomOverrides,
    memory,
    standIn,
    seatTakeover: !args.has("no-seat-takeover"),
    workers: workerSettings(args, "serve", port),
    createKey: process.env.WEREWOLF_CREATE_KEY || undefined,
    open: args.has("open"),
    maxRooms: Number(args.one("max-rooms") ?? 50),
    outDir: args.one("out") ?? "games",
    publicUrl,
    lanUrls: lan,
  });
  const { callJson } = await import("./server.ts");
  const attached = await server.attach();
  onExit(() => server.shutdown(), server);
  // A restarted server picks up its running rooms instead of opening another.
  const rooms = attached
    ? server.handles()
    : [await server.open({ config, overrides, humanSeats: Number(args.one("humans") ?? 1), turnSeconds, autoStart: args.has("auto-start"), memory, standIn, seatTakeover: !args.has("no-seat-takeover") })];
  await servePages(args, { hostname, port, home: "play", fetch: (req) => server.handle(req) });
  const base = (publicUrl ?? lan[0] ?? `http://localhost:${port}`).replace(/\/+$/, "");
  console.log(`${COLORS.bold}Werewolf rooms on ${base}/${COLORS.reset}`);
  if (attached) console.log(`Picked up ${attached} room${attached === 1 ? "" : "s"} still running from before the restart.`);
  for (const room of rooms) {
    const info = await callJson(room, "GET", "_info").catch(() => null);
    if (!info) continue;
    console.log(`Room ${room.code} (${info.status}): ${info.totalSeats} seats, ${info.humanSeats} open to people, language ${info.language}.`);
    console.log(`Invite players: ${base}/r/${room.code}   (spectators add ?spectate)`);
    if (info.status === "lobby" && !info.autoStart) console.log(`Host link (keep private, it starts the game): ${base}/r/${room.code}?host=${room.hostKey}`);
  }
  if (args.has("open")) console.log(`Anyone who can reach this server can create rooms at ${base}/ and their AI seats use your API keys.`);
  else console.log(`Create more rooms (share only with people you trust to spend your API credits): ${base}/?create=${server.createKey}`);
  if (lan.length > 1) console.log(`Other addresses for this computer: ${lan.slice(1).join(", ")}`);
  if (!publicUrl) console.log(`Players outside your network need a tunnel or port forward; pass its address with --public-url.`);
}

/** Starts the web server: the browser pages as routes, and the API for everything else. */
async function servePages(args: ReturnType<typeof parseArgs>, o: { hostname: string; port: number; home: "app" | "play"; fetch: (req: Request) => Promise<Response> }) {
  const { pageRoutes, prebuiltRoutes, devOptions } = await import("./pages.ts");
  const dev = args.has("dev");
  // --prebuilt serves dist/web; --prebuilt=<dir> another build folder.
  const dir = args.one("prebuilt");
  const prebuilt = dir ? (dir === "true" ? "dist/web" : dir) : null;
  Bun.serve({
    hostname: o.hostname,
    port: o.port,
    idleTimeout: 0,
    routes: (prebuilt && !dev ? prebuiltRoutes(o.home, prebuilt) : pageRoutes(o.home)) as Record<string, Bun.HTMLBundle | ((req: Request) => Response)>,
    development: devOptions(dev),
    fetch: o.fetch,
  });
}

async function cmdUi(args: ReturnType<typeof parseArgs>) {
  const { AppServer } = await import("./app.ts");
  const config = await loadConfig(args.one("config"));
  const { port, hostname, lan, publicUrl } = listenOptions(args);
  const app = new AppServer({
    config,
    outDir: args.one("out") ?? "games",
    savePath: "werewolf.local.json",
    publicUrl,
    lanUrls: lan,
    memoryPath: args.one("memory-file") ?? DEFAULT_MEMORY_FILE,
    personalityPath: args.one("personality-file") ?? DEFAULT_PERSONALITY_FILE,
    adminKey: process.env.WEREWOLF_ADMIN_KEY || undefined,
    workers: workerSettings(args, "ui", port),
  });
  await app.load();
  onExit(() => app.shutdown(), app.rooms);
  // Under the dev runner (src/dev.ts), keys typed in the browser survive restarts: they are handed
  // over in memory, never written to disk unless the person ticked "remember".
  if (process.send) {
    process.on("message", (m: any) => {
      if (m?.type === "state") app.importState(m.state);
    });
    app.onStateChange = (state) => process.send?.({ type: "state", state });
    process.send({ type: "hello" });
  }
  const running = app.rooms.size;
  await servePages(args, { hostname, port, home: "app", fetch: (req) => app.handle(req) });
  console.log(`${COLORS.bold}Werewolf app: http://localhost:${port}/?admin=${app.adminKey}${COLORS.reset}`);
  console.log(`Open that link to set up and run games. Keep it private: it can start games with your API keys.`);
  console.log(`Each game gets its own room with an invite link; players on other machines open it to join.`);
  if (running) console.log(`Picked up ${running} room${running === 1 ? "" : "s"} still running from before the restart.`);
}

async function cmdBatch(args: ReturnType<typeof parseArgs>) {
  const config = await loadConfig(args.one("config"));
  const o = await withPersonalities(args, overridesFrom(args));
  const n = Number(args.one("n") ?? 100);
  const baseSeed = o.seed ?? 1;
  const wins: Record<string, number> = { village: 0, wolves: 0, lovers: 0, jester: 0, draw: 0 };
  let days = 0;
  for (let i = 0; i < n; i++) {
    const { game } = buildGame(config, { ...o, seed: baseSeed + i });
    const r = await game.run();
    wins[r.winner] = (wins[r.winner] ?? 0) + 1;
    days += r.days;
  }
  const extra = (["lovers", "jester"] as const).filter((k) => wins[k]).map((k) => `, ${k} ${wins[k]}`).join("");
  console.log(`${n} games: village ${wins.village}, wolves ${wins.wolves}${extra}, draw ${wins.draw}. Average ${(days / n).toFixed(1)} days.`);
}

async function cmdModels(args: ReturnType<typeof parseArgs>) {
  const config = await loadConfig(args.one("config"));
  const registry = makeRegistry(config);
  const only = args.one("provider");
  const names = only ? [only] : registry.names().filter((n) => registry.hasCredentials(n));
  if (!only) {
    const skipped = registry.names().filter((n) => !registry.hasCredentials(n));
    if (skipped.length) console.error(`Skipping providers with no API key set: ${skipped.join(", ")}`);
  }
  const results = await registry.discover(names);
  if (args.has("json")) {
    console.log(JSON.stringify(results, null, 2));
    return;
  }
  for (const r of results) {
    console.log(`\n${COLORS.bold}${r.provider}${COLORS.reset}${r.error ? `  ${COLORS.red}${r.error}${COLORS.reset}` : `  (${r.models.length} models)`}`);
    for (const m of r.models) {
      const bits = [
        m.displayName && m.displayName !== m.id ? m.displayName : "",
        m.contextWindow ? `${Math.round(m.contextWindow / 1000)}K ctx` : "",
        m.capabilities?.structuredOutputs ? "json" : "",
        m.capabilities?.thinking ? "thinking" : "",
        m.lifecycle && m.lifecycle !== "active" ? m.lifecycle : "",
      ].filter(Boolean);
      console.log(`  ${r.provider}/${m.id}${bits.length ? `  ${COLORS.dim}${bits.join(" · ")}${COLORS.reset}` : ""}`);
    }
  }
}

function cmdSetups() {
  for (const [key, p] of Object.entries(PRESETS)) {
    const roles = ROLE_NAMES.filter((r) => p.roles[r]).map((r) => `${r}=${p.roles[r]}`).join(",");
    console.log(`${COLORS.bold}${key}${COLORS.reset}  ${p.description}\n    --roles ${roles}${p.rules ? `  rules: ${JSON.stringify(p.rules)}` : ""}`);
  }
}

function cmdRoles() {
  for (const r of ROLE_NAMES) console.log(`${COLORS.bold}${r}${COLORS.reset} (${ROLES[r].team})  ${ROLES[r].summary}`);
}

async function cmdMemories(args: ReturnType<typeof parseArgs>) {
  const store = await memoryStore(args);
  if (args.has("clear")) return console.log(`Deleted ${await store.clear()} memories from ${store.path}.`);
  const del = args.one("delete");
  if (del) return console.log((await store.remove(del)) ? `Deleted memory ${del}.` : `No memory with id ${del}.`);
  if (args.has("json")) return console.log(JSON.stringify(store.list(), null, 2));
  if (!store.size) return console.log(`No memories yet in ${store.path}. They are written when a game with AI players ends.`);
  for (const m of store.list()) {
    console.log(`${COLORS.bold}${m.id}${COLORS.reset} ${COLORS.dim}${m.createdAt.slice(0, 16).replace("T", " ")} ${m.model}, ${m.role}, ${m.won ? "won" : "lost"}${m.pickedAs === "winner" ? ", winners' pick" : ""}${COLORS.reset}`);
    console.log(`  ${m.lesson.replace(/\n/g, "\n  ")}`);
  }
  console.log(`\n${store.size} memories in ${store.path}.`);
}

async function cmdPersonalities(args: ReturnType<typeof parseArgs>) {
  const store = await personalityStore(args);
  const list = () => store.list();
  const byRef = (ref: string) => {
    const m = /^#?(\d+)$/.exec(ref.trim());
    const p = m ? list()[Number(m[1]) - 1] : list().find((x) => x.id === ref.trim());
    if (!p) throw new Error(`No personality "${ref}". Use its number from \`werewolf personalities\`.`);
    return p;
  };
  if (args.has("reset")) {
    await store.reset();
    console.log(`Back to the ${list().length} built-in personalities in ${store.path}.`);
  }
  for (const text of args.flags.add ?? []) await store.add(text);
  for (const item of args.flags.set ?? []) {
    const eq = item.indexOf("=");
    if (eq < 1) throw new Error(`Bad --set "${item}". Use <number>=<text>.`);
    await store.update(byRef(item.slice(0, eq)).id, item.slice(eq + 1));
  }
  // Look every one up before deleting any, so numbers refer to the list as shown.
  const del = (args.flags.delete ?? []).map(byRef);
  for (const p of del) await store.remove(p.id);
  if (args.has("json")) return console.log(JSON.stringify(list(), null, 2));
  list().forEach((p, i) => console.log(`${COLORS.bold}#${String(i + 1).padEnd(3)}${COLORS.reset} ${p.text}`));
  console.log(`\n${list().length} personalities in ${store.path}. AI players get a random one unless you pick with --personality <n>=#<number>.`);
}

async function cmdReflect(args: ReturnType<typeof parseArgs>) {
  const path = args.positional[1];
  if (!path) throw new Error("Usage: werewolf reflect <game log file> [--memory-writers <n|all>] [--player P3 ...]");
  const f = Bun.file(path);
  if (!(await f.exists())) throw new Error(`No such file: ${path}`);
  const result = (await f.json()) as GameResult;
  const store = await memoryStore(args);
  const registry = makeRegistry(await loadConfig(args.one("config")));
  const agentFor = (label: string) => agentFromLabel(registry, label);
  const source = basename(path);
  const seats = replaySeats(result, store, source, agentFor);
  const players = args.flags.player?.map((p) => p.trim().toUpperCase());
  if (!players && !args.one("memory-writers")) {
    // Show who can be asked before spending anything.
    for (const s of seats) {
      const why = s.reason === "done" ? "already wrote a lesson" : s.reason === "not-ai" ? "not an AI player" : s.reason === "no-key" ? "no API key for this provider" : "can be asked";
      console.log(`${s.id} ${s.name.padEnd(10)} ${s.role.padEnd(9)} ${s.model.padEnd(36)} ${why}`);
    }
    console.log(`\nAdd --memory-writers <n|all> (the winners' MVP first, then random), or --player <id> for specific seats.`);
    return;
  }
  const reflections = await reflectOnReplay(result, store, agentFor, { source, ...(players ? { players } : { writers: memoryWriters(args) }) });
  if (!reflections.length) return console.log("Nobody new to ask: every AI player that can be asked has already written a lesson for this game.");
  await Bun.write(path, JSON.stringify(result, null, 2));
  printReflections(result, reflections, store.path);
}

function cmdLanguages() {
  for (const [code, name] of Object.entries(LANGUAGES)) {
    console.log(`${code.padEnd(6)} ${name}${hasModeratorTranslation(code) ? "" : `  ${COLORS.dim}(moderator in English)${COLORS.reset}`}`);
  }
  console.log("\nAny other value (e.g. --language Italian) is passed to the agents as written.");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args.positional[0];
  if (!cmd || args.has("help")) return console.log(HELP);
  switch (cmd) {
    case "play":
      return cmdPlay(args);
    case "batch":
      return cmdBatch(args);
    case "serve":
      return cmdServe(args);
    case "ui":
      return cmdUi(args);
    case "models":
      return cmdModels(args);
    case "setups":
      return cmdSetups();
    case "roles":
      return cmdRoles();
    case "languages":
      return cmdLanguages();
    case "memories":
      return cmdMemories(args);
    case "reflect":
      return cmdReflect(args);
    case "personalities":
      return cmdPersonalities(args);
    case "check": {
      // Validate a setup without playing.
      const config = await loadConfig(args.one("config"));
      const { roles, rules } = resolveRoles(config, overridesFrom(args));
      console.log(JSON.stringify({ players: totalPlayers(roles), roles, rules }, null, 2));
      for (const w of balanceWarnings(roles, { ...DEFAULT_RULES, ...rules })) console.log(`Warning: ${w}`);
      return;
    }
    default:
      console.log(HELP);
      process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(`${COLORS.red}${e instanceof Error ? e.message : e}${COLORS.reset}`);
  process.exit(1);
});
