// Player name presets, one list per game language, so a Japanese game gets Japanese names and so on.
// Names avoid role words and everyday words, so a name in a speech or a lesson isn't read as something else.
// CJK lists use names of two or more characters (Chinese and Korean: full names), for the same reason.
import { moderatorLanguage } from "./i18n.ts";
import type { Rng } from "./rng.ts";

export const NAME_SETS = {
  en: [
    "Alex", "Blair", "Casey", "Drew", "Emery", "Finley", "Gray", "Harper", "Indy", "Jules",
    "Kai", "Logan", "Morgan", "Noel", "Oakley", "Parker", "Quinn", "Reese", "Sage", "Taylor",
    "Avery", "Bailey", "Cameron", "Dakota", "Eden", "Ellis", "Frankie", "Hayden", "Jamie", "Jordan",
    "Kendall", "Lennon", "Marlow", "Micah", "Nico", "Remy", "Riley", "Rowan", "Sawyer", "Skyler",
    "Tatum", "Wren", "Ari", "Bellamy", "Charlie", "Darcy", "Elliot", "Emerson", "Hollis", "Jesse",
    "Milo", "Nova", "Ollie", "Peyton", "Robin", "Rory", "Spencer", "Teagan", "Toby", "Ava",
    "Chloe", "Felix", "Hugo", "Iris", "Leo", "Mia", "Noah", "Oscar", "Ruby", "Theo",
    "Zoe", "Isla", "Ethan", "Nora", "Hazel", "Owen", "Clara", "Ezra", "Freya", "Jasper",
  ],
  zh: [
    "王子轩", "李梓涵", "张浩然", "刘雨桐", "陈思远", "杨欣怡", "赵一鸣", "黄诗琪", "周子墨", "吴佳琪",
    "徐俊杰", "孙晓雪", "胡宇航", "朱婉清", "高明哲", "林若曦", "何嘉怡", "郭天宇", "马晓晨", "罗梦瑶",
    "梁志强", "宋雨萱", "郑博文", "谢静怡", "韩磊", "冯子豪", "于晓彤", "董文博", "肖雅琳", "程浩宇",
    "曹雪晴", "袁一凡", "邓佳慧", "许志远", "傅晨曦", "沈慕白", "曾可欣", "彭宇轩", "吕晓峰", "苏沐阳",
    "卢佳宁", "蒋文静", "蔡鹏飞", "贾思琪", "丁一诺", "魏书瑶", "薛明轩", "叶知秋", "余海洋", "潘悦",
    "戴子健", "夏雨晴", "钟浩", "汪晨阳", "任嘉豪", "姜雪", "范晓蕾", "方子涵", "石磊", "姚远",
  ],
  "zh-TW": [
    "陳怡君", "林家豪", "黃雅婷", "張志明", "李佳穎", "王冠宇", "吳宗翰", "劉怡婷", "蔡承恩", "楊詩涵",
    "許柏翰", "鄭宇軒", "謝欣妤", "郭品妍", "洪俊傑", "邱筱涵", "曾冠廷", "廖思妤", "賴彥廷", "徐子晴",
    "周家瑋", "葉芷瑄", "蘇育誠", "莊雅筑", "呂宜蓁", "江柏宇", "何佩珊", "羅宇翔", "高郁婷", "蕭宇恩",
    "潘婉婷", "簡志豪", "朱品妤", "鍾佳蓉", "彭冠霖", "游淑芬", "詹孟勳", "胡家瑜", "施承翰", "沈佩君",
    "余凱文", "盧映彤", "梁育豪", "趙佳琪", "顏郁軒", "柯宇彤", "翁志偉", "魏庭瑋", "孫心怡", "戴思穎",
    "范哲維", "方韻如", "宋柏均", "李昀蓁", "黃郁翔", "陳昱安", "林欣妍", "張書豪", "王筱婷", "吳俊宏",
  ],
  ja: [
    "陽翔", "悠真", "颯太", "結衣", "陽葵", "芽依", "美咲", "七海", "彩花", "優奈",
    "莉子", "翔太", "拓海", "健太", "大輔", "和也", "直樹", "真央", "千尋", "琴音",
    "菜々子", "智也", "隼人", "心春", "美月", "詩織", "綾乃", "紗希", "由依", "晴美",
    "友梨", "健一", "春樹", "小百合", "蒼空", "湊斗", "蓮斗", "樹里", "凛花", "奏太",
    "航平", "陸斗", "悠人", "涼介", "拓也", "慎吾", "恭子", "麻衣", "理沙", "沙織",
    "奈緒", "亜美", "瑞希", "俊介", "圭吾", "康平", "美穂", "里奈", "夏美", "秋人",
  ],
  ko: [
    "김민준", "이서연", "박도윤", "최서윤", "정하준", "강지우", "조시우", "윤서준", "장하은", "임예준",
    "한지호", "오수아", "서지유", "신주원", "권하윤", "황유준", "안채원", "송도현", "전지민", "홍건우",
    "유은우", "고서현", "문우진", "양민서", "손선우", "배연우", "백예린", "허준서", "남현우", "심지아",
    "노다은", "하소윤", "곽태윤", "성민재", "차윤서", "주은서", "우지훈", "구성민", "민동현", "류수빈",
    "나혜진", "진유진", "지승현", "엄재원", "채나연", "원가은", "천시윤", "방재희", "공다인", "현서진",
    "함태민", "변민호", "염현수", "여은지", "추상우", "도경민", "소정훈", "석미영", "선영호", "설아린",
  ],
} as const satisfies Record<string, readonly string[]>;

export type NameSet = keyof typeof NAME_SETS;

/**
 * Values for the playerNames rule: "auto" follows the game language (English names when there is no list for it),
 * a language code picks that list, "mixed" draws from every list.
 */
export const NAME_CHOICES = ["auto", ...(Object.keys(NAME_SETS) as NameSet[]), "mixed"] as const;
export type NameChoice = (typeof NAME_CHOICES)[number];

export function isNameChoice(v: unknown): v is NameChoice {
  return typeof v === "string" && (NAME_CHOICES as readonly string[]).includes(v);
}

/** The name list for a game language ("ja-JP" and "Japanese" style codes map like the moderator's language). */
export function nameSetFor(language: string | undefined): NameSet {
  const code = String(language ?? "").trim();
  if (/^(yue|cantonese)/i.test(code)) return "zh-TW";
  const m = moderatorLanguage(code);
  if (m && m in NAME_SETS) return m as NameSet;
  return m?.startsWith("zh") ? "zh" : "en";
}

/**
 * Shuffled names for a table. With "mixed", the lists take turns so no one language fills the table.
 * Returns every name in the pool (callers take as many as they need and skip names already taken).
 */
export function pickNames(choice: string | undefined, language: string | undefined, rng: Rng): string[] {
  if (choice === "mixed") {
    const lists: string[][] = rng.shuffle(Object.values(NAME_SETS).map((l) => rng.shuffle<string>(l)));
    const out: string[] = [];
    const longest = Math.max(...lists.map((l) => l.length));
    // One name from each list per round, in a random order within the round.
    for (let i = 0; i < longest; i++) out.push(...rng.shuffle(lists.flatMap((l) => (i < l.length ? [l[i]!] : []))));
    return out;
  }
  const set: NameSet = choice && choice !== "auto" && choice in NAME_SETS ? (choice as NameSet) : nameSetFor(language);
  return rng.shuffle<string>(NAME_SETS[set]);
}

/** True when a name is written in Chinese, Japanese or Korean script, where words aren't split by spaces. */
export function isCjkName(name: string): boolean {
  return /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(name);
}
