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
    thinking: "Thinking",
    notebook: "Notebook",
    fallback: "fallback move",
    village: "Village",
    wolves: "Wolves",
    draw: "Draw",
    error: "Error",
    day: "Day {n}",
    role_werewolf: "Werewolf", role_villager: "Villager", role_seer: "Seer", role_witch: "Witch", role_hunter: "Hunter", role_guard: "Guard", role_idiot: "Idiot",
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
    thinking: "思考",
    notebook: "笔记",
    fallback: "默认操作",
    village: "好人",
    wolves: "狼人",
    draw: "平局",
    error: "错误",
    day: "第 {n} 天",
    role_werewolf: "狼人", role_villager: "村民", role_seer: "预言家", role_witch: "女巫", role_hunter: "猎人", role_guard: "守卫", role_idiot: "白痴",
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
  :root { --bg:#14161a; --panel:#1d2026; --line:#2c3038; --text:#e7e9ee; --muted:#9aa1ad; --accent:#e0b14a; --wolf:#e06a5a; --priv:#5aa9e0; }
  * { box-sizing: border-box; }
  body { margin:0; font:15px/1.5 system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; background:var(--bg); color:var(--text); }
  header { display:flex; align-items:center; gap:12px; padding:10px 16px; border-bottom:1px solid var(--line); }
  header h1 { font-size:18px; margin:0; flex:1; }
  header label { color:var(--muted); font-size:13px; display:flex; gap:6px; align-items:center; }
  select, input, textarea, button { font:inherit; color:var(--text); background:#262a31; border:1px solid var(--line); border-radius:6px; padding:6px 10px; }
  button { cursor:pointer; background:#2f3540; }
  button:hover { border-color:var(--accent); }
  button.primary { background:var(--accent); color:#1a1a1a; border-color:var(--accent); font-weight:600; }
  .panel { background:var(--panel); border:1px solid var(--line); border-radius:8px; padding:12px 14px; }
  .panel h2 { font-size:14px; margin:0 0 8px; color:var(--muted); font-weight:600; text-transform:uppercase; letter-spacing:.04em; }
  .muted { color:var(--muted); }
  .tag { font-size:11px; padding:1px 6px; border-radius:4px; margin-right:6px; vertical-align:1px; }
  .tag.wolf { background:rgba(224,106,90,.18); color:var(--wolf); }
  .tag.priv { background:rgba(90,169,224,.18); color:var(--priv); }
  .tag.mod { background:#333; color:var(--muted); }
  .log { max-height:65vh; overflow:auto; }
  .ev { padding:3px 0; border-bottom:1px dashed #262a31; white-space:pre-wrap; }
  .ev.phase { color:var(--accent); font-weight:600; border-bottom:none; padding-top:10px; }
  .dead { opacity:.5; text-decoration:line-through; }
  .error { color:var(--wolf); }
  a { color:var(--accent); }
`;
