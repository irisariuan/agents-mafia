// Role descriptions and preset names in every interface/moderator language (en, zh, zh-TW, ja, ko).
// One source for the setup page, the role card, tooltips and the agents' prompt.
// The agents' own rules stay in English (ROLES[r].summary, rulesText); these are short, third-person
// descriptions for people, and a note for agents on what their role is called at the table.
import type { RoleName } from "./types.ts";

export const ROLE_TEXT_LANGS = ["en", "zh", "zh-TW", "ja", "ko"] as const;

export const ROLE_DESC: Record<string, Record<RoleName, string>> = {
  en: {
    werewolf: "Knows the other wolves. Each night the wolves talk privately and kill one player. By day, hides and misleads the village.",
    villager: "No night action. Finds the wolves through discussion and votes.",
    seer: "Each night checks one player and privately learns whether they are a wolf or good.",
    witch: "Has one save potion and one poison per game. Is told the wolves' victim while she still has the save potion.",
    hunter: "When killed, may shoot one player, who dies too. Cannot shoot if poisoned.",
    guard: "Each night protects one player from the wolves. Cannot stop the Witch's poison.",
    idiot: "If voted out, is revealed and survives, but can no longer vote.",
    wolf_king: "A wolf who kills with the pack. When killed, may shoot one player, unless poisoned or self-destructed.",
    white_wolf_king: "A wolf who kills with the pack. Once, by day, may self-destruct and take one player along (or no one). The day ends with no vote.",
    hidden_wolf: "On the wolves' side and knows them, but they don't know them. Skips the wolves' chat and kill. The Seer sees them as good. Hunts once every other wolf is dead.",
    knight: "Once per game, before the vote, may duel a player. A wolf dies and the day ends; otherwise the Knight dies.",
    gravekeeper: "Each night after a vote-out, privately learns whether the player voted out was a wolf or good.",
    cupid: "On the first night links two lovers, who learn each other. If one dies, so does the other. A wolf and a non-wolf in love form a third side with Cupid.",
    jester: "On nobody's side. Wins alone, and the game ends, if voted out.",
  },
  zh: {
    werewolf: "知道其他狼人。每晚狼人私下商量并杀死一名玩家。白天隐藏身份、误导好人。",
    villager: "没有夜间技能。通过发言和投票找出狼人。",
    seer: "每晚查验一名玩家，私下得知对方是狼人还是好人。",
    witch: "每局有一瓶解药和一瓶毒药。解药未用时会得知当晚被杀的玩家。",
    hunter: "出局时可以开枪带走一名玩家。被毒死则不能开枪。",
    guard: "每晚守护一名玩家免受狼人袭击。无法挡住女巫的毒药。",
    idiot: "被投票放逐时翻牌免死，但之后失去投票权。",
    wolf_king: "与狼队一起杀人的狼人。出局时可以开枪带走一名玩家，被毒死或自爆则不能开枪。",
    white_wolf_king: "与狼队一起杀人的狼人。白天可自爆一次，并可选择带走一名玩家，当天直接结束、不再投票。",
    hidden_wolf: "属于狼人阵营并知道狼人是谁，但狼人不知道他。不参与夜聊和杀人，预言家查验为好人。其他狼人全部出局后由他刀人。",
    knight: "每局一次，投票前可以与一名玩家决斗。对方是狼人则对方出局、白天结束；否则骑士出局。",
    gravekeeper: "每次有人被放逐后，当晚私下得知该玩家是狼人还是好人。",
    cupid: "第一晚连两名玩家为情侣，情侣互知身份。一方死亡另一方殉情。人狼恋时情侣和丘比特成为第三方。",
    jester: "不属于任何阵营。被投票放逐即单独获胜，游戏结束。",
  },
  "zh-TW": {
    werewolf: "知道其他狼人。每晚狼人私下討論並殺死一名玩家。白天隱藏身分、誤導好人。",
    villager: "沒有夜間技能。透過發言和投票找出狼人。",
    seer: "每晚查驗一名玩家，私下得知對方是狼人還是好人。",
    witch: "每局有一瓶解藥和一瓶毒藥。解藥未用時會得知當晚被殺的玩家。",
    hunter: "出局時可以開槍帶走一名玩家。被毒死則不能開槍。",
    guard: "每晚守護一名玩家免受狼人攻擊。無法擋住女巫的毒藥。",
    idiot: "被投票放逐時翻牌免死，但之後失去投票權。",
    wolf_king: "與狼隊一起殺人的狼人。出局時可以開槍帶走一名玩家，被毒死或自爆則不能開槍。",
    white_wolf_king: "與狼隊一起殺人的狼人。白天可自爆一次，並可選擇帶走一名玩家，當天直接結束、不再投票。",
    hidden_wolf: "屬於狼人陣營並知道狼人是誰，但狼人不知道他。不參與夜聊和殺人，預言家查驗為好人。其他狼人全部出局後由他殺人。",
    knight: "每局一次，投票前可以與一名玩家決鬥。對方是狼人則對方出局、白天結束；否則騎士出局。",
    gravekeeper: "每次有人被放逐後，當晚私下得知該玩家是狼人還是好人。",
    cupid: "第一晚連兩名玩家為情侶，情侶互知身分。一方死亡另一方殉情。人狼戀時情侶和邱比特成為第三方。",
    jester: "不屬於任何陣營。被投票放逐即單獨獲勝，遊戲結束。",
  },
  ja: {
    werewolf: "他の人狼を知っている。毎晩人狼同士で相談して 1 人を襲撃する。昼は正体を隠して村を惑わす。",
    villager: "夜の能力はない。議論と投票で人狼を探す。",
    seer: "毎晩 1 人を占い、人狼かどうかをひそかに知る。",
    witch: "1 ゲームに蘇生薬と毒薬を 1 つずつ持つ。蘇生薬が残っている間は、その夜の襲撃先を知らされる。",
    hunter: "死んだとき 1 人を撃って道連れにできる。毒で死んだ場合は撃てない。",
    guard: "毎晩 1 人を人狼の襲撃から守る。魔女の毒は防げない。",
    idiot: "投票で追放されると正体が明かされて生き残るが、以後は投票できない。",
    wolf_king: "仲間と一緒に襲撃する人狼。死んだとき 1 人を道連れにできる（毒死や自爆のときは不可）。",
    white_wolf_king: "仲間と一緒に襲撃する人狼。昼に一度だけ自爆でき、1 人を道連れにすることもでき、その日は投票なしで終わる。",
    hidden_wolf: "人狼陣営で人狼を知っているが、人狼側は知らない。夜の相談や襲撃には加わらず、占いでは人狼でないと出る。他の人狼が全滅すると襲撃先を決める。",
    knight: "1 ゲームに一度、投票前に 1 人へ決闘を挑める。相手が人狼なら相手が死んで昼が終わり、違えば剣士が死ぬ。",
    gravekeeper: "誰かが追放された夜に、その人が人狼だったかどうかをひそかに知る。",
    cupid: "最初の夜に 2 人を恋人にし、恋人同士はお互いを知る。片方が死ぬともう片方も死ぬ。人狼と人狼以外の恋人はキューピッドと第三陣営になる。",
    jester: "どの陣営にも属さない。投票で追放されれば単独で勝ち、ゲームが終わる。",
  },
  ko: {
    werewolf: "다른 늑대인간을 압니다. 매일 밤 늑대인간끼리 의논해 한 명을 죽입니다. 낮에는 정체를 숨기고 마을을 속입니다.",
    villager: "밤 능력이 없습니다. 토론과 투표로 늑대인간을 찾습니다.",
    seer: "매일 밤 한 명을 조사해 늑대인간인지 아닌지 몰래 알아냅니다.",
    witch: "게임마다 살리는 약과 독약을 하나씩 가집니다. 살리는 약이 남아 있는 동안 그날 밤 공격당한 사람을 알게 됩니다.",
    hunter: "죽을 때 한 명을 쏘아 함께 데려갈 수 있습니다. 독으로 죽으면 쏠 수 없습니다.",
    guard: "매일 밤 한 명을 늑대인간의 공격에서 지킵니다. 마녀의 독은 막지 못합니다.",
    idiot: "투표로 추방되면 정체가 밝혀지고 살아남지만, 이후 투표할 수 없습니다.",
    wolf_king: "무리와 함께 사냥하는 늑대인간. 죽을 때 한 명을 쏘아 데려갈 수 있습니다(독살이나 자폭이면 불가).",
    white_wolf_king: "무리와 함께 사냥하는 늑대인간. 낮에 한 번 자폭할 수 있고 원하면 한 명을 데려갈 수 있으며, 그날은 투표 없이 끝납니다.",
    hidden_wolf: "늑대인간 진영이며 늑대인간을 알지만, 그들은 모릅니다. 밤 대화와 사냥에 참여하지 않고, 예언자에게는 선량하게 보입니다. 다른 늑대가 모두 죽으면 사냥을 맡습니다.",
    knight: "게임당 한 번, 투표 전에 한 명에게 결투를 신청할 수 있습니다. 상대가 늑대인간이면 상대가 죽고 낮이 끝나며, 아니면 기사가 죽습니다.",
    gravekeeper: "누군가 추방된 날 밤, 그 사람이 늑대인간이었는지 몰래 알게 됩니다.",
    cupid: "첫날 밤 두 사람을 연인으로 맺고, 연인은 서로를 압니다. 한 명이 죽으면 다른 한 명도 죽습니다. 늑대인간과 늑대인간이 아닌 연인은 큐피드와 함께 제3 진영이 됩니다.",
    jester: "어느 진영에도 속하지 않습니다. 투표로 추방되면 혼자 이기고 게임이 끝납니다.",
  },
};

/** Preset names by preset key. Preset descriptions are built from the role counts in each language. */
export const PRESET_NAMES: Record<string, Record<string, string>> = {
  en: {
    "6": "6 players (quick test)",
    "8": "8 players (research setup)",
    "9": "9 players",
    "10": "10 players",
    "12": "12 players (standard)",
    "10-cupid": "10 players, Cupid",
    "12-wolf-king": "12 players, Wolf King and Guard",
    "12-white-wolf-king": "12 players, White Wolf King and Knight",
    "12-hidden-wolf": "12 players, Hidden Wolf and Gravekeeper",
    "9-jester": "9 players, Jester",
  },
  zh: {
    "6": "6 人（快速测试）",
    "8": "8 人（研究用配置）",
    "9": "9 人",
    "10": "10 人",
    "12": "12 人（标准局）",
    "10-cupid": "10 人丘比特局",
    "12-wolf-king": "12 人狼王守卫局",
    "12-white-wolf-king": "12 人白狼王骑士局",
    "12-hidden-wolf": "12 人隐狼守墓人局",
    "9-jester": "9 人小丑局",
  },
  "zh-TW": {
    "6": "6 人（快速測試）",
    "8": "8 人（研究用配置）",
    "9": "9 人",
    "10": "10 人",
    "12": "12 人（標準局）",
    "10-cupid": "10 人邱比特局",
    "12-wolf-king": "12 人狼王守衛局",
    "12-white-wolf-king": "12 人白狼王騎士局",
    "12-hidden-wolf": "12 人隱狼守墓人局",
    "9-jester": "9 人小丑局",
  },
  ja: {
    "6": "6 人（お試し）",
    "8": "8 人（研究用の構成）",
    "9": "9 人",
    "10": "10 人",
    "12": "12 人（標準）",
    "10-cupid": "10 人・キューピッド入り",
    "12-wolf-king": "12 人・狼王と騎士",
    "12-white-wolf-king": "12 人・白狼王と剣士",
    "12-hidden-wolf": "12 人・潜伏狼と墓守",
    "9-jester": "9 人・てるてる入り",
  },
  ko: {
    "6": "6인 (빠른 테스트)",
    "8": "8인 (연구용 구성)",
    "9": "9인",
    "10": "10인",
    "12": "12인 (표준)",
    "10-cupid": "10인, 큐피드",
    "12-wolf-king": "12인, 늑대왕과 수호자",
    "12-white-wolf-king": "12인, 백늑대왕과 기사",
    "12-hidden-wolf": "12인, 숨은 늑대와 묘지기",
    "9-jester": "9인, 광대",
  },
};

/** The table language's key for these tables, or null (other languages fall back to English). */
function tableLang(lang: string): string | null {
  const l = lang.trim().toLowerCase();
  if (/^zh[-_](tw|hk|mo|hant)/.test(l)) return "zh-TW";
  if (/^zh([-_]|$)/.test(l)) return "zh";
  const base = l.split(/[-_]/)[0]!;
  return (ROLE_TEXT_LANGS as readonly string[]).includes(base) ? base : null;
}

export function roleDescription(role: RoleName, lang: string): string {
  return ROLE_DESC[tableLang(lang) ?? "en"]?.[role] ?? ROLE_DESC.en![role];
}
