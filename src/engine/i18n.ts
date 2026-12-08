// Moderator announcements in the game's language.
// English and Chinese are translated; any other language falls back to English
// (agents are still told to speak the chosen language).

type Params = Record<string, string | number>;
type Table = Record<string, string>;

const en: Table = {
  game_start: "The game begins with {n} players: {names}. Roles in play: {roles}.",
  role_assigned: "You are {name} ({id}). Your role: {role}.",
  wolf_roster: "The wolves are: {wolves}.",
  night_falls: "Night {day} falls. Everyone closes their eyes.",
  day_breaks: "Day {day} begins.",
  vote_begins: "Voting begins. Vote for one player to eliminate, or abstain.",
  revote_begins: "Tie between {names}. They speak again, then everyone revotes among them.",
  wolf_chat: "{speaker} (to the wolves): {text}",
  wolf_vote: "{voter} votes to kill {target}.",
  wolf_target: "The wolves chose to kill {target}.",
  wolf_no_target: "The wolves chose no one.",
  guard_protect: "You protect {target} tonight.",
  guard_skip: "You protect no one tonight.",
  witch_info_victim: "The wolves attacked {victim} tonight.",
  witch_info_none: "You are not told who the wolves attacked tonight.",
  witch_save: "You use your save potion on {target}.",
  witch_poison: "You use your poison on {target}.",
  witch_none: "You use no potion tonight.",
  seer_result_wolf: "Your check: {target} is a WOLF.",
  seer_result_good: "Your check: {target} is GOOD.",
  peaceful_night: "Last night was peaceful. Nobody died.",
  deaths: "Last night, these players died: {names}.",
  death_reveal_role: "{name} was a {role}.",
  death_reveal_team: "{name} was on the {team} team.",
  speech: "{speaker}: {text}",
  last_words: "{speaker} (last words): {text}",
  vote_cast: "{voter} votes for {target}.",
  vote_abstain: "{voter} abstains.",
  vote_result: "Votes: {tally}.",
  eliminated: "{name} is voted out.",
  no_elimination: "Nobody is eliminated.",
  idiot_revealed: "{name} is revealed as the Idiot, survives, and can no longer vote.",
  hunter_shot: "{hunter} is the Hunter and shoots {target}.",
  hunter_no_shot: "{hunter} does not shoot.",
  hands_raised: "Asking to say more: {names}.",
  no_hands: "Nobody asks to say more.",
  game_over: "Game over. {winner}",
  win_village: "The village wins: all wolves are dead.",
  win_wolves: "The wolves win.",
  win_draw: "The game is a draw after {days} days.",
  roles_were: "Roles: {roles}.",
  team_wolves: "wolves",
  team_village: "village",
  role_werewolf: "Werewolf",
  role_villager: "Villager",
  role_seer: "Seer",
  role_witch: "Witch",
  role_hunter: "Hunter",
  role_guard: "Guard",
  role_idiot: "Idiot",
  none: "no one",
};

const zh: Table = {
  game_start: "游戏开始，共 {n} 名玩家：{names}。本局角色：{roles}。",
  role_assigned: "你是 {name}（{id}）。你的身份：{role}。",
  wolf_roster: "狼人是：{wolves}。",
  night_falls: "第 {day} 夜，天黑请闭眼。",
  day_breaks: "第 {day} 天，天亮了。",
  vote_begins: "开始投票。请投票放逐一名玩家，或弃票。",
  revote_begins: "{names} 平票。平票玩家再次发言，然后所有人在他们之中重新投票。",
  wolf_chat: "{speaker}（狼队频道）：{text}",
  wolf_vote: "{voter} 投票击杀 {target}。",
  wolf_target: "狼人决定击杀 {target}。",
  wolf_no_target: "狼人今晚空刀。",
  guard_protect: "你今晚守护 {target}。",
  guard_skip: "你今晚不守护任何人。",
  witch_info_victim: "今晚被狼人袭击的是 {victim}。",
  witch_info_none: "今晚你不会得知谁被袭击。",
  witch_save: "你对 {target} 使用了解药。",
  witch_poison: "你对 {target} 使用了毒药。",
  witch_none: "你今晚没有用药。",
  seer_result_wolf: "查验结果：{target} 是狼人。",
  seer_result_good: "查验结果：{target} 是好人。",
  peaceful_night: "昨晚是平安夜，没有人死亡。",
  deaths: "昨晚死亡的玩家：{names}。",
  death_reveal_role: "{name} 的身份是{role}。",
  death_reveal_team: "{name} 属于{team}阵营。",
  speech: "{speaker}：{text}",
  last_words: "{speaker}（遗言）：{text}",
  vote_cast: "{voter} 投票给 {target}。",
  vote_abstain: "{voter} 弃票。",
  vote_result: "票型：{tally}。",
  eliminated: "{name} 被放逐。",
  no_elimination: "无人被放逐。",
  idiot_revealed: "{name} 翻牌为白痴，免于出局，但失去投票权。",
  hunter_shot: "{hunter} 是猎人，开枪带走了 {target}。",
  hunter_no_shot: "{hunter} 没有开枪。",
  hands_raised: "要求补充发言：{names}。",
  no_hands: "无人要求补充发言。",
  game_over: "游戏结束。{winner}",
  win_village: "好人胜利：所有狼人已出局。",
  win_wolves: "狼人胜利。",
  win_draw: "{days} 天后游戏平局。",
  roles_were: "身份公布：{roles}。",
  team_wolves: "狼人",
  team_village: "好人",
  role_werewolf: "狼人",
  role_villager: "村民",
  role_seer: "预言家",
  role_witch: "女巫",
  role_hunter: "猎人",
  role_guard: "守卫",
  role_idiot: "白痴",
  none: "无人",
};

const TABLES: Record<string, Table> = { en, zh, "zh-CN": zh, "zh-TW": zh };

export function translator(language: string): (key: string, params?: Params) => string {
  const table = TABLES[language] ?? en;
  return (key, params = {}) => {
    const template = table[key] ?? en[key] ?? key;
    return template.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? `{${k}}`));
  };
}

export function hasModeratorTranslation(language: string): boolean {
  return language in TABLES;
}
