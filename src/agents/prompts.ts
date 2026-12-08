import { languageName, sheriffVotesAnonymous } from "../engine/config.ts";
import { moderatorLanguage, translator } from "../engine/i18n.ts";
import { roleDescription } from "../engine/role-text.ts";
import { termName, termsFor } from "../engine/glossary.ts";
import { ROLES, ROLE_NAMES } from "../engine/roles.ts";
import type { DecisionRequest, GameEvent, PlayerView, Rules } from "../engine/types.ts";

/**
 * Extra guidance for languages the moderator speaks: which script and wording to use,
 * and the role names players of that language use, so speech matches the moderator.
 */
const LANGUAGE_NOTES: Record<string, string> = {
  zh: "Write in Simplified Chinese characters (简体中文). Use the usual 狼人杀 terms: 狼人, 村民, 预言家, 女巫, 猎人, 守卫, 白痴, 狼王, 白狼王, 隐狼, 骑士, 守墓人, 丘比特, 情侣, 小丑, 警长, 上警, 退水, 警徽, 自爆, 好人, 神职, 法官, 遗言, 平安夜, 查杀, 金水, 弃票.",
  "zh-TW": "Write in Traditional Chinese characters (繁體中文) with Taiwan wording, not mainland wording (e.g. 資訊 not 信息, 身分, 平手). Use the 狼人殺 terms players in Taiwan use: 狼人, 平民, 預言家, 女巫, 獵人, 守衛, 白癡, 狼王, 白狼王, 隱狼, 騎士, 守墓人, 邱比特, 情侶, 小丑, 警長, 上警, 退水, 警徽, 自爆, 好人, 神職, 法官, 遺言, 平安夜, 查殺, 金水, 棄票.",
  ja: "Write natural Japanese as players speak at a 人狼 table. Use these role names: 人狼, 村人, 占い師, 魔女, ハンター (the role that shoots on death), 騎士 (the night protector), 愚者 (the Idiot), 狼王 (Wolf King), 白狼王 (White Wolf King), 潜伏狼 (Hidden Wolf), 剣士 (the dueling Knight), 墓守 (Gravekeeper), キューピッド, 恋人, てるてる (the Jester), 保安官 (sheriff), バッジ, 自爆 (self-destruct). Other usual terms: 村人陣営, 人狼陣営, 白 / 黒 (占い結果), CO (カミングアウト), 遺言, 追放, 棄権.",
  ko: "Write natural Korean as players speak at a 마피아 / 늑대인간 game. Use these role names: 늑대인간, 시민, 예언자, 마녀, 사냥꾼 (shoots on death), 수호자 (the night protector), 바보 (the Idiot), 늑대왕 (Wolf King), 백늑대왕 (White Wolf King), 숨은 늑대 (Hidden Wolf), 기사 (the dueling Knight), 묘지기 (Gravekeeper), 큐피드, 연인, 광대 (the Jester), 보안관 (sheriff), 배지, 자폭 (self-destruct). Other usual terms: 시민 진영, 늑대인간 진영, 사회자, 유언, 추방, 기권.",
};

/** How players actually talk at the table, per language: casual spoken register, not written style. */
const SPEECH_NOTES: Record<string, string> = {
  en: "Talk like friends at a game night: contractions, casual words, the odd \"wait\", \"hmm\" or \"come on\".",
  zh: "Use casual spoken Mandarin as people talk at a 狼人杀 table (e.g. 我觉得, 说实话, 等一下, 不是吧, and particles like 啊 / 吧 / 呢 / 嘛), not written or formal style.",
  "zh-TW": "Use casual spoken Taiwanese Mandarin as people talk at a 狼人殺 table (e.g. 我覺得, 欸, 蛤, 齁, 真假, and particles like 啦 / 吧 / 喔 / 耶), not written or formal style.",
  ja: "Use casual spoken Japanese as people talk at a 人狼 table: タメ口 or light です・ます depending on your style, with natural fillers and endings (うーん, ちょっと待って, 〜じゃない？, 〜かな, 〜でしょ), not stiff written style.",
  ko: "Use casual spoken Korean as people talk at the table: 반말 or light 해요체 depending on your style, with natural fillers (아니 잠깐, 근데, 솔직히, 음…, ~잖아, ~인 듯), not stiff written style.",
};

function speechNote(language: string): string {
  return SPEECH_NOTES[moderatorLanguage(language) ?? ""] ?? "Use the casual spoken register real players use in that language, not textbook or written style.";
}

/** The "how you talk" section: natural table talk. About speech only; it asks for nothing private. */
export function talkStyleText(view: PlayerView): string[] {
  return [
    "# How you talk",
    "Your `speech` is you talking at a real game table. Sound like a person, not an assistant writing a report.",
    "- Plain conversational sentences only: no bullet points, numbered lists, headings, bold text or emoji.",
    "- Vary your length. Many turns are one or two quick lines; take a few sentences only when you are making a case or defending yourself.",
    "- React to what was just said and talk to people directly, e.g. \"@P3, why'd you jump on @P5 so fast?\" Show real feelings: surprise, doubt, annoyance, a joke, relief.",
    "- Hedge like people do (\"I think\", \"honestly\", \"not sure, but\") and say when you are torn.",
    "- Don't recap the whole game or list every event; everyone was there. Mention only the bits that matter to your point.",
    "- Skip formal openers and closers like \"As a villager, I...\", \"Let me analyze\", \"In conclusion\", \"Thank you all\". Never mention being an AI, a model, a prompt or JSON.",
    `- ${speechNote(view.rules.language)}`,
    ...(view.me.style ? [`- Your style this game: ${view.me.style}. It shapes how you come across at the table. You still play to win for your side, and you only know what you have actually been told.`] : []),
  ];
}

/**
 * The game-terms section: which terms to mark as [[id]] when they come up. Everyone sees a marked
 * term in their own language, underlined, with a short explanation.
 */
export function glossaryText(view: PlayerView): string[] {
  const terms = termsFor(view.roleCounts, view.rules);
  const lang = view.rules.language;
  // Only languages the glossary has names for list them; the rest would just repeat the English term.
  const local = terms.some((g) => termName(g.id, lang) !== termName(g.id, "en"));
  return [
    "# Game terms",
    "When you use one of these game terms in `speech`, `assessment` or `notes`, write its id in double square brackets, e.g. [[seer]] or [[wolf_check]]. Everyone sees it as the term in their own language, with a short explanation. Write the id exactly as listed (not a translation), and mark only real uses of the term.",
    terms.map((g) => (local ? `[[${g.id}]] = ${termName(g.id, lang)}` : `[[${g.id}]]`)).join(", "),
  ];
}

/** For a translated game language: what the role is called at this table, and its description in that language. */
export function localRoleLine(view: PlayerView): string[] {
  const code = moderatorLanguage(view.rules.language);
  if (!code || code === "en") return [];
  const name = translator(code)(`role_${view.me.role}`);
  return [`At this table (${languageName(code)}) your role is called ${name}: ${roleDescription(view.me.role, code)}`];
}

export function languageNote(language: string): string {
  const code = moderatorLanguage(language);
  return code ? (LANGUAGE_NOTES[code] ?? "") : "";
}

/** Rules text every player gets. Contains no hidden information. */
export function rulesText(rules: Rules, roleCounts: PlayerView["roleCounts"]): string {
  const roles = ROLE_NAMES.filter((r) => roleCounts[r]).map((r) => `${r} x${roleCounts[r]}`).join(", ");
  const lines = [
    `Roles in this game: ${roles}.`,
    "The game alternates night and day. At night the wolves secretly kill one player and power roles act in secret. At dawn the moderator announces who died, but not how.",
    "By day every living player speaks once in turn, then everyone votes. The player with the most votes is eliminated. A tie leads to short speeches by the tied players and a revote among them; a second tie means nobody is eliminated.",
    rules.winCondition === "side"
      ? "The village wins when all wolves are dead. The wolves win when all plain villagers are dead, or all power roles are dead, or wolves are at least as many as everyone else."
      : "The village wins when all wolves are dead. The wolves win when they are at least as many as all other living players.",
    ...(rules.anonymousVotes ? ["Day votes are secret: only the number of votes each player got (and how many abstained) is announced, never who voted for whom. You know only your own vote."] : []),
    ...(rules.sheriff
      ? [
          "Sheriff: on day 1, before the night's deaths are announced (so last night's victims still take part), players choose whether to run for sheriff. Candidates give campaign speeches and may then withdraw; the players who never ran vote among the rest (a tie means the tied candidates speak again and the voters revote; a second tie means no sheriff). The sheriff's day vote counts as 1.5 votes. Each day the sheriff picks which way the discussion goes; it starts next to them and they speak last. When the sheriff dies they pass the badge to a living player or tear it up.",
          sheriffVotesAnonymous(rules)
            ? "Sheriff election votes are secret: only the number of votes each candidate got (and how many abstained) is announced, never who voted for whom. You know only your own vote."
            : `Sheriff election votes are public: everyone sees who voted for whom${rules.anonymousVotes ? ", even though day votes are secret" : ""}.`,
        ]
      : []),
    ...(rules.selfDestruct
      ? [
          `Self-destruct: any wolf except a Hidden Wolf may self-destruct during the day (after the discussion, before the vote${rules.sheriff ? ", or after the sheriff campaign speeches" : ""}). They reveal themself as a wolf and die at once with no last words, and the day ends with no vote.${rules.sheriff ? " During the election this moves the election to the next day; a second self-destruct during it loses the badge. A sheriff who self-destructs loses the badge." : ""}`,
        ]
      : []),
    ...(rules.wolfSkipKill ? ['No kill: at night the wolves may vote "none". If "none" gets the most wolf votes, nobody is attacked that night.'] : []),
    ...(rules.wolfSelfKnife
      ? ["Self-knife: the wolves may attack a fellow wolf, or one of them may attack themself, for example to look like a saved or attacked villager. It is an ordinary wolf kill: the Witch may save them and the Guard may protect them."]
      : []),
    `When a player dies, the moderator reveals ${rules.deathReveal === "none" ? "nothing about their role" : rules.deathReveal === "team" ? "only their team" : "their role"}.`,
  ];
  if (roleCounts.seer) lines.push("Seer: each night checks one player and privately learns wolf or good.");
  if (roleCounts.witch)
    lines.push(
      `Witch: one save potion and one poison per game. Is told the wolves' victim only while she still has the save potion. Self-save: ${rules.witchSelfSave.replace("_", " ")}.${rules.witchOnePotionPerNight ? " At most one potion per night." : ""}`,
    );
  if (roleCounts.guard)
    lines.push(
      `Guard: protects one player each night from the wolves.${rules.guardCanRepeat ? "" : " Cannot protect the same player two nights in a row."}${rules.guardCanSelf ? "" : " Cannot protect themself."}${rules.guardAndSaveKills && roleCounts.witch ? " If the Guard protects and the Witch saves the same player, that player dies anyway." : ""}`,
    );
  if (roleCounts.hunter) lines.push("Hunter: when killed, may shoot one player. Cannot shoot if poisoned.");
  if (roleCounts.idiot) lines.push("Idiot: if voted out, is revealed, survives, and loses the right to vote.");
  if (roleCounts.wolf_king) lines.push("Wolf King: a wolf who, when killed, may shoot one player. Cannot shoot if poisoned.");
  if (roleCounts.white_wolf_king)
    lines.push("White Wolf King: a wolf who, once, after the day discussion and before the vote, may self-destruct and take one player with them (or no one). The day then ends with no vote.");
  if (roleCounts.hidden_wolf)
    lines.push("Hidden Wolf: on the wolves' team and knows the wolves, but they don't know them and they skip the wolves' chat and kill. The Seer sees them as good. Once every other wolf is dead they choose the night kill.");
  if (roleCounts.knight)
    lines.push("Knight: once per game, after the day discussion and before the vote, may duel one player. A wolf dies and the day ends with no vote; otherwise the Knight dies.");
  if (roleCounts.gravekeeper) lines.push("Gravekeeper: each night after a vote-out, privately learns whether the player voted out was a wolf or good.");
  if (roleCounts.cupid)
    lines.push(
      "Cupid: on the first night links two players as lovers, who learn each other. If one lover dies, the other dies too. A wolf and a non-wolf in love, with Cupid, form a third side that wins only if the two lovers are the last players alive (Cupid may be dead or alive).",
    );
  if (roleCounts.jester) lines.push("Jester: on nobody's side. If the Jester is voted out, the Jester alone wins and the game ends. Dying any other way, the Jester loses.");
  if (roleCounts.hunter || roleCounts.wolf_king) lines.push("A player who dies of a broken heart cannot shoot.");
  lines.push(
    `Last words: players voted out always get last words; players killed at night get them ${rules.nightLastWords === "always" ? "always" : rules.nightLastWords === "first_night" ? "only on the first night" : "never"}.`,
  );
  return lines.join("\n");
}

/** Lessons from earlier games, for the system prompt. They come from other games, never this one. */
export function memoriesText(memories: string[]): string[] {
  if (!memories.length) return [];
  return [
    "",
    "# Lessons from your past games",
    "Notes you wrote after earlier games with different players. Names, seats and roles there have nothing to do with this game; use them only as general advice.",
    ...memories,
  ];
}

export function systemPrompt(view: PlayerView, memories: string[] = []): string {
  const role = ROLES[view.me.role];
  const lang = languageName(view.rules.language);
  return [
    `You are ${view.me.name} (${view.me.id}), a player in a game of Werewolf (also called Mafia) with ${view.players.length} players.`,
    "Play to win for your team. You are a player at the table, not an assistant or a narrator.",
    "",
    "# Rules",
    rulesText(view.rules, view.roleCounts),
    "",
    "# Your role",
    role.summary,
    ...localRoleLine(view),
    `Your team: ${view.me.team}.`,
    "",
    "# How you play",
    "Each turn you fill in a short form. Two fields are your private game notes, kept off the table: `assessment` and `notes`. The other fields are your move: `speech` is said out loud to the audience of the current action (the whole table, or only your fellow wolves at night); `target` or `action` is your choice.",
    "- `assessment`: one to three sentences on your read of the table right now, e.g. who you suspect and what you are going for with this move. Keep it short; this is a game note, not an essay.",
    "- `notes`: your notebook. It replaces your previous notebook each time, so keep what you still need: claims, suspicions, vote patterns, your plan. Under 200 words.",
    "- Base everything on what you have seen in the game log below. Do not invent events.",
    "- Bluffing is part of the game, especially for wolves.",
    "- Stay in character as a player.",
    "- When you mention a player in `speech`, `assessment` or `notes`, write @ and their seat id, e.g. @P3. Everyone sees it as that player's name. Don't write names in other forms.",
    `- Speak and write your notes in ${lang}. Keep speeches natural and under ${view.rules.maxSpeechChars} characters; longer speeches are cut off.`,
    ...(languageNote(view.rules.language) ? [`- ${languageNote(view.rules.language)}`] : []),
    "- Reply with a single JSON object that matches the requested format, and nothing else.",
    "",
    ...glossaryText(view),
    "",
    ...talkStyleText(view),
    ...memoriesText(memories),
  ].join("\n");
}

/** JSON schema for the end-of-game note of lessons. */
export function reflectionSchema(): Record<string, unknown> {
  return {
    type: "object",
    properties: { lessons: { type: "string", description: "A few short bullet points of lessons and tips for your next game." } },
    required: ["lessons"],
    additionalProperties: false,
  };
}

/** A shorter prompt with no note fields, used when a model declines the normal one. */
export function minimalSystemPrompt(view: PlayerView): string {
  const role = ROLES[view.me.role];
  return [
    `You are ${view.me.name} (${view.me.id}), playing the party game Werewolf (Mafia) with ${view.players.length} players.`,
    "# Rules",
    rulesText(view.rules, view.roleCounts),
    "# Your role",
    role.summary,
    ...localRoleLine(view),
    `Speak in ${languageName(view.rules.language)}. ${languageNote(view.rules.language)}`.trim(),
    "Mention players as @ and their seat id, e.g. @P3.",
    "When you speak, talk casually like a person at the table, in plain sentences, without lists or formal phrasing.",
    "Reply with a single JSON object in the requested format, and nothing else.",
  ].join("\n");
}

function channelTag(e: GameEvent): string {
  switch (e.visibility.kind) {
    case "public":
      return "";
    case "team":
      return "[wolves only] ";
    case "players":
      return "[private] ";
    default:
      return "";
  }
}

export function eventLogText(events: GameEvent[]): string {
  const lines: string[] = [];
  let lastDay = -1;
  for (const e of events) {
    if (e.day !== lastDay) {
      lines.push(e.day === 0 ? "--- Setup ---" : `--- Night ${e.day} / Day ${e.day} ---`);
      lastDay = e.day;
    }
    lines.push(`${channelTag(e)}${e.text}`);
  }
  return lines.join("\n");
}

function playerLabel(view: PlayerView, id: string): string {
  const p = view.players.find((x) => x.id === id);
  return p ? `${p.name} (${p.id})` : id;
}

/** Say tokens left in this conversation: always your own, and everyone's when the table shows them. */
function sayTokensText(view: PlayerView): string[] {
  const st = view.sayTokens;
  if (!st) return [];
  const lines = ["# Say tokens (this conversation)"];
  const mine = st.left[view.me.id];
  const next = (id: string) => st.next?.[id];
  if (mine !== undefined) {
    lines.push(
      `You have ${mine} of ${st.max} left. Your next speech costs ${next(view.me.id) ?? 1}: each speech you make costs one more than your last (1, 2, 3, ...).`,
      `Speaking is optional: a pass costs nothing. ${st.channel === "wolves" ? "Wolf chat tokens reset every night" : "Tokens reset every day"}, so weigh spending them now against saving them for a more important moment later in this conversation.`,
    );
  }
  const others = Object.entries(st.left).filter(([id]) => id !== view.me.id);
  if (others.length) lines.push(`Others (left, next speech cost): ${others.map(([id, n]) => `${playerLabel(view, id)} ${n}${next(id) !== undefined ? ` (next ${next(id)})` : ""}`).join(", ")}.`);
  return [...lines, ""];
}

export function userPrompt(view: PlayerView, req: DecisionRequest, minimal = false): string {
  const table = view.players
    .map((p) => {
      const status = p.alive ? "alive" : "dead";
      const extra = [p.sheriff ? "sheriff" : "", p.revealed ? `revealed: ${p.revealed}` : "", p.alive && !p.canVote ? "cannot vote" : "", p.id === view.me.id ? "you" : ""]
        .filter(Boolean)
        .join(", ");
      return `- ${p.name} (${p.id}), seat ${p.seat}: ${status}${extra ? ` (${extra})` : ""}`;
    })
    .join("\n");

  const knowledge: string[] = [`You are ${view.me.name} (${view.me.id}), role: ${view.me.role}, team: ${view.me.team}.`];
  if (view.teammates.length) knowledge.push(`Your fellow wolves: ${view.teammates.map((id) => playerLabel(view, id)).join(", ")}.`);
  const checks = view.private.checks as { day: number; target: string; wolf: boolean }[] | undefined;
  if (checks?.length) knowledge.push(`Your checks so far: ${checks.map((c) => `night ${c.day}: ${playerLabel(view, c.target)} is ${c.wolf ? "a WOLF" : "GOOD"}`).join("; ")}.`);
  const potions = view.private.potions as { save: boolean; poison: boolean } | undefined;
  if (potions) knowledge.push(`Potions left: save ${potions.save ? "yes" : "no"}, poison ${potions.poison ? "yes" : "no"}.`);
  const graves = view.private.graves as { day: number; target: string; wolf: boolean }[] | undefined;
  if (graves?.length) knowledge.push(`Players voted out, as you learned: ${graves.map((g) => `${playerLabel(view, g.target)} was ${g.wolf ? "a WOLF" : "GOOD"}`).join("; ")}.`);
  if (view.private.duelUsed !== undefined) knowledge.push(`Your duel: ${view.private.duelUsed ? "already used" : "not used yet"}.`);
  const lover = view.private.lover as { partner: string; partnerRole: string; thirdSide: boolean } | undefined;
  if (lover)
    knowledge.push(
      `You are in love with ${playerLabel(view, lover.partner)} (role: ${lover.partnerRole}). If one of you dies, the other dies too.` +
        (lover.thirdSide
          ? " You are on opposite teams, so you two (with Cupid) now win only if you are the last players alive; your old team's win no longer counts for you."
          : " You are on the same team, so you still play for it."),
    );
  const linked = view.private.linked as { lovers: string[]; thirdSide: boolean } | undefined;
  if (linked)
    knowledge.push(
      `You linked ${linked.lovers.map((id) => playerLabel(view, id)).join(" and ")} as lovers.` +
        (linked.thirdSide ? " They are a wolf and a non-wolf, so you are on their side now: you win if the two lovers are the last players alive." : " They are on the same team, so you play for the village."),
    );
  if (view.players.find((p) => p.id === view.me.id)?.sheriff) knowledge.push("You hold the sheriff's badge: your day vote counts as 1.5.");
  if (view.me.role === "hidden_wolf" && view.teammates.length) knowledge.push("The wolves do not know you are on their side.");
  if ("lastProtected" in view.private) {
    const last = view.private.lastProtected as string | null;
    knowledge.push(`Last night you protected: ${last ? playerLabel(view, last) : "nobody"}.`);
  }

  const parts = [
    "# Table",
    table,
    "",
    "# Your private knowledge",
    knowledge.join("\n"),
    "",
    ...(minimal ? [] : ["# Your notebook", view.notebook || "(empty)", ""]),
    ...sayTokensText(view),
    "# Game log (everything you have seen)",
    eventLogText(view.events),
    "",
    "# Your turn",
    req.prompt,
  ];
  if (req.witch) {
    parts.push(
      req.witch.victim ? `Tonight's victim: ${playerLabel(view, req.witch.victim)}.` : "You do not know tonight's victim.",
      `You ${req.witch.canSave ? "can" : "cannot"} save tonight. You ${req.witch.canPoison ? "can" : "cannot"} poison tonight.`,
    );
  }
  if (req.options) {
    parts.push(`Choices: ${req.options.map((id) => playerLabel(view, id)).join(", ")}${req.allowNone ? ', or "none"' : ""}.`);
  }
  parts.push("", `Reply with JSON only, in this shape: ${shapeHint(req, minimal)}`);
  return parts.join("\n");
}

function shapeHint(req: DecisionRequest, minimal = false): string {
  const base = minimal ? "" : '"assessment": "...", "notes": "...", ';
  switch (req.kind) {
    case "speak":
    case "last_words":
    case "wolf_chat":
      return `{${base}${req.canPass ? '"pass": true | false, ' : ""}"speech": "..."${req.longSpeechCost ? ', "long_speech": true | false' : ""}}`;
    case "raise_hand":
      return req.canInterrupt || req.interruptCost ? `{${base}"raise_hand": true | false, "interrupt": true | false}` : `{${base}"raise_hand": true | false}`;
    case "interrupt":
      return `{${base}"interrupt": true | false}`;
    case "witch_act":
      return `{${base}"action": "save" | "poison" | "none", "target": "<player id to poison, or none>"}`;
    case "cupid_link":
      return `{${base}"target": "<first lover's id>", "second_target": "<second lover's id>"}`;
    case "wolf_self_destruct":
      return `{${base}"destruct": true | false}`;
    case "white_wolf_explode":
      return `{${base}"destruct": true | false, "target": "<player id to take with you, or none>"}`;
    case "sheriff_run":
      return `{${base}"run": true | false}`;
    case "sheriff_withdraw":
      return `{${base}"withdraw": true | false}`;
    case "sheriff_order":
      return `{${base}"direction": "clockwise" | "counterclockwise"}`;
    default:
      return `{${base}"target": "<player id${req.allowNone ? ', or none' : ""}>"}`;
  }
}

/** JSON schema for the decision, used for structured outputs. */
export function decisionSchema(req: DecisionRequest, minimal = false): Record<string, unknown> {
  const props: Record<string, unknown> = minimal
    ? {}
    : {
        assessment: { type: "string", description: "One to three sentences: your current read of the table and what this move is for." },
        notes: { type: "string", description: "Your updated notebook of claims, suspicions and plans. Replaces the previous one." },
      };
  const required = minimal ? [] : ["assessment", "notes"];
  if (["speak", "last_words", "wolf_chat"].includes(req.kind)) {
    if (req.canPass) {
      props.pass = {
        type: "boolean",
        description: `true to say nothing this turn${req.speechCost ? ` and keep your say tokens (speaking costs ${req.speechCost})` : ""} (then leave speech empty); false to speak.`,
      };
      required.push("pass");
    }
    props.speech = { type: "string", description: "What you say out loud, in casual spoken words like a person at the table. No lists or headings." };
    required.push("speech");
    if (req.longSpeechCost) {
      props.long_speech = { type: "boolean", description: `true to spend ${req.longSpeechCost} say token(s) and use up to ${(req.maxChars ?? 800) * 2} characters; false for a normal-length speech.` };
      required.push("long_speech");
    }
  } else if (req.kind === "raise_hand") {
    props.raise_hand = { type: "boolean", description: "true to ask for another turn to speak, false to pass." };
    required.push("raise_hand");
    if (req.canInterrupt || req.interruptCost) {
      const spend = req.interruptCost ? `spend ${req.interruptCost} say tokens and ` : "";
      props.interrupt = { type: "boolean", description: `true to ${spend}speak before everyone else who asks; false for a normal turn.` };
      required.push("interrupt");
    }
  } else if (req.kind === "interrupt") {
    const spend = req.interruptCost ? `spend ${req.interruptCost} say tokens and ` : "";
    props.interrupt = { type: "boolean", description: `true to ${spend}speak next, right now; false to let the conversation go on.` };
    required.push("interrupt");
  } else if (req.kind === "wolf_self_destruct") {
    props.destruct = { type: "boolean", description: "true to self-destruct now, false to wait." };
    required.push("destruct");
  } else if (req.kind === "white_wolf_explode") {
    props.destruct = { type: "boolean", description: "true to self-destruct now, false to wait." };
    props.target = { type: "string", enum: [...(req.options ?? []), "none"], description: "Who to take with you if you self-destruct, or none." };
    required.push("destruct", "target");
  } else if (req.kind === "sheriff_run") {
    props.run = { type: "boolean", description: "true to run for sheriff, false to stay out and vote." };
    required.push("run");
  } else if (req.kind === "sheriff_withdraw") {
    props.withdraw = { type: "boolean", description: "true to drop out of the sheriff race, false to stay in." };
    required.push("withdraw");
  } else if (req.kind === "sheriff_order") {
    props.direction = { type: "string", enum: ["clockwise", "counterclockwise"] };
    required.push("direction");
  } else if (req.kind === "cupid_link") {
    props.target = { type: "string", enum: [...(req.options ?? [])], description: "The first lover." };
    props.second_target = { type: "string", enum: [...(req.options ?? [])], description: "The second lover, a different player." };
    required.push("target", "second_target");
  } else if (req.kind === "witch_act") {
    props.action = { type: "string", enum: ["save", "poison", "none"] };
    props.target = { type: "string", enum: [...(req.options ?? []), "none"] };
    required.push("action", "target");
  } else {
    props.target = { type: "string", enum: [...(req.options ?? []), ...(req.allowNone ? ["none"] : [])] };
    required.push("target");
  }
  return { type: "object", properties: props, required, additionalProperties: false };
}
