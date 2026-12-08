// Interface strings for the browser pages, with a language picker.
// The game's own language (what agents speak) is chosen separately when the game starts.
const UI = {
  en: {
    title: "Werewolf",
    uiLanguage: "Interface",
    join: "Join the game",
    yourName: "Your name",
    joinButton: "Join",
    lobby: "Lobby",
    waiting: "Waiting for the game to start…",
    joined: "People joined",
    seats: "{total} seats, {humans} for people. The rest are AI players.",
    start: "Start game",
    gameLanguage: "Game language (what everyone speaks)",
    hostOnly: "You are the host.",
    you: "You",
    role: "Your role",
    team: "Team",
    teammates: "Fellow wolves",
    table: "Table",
    alive: "alive",
    dead: "dead",
    cannotVote: "cannot vote",
    log: "What you have seen",
    notes: "Private notes (only you see these)",
    yourTurn: "Your turn",
    waitTurn: "Waiting for other players…",
    speechPlaceholder: "Say something…",
    send: "Send",
    none: "Nobody",
    save: "Use save potion",
    poison: "Poison",
    doNothing: "Do nothing",
    victimTonight: "Tonight's victim: {name}",
    victimUnknown: "You are not told tonight's victim.",
    timeLeft: "{s}s left",
    gameOver: "Game over",
    winner: "Winner: {w}",
    roles: "Roles",
    replay: "Open full replay (with every player's private view and reasoning)",
    spectating: "Spectating: public events only until the game ends.",
    wolvesOnly: "wolves only",
    private: "private",
    moderator: "moderator",
    loadLog: "Load a game log (.json)",
    seeAs: "See the game as",
    everyone: "Moderator (everything)",
    publicOnly: "Public only",
    brain: "Brain",
    thinking: "Assessment",
    notebook: "Notebook",
    fallback: "fallback move",
    village: "Village",
    wolves: "Wolves",
    draw: "Draw",
    error: "Error",
    day: "Day {n}",
    role_werewolf: "Werewolf", role_villager: "Villager", role_seer: "Seer", role_witch: "Witch", role_hunter: "Hunter", role_guard: "Guard", role_idiot: "Idiot",
    skip: "Skip to main content",
    navProviders: "Providers",
    navSetup: "Game setup",
    navGame: "Current game",
    navReplays: "Replays",
    adminTitle: "Open the app with your admin link",
    adminHelp: "The terminal printed a link with ?admin= when the app started. Paste the link or just the key.",
    adminKey: "Admin link or key",
    adminGo: "Continue",
    adminBad: "That key did not work. Check the link in the terminal.",
    providersTitle: "Providers and API keys",
    providersHelp: "Keys stay on this computer. They are kept in memory unless you tick Remember, which saves them to werewolf.local.json next to the app.",
    keyFromUi: "Key entered here",
    keyFromEnv: "Key from environment variable {env}",
    keyNone: "No key yet",
    keyNotNeeded: "No key needed (local server)",
    apiKeyFor: "API key for {name}",
    remember: "Remember on this computer",
    saveKey: "Save key",
    clearKey: "Clear key",
    removeProvider: "Remove provider",
    keySaved: "Saved the key for {name}.",
    keyCleared: "Cleared the key for {name}.",
    providerRemoved: "Removed {name}.",
    addProvider: "Add a provider",
    providerName: "Name (lowercase, used in model ids)",
    providerType: "API type",
    typeOpenai: "OpenAI-compatible (OpenAI, OpenRouter, Ollama, LM Studio, vLLM…)",
    typeAnthropic: "Anthropic",
    baseUrl: "Base URL",
    add: "Add",
    providerAdded: "Added {name}.",
    findModels: "Find models",
    findingModels: "Looking for models…",
    modelsFound: "Found {n} models.",
    modelsError: "{provider}: {error}",
    modelsCount: "{n} models",
    address: "Address",
    setupTitle: "Game setup",
    preset: "Start from a preset",
    custom: "Custom",
    rolesLegend: "Role counts",
    players: "{n} players",
    setupOk: "This setup can be played.",
    warning: "Warning",
    problem: "Problem",
    languageLegend: "Language the players speak",
    languageOther: "Other language (type its name)",
    otherOption: "Other…",
    moderatorEnglish: "The moderator's announcements will be in English.",
    rulesLegend: "More rules",
    seatsLegend: "Seats",
    humanSeats: "Seats for people",
    humanSeatsHelp: "People join from the Play page. 0 means an all-AI game that starts right away.",
    turnSeconds: "Seconds per move for people (0 for no limit)",
    autoStart: "Start as soon as every seat for people is filled",
    modelsLegend: "AI players",
    modelAll: "Model for every AI seat",
    perSeat: "Choose a model for each AI seat",
    seatN: "AI seat {n}",
    bot: "Scripted bot (free, no API)",
    otherModel: "Other model (type provider/model)",
    typedModel: "Model id, written as provider/model",
    noModelsYet: "Find models under Providers to list them here.",
    effort: "Effort (for models that support it)",
    effortDefault: "Model default",
    shuffle: "Shuffle which model sits in which seat",
    seed: "Random seed (optional, for replays)",
    createGame: "Open the lobby",
    createAndStart: "Start the game",
    gameCreated: "Lobby is open.",
    gameStarted: "The game has started.",
    gameTitle: "Current game",
    noGame: "No game yet. Set one up above.",
    statusLobby: "Lobby open: {joined} of {humans} people joined.",
    statusRunning: "Running.",
    statusOver: "Finished.",
    joinLink: "Link for people to join",
    copy: "Copy",
    copied: "Copied.",
    startNow: "Start now",
    startNowHelp: "Empty seats for people are filled by the AI model you chose.",
    watchLive: "Watch live with every private view",
    watchPublic: "Watch as a spectator (public only)",
    stopGame: "Stop the game",
    stopConfirm: "Stop the game now? This can't be undone.",
    stopped: "Stopped.",
    openReplay: "Open the replay",
    replaysTitle: "Replays",
    refresh: "Refresh",
    noReplays: "No saved games yet.",
    colDate: "Date",
    colWinner: "Winner",
    colDays: "Days",
    colPlayers: "Players",
    colLanguage: "Language",
    colOpen: "Replay",
    open: "Open",
    newEvents: "{n} new events",
    turnAnnounce: "Your turn. {prompt}",
    secondsLeft: "{s} seconds left",
    live: "Live",
    selectPlayer: "Show {name}'s reasoning",
    noGameYet: "No game has been set up yet. Ask the host for the link.",
    liveWaiting: "Waiting for the game to start…",
    rule_winCondition: "How the wolves win",
    rule_deathReveal: "What is revealed when someone dies",
    rule_guardCanRepeat: "Guard may protect the same player two nights in a row",
    rule_guardCanSelf: "Guard may protect themself",
    rule_guardAndSaveKills: "Guard and Witch saving the same player kills them",
    rule_witchSelfSave: "Witch may save herself",
    rule_witchOnePotionPerNight: "Witch uses at most one potion per night",
    rule_nightLastWords: "Last words for night deaths",
    rule_wolfChatRounds: "Rounds of wolf chat each night",
    rule_speechRounds: "Rounds of speeches each day",
    rule_followUps: "After each round, ask who wants to say more (repeat until nobody does)",
    rule_sayTokens: "Extra speeches per player per conversation (0 = no limit)",
    rule_maxFollowUpRounds: "Most follow-up rounds per conversation",
    raiseHand: "Speak",
    passTurn: "Pass",
    raiseHandHelp: "Do you want to say something more?",
    tokensLeft: "You can speak {n} more times in this conversation.",
    rule_maxSpeechChars: "Longest speech (characters)",
    rule_maxDays: "Draw after this many days",
    choice_side: "Side kill (all villagers or all power roles dead)",
    choice_parity: "Parity (wolves equal the rest)",
    choice_none: "Nothing",
    choice_team: "Their team",
    choice_role: "Their role",
    choice_never: "Never",
    choice_first_night: "First night only",
    choice_always: "Always",
  },
  zh: {
    title: "狼人杀",
    uiLanguage: "界面语言",
    join: "加入游戏",
    yourName: "你的名字",
    joinButton: "加入",
    lobby: "大厅",
    waiting: "等待游戏开始……",
    joined: "已加入的玩家",
    seats: "共 {total} 个座位，其中 {humans} 个给真人，其余为 AI 玩家。",
    start: "开始游戏",
    gameLanguage: "游戏语言（所有人发言使用）",
    hostOnly: "你是房主。",
    you: "你",
    role: "你的身份",
    team: "阵营",
    teammates: "狼队友",
    table: "座位",
    alive: "存活",
    dead: "出局",
    cannotVote: "无投票权",
    log: "你看到的信息",
    notes: "私人笔记（只有你能看到）",
    yourTurn: "轮到你了",
    waitTurn: "等待其他玩家……",
    speechPlaceholder: "说点什么……",
    send: "发送",
    none: "不选",
    save: "使用解药",
    poison: "毒杀",
    doNothing: "什么都不做",
    victimTonight: "今晚被袭击的是：{name}",
    victimUnknown: "你今晚不知道谁被袭击。",
    timeLeft: "剩余 {s} 秒",
    gameOver: "游戏结束",
    winner: "胜利方：{w}",
    roles: "身份",
    replay: "打开完整回放（包含每位玩家的私密视角和思考）",
    spectating: "观战中：游戏结束前只显示公开信息。",
    wolvesOnly: "仅狼人",
    private: "私密",
    moderator: "法官",
    loadLog: "加载对局记录 (.json)",
    seeAs: "以谁的视角观看",
    everyone: "法官（全部信息）",
    publicOnly: "仅公开信息",
    brain: "大脑",
    thinking: "判断",
    notebook: "笔记",
    fallback: "默认操作",
    village: "好人",
    wolves: "狼人",
    draw: "平局",
    error: "错误",
    day: "第 {n} 天",
    role_werewolf: "狼人", role_villager: "村民", role_seer: "预言家", role_witch: "女巫", role_hunter: "猎人", role_guard: "守卫", role_idiot: "白痴",
    skip: "跳到主要内容",
    navProviders: "服务商",
    navSetup: "游戏设置",
    navGame: "当前游戏",
    navReplays: "回放",
    adminTitle: "请用管理链接打开",
    adminHelp: "启动时终端会打印一个带 ?admin= 的链接。粘贴整个链接或其中的密钥即可。",
    adminKey: "管理链接或密钥",
    adminGo: "继续",
    adminBad: "密钥无效，请检查终端里的链接。",
    providersTitle: "服务商与 API 密钥",
    providersHelp: "密钥只保存在本机。默认只存在内存里；勾选“记住”后会写入程序旁的 werewolf.local.json。",
    keyFromUi: "已在此输入密钥",
    keyFromEnv: "使用环境变量 {env} 中的密钥",
    keyNone: "尚未设置密钥",
    keyNotNeeded: "无需密钥（本地服务）",
    apiKeyFor: "{name} 的 API 密钥",
    remember: "在这台电脑上记住",
    saveKey: "保存密钥",
    clearKey: "清除密钥",
    removeProvider: "移除服务商",
    keySaved: "已保存 {name} 的密钥。",
    keyCleared: "已清除 {name} 的密钥。",
    providerRemoved: "已移除 {name}。",
    addProvider: "添加服务商",
    providerName: "名称（小写，用于模型 ID）",
    providerType: "API 类型",
    typeOpenai: "OpenAI 兼容（OpenAI、OpenRouter、Ollama、LM Studio、vLLM 等）",
    typeAnthropic: "Anthropic",
    baseUrl: "接口地址",
    add: "添加",
    providerAdded: "已添加 {name}。",
    findModels: "查找模型",
    findingModels: "正在查找模型……",
    modelsFound: "找到 {n} 个模型。",
    modelsError: "{provider}：{error}",
    modelsCount: "{n} 个模型",
    address: "地址",
    setupTitle: "游戏设置",
    preset: "从预设开始",
    custom: "自定义",
    rolesLegend: "角色数量",
    players: "{n} 名玩家",
    setupOk: "此配置可以开始游戏。",
    warning: "提醒",
    problem: "问题",
    languageLegend: "玩家使用的语言",
    languageOther: "其他语言（输入名称）",
    otherOption: "其他……",
    moderatorEnglish: "主持人的播报将使用英文。",
    rulesLegend: "更多规则",
    seatsLegend: "座位",
    humanSeats: "真人座位数",
    humanSeatsHelp: "真人从游戏页面加入。填 0 表示全 AI 对局，会立即开始。",
    turnSeconds: "真人每步的秒数（0 为不限时）",
    autoStart: "真人座位坐满后自动开始",
    modelsLegend: "AI 玩家",
    modelAll: "所有 AI 座位使用的模型",
    perSeat: "为每个 AI 座位单独选择模型",
    seatN: "AI 座位 {n}",
    bot: "脚本机器人（免费，不调用 API）",
    otherModel: "其他模型（输入 服务商/模型）",
    typedModel: "模型 ID，格式为 服务商/模型",
    noModelsYet: "先在“服务商”中查找模型，这里才会列出。",
    effort: "思考强度（适用于支持的模型）",
    effortDefault: "模型默认",
    shuffle: "随机打乱模型的座位",
    seed: "随机种子（可选，用于复现）",
    createGame: "开放大厅",
    createAndStart: "开始游戏",
    gameCreated: "大厅已开放。",
    gameStarted: "游戏已开始。",
    gameTitle: "当前游戏",
    noGame: "还没有游戏，请在上方设置。",
    statusLobby: "大厅开放中：{humans} 个真人座位已加入 {joined} 人。",
    statusRunning: "进行中。",
    statusOver: "已结束。",
    joinLink: "真人加入链接",
    copy: "复制",
    copied: "已复制。",
    startNow: "立即开始",
    startNowHelp: "空着的真人座位将由你选择的 AI 模型补上。",
    watchLive: "实时观看（含所有私密视角）",
    watchPublic: "以观众身份观看（仅公开信息）",
    stopGame: "停止游戏",
    stopConfirm: "现在停止游戏？此操作无法撤销。",
    stopped: "已停止。",
    openReplay: "打开回放",
    replaysTitle: "回放",
    refresh: "刷新",
    noReplays: "还没有保存的对局。",
    colDate: "日期",
    colWinner: "胜方",
    colDays: "天数",
    colPlayers: "人数",
    colLanguage: "语言",
    colOpen: "回放",
    open: "打开",
    newEvents: "{n} 条新事件",
    turnAnnounce: "轮到你了。{prompt}",
    secondsLeft: "还剩 {s} 秒",
    live: "实时",
    selectPlayer: "查看 {name} 的思考",
    noGameYet: "还没有设置游戏，请向房主索取链接。",
    liveWaiting: "等待游戏开始……",
    rule_winCondition: "狼人获胜条件",
    rule_deathReveal: "玩家死亡时公布的信息",
    rule_guardCanRepeat: "守卫可连续两晚守护同一人",
    rule_guardCanSelf: "守卫可以守护自己",
    rule_guardAndSaveKills: "同守同救则死亡",
    rule_witchSelfSave: "女巫可以自救",
    rule_witchOnePotionPerNight: "女巫每晚最多用一瓶药",
    rule_nightLastWords: "夜间死亡的遗言",
    rule_wolfChatRounds: "每晚狼人讨论轮数",
    rule_speechRounds: "每天发言轮数",
    rule_followUps: "每轮结束后询问谁要补充发言（直到无人要求）",
    rule_sayTokens: "每人每次讨论的补充发言次数（0 为不限）",
    rule_maxFollowUpRounds: "每次讨论最多补充轮数",
    raiseHand: "发言",
    passTurn: "过",
    raiseHandHelp: "你还要补充发言吗？",
    tokensLeft: "本次讨论你还可以发言 {n} 次。",
    rule_maxSpeechChars: "发言最长字数",
    rule_maxDays: "超过多少天判平局",
    choice_side: "屠边（村民全灭或神职全灭）",
    choice_parity: "人数相等（狼人不少于其他人）",
    choice_none: "不公布",
    choice_team: "公布阵营",
    choice_role: "公布身份",
    choice_never: "从不",
    choice_first_night: "仅首夜",
    choice_always: "总是",
  },
};

let uiLang = localStorage.getItem("werewolf.uiLang") || (navigator.language.startsWith("zh") ? "zh" : "en");

function t(key, params = {}) {
  const s = (UI[uiLang] && UI[uiLang][key]) || UI.en[key] || key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (params[k] ?? `{${k}}`));
}

function languagePicker(onChange) {
  const sel = document.createElement("select");
  sel.setAttribute("aria-label", "Interface language");
  for (const [code, label] of [["en", "English"], ["zh", "中文"]]) {
    const o = document.createElement("option");
    o.value = code;
    o.textContent = label;
    if (code === uiLang) o.selected = true;
    sel.appendChild(o);
  }
  sel.onchange = () => {
    uiLang = sel.value;
    localStorage.setItem("werewolf.uiLang", uiLang);
    document.documentElement.lang = uiLang;
    onChange();
  };
  document.documentElement.lang = uiLang;
  return sel;
}

function roleName(r) { return t("role_" + r); }
function teamName(team) { return t(team === "wolves" ? "wolves" : "village"); }

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function eventTag(e) {
  const v = e.visibility;
  if (v.kind === "team") return `<span class="tag wolf">${t("wolvesOnly")}</span>`;
  if (v.kind === "players") return `<span class="tag priv">${t("private")}</span>`;
  if (v.kind === "moderator") return `<span class="tag mod">${t("moderator")}</span>`;
  return "";
}

const BASE_CSS = `
  :root { --bg:#14161a; --panel:#1d2026; --line:#2c3038; --field:#262a31; --edge:#6f7684; --text:#e7e9ee; --muted:#a9b0bc; --accent:#e8b94f; --wolf:#f07c6c; --priv:#6cb6ec; --ok:#7fd18b; --focus:#ffd76a; }
  @media (prefers-color-scheme: light) {
    :root { --bg:#f6f6f4; --panel:#ffffff; --line:#d7d9de; --field:#ffffff; --edge:#6b7180; --text:#15171c; --muted:#4b5160; --accent:#8a5a00; --wolf:#b3261e; --priv:#0b5ea8; --ok:#1d6b2c; --focus:#1a56db; }
    button.primary { color:#fff !important; }
    .players li.sel, .seat-btn[aria-pressed="true"] { background:#eef0f4 !important; }
  }
  @media (prefers-contrast: more) {
    :root { --line:#9aa1ad; --edge:#c9ced6; --muted:#d3d7de; }
  }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  @media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } * { transition: none !important; animation: none !important; } }
  body { margin:0; font:16px/1.55 system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; background:var(--bg); color:var(--text); }
  header { display:flex; flex-wrap:wrap; align-items:center; gap:12px; padding:10px 16px; border-bottom:1px solid var(--line); }
  header h1 { font-size:1.2rem; margin:0; flex:1; }
  header label { color:var(--muted); font-size:.9rem; display:flex; gap:6px; align-items:center; }
  select, input, textarea, button { font:inherit; color:var(--text); background:var(--field); border:1px solid var(--edge); border-radius:6px; padding:6px 10px; min-height:36px; }
  input[type=checkbox] { min-height:auto; width:20px; height:20px; accent-color:var(--accent); vertical-align:middle; }
  button { cursor:pointer; }
  button:hover { border-color:var(--accent); }
  button:disabled { cursor:not-allowed; opacity:.65; }
  button.primary { background:var(--accent); color:#16130c; border-color:var(--accent); font-weight:600; }
  button.danger { border-color:var(--wolf); color:var(--wolf); }
  :focus { outline:none; }
  :focus-visible { outline:3px solid var(--focus); outline-offset:2px; }
  .skip { position:absolute; left:8px; top:-60px; background:var(--accent); color:#16130c; padding:8px 12px; border-radius:6px; z-index:10; font-weight:600; }
  .skip:focus { top:8px; }
  .sr-only { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0,0,0,0); white-space:nowrap; border:0; }
  .panel { background:var(--panel); border:1px solid var(--line); border-radius:8px; padding:12px 14px; }
  .panel h2 { font-size:.95rem; margin:0 0 8px; color:var(--muted); font-weight:700; text-transform:uppercase; letter-spacing:.04em; }
  .muted { color:var(--muted); }
  .tag { font-size:.75rem; padding:1px 6px; border-radius:4px; margin-right:6px; vertical-align:1px; border:1px solid currentColor; }
  .tag.wolf { color:var(--wolf); }
  .tag.priv { color:var(--priv); }
  .tag.mod { color:var(--muted); }
  .log { max-height:65vh; overflow:auto; }
  .ev { padding:3px 0; border-bottom:1px dashed var(--line); white-space:pre-wrap; }
  .ev.phase { color:var(--accent); font-weight:600; border-bottom:none; padding-top:10px; }
  .dead { text-decoration:line-through; color:var(--muted); }
  .error { color:var(--wolf); font-weight:600; }
  .ok { color:var(--ok); }
  a { color:var(--accent); text-underline-offset:2px; }
`;

// ---------- accessibility helpers shared by every page ----------

/** Say something to screen readers without moving focus. urgent=true interrupts (use for "your turn"). */
function announce(msg, urgent = false) {
  if (!msg) return;
  const id = urgent ? "sr-alert" : "sr-status";
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement("div");
    el.id = id;
    el.className = "sr-only";
    el.setAttribute("role", urgent ? "alert" : "status");
    el.setAttribute("aria-live", urgent ? "assertive" : "polite");
    document.body.appendChild(el);
  }
  el.textContent = "";
  setTimeout(() => { el.textContent = msg; }, 60);
}

/** A key for the focused element that survives a re-render: its id, or its data-key. */
function focusKey() {
  const a = document.activeElement;
  if (!a || a === document.body) return null;
  const key = a.id ? `#${a.id}` : a.dataset && a.dataset.key ? `[data-key="${CSS.escape(a.dataset.key)}"]` : null;
  if (!key) return null;
  const sel = "selectionStart" in a && typeof a.selectionStart === "number" ? [a.selectionStart, a.selectionEnd] : null;
  return { key, sel };
}

/** Re-render with fn() and put focus (and the text cursor) back where it was. */
function keepFocus(fn) {
  const f = focusKey();
  fn();
  if (!f) return;
  const el = document.querySelector(f.key);
  if (el && el !== document.activeElement) {
    el.focus({ preventScroll: true });
    if (f.sel && typeof el.setSelectionRange === "function") { try { el.setSelectionRange(f.sel[0], f.sel[1]); } catch {} }
  }
}

/** Set innerHTML only when it changed, so screen readers and focus are left alone otherwise. */
function setHTML(el, html) {
  if (el._html === html) return false;
  el._html = html;
  keepFocus(() => { el.innerHTML = html; });
  return true;
}
