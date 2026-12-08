# agents-mafia

A Werewolf (Mafia) game where the players are LLM agents, with seats open to real people too.

- **Any model:** Anthropic (Messages API) and anything that speaks the OpenAI Chat Completions API: OpenAI, OpenRouter, Ollama, LM Studio, vLLM, Groq, DeepSeek and more. Mix models across seats.
- **Model discovery:** `werewolf models` lists models from every provider through its `/v1/models` endpoint, including Anthropic's context sizes and capabilities.
- **Two sides per agent:** a private brain (a short `assessment`, a `notes` notebook, and, if you turn it on, the model's own thinking summary from the API) and a public voice (`speech`). Nobody else ever sees the brain.
- **Strict information isolation:** every event in the log is tagged public, wolves only, one player only, or moderator only. Each decision gets a view rebuilt from those tags, so a player only knows what their role should know.
- **Adjustable roles:** every role count can be changed, starting from presets for 6, 8, 9, 10 and 12 players and themed setups with the extra roles (Wolf King, White Wolf King, Hidden Wolf, Knight, Gravekeeper, Cupid and lovers, Jester).
- **Any language:** `--language zh` (or `ja`, `fr`, `Italian`, ...) makes every agent speak that language. Moderator lines and role names are translated for English, Simplified Chinese (`zh`), Traditional Chinese as used in Taiwan (`zh-TW`), Japanese (`ja`) and Korean (`ko`); for those languages agents are also told the local role names and wording (Taiwan terms for `zh-TW`, for example). The browser pages come in the same five languages.
- **Player names per language:** AI players get names from a list that matches the game language (Japanese names in a `ja` game, Taiwanese names in `zh-TW`, and so on; 60 to 80 names per list). Pick another list with `--names en|zh|zh-TW|ja|ko|mixed` (or `--rule playerNames=…`, or `"rules": { "playerNames": "ja" }` in a config); `mixed` draws from every list. In the browser the list is next to the game language in the setup form and in room settings. Seats with a name in the config, and people, keep their own names.
- **Real players, many rooms:** `werewolf serve` hosts game rooms that friends on other machines join with a six-letter code or an invite link. Each person plays a seat with exactly the view an agent would get, and AI players fill the rest. Several games run at once.
- **Replays:** every game is saved as JSON. The web app's replay viewer (`/viewer`) replays it from any player's point of view, next to that player's private reasoning.

## Quick start

Needs [Bun](https://bun.sh) 1.1 or later.

```sh
bun install
bun run werewolf play --bots --players 9          # engine only, no API keys
export ANTHROPIC_API_KEY=...                       # and/or OPENAI_API_KEY, OPENROUTER_API_KEY
bun run werewolf models                            # see what you can use
bun run werewolf play --model anthropic/claude-opus-5-5 --players 8
```

Mix models: repeat `--model` and seats cycle through them (seat order is shuffled from the seed).

```sh
bun run werewolf play --players 12 \
  --model anthropic/claude-opus-5-5 --model anthropic/claude-sonnet-5-5 \
  --model openai/<model-id> --model ollama/llama3.3
```

Or use a model pool: give each model a count and the AI seats are shuffled between them when the game starts. For `play` the counts must add up to the number of seats. Add `:effort` and `:fast` to an entry if you like.

```sh
bun run werewolf play --players 9 \
  --pool anthropic/claude-haiku-5-5=3,anthropic/claude-opus-5-5=5:high,anthropic/claude-fable-5-2=1:fast
```

Useful flags: `--show-private` prints wolf chat and night actions as they happen, `--show-brains` prints every player's reasoning at the end, `--seed 42` replays a game.

## Web app (no command line needed)

```sh
bun install
bun run werewolf ui            # prints http://localhost:3000/?admin=<key>
```

Open the printed link. Everything the CLI does is on one page:

- **Providers and API keys.** Paste a key for Anthropic, OpenAI or OpenRouter, or add any OpenAI-compatible server (LM Studio, vLLM, a remote Ollama) by name and base URL. Keys from environment variables are picked up too. Keys live in memory unless you tick *Remember*, which writes them to `werewolf.local.json` (git-ignored, mode 600). Keys are never sent back to the browser.
- **Find models** lists every model each provider offers, for the model pickers.
- **Game setup.** Start from a preset, change any role count (the page checks the setup as you type), pick the language, set the other rules, choose how many seats are for people, and pick how the AI seats get their models: one model for every AI seat, a model per seat, or a **model pool** (models with counts, such as Haiku ×3, Opus ×5, Fable ×1, each with its own thinking effort and fast mode). The pool's step counters stop at the number of AI seats, and the game starts only once the counts fill every AI seat. Which seat gets which model is drawn at random from the game's seed, so replays match. Seats for people left empty at the start also draw from the pool.
- **Current game.** A game with no people starts right away. With people, the game gets a room with its own invite link (`/r/CODE`); start when you're ready or let it start when the seats fill. Each new game opens a new room, so several can run at once; the Rooms table switches between them. Watch live with every private view and each player's reasoning, watch as a public spectator, or stop the game.
- **Replays** lists saved games in `games/` and opens them in the replay viewer.

**Real-time streaming.** Pages get updates pushed by the server (server-sent events) the moment something happens, instead of polling (in every room, read with fetch so player tokens stay in headers), and AI players' speeches appear word by word as the model writes them (Anthropic and OpenAI-compatible APIs, streamed). Each viewer only receives what they may see: wolf chat streams only to wolves and the moderator view, and an AI's private assessment and notes are never streamed, only its speech. Screen readers hear each speech once it is finished, not every word. If a stream can't be opened, the pages fall back to polling.

The admin link is the only way into setup, so keep it private. People who join only see their room's pages.

**Working on the pages.** The browser pages are React apps styled with Tailwind CSS, in `ui/`. Bun bundles them itself, so there is no separate frontend server:

```sh
bun run dev                    # the web app with hot reload: edits in ui/ show up at once, keeping the page's state;
                               # edits in src/ restart the server, and running games carry on
bun run build                  # production build of the pages into dist/web (minified)
bun run start                  # the web app on that build (same as: bun run werewolf ui --prebuilt)
```

Without a build, `werewolf ui` and `werewolf serve` bundle the pages when they start. `--dev` and `--prebuilt` work with `serve` too.

**Games run in their own processes.** Each room's game runs in a worker process of its own, apart from the web server. If a game process crashes, only that room closes. If the web server restarts (`bun run dev` does this whenever a file in `src/` changes; a crash or `kill` does too), games keep running, and the next server started on the same port picks them up again: rooms, seats, player and host links, and turns waiting for a person are all still there, and open pages reconnect by themselves. Under `bun run dev` the admin link stays the same and API keys typed in the browser are carried over in memory (they are still never written to disk unless you tick "Remember"). Without the dev runner, keep links stable across restarts with `WEREWOLF_ADMIN_KEY` (and `WEREWOLF_CREATE_KEY` for `serve`).

- **Ctrl-C closes every room.** Any other way the server ends leaves games running.
- **Code changes apply to new games only.** A running game keeps the code it started with: changes to the engine, agents or `src/server.ts` show up in the next game.
- A game process closes by itself when its room is closed, two hours after the game ends or after a lobby was last used, or when no server has checked on it for 30 minutes and its game isn't running.
- The processes keep a socket, a small key file and a log in a folder only you can open (`$TMPDIR/werewolf-<user>/<ui|serve>-<port>`; change it with `--run-dir`). `--in-process` runs games inside the web server as before.

**Accessibility.** The pages work with a keyboard alone (skip link, visible focus, real buttons and form labels everywhere) and with screen readers: updates change only what changed, so focus and the text cursor stay put, new game events are read out through a polite live region, "your turn" is announced right away, and the move timer speaks at 60 and 15 seconds instead of ticking. Colours meet WCAG AA contrast in both dark and light mode (the page follows the system setting) and high-contrast mode; motion is turned off for people who ask for reduced motion. The pages pass axe-core's WCAG 2.1 AA checks.

## Roles and setups

```sh
bun run werewolf setups      # presets by player count
bun run werewolf roles       # every role
```

| Players | Wolves | Villagers | Power roles | Win rule |
| --- | --- | --- | --- | --- |
| 6 | 2 | 2 | Seer, Guard | parity |
| 8 | 2 | 4 | Seer, Guard (as Doctor) | parity |
| 9 | 3 | 3 | Seer, Witch, Hunter | side kill |
| 10 | 3 | 4 | Seer, Witch, Hunter | side kill |
| 12 (default) | 4 | 4 | Seer, Witch, Hunter, Guard | side kill |
| 9-jester | 2 | 3 | Seer, Witch, Guard, Jester | side kill |
| 10-cupid | 3 | 3 | Seer, Witch, Hunter, Cupid | side kill |
| 12-wolf-king | 3 + Wolf King | 4 | Seer, Witch, Hunter, Guard | side kill |
| 12-white-wolf-king | 3 + White Wolf King | 4 | Seer, Witch, Guard, Knight | side kill |
| 12-hidden-wolf | 3 + Hidden Wolf | 4 | Seer, Witch, Hunter, Gravekeeper | side kill |

Change any count with `--roles`, merged over the preset (`role=0` removes a role):

```sh
bun run werewolf play --preset 12 --roles werewolf=3,guard=0,idiot=1,villager=5 --bots
bun run werewolf play --roles werewolf=2,villager=4,seer=1,witch=1 --bots     # no preset
bun run werewolf check --roles werewolf=5,villager=3                           # validate only
```

Roles: werewolf, villager, seer, witch, hunter, guard, idiot, wolf_king, white_wolf_king, hidden_wolf, knight, gravekeeper, cupid, jester.

| Role | Team | What it does |
| --- | --- | --- |
| wolf_king (狼王) | wolves | Kills with the wolves. When killed, may shoot one player, unless poisoned. |
| white_wolf_king (白狼王) | wolves | Once, after the day discussion and before the vote, may self-destruct and take one player with them. The day ends with no vote. |
| hidden_wolf (隱狼) | wolves | Knows the wolves, but they don't know them; skips the wolves' chat and kill. The Seer sees them as good. Starts choosing the kill once every other wolf is dead. |
| knight (騎士) | village | Once, after the day discussion and before the vote, may duel a player: a wolf dies and the day ends with no vote; otherwise the Knight dies. |
| gravekeeper (守墓人) | village | Each night after a vote-out, privately learns whether that player was a wolf or good. |
| cupid (邱比特) | village | Links two lovers on the first night. They learn each other; if one dies, so does the other. A wolf and a non-wolf in love form a third side with Cupid that wins if the lovers are the last players alive. |
| jester (小丑) | neutral | Wins alone, and the game ends, if voted out. |

Rule switches (also settable with `--rule key=value` or in a config's `rules`):

| Rule | Default | Meaning |
| --- | --- | --- |
| `winCondition` | `side` | `side`: wolves win when all villagers or all power roles are dead. `parity`: when wolves equal everyone else. Parity always wins for wolves. |
| `deathReveal` | `none` | What the moderator says about the dead: `none`, `team`, `role`. |
| `guardCanRepeat` | `false` | Guard may protect the same player two nights running. |
| `guardCanSelf` | `true` | Guard may protect themself. |
| `guardAndSaveKills` | `true` | Guard and Witch both saving the same player kills them. |
| `witchSelfSave` | `first_night` | `never`, `first_night`, `always`. |
| `witchOnePotionPerNight` | `true` | |
| `nightLastWords` | `first_night` | Last words for night deaths: `never`, `first_night`, `always`. Voted-out players always speak. |
| `wolfChatRounds` | `1` | Rounds of private wolf chat each night. |
| `speechRounds` | `1` | Rounds of public speeches each day. |
| `followUps` | `true` | After the speeches (and the wolf chat), ask every player who can speak whether they want to say more. Those who raise a hand speak in seat order, then everyone is asked again, until nobody raises a hand. Also `--no-follow-ups`. |
| `sayTokens` | `6` | Say tokens each player gets per conversation. Every speech costs tokens, and the price goes up: a player's 1st speech in a conversation costs 1, the 2nd 2, the 3rd 3, and so on, whether it is a regular turn, a follow-up or an interrupt. Tokens reset every day and every night (the sheriff campaign is its own conversation). `0` means no limit and no costs, and turns interrupts and long speeches off. Speaking is always optional: any speech (including last words) can be passed, which shows "X passes" to the same audience; a pass costs nothing and does not raise the next price. A player who can't afford their regular turn passes automatically. Agents see their tokens, the next price and the daily reset, and are asked to decide whether to spend or save. Also `--say-tokens <n>`. |
| `maxFollowUpRounds` | `5` | Safety cap on ask-again rounds per conversation. |
| `interruptCost` | `1` | With a say-token limit on, the extra tokens an interrupt costs on top of the speech's own escalating price (so a first-speech interrupt costs 1 + 1). Two places to interrupt: **after every speech**, every other player in that conversation who can afford it is asked whether to interrupt and speak next; and in the end-of-round "say more" ask, an interrupter goes before everyone who only raised a hand. Several interrupters go in seat order. With no token limit (`sayTokens` `0`), interrupts are free but only start with the follow-up rounds (none during the regular rounds), and each player may interrupt once per follow-up round, so it always ends. `0` turns interrupts off. People get the same choices as agents: an Interrupt button in both places, and their own token count and next price above their turn. See the cost note below. |
| `longSpeechCost` | `1` | With a say-token limit on, a player may spend this many extra tokens on any speech in a conversation to double its length limit (`2 × maxSpeechChars`). This adds to what the speech already costs: e.g. a long 2nd speech costs 2 + 1, and a long interrupt as a 1st speech costs 1 + 1 + 1. It is offered only to players who can afford it. `0` turns it off. |
| `showSayTokens` | `false` | During a conversation with a say-token limit, show everyone's remaining tokens to every player in it: in agents' prompts, beside each name on the play page, and to spectators (day only). When off, each player sees only their own count. The moderator view always shows all counts. Wolf-chat counts are only ever shown to wolves. Also `--show-say-tokens`. |
| `anonymousVotes` | `false` | Secret day votes. Each ballot is visible only to its voter. Everyone else, agents and spectators included, sees only the tally per player and the number of abstentions. The moderator view and the replay still show every ballot. Agents are told the votes are secret. Also `--anonymous-votes`, the rules section in the web setup, and the room settings. |
| `anonymousSheriffVotes` | `"follow"` | Secret sheriff election votes. `"follow"` uses `anonymousVotes`; `"on"` or `"off"` overrides it, so the election can be secret while day votes are public, or the other way round. CLI: `--anonymous-sheriff-votes follow\|on\|off`. |
| `sheriff` | `false` | Sheriff (badge) election on day 1, held before the night's deaths are announced, so last night's victims can still run and vote (they look alive until dawn is announced). Everyone decides at once whether to run; candidates give campaign speeches (say tokens and interrupts apply among them), wolves may then self-destruct, then candidates may withdraw. Players who never ran vote (anonymous votes apply); a tie gets one more round of speeches and a revote, then the badge is lost. A self-destruct during the campaign moves the election to the next day; a second one loses the badge. The sheriff's day vote counts 1.5, they choose clockwise or counterclockwise each day and speak last, and on death they pass the badge or tear it up (a self-destructing or revealed-Idiot sheriff loses it). Also `--sheriff`, the web setup and the room settings. |
| `selfDestruct` | `true` | Wolves (all but the Hidden Wolf) may self-destruct (自爆) during the day: after the discussion, before the vote, and after the sheriff campaign speeches. They reveal themself, die at once with no last words (a Wolf King can't shoot), and the day ends with no vote. A White Wolf King's self-destruct takes one player with them. |
| `wolfSkipKill` | `true` | No kill (空刀): each wolf may vote "none" at night. If "none" gets the most wolf votes (ties are broken at random), nobody is attacked and the Witch hears of no victim. Off: `--no-wolf-skip-kill`, the web setup or the room settings. |
| `wolfSelfKnife` | `true` | Self-knife (自刀): wolves may attack a fellow wolf or themselves. It is an ordinary wolf kill, so the Witch is told the victim and may save them and the Guard may protect them. Teammates are listed last among the choices. Off: `--no-wolf-self-knife`, the web setup or the room settings. |
| `maxSpeechChars` | `800` | Length limit for a speech, in characters (works the same for every language). Agents are told the limit, and longer speeches are cut. |
| `maxDays` | `20` | Draw after this many days. |
| `language` | `en` | What the agents speak. See `werewolf languages`. |

**Cost of interrupt checks.** With `sayTokens > 0` and `interruptCost > 0` (or, without a token limit, during follow-up rounds), every speech is followed by one extra model call for each other player in that conversation who can still afford an interrupt (wolves only, at night). The calls go out at the same time, so each speech adds one round-trip of waiting, not one per player, but the token cost does grow with the table: a 12-player day with one speech round makes up to about 11 × 11 = 121 extra calls before tokens run out. In that check the agent also refreshes its assessment and notes (suspicions, planned vote or night action) with what it just heard; it is never asked to write out reasoning. Humans get 20 seconds to choose Interrupt or "Let them go on"; running out means no interrupt. To save calls, set `interruptCost` to `0`.

## Playing with people

```sh
bun run werewolf serve --humans 2 --config configs/humans-vs-ai.json
```

The server opens a first room and prints its **invite link** (`http://<your LAN address>:3000/r/K7QF2M`), a private **host link**, and a private **create link** for more rooms. Anyone with the invite link or the six-letter room code joins from their own browser.

- **Model pool in a room.** The host can turn the model pool on or off and set how many AI seats each of the room's models plays (the models the room was set up with, plus the scripted bot). Counts can't go past the AI seats; seats left over draw from the pool at random. In `serve`, `--pool` sets the pool for every room people create, and its counts work as proportions when a room's table is a different size.
- **Host.** Whoever holds the host link (or created the room from the start page) can change the game language, seats for people, seconds per move, auto-start and whether spectators are allowed; remove people from the lobby; start the game; and stop it. Empty seats for people go to AI players.
- **Seats.** People can pick a seat number when they join or change it in the lobby, or take any free seat. Roles are still dealt at random.
- **Reconnecting.** A seat is held by a random token in the browser, so a refresh or a dropped connection picks up where you were. The lobby shows who is online. Each player also gets a private *resume link* that brings their seat back on another device. Someone who stays away just runs out the move timer and gets the safe default move.
- **Spectators.** `/r/CODE?spectate` shows the public side of the game until it ends, then everything. The host can turn this off.
- **Private views.** Every request for a seat's view carries that player's own token in a header, and a token only works in its own room, so nobody can read another seat's view by guessing a URL.
- **Creating rooms.** The start page (`/`) joins by code. It can also create rooms, but only for people who opened the create link, because AI seats spend your API credits. `--open` lets anyone who can reach the server create rooms. At most `--max-rooms` (default 50) are open at once; finished rooms and lobbies nobody touches are cleared after two hours.
- **Reaching the server.** It listens on every network by default (`--host 127.0.0.1` keeps it to this computer), and invite links use this computer's LAN address. For friends outside your network, use a tunnel or port forward and pass its address with `--public-url https://...` so invite links point there.

Use `--auto-start` to start as soon as every human seat is filled, and `--turn-seconds` to set the move time limit (default 300; a player who runs out of time gets the same safe default move as an agent that fails).

A person plays a seat exactly like an agent: the engine calls the same `decide()` method, the page shows the same filtered view, and moves go through the same validation. People get a private notepad that is saved with their brain log. Spectators see public events only until the game ends. The interface has its own language picker (English, 简体中文, 繁體中文（台灣）, 日本語, 한국어), which starts from the browser's language. Game text in the log keeps the game language's `lang` attribute, so screen readers pronounce it correctly when it differs from the interface.

There is no account system: a seat is held by a random token. Rooms live in memory, so restarting the server closes them; finished games are saved to `games/` as usual.

## Experience memories

When a game with AI players ends, some of them write a short note of lessons for future games. How many is up to you, from nobody to every AI player (default 3). The first is the winners' MVP (a surviving AI player on the winning side, or any AI player on that side if none survived); the rest are picked at random. On a draw all are random. Names and seat ids from that game are removed, and the notes go to `memories.local.json` (change it with `--memory-file`). The prompt asks for lessons and tips, never for reasoning.

At the start of a game you can hand saved lessons to some AI players. They are chosen at random, each gets a random set of lessons, and the lessons go into that player's private instructions only, marked as advice from other games.

You can also write lessons from a game that already finished. Each chosen AI player's original model is asked, seeing only the events that player could see, their own notebook and the final result. New lessons are added to the game log's `reflections`, and a seat that already wrote a lesson for that game (in the log or in the memory file) is never asked again.

```sh
bun run werewolf play --memories 4 --memories-each 3   # 4 random AI players get 3 lessons each
bun run werewolf play --memory-writers all             # every AI player writes a lesson (0 for none; --no-reflect = 0)
bun run werewolf reflect games/game-....json           # list a saved game's seats and who can be asked
bun run werewolf reflect games/game-....json --memory-writers 2   # the MVP and one random AI player
bun run werewolf reflect games/game-....json --player P3 --player P5
bun run werewolf memories                              # list them (--clear, --delete <id>, --json)
```

In the web app, the same settings are under "Experience memories" in Game setup, and a room's host can change who writes lessons in the room settings. The Memories section lists every lesson with buttons to delete one or clear them all, and has "Write lessons from a finished game", where you pick a saved game and either a number of AI players or specific ones.

## When a model request fails

Failed requests are retried automatically, with exponential backoff and jitter (1 s, 2 s, 4 s and so on, up to 30 s). If the server sends `Retry-After`, the wait is at least that long, up to 2 minutes. The default is 4 retries. Change it with `--retries`, `--retry-delay` and `--retry-max-delay`, or with `"retry": {"retries": 4, "baseDelayMs": 1000, "maxDelayMs": 30000}` in a config file. Network errors, timeouts, 408, 409, 429 and 5xx (including 529 overloaded) are retried. 400, 401, 403 and 404 are not, because retrying can't fix them. The SDKs' own retries are turned off, so these settings are the only ones that apply. Refusals are handled separately: the agent tries once more with the minimal prompt.

When retries run out, or the error can't be fixed by retrying, the host is asked what to do:

- **CLI:** an interactive prompt: `[r]etry, [s]kip with the default move, or [q]uit the game?` If several players fail at once, the prompts come one at a time. With no terminal (piped, batch), the seat makes its default move.
- **Web:** the room's host and the admin's live view get a `failures` list in their snapshots, pushed over the same SSE stream. Each entry has `id`, `player`, `name`, `kind`, `day`, `model`, `error`, `attempts`, `retryable`, `since` and `deadline`. Answer with `POST /api/rooms/:code/failure {id, choice}` (`x-host-key`) or `POST /api/admin/game/failure {room, id, choice}` (`x-admin-key`). `choice` is `retry`, `skip` or `stop`. If nobody answers within 2 minutes, the seat skips.

## How agents talk

Agents are told to sound like people at a game table. They use plain sentences in a casual spoken register, vary their length (often a line or two), react to what was just said, and address players by name, as in "Alex (P3)". They avoid lists, headings, formal openers, recaps of the whole game and AI talk. Each game language has a note on its casual register, for example 口语 for Chinese, タメ口 / light です・ます for Japanese, and 반말 / 해요체 for Korean. Every AI player also gets a personality for the game, which shapes how they talk. There are 18 built-in presets: dry, chatty, blunt, cautious, and so on, plus a habitual liar who bluffs even on the good side (#17) and a furious arguer who tries to get others riled up (#18). People's seats get none.

### Game terms

Agents mark game terms as `[[id]]`, for example `[[seer]]`, `[[sheriff]]` or `[[wolf_check]]` (the list is in `src/engine/glossary.ts`, with names and descriptions in all five languages). The engine fixes up translated names and casing (`[[警長]]` becomes `[[sheriff]]`) and drops the brackets from anything that isn't a term. The web pages show each term underlined, with an icon, in the reader's language; hover, focus or tap it for a short explanation. People can add terms to a speech with the "Insert a game term" list. The terminal shows the plain name.

### Personalities

- **Random (default):** each AI player gets a different preset, picked with its own seeded random stream, so a seed still deals and plays the same.
- **Per AI player:** pick a preset or write your own text (one line, up to 200 characters).
  - Web app: the **Personalities** section of game setup.
  - Room host: the **Personalities** part of room settings, before the game starts.
  - CLI: `--personality <n>=<text or #k>`, counted in model order, e.g. `--personality 2=#17 --personality 3="grumpy retired detective"`.
  - Config file: a `personality` on an entry of `players`.

  A personality goes with its AI player (and model) when seats are shuffled.
- **Editing the presets:** random picks come from the preset list in `personalities.local.json` (change it with `--personality-file`).
  - Web app: **Edit the preset list** under Personalities, to add, edit, delete or reset to the built-in list.
  - CLI: `werewolf personalities` with `--add <text>`, `--set <n>=<text>`, `--delete <n>` or `--reset`.
- **Where it shows:** the moderator view and replays show each player's personality, and it is saved with the player in the game result.

Personalities shape style only. They never give hidden information, and prompts still never ask for reasoning.

## Model thinking summaries (optional)

Off by default. Turn it on with `--native-thinking`, `"showThinking": true` in a config file (for the whole game or one seat), or the checkbox under "AI players" in the web app. The brain panel and replays then show what the API itself returns:

- **Anthropic:** requests `thinking: {type: "adaptive", display: "summarized"}` instead of `display: "omitted"`. Agents think adaptively either way, and thinking tokens are billed the same, so turning this on adds no cost. Redacted thinking blocks show up only as a count. Each decision is a fresh one-turn request, so thinking blocks never have to be passed back.
- **OpenAI:** uses the Responses API with `reasoning: {summary: "auto"}`. That only works for reasoning models. Other models fall back to Chat Completions, and the fallback is remembered per model. The summary adds some output tokens. For other OpenAI-style servers, set `"responsesApi": true` on the provider if it has a Responses API. Otherwise any `reasoning_content` it sends is shown.

The summary is kept separate from the agent's own `assessment` and `notes`. It never goes into the public chat, the agent's notebook, any prompt, or another player's view. Prompts never ask a model to write out its reasoning. We only show what the API sends back on its own.

## Fast mode (optional)

Off by default. Turn it on with `--fast`, `"fast": true` in a config file (for the whole game or one seat), or the "Fast mode" checkbox under "AI players" in the web app. The checkbox only shows when a chosen model may take it.

- **Anthropic:** sends `speed: "fast"` to Claude Opus 5.5, Claude Fable 5.2 and Claude Mythos 5.2 (up to about 2.5x faster output, about 2x the price per token). Other Claude models ignore the setting. A fast-mode rate limit (429) sends that one request at normal speed; a model or account that rejects fast mode (400) goes back to normal speed for the rest of the game.
- **OpenAI:** sends `service_tier: "fast"` (formerly "priority") on api.openai.com only, with the same fallbacks. OpenAI-compatible servers never get it.

## Config files

See `configs/`. A config can set the preset, role counts, rules, language, providers and per-seat models:

```json
{
  "preset": "12",
  "roles": { "werewolf": 3, "idiot": 1, "guard": 0 },
  "language": "zh",
  "providers": {
    "ollama": { "type": "openai", "baseURL": "http://localhost:11434/v1" },
    "together": { "type": "openai", "baseURL": "https://api.together.xyz/v1", "apiKeyEnv": "TOGETHER_API_KEY" }
  },
  "defaultModel": "anthropic/claude-sonnet-5-5",
  "players": [{ "model": "anthropic/claude-opus-5-5", "effort": "high" }, { "model": "ollama/llama3.3" }]
}
```

Instead of `players`, a `modelPool` fills the AI seats from models with counts, shuffled at game start (see `configs/model-pool.json`). Each entry may set `effort`, `fast`, `showThinking` and `maxTokens`. `players` can still give AI players names and personalities; `--model` wins over the pool, and `--pool` replaces it.

```json
{
  "preset": "9",
  "modelPool": [
    { "model": "anthropic/claude-haiku-5-5", "count": 3 },
    { "model": "anthropic/claude-opus-5-5", "count": 5, "effort": "high" },
    { "model": "anthropic/claude-fable-5-2", "count": 1, "fast": true }
  ]
}
```

API keys are read from environment variables named by `apiKeyEnv`; they are never stored in config files. Built-in providers: `anthropic` (`ANTHROPIC_API_KEY`), `openai` (`OPENAI_API_KEY`), `openrouter` (`OPENROUTER_API_KEY`) and `ollama` (no key). Model ids change often, so run `werewolf models` to see what each provider offers today.

For OpenAI-compatible servers, `jsonMode` controls how JSON is requested: `auto` (default) tries `json_schema`, then `json_object`, then plain text, and remembers what works per model.

## How it works

```
src/
  engine/      types, rules and presets, roles, event log with visibility, the moderator (game.ts), i18n
  agents/      LLM agent (llm.ts), prompts and decision schemas, scripted bot, human seat
  providers/   Anthropic and OpenAI-compatible adapters, registry and discovery
  setup.ts     config + CLI flags -> Game
  server.ts    multiplayer rooms: codes, host controls, seats, play and spectate API for people
  workers.ts   starts each room's game in its own process (worker.ts) and finds them again after a restart
  dev.ts       bun run dev: restarts the web server when src/ changes, keeping games and keys
  pages.ts     the page routes for Bun's web server (hot reload with --dev, or a production build)
  cli.ts       play, serve, batch, models, setups, roles, languages, check
ui/            the browser pages (React + Tailwind): app.tsx (admin app), play.tsx (start page, room lobby, play,
               spectate), viewer.tsx (replays and the live moderator view), components/, lib/ (strings in 5 languages)
tests/         rules, isolation, LLM agent, providers (against a local mock), server
```

- The **moderator** is plain code, never an LLM. It owns the true state, asks each player for decisions, checks they are legal, resolves the night (guard, wolves, witch, seer), runs speeches and votes, and checks win conditions.
- Every outcome is appended to an **event log**. Each event has a `visibility`: `public`, `team: wolves`, `players: [id]`, or `moderator`. `Game.viewFor(id)` builds a player's view from the log on every call and returns copies, so agents cannot see or change anything else.
- An **LLM agent** makes one stateless call per decision: system prompt (rules + its role card + language) and a user prompt (table, its private knowledge, its own notebook, the events it can see, the choices). It replies with JSON `{assessment, notes, speech | target | action}`, enforced with structured outputs where the model supports them. `assessment` is a one-to-three sentence game note; the prompts never ask a model to write out its reasoning, which some providers decline. Invalid replies are retried twice with the error. If a model declines (for example `Model refused: reasoning_extraction`), the agent retries once with a minimal prompt that asks only for the move; if that is declined too, the engine plays a safe default and logs it. Current Claude models also get Anthropic's server-side refusal fallback.
- **Brains** (assessments, notes, thinking summaries, token use, refusals and fallbacks) are stored per player in the game result and shown only in replays.
- Agents never see other players' model names; players get neutral names.

## Tests

```sh
bun test
bun run typecheck
bun run werewolf batch --bots -n 1000     # engine soak test
```
