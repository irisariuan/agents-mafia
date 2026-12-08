// Interface strings for the wolves' night options (no kill, self-knife). Merged into UI in strings.ts.
export const WOLVES_UI: Record<string, Record<string, string>> = {
  en: {
    rule_wolfSkipKill: "Wolves may choose to kill nobody at night (no kill)",
    rule_wolfSelfKnife: "Wolves may attack a fellow wolf or themselves (self-knife)",
    noKill: "Nobody (no kill)",
    wolfMate: "wolf",
  },
  zh: {
    rule_wolfSkipKill: "狼人夜里可以不刀人（空刀）",
    rule_wolfSelfKnife: "狼人可以刀狼队友或自己（自刀）",
    noKill: "空刀（不杀人）",
    wolfMate: "狼",
  },
  "zh-TW": {
    rule_wolfSkipKill: "狼人夜裡可以不刀人（空刀）",
    rule_wolfSelfKnife: "狼人可以刀狼隊友或自己（自刀）",
    noKill: "空刀（不殺人）",
    wolfMate: "狼",
  },
  ja: {
    rule_wolfSkipKill: "人狼は夜に誰も襲撃しないことを選べる（噛みなし）",
    rule_wolfSelfKnife: "人狼は仲間の人狼や自分を襲撃できる（自噛み）",
    noKill: "誰も襲撃しない",
    wolfMate: "人狼",
  },
  ko: {
    rule_wolfSkipKill: "늑대인간은 밤에 아무도 공격하지 않을 수 있음 (공격 없음)",
    rule_wolfSelfKnife: "늑대인간은 동료 늑대인간이나 자신을 공격할 수 있음 (자기 공격)",
    noKill: "아무도 공격하지 않음",
    wolfMate: "늑대인간",
  },
};
