// Game glossary: roles and table terms, with a short description in every language (en, zh, zh-TW, ja, ko).
// Players (agents and people) mark a term as [[id]], e.g. [[sheriff]] or [[wolf_check]]. The engine
// normalizes what they write (a translated name, odd case or spacing) to the id, and drops the brackets
// around anything that isn't a term. Interfaces render [[id]] as the term in the reader's language,
// underlined, with an icon and the description on hover.
import { translator } from "./i18n.ts";
import { ROLE_DESC, ROLE_TEXT_LANGS } from "./role-text.ts";
import { ROLE_NAMES } from "./roles.ts";
import type { RoleName, Rules } from "./types.ts";

export type GlossaryLang = (typeof ROLE_TEXT_LANGS)[number];
type PerLang = Record<GlossaryLang, string>;

export interface GlossaryTerm {
  id: string;
  icon: string;
  name: PerLang;
  desc: PerLang;
  /** Only worth listing to agents when this rule is on. */
  rule?: keyof Rules;
}

export const ROLE_TERM_ICONS: Record<RoleName, string> = {
  werewolf: "🐺",
  villager: "🧑‍🌾",
  seer: "🔮",
  witch: "🧪",
  hunter: "🏹",
  guard: "🛡️",
  idiot: "🃏",
  wolf_king: "👑",
  white_wolf_king: "💥",
  hidden_wolf: "🌘",
  knight: "⚔️",
  gravekeeper: "⚰️",
  cupid: "💘",
  jester: "🤡",
};

/** Table terms that are not role names. */
const TERMS: GlossaryTerm[] = [
  {
    id: "good_side",
    icon: "😇",
    name: { en: "good side", zh: "好人", "zh-TW": "好人", ja: "村人陣営", ko: "시민 진영" },
    desc: {
      en: "Everyone who is not a wolf: villagers and power roles. They win when all wolves are dead.",
      zh: "所有非狼人的玩家：村民和神职。狼人全部出局时获胜。",
      "zh-TW": "所有非狼人的玩家：平民和神職。狼人全部出局時獲勝。",
      ja: "人狼以外の全員（村人と役職者）。人狼が全滅すれば勝ち。",
      ko: "늑대인간이 아닌 모두(시민과 특수 직업). 늑대인간이 모두 죽으면 이깁니다.",
    },
  },
  {
    id: "gods",
    icon: "✨",
    name: { en: "power roles", zh: "神职", "zh-TW": "神職", ja: "役職者", ko: "특수 직업" },
    desc: {
      en: "Good players with a special ability, such as the Seer, Witch, Hunter or Guard.",
      zh: "有特殊技能的好人，例如预言家、女巫、猎人、守卫。",
      "zh-TW": "有特殊技能的好人，例如預言家、女巫、獵人、守衛。",
      ja: "占い師・魔女・ハンター・騎士など、特殊能力を持つ村人陣営のプレイヤー。",
      ko: "예언자, 마녀, 사냥꾼, 수호자처럼 특수 능력이 있는 선량한 플레이어.",
    },
  },
  {
    id: "side_kill",
    icon: "🔪",
    name: { en: "side kill", zh: "屠边", "zh-TW": "屠邊", ja: "片側全滅", ko: "한쪽 전멸" },
    desc: {
      en: "The wolves' win when all plain villagers, or all power roles, are dead.",
      zh: "狼人的获胜方式：村民全部出局，或神职全部出局。",
      "zh-TW": "狼人的獲勝方式：平民全部出局，或神職全部出局。",
      ja: "人狼の勝ち方：村人全員、または役職者全員が死ぬこと。",
      ko: "늑대인간의 승리 방식: 시민 전원 또는 특수 직업 전원이 죽는 것.",
    },
  },
  {
    id: "claim",
    icon: "📣",
    name: { en: "claim", zh: "跳身份", "zh-TW": "跳身分", ja: "CO", ko: "직업 공개" },
    desc: {
      en: "Saying out loud which role you have. Anyone can claim; wolves often claim falsely.",
      zh: "公开说出自己的身份。任何人都可以跳，狼人常常悍跳。",
      "zh-TW": "公開說出自己的身分。任何人都可以跳，狼人常常悍跳。",
      ja: "自分の役職を公言すること（カミングアウト）。人狼が騙ることも多い。",
      ko: "자신의 직업을 공개적으로 밝히는 것. 늑대인간이 거짓으로 밝히는 경우도 많습니다.",
    },
  },
  {
    id: "wolf_check",
    icon: "🔴",
    name: { en: "wolf check", zh: "查杀", "zh-TW": "查殺", ja: "黒出し", ko: "늑대 판정" },
    desc: {
      en: "A Seer's result that a player is a wolf.",
      zh: "预言家查验某人为狼人的结果。",
      "zh-TW": "預言家查驗某人為狼人的結果。",
      ja: "占い師が「人狼」と判定した結果。",
      ko: "예언자가 누군가를 늑대인간으로 판정한 결과.",
    },
  },
  {
    id: "good_check",
    icon: "🟢",
    name: { en: "cleared", zh: "金水", "zh-TW": "金水", ja: "白出し", ko: "선량 판정" },
    desc: {
      en: "A Seer's result that a player is good.",
      zh: "预言家查验某人为好人的结果。",
      "zh-TW": "預言家查驗某人為好人的結果。",
      ja: "占い師が「人狼ではない」と判定した結果。",
      ko: "예언자가 누군가를 선량하다고 판정한 결과.",
    },
  },
  {
    id: "wolf_chat",
    icon: "🌙",
    name: { en: "wolf chat", zh: "狼人夜聊", "zh-TW": "狼人夜聊", ja: "人狼の相談", ko: "늑대인간 대화" },
    desc: {
      en: "The wolves' private talk at night, where they pick tonight's victim. Only wolves see it.",
      zh: "狼人夜间的私聊，用来决定当晚刀谁。只有狼人能看到。",
      "zh-TW": "狼人夜間的私聊，用來決定當晚殺誰。只有狼人看得到。",
      ja: "夜の人狼同士の秘密の相談。襲撃先を決める。人狼だけが見られる。",
      ko: "밤에 늑대인간끼리 나누는 비밀 대화. 그날 밤 희생자를 정합니다. 늑대인간만 볼 수 있습니다.",
    },
  },
  {
    id: "vote_out",
    icon: "⚖️",
    name: { en: "vote out", zh: "放逐", "zh-TW": "放逐", ja: "追放", ko: "추방" },
    desc: {
      en: "The day vote: the player with the most votes is eliminated.",
      zh: "白天投票，得票最多的玩家出局。",
      "zh-TW": "白天投票，得票最多的玩家出局。",
      ja: "昼の投票で最多票のプレイヤーが脱落すること。",
      ko: "낮 투표에서 가장 많은 표를 받은 플레이어가 탈락하는 것.",
    },
  },
  {
    id: "abstain",
    icon: "🚫",
    name: { en: "abstain", zh: "弃票", "zh-TW": "棄票", ja: "棄権", ko: "기권" },
    desc: {
      en: "Not voting for anyone in a vote.",
      zh: "投票时不投给任何人。",
      "zh-TW": "投票時不投給任何人。",
      ja: "投票で誰にも投票しないこと。",
      ko: "투표에서 아무에게도 투표하지 않는 것.",
    },
  },
  {
    id: "last_words",
    icon: "🕯️",
    name: { en: "last words", zh: "遗言", "zh-TW": "遺言", ja: "遺言", ko: "유언" },
    desc: {
      en: "A short speech from a player who has just died, before the game goes on.",
      zh: "刚出局的玩家留下的最后发言。",
      "zh-TW": "剛出局的玩家留下的最後發言。",
      ja: "死亡したプレイヤーが最後に残す発言。",
      ko: "방금 죽은 플레이어가 남기는 마지막 발언.",
    },
  },
  {
    id: "peaceful_night",
    icon: "🕊️",
    name: { en: "peaceful night", zh: "平安夜", "zh-TW": "平安夜", ja: "平和な朝", ko: "평화로운 밤" },
    desc: {
      en: "A night when nobody died, for example because the victim was protected or saved.",
      zh: "没有人死亡的夜晚，例如被守卫守住或被女巫救下。",
      "zh-TW": "沒有人死亡的夜晚，例如被守衛守住或被女巫救下。",
      ja: "誰も死ななかった夜。護衛や蘇生薬で守られた場合など。",
      ko: "아무도 죽지 않은 밤. 보호받았거나 마녀가 살린 경우 등.",
    },
  },
  {
    id: "lovers",
    icon: "💞",
    name: { en: "lovers", zh: "情侣", "zh-TW": "情侶", ja: "恋人", ko: "연인" },
    desc: {
      en: "Two players Cupid linked. If one dies, so does the other. A wolf and a non-wolf in love form a third side.",
      zh: "被丘比特连起来的两名玩家。一方死亡另一方殉情。人狼恋时成为第三方。",
      "zh-TW": "被邱比特連起來的兩名玩家。一方死亡另一方殉情。人狼戀時成為第三方。",
      ja: "キューピッドが結んだ 2 人。片方が死ぬともう片方も死ぬ。人狼と人狼以外の恋人は第三陣営になる。",
      ko: "큐피드가 맺은 두 사람. 한 명이 죽으면 다른 한 명도 죽습니다. 늑대인간과 아닌 사람의 연인은 제3 진영이 됩니다.",
    },
  },
  {
    id: "sheriff",
    icon: "🎖️",
    rule: "sheriff",
    name: { en: "sheriff", zh: "警长", "zh-TW": "警長", ja: "保安官", ko: "보안관" },
    desc: {
      en: "Elected on day 1. Their day vote counts 1.5, they choose the speaking direction and speak last, and they pass the badge on when they die.",
      zh: "第一天选出。白天投票算 1.5 票，决定发言方向并最后发言，死亡时移交警徽。",
      "zh-TW": "第一天選出。白天投票算 1.5 票，決定發言方向並最後發言，死亡時移交警徽。",
      ja: "1 日目に選ばれる。昼の票は 1.5 票、発言の向きを決めて最後に発言し、死ぬとバッジを渡す。",
      ko: "1일차에 뽑힙니다. 낮 투표는 1.5표이고, 발언 방향을 정해 마지막에 발언하며, 죽으면 배지를 넘깁니다.",
    },
  },
  {
    id: "badge",
    icon: "📛",
    rule: "sheriff",
    name: { en: "badge", zh: "警徽", "zh-TW": "警徽", ja: "バッジ", ko: "배지" },
    desc: {
      en: "The sheriff's badge. A dying sheriff passes it to a living player or tears it up.",
      zh: "警长的徽章。警长出局时可移交给存活玩家，或撕掉。",
      "zh-TW": "警長的徽章。警長出局時可移交給存活玩家，或撕掉。",
      ja: "保安官のバッジ。保安官が死ぬと、生きているプレイヤーに渡すか破り捨てる。",
      ko: "보안관의 배지. 보안관이 죽으면 살아 있는 플레이어에게 넘기거나 찢습니다.",
    },
  },
  {
    id: "run_for_sheriff",
    icon: "🙋",
    rule: "sheriff",
    name: { en: "run for sheriff", zh: "上警", "zh-TW": "上警", ja: "立候補", ko: "출마" },
    desc: {
      en: "Standing as a candidate in the sheriff election. Candidates give a campaign speech and can't vote in it.",
      zh: "参加警长竞选。上警的玩家发表竞选发言，不能参与警长投票。",
      "zh-TW": "參加警長競選。上警的玩家發表競選發言，不能參與警長投票。",
      ja: "保安官選挙に立候補すること。候補者は演説し、選挙では投票できない。",
      ko: "보안관 선거에 출마하는 것. 후보는 연설하고 보안관 투표는 할 수 없습니다.",
    },
  },
  {
    id: "withdraw",
    icon: "↩️",
    rule: "sheriff",
    name: { en: "withdraw", zh: "退水", "zh-TW": "退水", ja: "立候補取り下げ", ko: "사퇴" },
    desc: {
      en: "Dropping out of the sheriff race after the campaign speeches. A player who withdraws can't vote for sheriff.",
      zh: "竞选发言后退出警长竞选。退水的玩家不能投警长票。",
      "zh-TW": "競選發言後退出警長競選。退水的玩家不能投警長票。",
      ja: "演説の後で保安官選挙から降りること。取り下げた人は保安官選挙で投票できない。",
      ko: "연설 후 보안관 선거에서 물러나는 것. 사퇴한 사람은 보안관 투표를 할 수 없습니다.",
    },
  },
  {
    id: "self_destruct",
    icon: "💣",
    rule: "selfDestruct",
    name: { en: "self-destruct", zh: "自爆", "zh-TW": "自爆", ja: "自爆", ko: "자폭" },
    desc: {
      en: "A wolf reveals themself and dies at once with no last words, ending the day with no vote. During the sheriff election it postpones the election.",
      zh: "狼人翻牌立即出局，没有遗言，当天直接结束、不再投票。警长竞选中自爆会让竞选顺延。",
      "zh-TW": "狼人翻牌立即出局，沒有遺言，當天直接結束、不再投票。警長競選中自爆會讓競選順延。",
      ja: "人狼が正体を明かして即座に死ぬこと。遺言はなく、昼は投票なしで終わる。保安官選挙中なら選挙は延期。",
      ko: "늑대인간이 정체를 밝히고 즉시 죽는 것. 유언은 없고 낮은 투표 없이 끝납니다. 보안관 선거 중이면 선거가 연기됩니다.",
    },
  },
  {
    id: "no_kill",
    icon: "🫥",
    rule: "wolfSkipKill",
    name: { en: "no kill", zh: "空刀", "zh-TW": "空刀", ja: "噛みなし", ko: "공격 없음" },
    desc: {
      en: "The wolves choose to attack nobody tonight, so nobody dies to the wolves and the Witch hears of no victim.",
      zh: "狼人当晚选择不刀人：没有人被狼人杀死，女巫也看不到刀口。",
      "zh-TW": "狼人當晚選擇不刀人：沒有人被狼人殺死，女巫也看不到刀口。",
      ja: "人狼がその夜、誰も襲撃しないこと。人狼による死者は出ず、魔女にも犠牲者は知らされない。",
      ko: "늑대인간이 그날 밤 아무도 공격하지 않는 것. 늑대인간에게 죽는 사람이 없고 마녀도 희생자를 듣지 못합니다.",
    },
  },
  {
    id: "self_knife",
    icon: "🗡️",
    rule: "wolfSelfKnife",
    name: { en: "self-knife", zh: "自刀", "zh-TW": "自刀", ja: "自噛み", ko: "자기 공격" },
    desc: {
      en: "The wolves attack one of their own at night, often to pass as a villager the Witch saved. The Witch may save them and the Guard may protect them.",
      zh: "狼人夜里刀自己或狼队友，常用来骗女巫的解药、伪装成好人。女巫可以救，守卫可以守。",
      "zh-TW": "狼人夜裡刀自己或狼隊友，常用來騙女巫的解藥、偽裝成好人。女巫可以救，守衛可以守。",
      ja: "人狼が夜に自分や仲間の人狼を襲撃すること。魔女の薬を引き出して村人に見せかけるためによく使う。魔女は救え、騎士は守れる。",
      ko: "늑대인간이 밤에 자신이나 동료 늑대인간을 공격하는 것. 마녀의 해독약을 끌어내 마을 사람처럼 보이려고 자주 씁니다. 마녀는 살릴 수 있고 수호자는 보호할 수 있습니다.",
    },
  },
];

function roleTerm(r: RoleName): GlossaryTerm {
  const per = (f: (lang: GlossaryLang) => string) => Object.fromEntries(ROLE_TEXT_LANGS.map((l) => [l, f(l)])) as PerLang;
  return { id: r, icon: ROLE_TERM_ICONS[r], name: per((l) => translator(l)(`role_${r}`)), desc: per((l) => ROLE_DESC[l]![r]) };
}

/** Every term: the roles first, then table terms. */
export const GLOSSARY: GlossaryTerm[] = [...ROLE_NAMES.map(roleTerm), ...TERMS];
export const GLOSSARY_BY_ID = new Map(GLOSSARY.map((g) => [g.id, g]));

const key = (s: string) => s.trim().toLowerCase().replace(/[\s-]+/g, "_");
/** Ids, and each language's names, to the id. Per language, because one name can mean different
 *  roles in two languages (騎士 is the Guard in Japanese and the Knight in Traditional Chinese). */
const IDS = new Map(GLOSSARY.map((g) => [key(g.id), g.id]));
const NAMES = new Map<GlossaryLang, Map<string, string>>(
  ROLE_TEXT_LANGS.map((l) => [l, new Map(GLOSSARY.map((g) => [key(g.name[l]), g.id]))]),
);

/** The term id for what a player wrote inside [[ ]], if it is a term. The game language's names win. */
export function glossaryId(raw: string, lang = "en"): string | undefined {
  const k = key(raw);
  const first = tableLang(lang);
  return IDS.get(k) ?? NAMES.get(first)!.get(k) ?? ROLE_TEXT_LANGS.map((l) => NAMES.get(l)!.get(k)).find(Boolean);
}

/**
 * Rewrite [[...]] to the one form, [[id]]: ids in any case or spacing, and translated names
 * ([[警長]], [[Sheriff]]) become [[sheriff]]. Anything else loses its brackets. Run after
 * normalizeMentions, which turns [[P3]] into @P3.
 */
export function normalizeGlossary(text: string, lang = "en"): string {
  if (!text || !text.includes("[[")) return text;
  return text.replace(/\[\[\s*([^\[\]\n]{1,40}?)\s*\]\]/g, (_m, inner: string) => {
    const id = glossaryId(inner, lang);
    return id ? `[[${id}]]` : inner;
  });
}

/** Term ids used in normalized text, in order, without repeats. */
export function glossaryIds(text: string): string[] {
  return [...new Set([...text.matchAll(/\[\[([a-z_]+)\]\]/g)].map((m) => m[1]!).filter((id) => GLOSSARY_BY_ID.has(id)))];
}

function tableLang(lang: string): GlossaryLang {
  const l = lang.trim().toLowerCase();
  if (/^zh[-_](tw|hk|mo|hant)/.test(l)) return "zh-TW";
  if (/^zh([-_]|$)/.test(l)) return "zh";
  const base = l.split(/[-_]/)[0]!;
  return (ROLE_TEXT_LANGS as readonly string[]).includes(base) ? (base as GlossaryLang) : "en";
}

/** Replace [[id]] with the term's name in a language, for plain-text output (the terminal). */
export function glossaryPlain(text: string, lang: string): string {
  if (!text.includes("[[")) return text;
  const l = tableLang(lang);
  return text.replace(/\[\[([a-z_]+)\]\]/g, (m, id: string) => GLOSSARY_BY_ID.get(id)?.name[l] ?? m);
}

/** The terms worth listing to agents in a game: the roles in play, and table terms for the rules in use. */
export function termsFor(roleCounts: Partial<Record<RoleName, number>>, rules: Rules): GlossaryTerm[] {
  return GLOSSARY.filter((g) => ((ROLE_NAMES as string[]).includes(g.id) ? !!roleCounts[g.id as RoleName] : !g.rule || !!rules[g.rule]));
}

export function termName(id: string, lang: string): string {
  return GLOSSARY_BY_ID.get(id)?.name[tableLang(lang)] ?? id;
}
