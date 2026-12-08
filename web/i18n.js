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
    humanSeatsHelp: "People join with the room's invite link. 0 means an all-AI game that starts right away.",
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
    nativeThinking: "Show each model's own thinking summary in the brain panel",
    nativeThinkingHint: "Anthropic and OpenAI reasoning models only. Only the moderator view and replays show it, never other players. Claude: no extra cost (it already thinks; this just returns the summary). OpenAI: the summary adds some output tokens.",
    thinkingSummary: "Model's own thinking summary (from the API)",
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
    chipShow: "Show {name}",
    chipBrain: "Open {name}'s brain",
    mentionHint: "Type @ to mention a player.",
    mentionList: "Players to mention",
    mentionMatches: "{n} players match. Use the up and down arrows, then Enter.",
    mentionNone: "No player matches.",
    mentionAdded: "Mentioned {name}.",
    playerHighlighted: "{name} is highlighted in the table.",
    showingBrain: "Showing {name}'s brain.",
    tokensHeader: "Tokens",
    privateTo: "private · {who}",
    decidingNow: "Deciding now: {kind}",
    deciding: "deciding",
    rawReply: "Reply so far",
    modelThinking: "Model's thinking summary",
    outSpeech: "Said",
    outTarget: "Target",
    outAction: "Action",
    outRaiseHand: "Asked to say more",
    outInterrupt: "Interrupt",
    yes: "Yes",
    no: "No",
    tokensUsed: "Tokens in {in} · out {out}",
    notesAfter: "Notebook after this decision",
    assessment: "Assessment",
    decisionsSummary: "{n} decisions · tokens in {in} · out {out} · {f} fallback moves",
    modelLabel: "Model: {model}",
    errorLabel: "Problem: {error}",
    waitingForPerson: "Waiting for a person or bot to answer…",
    speakingNow: "{name} is speaking…",
    wolvesSpeaking: "{name} is speaking to the wolves…",
    connLive: "Live",
    connRetry: "Reconnecting… (checking every few seconds)",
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
    requestFailed: "{name} ({id}) got no reply from {model} after {n} tries.",
    failRetry: "Try again",
    failSkip: "Skip (default move)",
    failStop: "Stop the game",
    sayTokensLeft: "Say tokens: {n}/{max}",
    rule_showSayTokens: "Show everyone's remaining say tokens (off: each player sees only their own)",
    wolfChatShort: "wolf chat",
    speechLimit: "Up to {n} characters.",
    longSpeech: "Long speech: spend {n} of your {left} say tokens for up to {chars} characters",
    rule_longSpeechCost: "Extra say tokens for a long speech (double length; 0 = off; needs a token limit)",
    rule_interruptCost: "Say tokens an interrupt costs (0 = no interrupts; needs a token limit)",
    raiseHand: "Speak",
    passTurn: "Pass",
    raiseHandHelp: "Do you want to say something more?",
    interrupt: "Interrupt",
    interruptHelp: "Interrupting costs {n} and lets you speak before everyone else who asks.",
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
    navLabel: "Sections",
    seedLabel: "Seed {seed}",
    replayTitle: "Werewolf replay",
    gameLanguageShort: "Game language: {lang}",
    kind_wolf_chat: "Wolf chat",
    kind_wolf_kill: "Wolf kill vote",
    kind_guard_protect: "Guard",
    kind_witch_act: "Witch",
    kind_seer_check: "Seer check",
    kind_speak: "Speech",
    kind_vote: "Vote",
    kind_hunter_shoot: "Hunter's shot",
    kind_last_words: "Last words",
    prompt_guard: "Choose one player to protect from the wolves tonight, or nobody.",
    prompt_wolf_chat: "Talk privately with your fellow wolves about who to kill tonight and your plan for the day. Only wolves see this.",
    prompt_wolf_vote: "Vote for the player the wolves should kill tonight.",
    prompt_witch: "Decide whether to use your save potion on the victim, poison someone, or do nothing.",
    prompt_witch_one: "Decide whether to use your save potion on the victim, poison someone, or do nothing. At most one potion per night.",
    prompt_seer: "Choose one player to check. You will privately learn if they are a wolf.",
    prompt_last_words: "You have died. Give your last words to the players still alive.",
    prompt_hunter: "You are the Hunter and you have died. You may shoot one living player, who dies with you, or shoot no one.",
    prompt_speak: "It is your turn to speak in the day discussion. Everyone alive will hear you.",
    prompt_speak_again: "Another round of discussion. Respond to what others said.",
    prompt_speak_tie: "You are tied in the vote. Make your case before the revote.",
    prompt_vote: "Vote for one player to eliminate, or abstain.",
    kind_raise_hand: "Ask to say more",
    prompt_raise_hand_day: "The discussion round is over. Do you want to add something before the vote? Only ask if you have something new to say.",
    prompt_raise_hand_wolves: "The wolves' chat round is over. Do you want to add something before the wolves vote? Only ask if you have something new to say.",
    kind_interrupt: "Interrupt?",
    prompt_interrupt_day: "Someone just finished speaking. Update your notes with what you heard, then choose: interrupt and speak next, or let the discussion go on.",
    prompt_interrupt_wolves: "A wolf just finished speaking in your private chat. Update your notes, then choose: interrupt and speak next, or let the chat go on.",
    prompt_interrupt_speak_day: "You interrupted. Say it now. Everyone alive will hear you.",
    prompt_interrupt_speak_wolves: "You interrupted in the wolves' chat. Say it now. Only wolves see this.",
    interruptNowHelp: "Interrupting costs {n} of your {left} say tokens and you speak next.",
    letContinue: "Let them go on",
    prompt_day_followup: "You asked to add something to the day discussion. Say it now. Everyone alive will hear you.",
    prompt_wolf_followup: "You asked to add something in the wolves' private chat. Say it now. Only wolves see this.",
    joinRoomTitle: "Join a room",
    roomCode: "Room code",
    go: "Go",
    roomCodeHelp: "The host can read it out or send you the invite link.",
    createRoomTitle: "Create a room",
    createRoomHelp: "You become the host. Share the invite link so friends on other computers can join.",
    createNeedsKey: "Only people with a create link from whoever runs this server can create rooms here.",
    tableSize: "Table size",
    presetOption: "{name} ({n} players)",
    allowSpectators: "Let anyone with the room code watch",
    createRoom: "Create room",
    roomTitle: "Room {code}",
    watchers: "{n} watching",
    inviteLink: "Invite link",
    inviteHelp: "Send this to friends. Anyone with it can join while seats are free, or watch.",
    copyInvite: "Copy invite link",
    resumeLink: "Your resume link",
    resumeHelp: "Keep this private. Open it on another device, or after clearing your browser, to get your seat back.",
    copyResume: "Copy resume link",
    seatChoice: "Seat",
    anySeat: "Any free seat",
    seatNumber: "Seat {n}",
    seatTaken: "Seat {n} (taken by {name})",
    online: "online",
    offline: "offline",
    kick: "Remove {name}",
    removed: "Removed from the room.",
    roomFull: "All seats for people are taken.",
    watchRoom: "Watch instead",
    leaveRoom: "Leave room",
    leftRoom: "You left the room.",
    hostSettings: "Room settings",
    joinAsHost: "You can also take a seat yourself with the form above.",
    saveSettings: "Save settings",
    settingsSaved: "Saved.",
    closeRoom: "Close room",
    closeConfirm: "Close this room? Everyone in it is sent away.",
    removedFromRoom: "You are no longer in this room.",
    backHome: "Go to the start page",
    joinedNow: "Joined: {names}",
    roomsTitle: "Rooms",
    hostLink: "Host link (manage the room from any browser; keep it private)",
    openHostPage: "Open the host page",
    colStatus: "Status",
    viewRoom: "Show",
    showing: "Showing",
    navMemories: "Memories",
    memoriesLegend: "Experience memories",
    memoryAgents: "AI players who get memories",
    memoriesEach: "Memories for each of them",
    memoriesHelp: "Lessons saved from past games are handed at random to this many AI players and added to their private instructions. Saved now: {n}.",
    reflect: "When the game ends, ask the winners' MVP and two random AI players to write down lessons for next time",
    memoriesTitle: "Memories",
    memoriesIntro: "Lessons AI players wrote after their games. A lesson only reaches players in later games who are given it.",
    noMemories: "No memories yet. They are written when a game with AI players ends.",
    colModel: "Model",
    colRole: "Role",
    colResult: "Result",
    colLesson: "Lesson",
    won: "won",
    lost: "lost",
    winnersPick: "winners' pick",
    deleteMemory: "Delete",
    deleteMemoryLabel: "Delete the lesson from {date}",
    clearMemories: "Clear all memories",
    clearMemoriesConfirm: "Delete all {n} memories? This can't be undone.",
    memoryDeleted: "Memory deleted.",
    memoriesCleared: "All memories deleted.",
    statusReflecting: "Finished. AI players are writing their lessons…",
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
    humanSeatsHelp: "真人通过房间邀请链接加入。填 0 表示全 AI 对局，会立即开始。",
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
    nativeThinking: "在思维面板中显示模型自带的思考摘要",
    nativeThinkingHint: "仅限 Anthropic 与 OpenAI 推理模型。只在主持人视图和回放中显示，其他玩家看不到。Claude：不额外收费（本来就会思考，只是返回摘要）。OpenAI：摘要会增加少量输出 token。",
    thinkingSummary: "模型自带的思考摘要（来自 API）",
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
    chipShow: "显示 {name}",
    chipBrain: "打开 {name} 的思考",
    mentionHint: "输入 @ 可提及玩家。",
    mentionList: "可提及的玩家",
    mentionMatches: "有 {n} 名玩家符合。用上下方向键选择，再按回车。",
    mentionNone: "没有符合的玩家。",
    mentionAdded: "已提及 {name}。",
    playerHighlighted: "已在座位表中标出 {name}。",
    showingBrain: "正在显示 {name} 的思考。",
    tokensHeader: "Token",
    privateTo: "私密 · {who}",
    decidingNow: "正在决定：{kind}",
    deciding: "决定中",
    rawReply: "目前的回复",
    modelThinking: "模型思考摘要",
    outSpeech: "发言",
    outTarget: "目标",
    outAction: "行动",
    outRaiseHand: "申请继续发言",
    outInterrupt: "插话",
    yes: "是",
    no: "否",
    tokensUsed: "输入 {in} · 输出 {out} 个 token",
    notesAfter: "此次决定后的笔记",
    assessment: "判断",
    decisionsSummary: "{n} 次决定 · 输入 {in} · 输出 {out} 个 token · {f} 次默认行动",
    modelLabel: "模型：{model}",
    errorLabel: "问题：{error}",
    waitingForPerson: "等待真人或机器人回答……",
    speakingNow: "{name} 正在发言……",
    wolvesSpeaking: "{name} 正在对狼队发言……",
    connLive: "实时",
    connRetry: "正在重新连接……（每隔几秒检查一次）",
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
    requestFailed: "{name}（{id}）调用 {model} 尝试 {n} 次仍无回应。",
    failRetry: "重试",
    failSkip: "跳过（默认行动）",
    failStop: "结束游戏",
    sayTokensLeft: "发言次数：{n}/{max}",
    rule_showSayTokens: "公开所有人剩余的发言次数（关闭时每人只看到自己的）",
    wolfChatShort: "狼人私聊",
    speechLimit: "最多 {n} 个字符。",
    longSpeech: "长发言：用掉你剩余 {left} 次中的 {n} 次发言机会，最多 {chars} 个字符",
    rule_longSpeechCost: "长发言（字数上限加倍）额外消耗的发言次数（0 为关闭；需设发言次数上限）",
    rule_interruptCost: "插话（插队发言）消耗的发言次数（0 为不允许；需设发言次数上限）",
    raiseHand: "发言",
    passTurn: "过",
    raiseHandHelp: "你还要补充发言吗？",
    interrupt: "插话",
    interruptHelp: "插话消耗 {n} 次发言机会，可以抢在其他申请者之前发言。",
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
    navLabel: "页面分区",
    seedLabel: "种子 {seed}",
    replayTitle: "狼人杀回放",
    gameLanguageShort: "游戏语言：{lang}",
    kind_wolf_chat: "狼人讨论",
    kind_wolf_kill: "狼人刀人投票",
    kind_guard_protect: "守卫",
    kind_witch_act: "女巫",
    kind_seer_check: "预言家查验",
    kind_speak: "发言",
    kind_vote: "投票",
    kind_hunter_shoot: "猎人开枪",
    kind_last_words: "遗言",
    prompt_guard: "选择今晚要守护的一名玩家，或不守护。",
    prompt_wolf_chat: "和狼队友私下商量今晚刀谁，以及白天的计划。只有狼人能看到。",
    prompt_wolf_vote: "投票选择狼人今晚要击杀的玩家。",
    prompt_witch: "决定是否对被袭击者使用解药、毒杀某人，或什么都不做。",
    prompt_witch_one: "决定是否对被袭击者使用解药、毒杀某人，或什么都不做。每晚最多用一瓶药。",
    prompt_seer: "选择一名玩家查验。你会私下得知其是否为狼人。",
    prompt_last_words: "你已出局。请对仍存活的玩家发表遗言。",
    prompt_hunter: "你是猎人，你已出局。你可以开枪带走一名存活玩家，或不开枪。",
    prompt_speak: "轮到你在白天讨论中发言，所有存活玩家都会听到。",
    prompt_speak_again: "新一轮讨论。请回应其他人的发言。",
    prompt_speak_tie: "你在投票中平票。请在重新投票前为自己辩护。",
    prompt_vote: "投票放逐一名玩家，或弃票。",
    kind_raise_hand: "申请补充发言",
    prompt_raise_hand_day: "本轮讨论结束。投票前你还要补充发言吗？只有在有新内容时才申请。",
    prompt_raise_hand_wolves: "狼人讨论结束。狼人投票前你还要补充吗？只有在有新内容时才申请。",
    kind_interrupt: "是否插话",
    prompt_interrupt_day: "有人刚发言完毕。先根据听到的内容更新你的笔记，再选择：插话抢先发言，或让讨论继续。",
    prompt_interrupt_wolves: "一名狼人刚在私聊中发言完毕。更新你的笔记，再选择：插话抢先发言，或让讨论继续。",
    prompt_interrupt_speak_day: "你插话了。现在发言，所有存活玩家都能听到。",
    prompt_interrupt_speak_wolves: "你在狼人私聊中插话了。现在发言，只有狼人能看到。",
    interruptNowHelp: "插话将消耗你剩余 {left} 次中的 {n} 次发言机会，并让你下一个发言。",
    letContinue: "让他们继续",
    prompt_day_followup: "你申请了补充发言，请现在发言，所有存活玩家都会听到。",
    prompt_wolf_followup: "你申请在狼队频道补充发言，请现在说。只有狼人能看到。",
    joinRoomTitle: "加入房间",
    roomCode: "房间码",
    go: "前往",
    roomCodeHelp: "房主可以把房间码告诉你，或发给你邀请链接。",
    createRoomTitle: "创建房间",
    createRoomHelp: "你将成为房主。把邀请链接发给朋友，他们在其他电脑上也能加入。",
    createNeedsKey: "只有拿到服务器主人给的创建链接的人才能在这里创建房间。",
    tableSize: "人数",
    presetOption: "{name}（{n} 人）",
    allowSpectators: "允许知道房间码的人观战",
    createRoom: "创建房间",
    roomTitle: "房间 {code}",
    watchers: "{n} 人观战",
    inviteLink: "邀请链接",
    inviteHelp: "发给朋友。有座位时，拿到链接的人都能加入或观战。",
    copyInvite: "复制邀请链接",
    resumeLink: "你的恢复链接",
    resumeHelp: "请勿分享。在其他设备上打开，或清除浏览器数据后打开，即可回到你的座位。",
    copyResume: "复制恢复链接",
    seatChoice: "座位",
    anySeat: "任意空位",
    seatNumber: "{n} 号座位",
    seatTaken: "{n} 号座位（{name} 已占）",
    online: "在线",
    offline: "离线",
    kick: "移出 {name}",
    removed: "已移出房间。",
    roomFull: "真人座位已满。",
    watchRoom: "改为观战",
    leaveRoom: "离开房间",
    leftRoom: "你已离开房间。",
    hostSettings: "房间设置",
    joinAsHost: "你也可以用上面的表单自己入座。",
    saveSettings: "保存设置",
    settingsSaved: "已保存。",
    closeRoom: "关闭房间",
    closeConfirm: "关闭这个房间？房间里的人都会被请出。",
    removedFromRoom: "你已不在这个房间里。",
    backHome: "回到首页",
    joinedNow: "已加入：{names}",
    roomsTitle: "房间",
    hostLink: "房主链接（可在任何浏览器管理房间，请勿分享）",
    openHostPage: "打开房主页面",
    colStatus: "状态",
    viewRoom: "查看",
    showing: "正在查看",
    navMemories: "记忆",
    memoriesLegend: "经验记忆",
    memoryAgents: "获得记忆的 AI 玩家数",
    memoriesEach: "每人获得的记忆条数",
    memoriesHelp: "从以往对局保存的经验会随机交给这么多 AI 玩家，并加入他们的私密说明中。当前已保存：{n} 条。",
    reflect: "游戏结束时，请获胜方的 MVP 和两名随机 AI 玩家写下下次可用的经验",
    memoriesTitle: "记忆",
    memoriesIntro: "AI 玩家在对局结束后写下的经验。经验只会交给之后对局中被分配到它的玩家。",
    noMemories: "还没有记忆。有 AI 玩家的对局结束时会写入。",
    colModel: "模型",
    colRole: "身份",
    colResult: "结果",
    colLesson: "经验",
    won: "胜",
    lost: "负",
    winnersPick: "获胜方 MVP",
    deleteMemory: "删除",
    deleteMemoryLabel: "删除 {date} 的经验",
    clearMemories: "清除所有记忆",
    clearMemoriesConfirm: "删除全部 {n} 条记忆？此操作无法撤销。",
    memoryDeleted: "已删除这条记忆。",
    memoriesCleared: "已删除所有记忆。",
    statusReflecting: "已结束。AI 玩家正在写经验……",
  },
  "zh-TW": {
    title: "狼人殺",
    uiLanguage: "介面語言",
    join: "加入遊戲",
    yourName: "你的名字",
    joinButton: "加入",
    lobby: "大廳",
    waiting: "等待遊戲開始…",
    joined: "已加入的玩家",
    seats: "共 {total} 個座位，其中 {humans} 個給真人，其餘為 AI 玩家。",
    start: "開始遊戲",
    gameLanguage: "遊戲語言（所有人發言使用）",
    hostOnly: "你是房主。",
    you: "你",
    role: "你的身分",
    team: "陣營",
    teammates: "狼隊友",
    table: "座位",
    alive: "存活",
    dead: "出局",
    cannotVote: "無投票權",
    log: "你看到的資訊",
    notes: "私人筆記（只有你看得到）",
    yourTurn: "輪到你了",
    waitTurn: "等待其他玩家…",
    speechPlaceholder: "說點什麼…",
    send: "送出",
    none: "不選",
    save: "使用解藥",
    poison: "毒殺",
    doNothing: "什麼都不做",
    victimTonight: "今晚被襲擊的是：{name}",
    victimUnknown: "你今晚不知道誰被襲擊。",
    timeLeft: "剩餘 {s} 秒",
    gameOver: "遊戲結束",
    winner: "勝利方：{w}",
    roles: "身分",
    replay: "開啟完整回放（包含每位玩家的私密視角與思考）",
    spectating: "觀戰中：遊戲結束前只顯示公開資訊。",
    wolvesOnly: "僅狼人",
    private: "私密",
    moderator: "法官",
    loadLog: "載入對局紀錄 (.json)",
    seeAs: "以誰的視角觀看",
    everyone: "法官（全部資訊）",
    publicOnly: "僅公開資訊",
    brain: "大腦",
    thinking: "判斷",
    notebook: "筆記",
    fallback: "預設動作",
    village: "好人",
    wolves: "狼人",
    draw: "平手",
    error: "錯誤",
    day: "第 {n} 天",
    role_werewolf: "狼人", role_villager: "平民", role_seer: "預言家", role_witch: "女巫", role_hunter: "獵人", role_guard: "守衛", role_idiot: "白癡",
    skip: "跳到主要內容",
    navProviders: "服務供應商",
    navSetup: "遊戲設定",
    navGame: "目前遊戲",
    navReplays: "回放",
    adminTitle: "請用管理連結開啟",
    adminHelp: "啟動時終端機會印出一個帶有 ?admin= 的連結。貼上整個連結或其中的金鑰即可。",
    adminKey: "管理連結或金鑰",
    adminGo: "繼續",
    adminBad: "金鑰無效，請檢查終端機裡的連結。",
    providersTitle: "服務供應商與 API 金鑰",
    providersHelp: "金鑰只會留在這台電腦上。預設只存在記憶體中；勾選「記住」後會寫入程式旁的 werewolf.local.json。",
    keyFromUi: "已在此輸入金鑰",
    keyFromEnv: "使用環境變數 {env} 中的金鑰",
    keyNone: "尚未設定金鑰",
    keyNotNeeded: "不需要金鑰（本機服務）",
    apiKeyFor: "{name} 的 API 金鑰",
    remember: "在這台電腦上記住",
    saveKey: "儲存金鑰",
    clearKey: "清除金鑰",
    removeProvider: "移除服務供應商",
    keySaved: "已儲存 {name} 的金鑰。",
    keyCleared: "已清除 {name} 的金鑰。",
    providerRemoved: "已移除 {name}。",
    addProvider: "新增服務供應商",
    providerName: "名稱（小寫，用於模型 ID）",
    providerType: "API 類型",
    typeOpenai: "OpenAI 相容（OpenAI、OpenRouter、Ollama、LM Studio、vLLM 等）",
    typeAnthropic: "Anthropic",
    baseUrl: "API 網址",
    add: "新增",
    providerAdded: "已新增 {name}。",
    findModels: "尋找模型",
    findingModels: "正在尋找模型…",
    modelsFound: "找到 {n} 個模型。",
    modelsError: "{provider}：{error}",
    modelsCount: "{n} 個模型",
    address: "網址",
    setupTitle: "遊戲設定",
    preset: "從預設組合開始",
    custom: "自訂",
    rolesLegend: "角色數量",
    players: "{n} 名玩家",
    setupOk: "這個配置可以開始遊戲。",
    warning: "提醒",
    problem: "問題",
    languageLegend: "玩家使用的語言",
    languageOther: "其他語言（輸入名稱）",
    otherOption: "其他…",
    moderatorEnglish: "法官的播報將使用英文。",
    rulesLegend: "更多規則",
    seatsLegend: "座位",
    humanSeats: "真人座位數",
    humanSeatsHelp: "真人透過房間邀請連結加入。填 0 表示全 AI 對局，會立即開始。",
    turnSeconds: "真人每步的秒數（0 為不限時）",
    autoStart: "真人座位坐滿後自動開始",
    modelsLegend: "AI 玩家",
    modelAll: "所有 AI 座位使用的模型",
    perSeat: "為每個 AI 座位分別選擇模型",
    seatN: "AI 座位 {n}",
    bot: "腳本機器人（免費，不呼叫 API）",
    otherModel: "其他模型（輸入 服務供應商/模型）",
    typedModel: "模型 ID，格式為 服務供應商/模型",
    noModelsYet: "請先在「服務供應商」中尋找模型，這裡才會列出。",
    effort: "思考強度（適用於支援的模型）",
    nativeThinking: "在思維面板中顯示模型自帶的思考摘要",
    nativeThinkingHint: "僅限 Anthropic 與 OpenAI 推理模型。只在主持人畫面和重播中顯示，其他玩家看不到。Claude：不額外收費（本來就會思考，只是回傳摘要）。OpenAI：摘要會增加少量輸出 token。",
    thinkingSummary: "模型自帶的思考摘要（來自 API）",
    effortDefault: "模型預設",
    shuffle: "隨機打亂模型的座位",
    seed: "亂數種子（選填，用於重現對局）",
    createGame: "開放大廳",
    createAndStart: "開始遊戲",
    gameCreated: "大廳已開放。",
    gameStarted: "遊戲已開始。",
    gameTitle: "目前遊戲",
    noGame: "還沒有遊戲，請在上方設定。",
    statusLobby: "大廳開放中：{humans} 個真人座位已加入 {joined} 人。",
    statusRunning: "進行中。",
    statusOver: "已結束。",
    joinLink: "真人加入連結",
    copy: "複製",
    copied: "已複製。",
    startNow: "立即開始",
    startNowHelp: "空著的真人座位會由你選擇的 AI 模型補上。",
    watchLive: "即時觀看（含所有私密視角）",
    watchPublic: "以觀眾身分觀看（僅公開資訊）",
    stopGame: "停止遊戲",
    stopConfirm: "現在停止遊戲？這個動作無法復原。",
    stopped: "已停止。",
    openReplay: "開啟回放",
    replaysTitle: "回放",
    refresh: "重新整理",
    noReplays: "還沒有儲存的對局。",
    colDate: "日期",
    colWinner: "勝方",
    colDays: "天數",
    colPlayers: "人數",
    colLanguage: "語言",
    colOpen: "回放",
    open: "開啟",
    newEvents: "{n} 則新事件",
    turnAnnounce: "輪到你了。{prompt}",
    secondsLeft: "還剩 {s} 秒",
    live: "即時",
    selectPlayer: "查看 {name} 的思考",
    noGameYet: "還沒有設定遊戲，請向房主索取連結。",
    liveWaiting: "等待遊戲開始…",
    chipShow: "顯示 {name}",
    chipBrain: "開啟 {name} 的思考",
    mentionHint: "輸入 @ 可提及玩家。",
    mentionList: "可提及的玩家",
    mentionMatches: "有 {n} 名玩家符合。用上下方向鍵選擇，再按 Enter。",
    mentionNone: "沒有符合的玩家。",
    mentionAdded: "已提及 {name}。",
    playerHighlighted: "已在座位表中標出 {name}。",
    showingBrain: "正在顯示 {name} 的思考。",
    tokensHeader: "Token",
    privateTo: "私密 · {who}",
    decidingNow: "正在決定：{kind}",
    deciding: "決定中",
    rawReply: "目前的回覆",
    modelThinking: "模型思考摘要",
    outSpeech: "發言",
    outTarget: "目標",
    outAction: "行動",
    outRaiseHand: "申請繼續發言",
    outInterrupt: "插話",
    yes: "是",
    no: "否",
    tokensUsed: "輸入 {in} · 輸出 {out} 個 token",
    notesAfter: "此次決定後的筆記",
    assessment: "判斷",
    decisionsSummary: "{n} 次決定 · 輸入 {in} · 輸出 {out} 個 token · {f} 次預設行動",
    modelLabel: "模型：{model}",
    errorLabel: "問題：{error}",
    waitingForPerson: "等待真人或機器人回答…",
    speakingNow: "{name} 正在發言…",
    wolvesSpeaking: "{name} 正在對狼隊發言…",
    connLive: "即時",
    connRetry: "正在重新連線…（每隔幾秒檢查一次）",
    rule_winCondition: "狼人獲勝條件",
    rule_deathReveal: "玩家死亡時公布的資訊",
    rule_guardCanRepeat: "守衛可連續兩晚守護同一人",
    rule_guardCanSelf: "守衛可以守護自己",
    rule_guardAndSaveKills: "同守同救則死亡",
    rule_witchSelfSave: "女巫可以自救",
    rule_witchOnePotionPerNight: "女巫每晚最多用一瓶藥",
    rule_nightLastWords: "夜間死亡的遺言",
    rule_wolfChatRounds: "每晚狼人討論輪數",
    rule_speechRounds: "每天發言輪數",
    rule_maxSpeechChars: "發言最長字數",
    rule_maxDays: "超過幾天判平手",
    choice_side: "屠邊（平民全滅或神職全滅）",
    choice_parity: "人數相等（狼人不少於其他人）",
    choice_none: "不公布",
    choice_team: "公布陣營",
    choice_role: "公布身分",
    choice_never: "從不",
    choice_first_night: "僅首夜",
    choice_always: "一律",
    navLabel: "頁面區塊", seedLabel: "種子 {seed}", replayTitle: "狼人殺回放", gameLanguageShort: "遊戲語言：{lang}",
    kind_wolf_chat: "狼人討論", kind_wolf_kill: "狼人刀人投票", kind_guard_protect: "守衛", kind_witch_act: "女巫", kind_seer_check: "預言家查驗", kind_speak: "發言", kind_vote: "投票", kind_hunter_shoot: "獵人開槍", kind_last_words: "遺言",
    prompt_guard: "選擇今晚要守護的一名玩家，或不守護。",
    prompt_wolf_chat: "和狼隊友私下討論今晚刀誰，以及白天的計畫。只有狼人看得到。",
    prompt_wolf_vote: "投票選出狼人今晚要擊殺的玩家。",
    prompt_witch: "決定是否對被襲擊者使用解藥、毒殺某人，或什麼都不做。",
    prompt_witch_one: "決定是否對被襲擊者使用解藥、毒殺某人，或什麼都不做。每晚最多用一瓶藥。",
    prompt_seer: "選擇一名玩家查驗。你會私下得知對方是不是狼人。",
    prompt_last_words: "你已出局。請對仍存活的玩家發表遺言。",
    prompt_hunter: "你是獵人，你已出局。你可以開槍帶走一名存活玩家，或不開槍。",
    prompt_speak: "輪到你在白天討論中發言，所有存活玩家都會聽到。",
    prompt_speak_again: "新一輪討論。請回應其他人的發言。",
    prompt_speak_tie: "你在投票中平票。請在重新投票前為自己辯護。",
    prompt_vote: "投票放逐一名玩家，或棄票。",
    rule_followUps: "每輪結束後詢問誰要補充發言（直到沒有人要求）",
    rule_sayTokens: "每人每次討論的補充發言次數（0 為不限）",
    rule_maxFollowUpRounds: "每次討論最多補充幾輪",
    requestFailed: "{name}（{id}）呼叫 {model} 試了 {n} 次仍沒有回應。",
    failRetry: "重試",
    failSkip: "跳過（預設行動）",
    failStop: "結束遊戲",
    sayTokensLeft: "發言次數：{n}/{max}",
    rule_showSayTokens: "公開所有人剩下的發言次數（關閉時每人只看得到自己的）",
    wolfChatShort: "狼人私聊",
    speechLimit: "最多 {n} 個字元。",
    longSpeech: "長發言：用掉你剩下 {left} 次中的 {n} 次發言機會，最多 {chars} 個字元",
    rule_longSpeechCost: "長發言（字數上限加倍）額外消耗的發言次數（0 為關閉；需設定發言次數上限）",
    rule_interruptCost: "插話（插隊發言）消耗的發言次數（0 為不允許；需設定發言次數上限）",
    raiseHand: "發言",
    passTurn: "過",
    raiseHandHelp: "你還要補充發言嗎？",
    interrupt: "插話",
    interruptHelp: "插話消耗 {n} 次發言機會，可以搶在其他申請者之前發言。",
    tokensLeft: "這次討論你還可以發言 {n} 次。",
    kind_raise_hand: "申請補充發言",
    prompt_raise_hand_day: "本輪討論結束。投票前你還要補充發言嗎？有新內容時再申請。",
    prompt_raise_hand_wolves: "狼人討論結束。狼人投票前你還要補充嗎？有新內容時再申請。",
    kind_interrupt: "是否插話",
    prompt_interrupt_day: "有人剛發言完畢。先根據聽到的內容更新你的筆記，再選擇：插話搶先發言，或讓討論繼續。",
    prompt_interrupt_wolves: "一名狼人剛在私聊中發言完畢。更新你的筆記，再選擇：插話搶先發言，或讓討論繼續。",
    prompt_interrupt_speak_day: "你插話了。現在發言，所有存活玩家都聽得到。",
    prompt_interrupt_speak_wolves: "你在狼人私聊中插話了。現在發言，只有狼人看得到。",
    interruptNowHelp: "插話會用掉你剩下 {left} 次中的 {n} 次發言機會，並讓你下一個發言。",
    letContinue: "讓他們繼續",
    prompt_day_followup: "你申請了補充發言，請現在發言，所有存活玩家都會聽到。",
    prompt_wolf_followup: "你申請在狼隊頻道補充發言，請現在說。只有狼人看得到。",
    joinRoomTitle: "加入房間",
    roomCode: "房間碼",
    go: "前往",
    roomCodeHelp: "房主可以把房間碼告訴你，或傳給你邀請連結。",
    createRoomTitle: "建立房間",
    createRoomHelp: "你會成為房主。把邀請連結傳給朋友，他們在其他電腦上也能加入。",
    createNeedsKey: "只有拿到伺服器主人給的建立連結的人，才能在這裡建立房間。",
    tableSize: "人數",
    presetOption: "{name}（{n} 人）",
    allowSpectators: "允許知道房間碼的人觀戰",
    createRoom: "建立房間",
    roomTitle: "房間 {code}",
    watchers: "{n} 人觀戰",
    inviteLink: "邀請連結",
    inviteHelp: "傳給朋友。有座位時，拿到連結的人都能加入或觀戰。",
    copyInvite: "複製邀請連結",
    resumeLink: "你的恢復連結",
    resumeHelp: "請勿分享。在其他裝置上開啟，或清除瀏覽器資料後開啟，就能回到你的座位。",
    copyResume: "複製恢復連結",
    seatChoice: "座位",
    anySeat: "任一空位",
    seatNumber: "{n} 號座位",
    seatTaken: "{n} 號座位（{name} 已佔）",
    online: "在線",
    offline: "離線",
    kick: "移出 {name}",
    removed: "已移出房間。",
    roomFull: "真人座位已滿。",
    watchRoom: "改為觀戰",
    leaveRoom: "離開房間",
    leftRoom: "你已離開房間。",
    hostSettings: "房間設定",
    joinAsHost: "你也可以用上面的表單自己入座。",
    saveSettings: "儲存設定",
    settingsSaved: "已儲存。",
    closeRoom: "關閉房間",
    closeConfirm: "關閉這個房間？房間裡的人都會被請出。",
    removedFromRoom: "你已不在這個房間裡。",
    backHome: "回到首頁",
    joinedNow: "已加入：{names}",
    roomsTitle: "房間",
    hostLink: "房主連結（可在任何瀏覽器管理房間，請勿分享）",
    openHostPage: "開啟房主頁面",
    colStatus: "狀態",
    viewRoom: "查看",
    showing: "正在查看",
    navMemories: "記憶",
    memoriesLegend: "經驗記憶",
    memoryAgents: "獲得記憶的 AI 玩家數",
    memoriesEach: "每人獲得的記憶筆數",
    memoriesHelp: "從過去對局儲存的經驗會隨機交給這麼多位 AI 玩家，並加入他們的私密說明中。目前已儲存：{n} 筆。",
    reflect: "遊戲結束時，請獲勝方的 MVP 和兩位隨機 AI 玩家寫下下次可用的經驗",
    memoriesTitle: "記憶",
    memoriesIntro: "AI 玩家在對局結束後寫下的經驗。經驗只會交給之後對局中被分配到它的玩家。",
    noMemories: "還沒有記憶。有 AI 玩家的對局結束時會寫入。",
    colModel: "模型",
    colRole: "身分",
    colResult: "結果",
    colLesson: "經驗",
    won: "勝",
    lost: "敗",
    winnersPick: "獲勝方 MVP",
    deleteMemory: "刪除",
    deleteMemoryLabel: "刪除 {date} 的經驗",
    clearMemories: "清除所有記憶",
    clearMemoriesConfirm: "刪除全部 {n} 筆記憶？此操作無法復原。",
    memoryDeleted: "已刪除這筆記憶。",
    memoriesCleared: "已刪除所有記憶。",
    statusReflecting: "已結束。AI 玩家正在寫經驗……",
  },
  ja: {
    title: "人狼ゲーム",
    uiLanguage: "表示言語",
    join: "ゲームに参加",
    yourName: "あなたの名前",
    joinButton: "参加",
    lobby: "ロビー",
    waiting: "ゲームの開始を待っています…",
    joined: "参加した人",
    seats: "全 {total} 席のうち {humans} 席が人間用です。残りは AI プレイヤーです。",
    start: "ゲームを開始",
    gameLanguage: "ゲームの言語（全員が話す言語）",
    hostOnly: "あなたはホストです。",
    you: "あなた",
    role: "あなたの役職",
    team: "陣営",
    teammates: "仲間の人狼",
    table: "テーブル",
    alive: "生存",
    dead: "死亡",
    cannotVote: "投票不可",
    log: "あなたが見た出来事",
    notes: "個人メモ（あなただけが見られます）",
    yourTurn: "あなたの番です",
    waitTurn: "他のプレイヤーを待っています…",
    speechPlaceholder: "発言を入力…",
    send: "送信",
    none: "誰も選ばない",
    save: "蘇生薬を使う",
    poison: "毒を盛る",
    doNothing: "何もしない",
    victimTonight: "今夜の犠牲者：{name}",
    victimUnknown: "今夜の犠牲者は知らされません。",
    timeLeft: "残り {s} 秒",
    gameOver: "ゲーム終了",
    winner: "勝者：{w}",
    roles: "役職",
    replay: "完全なリプレイを開く（全プレイヤーの非公開情報と思考を含む）",
    spectating: "観戦中：ゲーム終了までは公開情報のみ表示されます。",
    wolvesOnly: "人狼のみ",
    private: "非公開",
    moderator: "ゲームマスター",
    loadLog: "ゲームログを読み込む (.json)",
    seeAs: "誰の視点で見るか",
    everyone: "ゲームマスター（すべて）",
    publicOnly: "公開情報のみ",
    brain: "思考",
    thinking: "見立て",
    notebook: "メモ",
    fallback: "既定の行動",
    village: "村人陣営",
    wolves: "人狼陣営",
    draw: "引き分け",
    error: "エラー",
    day: "{n} 日目",
    role_werewolf: "人狼", role_villager: "村人", role_seer: "占い師", role_witch: "魔女", role_hunter: "ハンター", role_guard: "騎士", role_idiot: "愚者",
    skip: "メインコンテンツへスキップ",
    navProviders: "プロバイダー",
    navSetup: "ゲーム設定",
    navGame: "現在のゲーム",
    navReplays: "リプレイ",
    adminTitle: "管理用リンクでアプリを開いてください",
    adminHelp: "アプリの起動時に、ターミナルに ?admin= 付きのリンクが表示されています。リンク全体かキーだけを貼り付けてください。",
    adminKey: "管理用リンクまたはキー",
    adminGo: "続ける",
    adminBad: "このキーは使えません。ターミナルのリンクを確認してください。",
    providersTitle: "プロバイダーと API キー",
    providersHelp: "キーはこのコンピューターの外に出ません。通常はメモリ上にだけ保持され、「記憶する」にチェックするとアプリの隣の werewolf.local.json に保存されます。",
    keyFromUi: "ここで入力したキー",
    keyFromEnv: "環境変数 {env} のキー",
    keyNone: "キーはまだありません",
    keyNotNeeded: "キーは不要です（ローカルサーバー）",
    apiKeyFor: "{name} の API キー",
    remember: "このコンピューターに記憶する",
    saveKey: "キーを保存",
    clearKey: "キーを消去",
    removeProvider: "プロバイダーを削除",
    keySaved: "{name} のキーを保存しました。",
    keyCleared: "{name} のキーを消去しました。",
    providerRemoved: "{name} を削除しました。",
    addProvider: "プロバイダーを追加",
    providerName: "名前（小文字。モデル ID に使われます）",
    providerType: "API の種類",
    typeOpenai: "OpenAI 互換（OpenAI、OpenRouter、Ollama、LM Studio、vLLM など）",
    typeAnthropic: "Anthropic",
    baseUrl: "ベース URL",
    add: "追加",
    providerAdded: "{name} を追加しました。",
    findModels: "モデルを探す",
    findingModels: "モデルを探しています…",
    modelsFound: "{n} 個のモデルが見つかりました。",
    modelsError: "{provider}：{error}",
    modelsCount: "{n} 個のモデル",
    address: "アドレス",
    setupTitle: "ゲーム設定",
    preset: "プリセットから始める",
    custom: "カスタム",
    rolesLegend: "役職の人数",
    players: "{n} 人",
    setupOk: "この構成でプレイできます。",
    warning: "注意",
    problem: "問題",
    languageLegend: "プレイヤーが話す言語",
    languageOther: "その他の言語（言語名を入力）",
    otherOption: "その他…",
    moderatorEnglish: "ゲームマスターのアナウンスは英語になります。",
    rulesLegend: "その他のルール",
    seatsLegend: "座席",
    humanSeats: "人間用の席数",
    humanSeatsHelp: "人間はルームの招待リンクから参加します。0 にすると全員 AI のゲームがすぐに始まります。",
    turnSeconds: "人間の 1 手あたりの秒数（0 で無制限）",
    autoStart: "人間用の席がすべて埋まったらすぐに開始する",
    modelsLegend: "AI プレイヤー",
    modelAll: "すべての AI 席で使うモデル",
    perSeat: "AI 席ごとにモデルを選ぶ",
    seatN: "AI 席 {n}",
    bot: "スクリプトボット（無料、API 不使用）",
    otherModel: "その他のモデル（プロバイダー/モデルの形で入力）",
    typedModel: "モデル ID（プロバイダー/モデルの形式）",
    noModelsYet: "「プロバイダー」でモデルを探すと、ここに一覧が表示されます。",
    effort: "思考の深さ（対応モデルのみ）",
    nativeThinking: "思考パネルにモデル自身の思考の要約を表示する",
    nativeThinkingHint: "Anthropic と OpenAI の推論モデルのみ。司会者の画面とリプレイだけに表示され、他のプレイヤーには見えません。Claude：追加費用なし（もともと思考しており、要約を返すだけ）。OpenAI：要約の分だけ出力トークンが少し増えます。",
    thinkingSummary: "モデル自身の思考の要約（API から）",
    effortDefault: "モデルの既定値",
    shuffle: "どのモデルがどの席に座るかをシャッフルする",
    seed: "乱数シード（任意。リプレイの再現用）",
    createGame: "ロビーを開く",
    createAndStart: "ゲームを開始",
    gameCreated: "ロビーを開きました。",
    gameStarted: "ゲームが始まりました。",
    gameTitle: "現在のゲーム",
    noGame: "まだゲームがありません。上で設定してください。",
    statusLobby: "ロビー公開中：{humans} 人中 {joined} 人が参加済み。",
    statusRunning: "進行中。",
    statusOver: "終了しました。",
    joinLink: "参加用リンク",
    copy: "コピー",
    copied: "コピーしました。",
    startNow: "今すぐ開始",
    startNowHelp: "空いている人間用の席は、選んだ AI モデルが埋めます。",
    watchLive: "全員の非公開情報つきでライブ観戦",
    watchPublic: "観戦者として見る（公開情報のみ）",
    stopGame: "ゲームを中止",
    stopConfirm: "今すぐゲームを中止しますか？元に戻せません。",
    stopped: "中止しました。",
    openReplay: "リプレイを開く",
    replaysTitle: "リプレイ",
    refresh: "更新",
    noReplays: "保存されたゲームはまだありません。",
    colDate: "日時",
    colWinner: "勝者",
    colDays: "日数",
    colPlayers: "人数",
    colLanguage: "言語",
    colOpen: "リプレイ",
    open: "開く",
    newEvents: "新しい出来事 {n} 件",
    turnAnnounce: "あなたの番です。{prompt}",
    secondsLeft: "残り {s} 秒",
    live: "ライブ",
    selectPlayer: "{name} の思考を表示",
    noGameYet: "まだゲームが設定されていません。ホストにリンクを聞いてください。",
    liveWaiting: "ゲームの開始を待っています…",
    chipShow: "{name} を表示",
    chipBrain: "{name} の思考を開く",
    mentionHint: "@ を入力するとプレイヤーをメンションできます。",
    mentionList: "メンションできるプレイヤー",
    mentionMatches: "{n} 人が該当します。上下の矢印キーで選び、Enter を押してください。",
    mentionNone: "該当するプレイヤーはいません。",
    mentionAdded: "{name} をメンションしました。",
    playerHighlighted: "席表で {name} を強調表示しました。",
    showingBrain: "{name} の思考を表示しています。",
    tokensHeader: "トークン",
    privateTo: "非公開 · {who}",
    decidingNow: "決定中：{kind}",
    deciding: "決定中",
    rawReply: "ここまでの返答",
    modelThinking: "モデルの思考の要約",
    outSpeech: "発言",
    outTarget: "対象",
    outAction: "行動",
    outRaiseHand: "追加発言を希望",
    outInterrupt: "割り込み",
    yes: "はい",
    no: "いいえ",
    tokensUsed: "入力 {in} · 出力 {out} トークン",
    notesAfter: "この決定後のメモ",
    assessment: "評価",
    decisionsSummary: "決定 {n} 回 · 入力 {in} · 出力 {out} トークン · 代替行動 {f} 回",
    modelLabel: "モデル：{model}",
    errorLabel: "問題：{error}",
    waitingForPerson: "人間またはボットの回答を待っています…",
    speakingNow: "{name} が発言中…",
    wolvesSpeaking: "{name} が人狼に向けて発言中…",
    connLive: "ライブ",
    connRetry: "再接続中…（数秒ごとに確認）",
    rule_winCondition: "人狼の勝利条件",
    rule_deathReveal: "死亡時に公開される情報",
    rule_guardCanRepeat: "騎士は 2 晩続けて同じ人を護衛できる",
    rule_guardCanSelf: "騎士は自分を護衛できる",
    rule_guardAndSaveKills: "騎士の護衛と魔女の蘇生が重なると死亡する",
    rule_witchSelfSave: "魔女は自分に蘇生薬を使える",
    rule_witchOnePotionPerNight: "魔女は 1 晩に 1 本までしか薬を使えない",
    rule_nightLastWords: "夜に死亡した人の遺言",
    rule_wolfChatRounds: "毎晩の人狼の相談回数",
    rule_speechRounds: "毎日の発言回数",
    rule_maxSpeechChars: "発言の最大文字数",
    rule_maxDays: "引き分けになるまでの日数",
    choice_side: "陣営全滅（村人全員か役職者全員が死亡）",
    choice_parity: "同数（人狼が残りと同数以上）",
    choice_none: "公開しない",
    choice_team: "陣営を公開",
    choice_role: "役職を公開",
    choice_never: "なし",
    choice_first_night: "初日の夜のみ",
    choice_always: "常にあり",
    navLabel: "セクション", seedLabel: "シード {seed}", replayTitle: "人狼ゲームのリプレイ", gameLanguageShort: "ゲームの言語：{lang}",
    kind_wolf_chat: "人狼の相談", kind_wolf_kill: "襲撃先の投票", kind_guard_protect: "騎士の護衛", kind_witch_act: "魔女", kind_seer_check: "占い", kind_speak: "発言", kind_vote: "投票", kind_hunter_shoot: "ハンターの銃撃", kind_last_words: "遺言",
    prompt_guard: "今夜人狼から護衛するプレイヤーを 1 人選んでください。誰も護衛しないこともできます。",
    prompt_wolf_chat: "今夜誰を襲撃するか、昼の作戦をどうするかを仲間の人狼とこっそり相談してください。人狼にしか見えません。",
    prompt_wolf_vote: "今夜人狼が襲撃するプレイヤーに投票してください。",
    prompt_witch: "犠牲者に蘇生薬を使うか、誰かに毒を盛るか、何もしないかを決めてください。",
    prompt_witch_one: "犠牲者に蘇生薬を使うか、誰かに毒を盛るか、何もしないかを決めてください。薬は 1 晩に 1 本までです。",
    prompt_seer: "占うプレイヤーを 1 人選んでください。人狼かどうかがあなたにだけ分かります。",
    prompt_last_words: "あなたは死亡しました。生き残っているプレイヤーに遺言を残してください。",
    prompt_hunter: "あなたはハンターで、死亡しました。生きているプレイヤーを 1 人撃って道連れにするか、誰も撃たないかを選べます。",
    prompt_speak: "昼の議論であなたが発言する番です。生きている全員に聞こえます。",
    prompt_speak_again: "議論のもう 1 巡です。他の人の発言に答えてください。",
    prompt_speak_tie: "投票で同票になりました。決選投票の前に弁明してください。",
    prompt_vote: "追放するプレイヤーを 1 人選んで投票するか、棄権してください。",
    rule_followUps: "各ラウンドの後、追加で発言したい人を募る（いなくなるまで繰り返す）",
    rule_sayTokens: "1 回の議論で 1 人ができる追加発言の回数（0 で無制限）",
    rule_maxFollowUpRounds: "1 回の議論での追加発言ラウンドの上限",
    requestFailed: "{name}（{id}）は {model} から {n} 回試しても応答がありません。",
    failRetry: "再試行",
    failSkip: "スキップ（既定の行動）",
    failStop: "ゲームを終了",
    sayTokensLeft: "発言回数：{n}/{max}",
    rule_showSayTokens: "全員の残り発言回数を公開する（オフ：各自は自分の分だけ見える）",
    wolfChatShort: "人狼の相談",
    speechLimit: "{n} 文字まで。",
    longSpeech: "長い発言：残り {left} 回の発言回数から {n} 回使い、{chars} 文字まで話せます",
    rule_longSpeechCost: "長い発言（文字数上限が 2 倍）に追加で使う発言回数（0 でオフ。回数制限が必要）",
    rule_interruptCost: "割り込み（順番を飛ばして発言）に使う発言回数（0 で割り込みなし。回数制限が必要）",
    raiseHand: "発言する",
    passTurn: "パス",
    raiseHandHelp: "もっと発言しますか？",
    interrupt: "割り込む",
    interruptHelp: "割り込むと発言回数を {n} 使い、手を挙げた他の人より先に発言できます。",
    tokensLeft: "この議論では、あと {n} 回発言できます。",
    kind_raise_hand: "追加発言の希望",
    prompt_raise_hand_day: "議論のラウンドが終わりました。投票の前に付け加えたいことはありますか？新しい話がある場合だけ手を挙げてください。",
    prompt_raise_hand_wolves: "人狼の相談ラウンドが終わりました。襲撃先の投票の前に付け加えたいことはありますか？新しい話がある場合だけ手を挙げてください。",
    kind_interrupt: "割り込む？",
    prompt_interrupt_day: "誰かが発言を終えました。聞いた内容でメモを更新してから選んでください：割り込んで次に発言するか、議論を続けさせるか。",
    prompt_interrupt_wolves: "人狼の仲間が相談で発言を終えました。メモを更新してから選んでください：割り込んで次に発言するか、相談を続けさせるか。",
    prompt_interrupt_speak_day: "割り込みました。今発言してください。生きている全員に聞こえます。",
    prompt_interrupt_speak_wolves: "人狼の相談に割り込みました。今発言してください。人狼だけが見られます。",
    interruptNowHelp: "割り込むと残り {left} 回の発言回数から {n} 回使い、次に発言します。",
    letContinue: "続けさせる",
    prompt_day_followup: "追加の発言を希望しました。今、発言してください。生きている全員に聞こえます。",
    prompt_wolf_followup: "人狼の相談に付け加えることを希望しました。今、話してください。人狼にしか見えません。",
    joinRoomTitle: "ルームに参加",
    roomCode: "ルームコード",
    go: "移動",
    roomCodeHelp: "ホストに読み上げてもらうか、招待リンクを送ってもらってください。",
    createRoomTitle: "ルームを作る",
    createRoomHelp: "あなたがホストになります。招待リンクを送れば、別のパソコンの友だちも参加できます。",
    createNeedsKey: "このサーバーでルームを作れるのは、サーバーを動かしている人から作成用リンクをもらった人だけです。",
    tableSize: "人数",
    presetOption: "{name}（{n} 人）",
    allowSpectators: "ルームコードを知っている人の観戦を許可する",
    createRoom: "ルームを作る",
    roomTitle: "ルーム {code}",
    watchers: "{n} 人が観戦中",
    inviteLink: "招待リンク",
    inviteHelp: "友だちに送ってください。席が空いていれば、リンクを持っている人は誰でも参加や観戦ができます。",
    copyInvite: "招待リンクをコピー",
    resumeLink: "再開用リンク",
    resumeHelp: "他の人には教えないでください。別の端末で開くか、ブラウザのデータを消した後に開くと、自分の席に戻れます。",
    copyResume: "再開用リンクをコピー",
    seatChoice: "席",
    anySeat: "空いている席ならどこでも",
    seatNumber: "{n} 番席",
    seatTaken: "{n} 番席（{name} が使用中）",
    online: "オンライン",
    offline: "オフライン",
    kick: "{name} を退室させる",
    removed: "ルームから外しました。",
    roomFull: "人間用の席はすべて埋まっています。",
    watchRoom: "観戦する",
    leaveRoom: "ルームを出る",
    leftRoom: "ルームを出ました。",
    hostSettings: "ルームの設定",
    joinAsHost: "上のフォームから自分も席につけます。",
    saveSettings: "設定を保存",
    settingsSaved: "保存しました。",
    closeRoom: "ルームを閉じる",
    closeConfirm: "このルームを閉じますか？中にいる全員が退室になります。",
    removedFromRoom: "このルームにはもう参加していません。",
    backHome: "スタートページへ",
    joinedNow: "参加しました：{names}",
    roomsTitle: "ルーム",
    hostLink: "ホスト用リンク（どのブラウザからでもルームを管理できます。他の人には教えないでください）",
    openHostPage: "ホスト用ページを開く",
    colStatus: "状態",
    viewRoom: "表示",
    showing: "表示中",
    navMemories: "記憶",
    memoriesLegend: "経験の記憶",
    memoryAgents: "記憶を渡す AI プレイヤーの数",
    memoriesEach: "1 人あたりの記憶の数",
    memoriesHelp: "過去のゲームで保存した教訓を、この人数の AI プレイヤーにランダムに渡し、非公開の指示に加えます。保存済み：{n} 件。",
    reflect: "ゲーム終了時に、勝利陣営の MVP とランダムな AI プレイヤー 2 人に次回への教訓を書いてもらう",
    memoriesTitle: "記憶",
    memoriesIntro: "AI プレイヤーがゲーム後に書いた教訓です。教訓は、後のゲームでそれを渡されたプレイヤーにだけ届きます。",
    noMemories: "まだ記憶はありません。AI プレイヤーのいるゲームが終わると書かれます。",
    colModel: "モデル",
    colRole: "役職",
    colResult: "結果",
    colLesson: "教訓",
    won: "勝ち",
    lost: "負け",
    winnersPick: "勝利陣営の MVP",
    deleteMemory: "削除",
    deleteMemoryLabel: "{date} の教訓を削除",
    clearMemories: "すべての記憶を消去",
    clearMemoriesConfirm: "{n} 件の記憶をすべて削除しますか？元に戻せません。",
    memoryDeleted: "記憶を削除しました。",
    memoriesCleared: "すべての記憶を削除しました。",
    statusReflecting: "終了しました。AI プレイヤーが教訓を書いています…",
  },
  ko: {
    title: "늑대인간 게임",
    uiLanguage: "화면 언어",
    join: "게임 참가",
    yourName: "이름",
    joinButton: "참가",
    lobby: "대기실",
    waiting: "게임 시작을 기다리는 중…",
    joined: "참가한 사람",
    seats: "전체 {total}석 중 {humans}석은 사람용입니다. 나머지는 AI 플레이어입니다.",
    start: "게임 시작",
    gameLanguage: "게임 언어(모두가 사용하는 언어)",
    hostOnly: "당신은 방장입니다.",
    you: "나",
    role: "내 직업",
    team: "진영",
    teammates: "동료 늑대인간",
    table: "테이블",
    alive: "생존",
    dead: "사망",
    cannotVote: "투표 불가",
    log: "내가 본 내용",
    notes: "개인 메모(나만 볼 수 있음)",
    yourTurn: "내 차례",
    waitTurn: "다른 플레이어를 기다리는 중…",
    speechPlaceholder: "할 말을 입력하세요…",
    send: "보내기",
    none: "선택 안 함",
    save: "해독약 사용",
    poison: "독약 사용",
    doNothing: "아무것도 안 함",
    victimTonight: "오늘 밤 공격당한 사람: {name}",
    victimUnknown: "오늘 밤 누가 공격당했는지 알 수 없습니다.",
    timeLeft: "{s}초 남음",
    gameOver: "게임 종료",
    winner: "승리: {w}",
    roles: "직업",
    replay: "전체 리플레이 열기(모든 플레이어의 비공개 정보와 생각 포함)",
    spectating: "관전 중: 게임이 끝날 때까지 공개 정보만 표시됩니다.",
    wolvesOnly: "늑대인간 전용",
    private: "비공개",
    moderator: "사회자",
    loadLog: "게임 기록 불러오기 (.json)",
    seeAs: "누구의 시점으로 볼지",
    everyone: "사회자(전체)",
    publicOnly: "공개 정보만",
    brain: "생각",
    thinking: "판단",
    notebook: "메모",
    fallback: "기본 행동",
    village: "시민 진영",
    wolves: "늑대인간 진영",
    draw: "무승부",
    error: "오류",
    day: "{n}일째",
    role_werewolf: "늑대인간", role_villager: "시민", role_seer: "예언자", role_witch: "마녀", role_hunter: "사냥꾼", role_guard: "수호자", role_idiot: "바보",
    skip: "본문으로 건너뛰기",
    navProviders: "제공업체",
    navSetup: "게임 설정",
    navGame: "현재 게임",
    navReplays: "리플레이",
    adminTitle: "관리자 링크로 앱을 열어 주세요",
    adminHelp: "앱을 시작할 때 터미널에 ?admin= 이 붙은 링크가 출력되었습니다. 링크 전체나 키만 붙여 넣으세요.",
    adminKey: "관리자 링크 또는 키",
    adminGo: "계속",
    adminBad: "키가 맞지 않습니다. 터미널의 링크를 확인하세요.",
    providersTitle: "제공업체와 API 키",
    providersHelp: "키는 이 컴퓨터 밖으로 나가지 않습니다. 기본적으로 메모리에만 보관되며, '기억하기'를 선택하면 앱 옆의 werewolf.local.json 에 저장됩니다.",
    keyFromUi: "여기에서 입력한 키",
    keyFromEnv: "환경 변수 {env} 의 키",
    keyNone: "아직 키가 없습니다",
    keyNotNeeded: "키 필요 없음(로컬 서버)",
    apiKeyFor: "{name} API 키",
    remember: "이 컴퓨터에 기억하기",
    saveKey: "키 저장",
    clearKey: "키 지우기",
    removeProvider: "제공업체 삭제",
    keySaved: "{name} 키를 저장했습니다.",
    keyCleared: "{name} 키를 지웠습니다.",
    providerRemoved: "{name} 을(를) 삭제했습니다.",
    addProvider: "제공업체 추가",
    providerName: "이름(소문자, 모델 ID에 사용)",
    providerType: "API 종류",
    typeOpenai: "OpenAI 호환(OpenAI, OpenRouter, Ollama, LM Studio, vLLM 등)",
    typeAnthropic: "Anthropic",
    baseUrl: "기본 URL",
    add: "추가",
    providerAdded: "{name} 을(를) 추가했습니다.",
    findModels: "모델 찾기",
    findingModels: "모델을 찾는 중…",
    modelsFound: "모델 {n}개를 찾았습니다.",
    modelsError: "{provider}: {error}",
    modelsCount: "모델 {n}개",
    address: "주소",
    setupTitle: "게임 설정",
    preset: "프리셋에서 시작",
    custom: "사용자 지정",
    rolesLegend: "직업별 인원",
    players: "{n}명",
    setupOk: "이 구성으로 플레이할 수 있습니다.",
    warning: "주의",
    problem: "문제",
    languageLegend: "플레이어가 사용하는 언어",
    languageOther: "다른 언어(언어 이름 입력)",
    otherOption: "기타…",
    moderatorEnglish: "사회자의 안내는 영어로 나옵니다.",
    rulesLegend: "추가 규칙",
    seatsLegend: "좌석",
    humanSeats: "사람용 좌석 수",
    humanSeatsHelp: "사람은 방 초대 링크로 참가합니다. 0이면 AI만으로 이루어진 게임이 바로 시작됩니다.",
    turnSeconds: "사람의 한 수당 제한 시간(초, 0이면 제한 없음)",
    autoStart: "사람용 좌석이 모두 차면 바로 시작",
    modelsLegend: "AI 플레이어",
    modelAll: "모든 AI 좌석에 사용할 모델",
    perSeat: "AI 좌석마다 모델 선택",
    seatN: "AI 좌석 {n}",
    bot: "스크립트 봇(무료, API 사용 안 함)",
    otherModel: "다른 모델(제공업체/모델 형식으로 입력)",
    typedModel: "모델 ID(제공업체/모델 형식)",
    noModelsYet: "'제공업체'에서 모델을 찾으면 여기에 목록이 표시됩니다.",
    effort: "사고 강도(지원하는 모델만)",
    nativeThinking: "두뇌 패널에 모델 자체의 사고 요약 표시",
    nativeThinkingHint: "Anthropic과 OpenAI 추론 모델만 해당. 진행자 화면과 리플레이에만 보이고 다른 플레이어에게는 보이지 않습니다. Claude: 추가 비용 없음(원래 사고하며 요약만 돌려받음). OpenAI: 요약만큼 출력 토큰이 조금 늘어납니다.",
    thinkingSummary: "모델 자체의 사고 요약(API 제공)",
    effortDefault: "모델 기본값",
    shuffle: "모델의 좌석을 무작위로 섞기",
    seed: "랜덤 시드(선택 사항, 리플레이 재현용)",
    createGame: "대기실 열기",
    createAndStart: "게임 시작",
    gameCreated: "대기실을 열었습니다.",
    gameStarted: "게임이 시작되었습니다.",
    gameTitle: "현재 게임",
    noGame: "아직 게임이 없습니다. 위에서 설정하세요.",
    statusLobby: "대기실 열림: {humans}명 중 {joined}명 참가.",
    statusRunning: "진행 중.",
    statusOver: "종료됨.",
    joinLink: "참가 링크",
    copy: "복사",
    copied: "복사했습니다.",
    startNow: "지금 시작",
    startNowHelp: "비어 있는 사람용 좌석은 선택한 AI 모델이 채웁니다.",
    watchLive: "모든 비공개 정보와 함께 실시간 관전",
    watchPublic: "관전자로 보기(공개 정보만)",
    stopGame: "게임 중지",
    stopConfirm: "지금 게임을 중지할까요? 되돌릴 수 없습니다.",
    stopped: "중지했습니다.",
    openReplay: "리플레이 열기",
    replaysTitle: "리플레이",
    refresh: "새로 고침",
    noReplays: "저장된 게임이 아직 없습니다.",
    colDate: "날짜",
    colWinner: "승리",
    colDays: "일수",
    colPlayers: "인원",
    colLanguage: "언어",
    colOpen: "리플레이",
    open: "열기",
    newEvents: "새 소식 {n}개",
    turnAnnounce: "내 차례입니다. {prompt}",
    secondsLeft: "{s}초 남음",
    live: "실시간",
    selectPlayer: "{name}의 생각 보기",
    noGameYet: "아직 게임이 설정되지 않았습니다. 방장에게 링크를 요청하세요.",
    liveWaiting: "게임 시작을 기다리는 중…",
    chipShow: "{name} 보기",
    chipBrain: "{name} 님의 생각 열기",
    mentionHint: "@를 입력하면 플레이어를 언급할 수 있습니다.",
    mentionList: "언급할 플레이어",
    mentionMatches: "{n}명이 일치합니다. 위아래 화살표로 고른 뒤 Enter를 누르세요.",
    mentionNone: "일치하는 플레이어가 없습니다.",
    mentionAdded: "{name} 님을 언급했습니다.",
    playerHighlighted: "좌석표에서 {name} 님을 강조했습니다.",
    showingBrain: "{name} 님의 생각을 보여 줍니다.",
    tokensHeader: "토큰",
    privateTo: "비공개 · {who}",
    decidingNow: "결정 중: {kind}",
    deciding: "결정 중",
    rawReply: "지금까지의 응답",
    modelThinking: "모델의 생각 요약",
    outSpeech: "발언",
    outTarget: "대상",
    outAction: "행동",
    outRaiseHand: "추가 발언 요청",
    outInterrupt: "끼어들기",
    yes: "예",
    no: "아니요",
    tokensUsed: "입력 {in} · 출력 {out} 토큰",
    notesAfter: "이 결정 후의 메모",
    assessment: "판단",
    decisionsSummary: "결정 {n}회 · 입력 {in} · 출력 {out} 토큰 · 기본 행동 {f}회",
    modelLabel: "모델: {model}",
    errorLabel: "문제: {error}",
    waitingForPerson: "사람이나 봇의 응답을 기다리는 중…",
    speakingNow: "{name} 님이 말하는 중…",
    wolvesSpeaking: "{name} 님이 늑대들에게 말하는 중…",
    connLive: "실시간",
    connRetry: "다시 연결하는 중… (몇 초마다 확인)",
    rule_winCondition: "늑대인간의 승리 조건",
    rule_deathReveal: "사망 시 공개되는 정보",
    rule_guardCanRepeat: "수호자가 이틀 밤 연속 같은 사람을 보호할 수 있음",
    rule_guardCanSelf: "수호자가 자신을 보호할 수 있음",
    rule_guardAndSaveKills: "수호자의 보호와 마녀의 해독약이 겹치면 사망",
    rule_witchSelfSave: "마녀가 자신에게 해독약을 쓸 수 있음",
    rule_witchOnePotionPerNight: "마녀는 하룻밤에 약을 하나만 사용",
    rule_nightLastWords: "밤에 죽은 사람의 유언",
    rule_wolfChatRounds: "매일 밤 늑대인간 대화 횟수",
    rule_speechRounds: "매일 발언 횟수",
    rule_maxSpeechChars: "발언 최대 글자 수",
    rule_maxDays: "무승부가 되는 일수",
    choice_side: "한쪽 전멸(시민 전원 또는 특수 직업 전원 사망)",
    choice_parity: "동수(늑대인간이 나머지와 같거나 많음)",
    choice_none: "공개 안 함",
    choice_team: "진영 공개",
    choice_role: "직업 공개",
    choice_never: "없음",
    choice_first_night: "첫날 밤만",
    choice_always: "항상",
    navLabel: "섹션", seedLabel: "시드 {seed}", replayTitle: "늑대인간 게임 리플레이", gameLanguageShort: "게임 언어: {lang}",
    kind_wolf_chat: "늑대인간 대화", kind_wolf_kill: "공격 대상 투표", kind_guard_protect: "수호자 보호", kind_witch_act: "마녀", kind_seer_check: "예언자 조사", kind_speak: "발언", kind_vote: "투표", kind_hunter_shoot: "사냥꾼의 사격", kind_last_words: "유언",
    prompt_guard: "오늘 밤 늑대인간으로부터 보호할 플레이어 한 명을 고르세요. 아무도 보호하지 않을 수도 있습니다.",
    prompt_wolf_chat: "오늘 밤 누구를 공격할지, 낮에는 어떻게 할지 동료 늑대인간과 몰래 의논하세요. 늑대인간만 볼 수 있습니다.",
    prompt_wolf_vote: "오늘 밤 늑대인간이 공격할 플레이어에게 투표하세요.",
    prompt_witch: "공격당한 사람에게 해독약을 쓸지, 누군가에게 독약을 쓸지, 아무것도 하지 않을지 정하세요.",
    prompt_witch_one: "공격당한 사람에게 해독약을 쓸지, 누군가에게 독약을 쓸지, 아무것도 하지 않을지 정하세요. 하룻밤에 약은 하나만 쓸 수 있습니다.",
    prompt_seer: "조사할 플레이어 한 명을 고르세요. 그 사람이 늑대인간인지 나만 알게 됩니다.",
    prompt_last_words: "당신은 죽었습니다. 살아 있는 플레이어들에게 유언을 남기세요.",
    prompt_hunter: "당신은 사냥꾼이며 죽었습니다. 살아 있는 플레이어 한 명을 쏘아 함께 데려가거나, 아무도 쏘지 않을 수 있습니다.",
    prompt_speak: "낮 토론에서 당신이 발언할 차례입니다. 살아 있는 모두가 듣습니다.",
    prompt_speak_again: "토론이 한 번 더 이어집니다. 다른 사람들의 말에 답하세요.",
    prompt_speak_tie: "투표에서 동표가 나왔습니다. 재투표 전에 자신을 변론하세요.",
    prompt_vote: "추방할 플레이어 한 명에게 투표하거나 기권하세요.",
    rule_followUps: "각 라운드 후 더 말할 사람을 묻기(아무도 없을 때까지 반복)",
    rule_sayTokens: "한 번의 토론에서 1인당 추가 발언 횟수(0이면 제한 없음)",
    rule_maxFollowUpRounds: "한 번의 토론에서 추가 발언 라운드 최대 횟수",
    requestFailed: "{name}({id})이(가) {model}에서 {n}번 시도해도 응답을 받지 못했습니다.",
    failRetry: "다시 시도",
    failSkip: "건너뛰기(기본 행동)",
    failStop: "게임 종료",
    sayTokensLeft: "발언 횟수: {n}/{max}",
    rule_showSayTokens: "모두의 남은 발언 횟수 공개(끄면 각자 자기 것만 보임)",
    wolfChatShort: "늑대인간 대화",
    speechLimit: "최대 {n}자.",
    longSpeech: "긴 발언: 남은 발언 횟수 {left}회 중 {n}회를 쓰고 최대 {chars}자까지",
    rule_longSpeechCost: "긴 발언(글자 수 제한 2배)에 추가로 드는 발언 횟수(0이면 끔, 횟수 제한 필요)",
    rule_interruptCost: "끼어들기(순서를 건너뛰고 발언)에 드는 발언 횟수(0이면 끼어들기 없음, 횟수 제한 필요)",
    raiseHand: "발언",
    passTurn: "넘기기",
    raiseHandHelp: "더 하고 싶은 말이 있나요?",
    interrupt: "끼어들기",
    interruptHelp: "끼어들면 발언 횟수 {n}회를 쓰고, 요청한 다른 사람보다 먼저 발언합니다.",
    tokensLeft: "이번 토론에서 {n}번 더 발언할 수 있습니다.",
    kind_raise_hand: "추가 발언 요청",
    prompt_raise_hand_day: "토론 라운드가 끝났습니다. 투표 전에 덧붙일 말이 있나요? 새로운 내용이 있을 때만 요청하세요.",
    prompt_raise_hand_wolves: "늑대인간 대화 라운드가 끝났습니다. 공격 대상 투표 전에 덧붙일 말이 있나요? 새로운 내용이 있을 때만 요청하세요.",
    kind_interrupt: "끼어들까요?",
    prompt_interrupt_day: "누군가 방금 발언을 마쳤습니다. 들은 내용으로 메모를 갱신한 뒤 고르세요: 끼어들어 다음에 발언하거나, 토론을 계속하게 두기.",
    prompt_interrupt_wolves: "늑대인간 동료가 비밀 대화에서 발언을 마쳤습니다. 메모를 갱신한 뒤 고르세요: 끼어들어 다음에 발언하거나, 대화를 계속하게 두기.",
    prompt_interrupt_speak_day: "끼어들었습니다. 지금 말하세요. 살아 있는 모두가 듣습니다.",
    prompt_interrupt_speak_wolves: "늑대인간 대화에 끼어들었습니다. 지금 말하세요. 늑대인간만 봅니다.",
    interruptNowHelp: "끼어들면 남은 발언 횟수 {left}회 중 {n}회를 쓰고 다음에 발언합니다.",
    letContinue: "계속하게 두기",
    prompt_day_followup: "추가 발언을 요청했습니다. 지금 말하세요. 살아 있는 모두가 듣습니다.",
    prompt_wolf_followup: "늑대인간 대화에 덧붙이겠다고 요청했습니다. 지금 말하세요. 늑대인간만 볼 수 있습니다.",
    joinRoomTitle: "방 참가",
    roomCode: "방 코드",
    go: "이동",
    roomCodeHelp: "방장이 코드를 불러 주거나 초대 링크를 보내 줄 수 있습니다.",
    createRoomTitle: "방 만들기",
    createRoomHelp: "내가 방장이 됩니다. 초대 링크를 보내면 다른 컴퓨터에 있는 친구도 참가할 수 있습니다.",
    createNeedsKey: "이 서버를 운영하는 사람에게서 방 만들기 링크를 받은 사람만 여기서 방을 만들 수 있습니다.",
    tableSize: "인원",
    presetOption: "{name} ({n}명)",
    allowSpectators: "방 코드를 아는 사람의 관전 허용",
    createRoom: "방 만들기",
    roomTitle: "방 {code}",
    watchers: "{n}명 관전 중",
    inviteLink: "초대 링크",
    inviteHelp: "친구에게 보내세요. 자리가 남아 있으면 링크를 가진 누구나 참가하거나 관전할 수 있습니다.",
    copyInvite: "초대 링크 복사",
    resumeLink: "내 복귀 링크",
    resumeHelp: "다른 사람과 공유하지 마세요. 다른 기기에서 열거나 브라우저 데이터를 지운 뒤 열면 내 자리로 돌아옵니다.",
    copyResume: "복귀 링크 복사",
    seatChoice: "자리",
    anySeat: "아무 빈자리",
    seatNumber: "{n}번 자리",
    seatTaken: "{n}번 자리 ({name} 사용 중)",
    online: "온라인",
    offline: "오프라인",
    kick: "{name} 내보내기",
    removed: "방에서 내보냈습니다.",
    roomFull: "사람용 자리가 모두 찼습니다.",
    watchRoom: "관전하기",
    leaveRoom: "방 나가기",
    leftRoom: "방에서 나갔습니다.",
    hostSettings: "방 설정",
    joinAsHost: "위 양식으로 직접 자리에 앉을 수도 있습니다.",
    saveSettings: "설정 저장",
    settingsSaved: "저장했습니다.",
    closeRoom: "방 닫기",
    closeConfirm: "이 방을 닫을까요? 방에 있는 모두가 나가게 됩니다.",
    removedFromRoom: "이 방에 더 이상 참가하고 있지 않습니다.",
    backHome: "시작 페이지로",
    joinedNow: "참가함: {names}",
    roomsTitle: "방",
    hostLink: "방장 링크(어느 브라우저에서나 방을 관리할 수 있습니다. 공유하지 마세요)",
    openHostPage: "방장 페이지 열기",
    colStatus: "상태",
    viewRoom: "보기",
    showing: "보는 중",
    navMemories: "기억",
    memoriesLegend: "경험 기억",
    memoryAgents: "기억을 받을 AI 플레이어 수",
    memoriesEach: "한 명당 기억 수",
    memoriesHelp: "지난 게임에서 저장한 교훈을 이만큼의 AI 플레이어에게 무작위로 주고 비공개 지시에 추가합니다. 저장된 수: {n}개.",
    reflect: "게임이 끝나면 승리 진영의 MVP와 무작위 AI 플레이어 2명에게 다음 게임을 위한 교훈을 쓰게 하기",
    memoriesTitle: "기억",
    memoriesIntro: "AI 플레이어가 게임 후에 쓴 교훈입니다. 교훈은 이후 게임에서 그것을 받은 플레이어에게만 전달됩니다.",
    noMemories: "아직 기억이 없습니다. AI 플레이어가 있는 게임이 끝나면 기록됩니다.",
    colModel: "모델",
    colRole: "역할",
    colResult: "결과",
    colLesson: "교훈",
    won: "승리",
    lost: "패배",
    winnersPick: "승리 진영 MVP",
    deleteMemory: "삭제",
    deleteMemoryLabel: "{date}의 교훈 삭제",
    clearMemories: "모든 기억 지우기",
    clearMemoriesConfirm: "기억 {n}개를 모두 삭제할까요? 되돌릴 수 없습니다.",
    memoryDeleted: "기억을 삭제했습니다.",
    memoriesCleared: "모든 기억을 삭제했습니다.",
    statusReflecting: "끝났습니다. AI 플레이어가 교훈을 쓰고 있습니다…",
  },
};

// Interface languages: code, native name, and the BCP 47 tag for the lang attribute.
const UI_LANGS = [
  ["en", "English", "en"],
  ["zh", "简体中文", "zh-Hans"],
  ["zh-TW", "繁體中文（台灣）", "zh-Hant-TW"],
  ["ja", "日本語", "ja"],
  ["ko", "한국어", "ko"],
];

/** Picks a supported interface language for a browser or game language code. */
function matchLang(code) {
  const c = String(code || "").toLowerCase();
  if (/^zh[-_](tw|hk|mo|hant)/.test(c)) return "zh-TW";
  if (c.startsWith("zh")) return "zh";
  const base = c.split(/[-_]/)[0];
  return UI[base] ? base : null;
}

/** BCP 47 tag for a language code, for lang attributes and date formatting ("" if unknown). */
function langTag(code) {
  const hit = UI_LANGS.find(([c]) => c === code);
  if (hit) return hit[2];
  const m = matchLang(code);
  return m ? UI_LANGS.find(([c]) => c === m)[2] : "";
}

function detectLang() {
  const saved = localStorage.getItem("werewolf.uiLang");
  if (saved && UI[saved]) return saved;
  for (const l of navigator.languages || [navigator.language]) {
    const m = matchLang(l);
    if (m) return m;
  }
  return "en";
}

let uiLang = detectLang();

function t(key, params = {}) {
  const s = (UI[uiLang] && UI[uiLang][key]) || UI.en[key] || key;
  return s.replace(/\{(\w+)\}/g, (_, k) => (params[k] ?? `{${k}}`));
}

/** The moderator's instructions for a turn, in the interface language when we have them. */
function turnPrompt(request) {
  return request.promptKey && UI[uiLang] && UI[uiLang][request.promptKey] ? t(request.promptKey) : request.prompt;
}

function languagePicker(onChange) {
  const sel = document.createElement("select");
  for (const [code, label, tag] of UI_LANGS) {
    const o = document.createElement("option");
    o.value = code;
    o.textContent = label;
    o.lang = tag;
    if (code === uiLang) o.selected = true;
    sel.appendChild(o);
  }
  const apply = () => {
    document.documentElement.lang = langTag(uiLang);
    sel.setAttribute("aria-label", t("uiLanguage"));
  };
  sel.onchange = () => {
    uiLang = sel.value;
    localStorage.setItem("werewolf.uiLang", uiLang);
    apply();
    onChange();
  };
  apply();
  return sel;
}

function roleName(r) { return t("role_" + r); }
function teamName(team) { return t(team === "wolves" ? "wolves" : "village"); }

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/**
 * The chip in front of a log line that isn't public. players (optional) is the list of {id, name}, so
 * a private line says whose it is; meId marks the reader's own seat as "you".
 */
function eventTag(e, players, meId) {
  const v = e.visibility;
  // Tags are interface text inside a log that is in the game's language.
  const l = `lang="${langTag(uiLang)}"`;
  if (v.kind === "team") return `<span class="tag wolf" ${l}>${t("wolvesOnly")}</span>`;
  if (v.kind === "players") {
    const who = v.ids.map((id) => {
      if (id === meId) return t("you");
      const p = players && players.find((x) => x.id === id);
      return p ? `${p.name} (${p.id})` : id;
    }).join(", ");
    return `<span class="tag priv" ${l}>${esc(t("privateTo", { who }))}</span>`;
  }
  if (v.kind === "moderator") return `<span class="tag mod" ${l}>${t("moderator")}</span>`;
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
  .streams .ev.streaming { border-bottom:none; border-left:3px solid var(--accent); padding-left:8px; margin-top:6px; }
  .caret { color:var(--accent); animation: blink 1s steps(1) infinite; }
  @keyframes blink { 50% { opacity:0; } }
  .conn { font-size:.85rem; color:var(--muted); }
  :root { --pc0:#f2a65a;--pc1:#6cb6ec;--pc2:#7fd18b;--pc3:#e58ad8;--pc4:#f07c6c;--pc5:#e8d35a;--pc6:#5fd3c6;--pc7:#b59cf5;--pc8:#f5a3b8;--pc9:#9ccf5f;--pc10:#7ab0ff;--pc11:#d8b48a; }
  @media (prefers-color-scheme: light) { :root { --pmfg:#fff;  --pc0:#a6510c;--pc1:#0b5ea8;--pc2:#1d6b2c;--pc3:#9a2f8c;--pc4:#b3261e;--pc5:#7a6400;--pc6:#00716a;--pc7:#5b3fb5;--pc8:#a8325a;--pc9:#4d6b12;--pc10:#2b54b8;--pc11:#7a5326; } }
  .pmark { display:inline-block; width:1.3em; height:1.3em; line-height:1.3em; text-align:center; border-radius:50%; background:var(--pc); color:var(--pmfg, #111); font-size:.8em; margin-right:4px; vertical-align:.05em; font-family:system-ui, sans-serif; }
  .pmark.role { font-size:.75em; }
  .chip { border-color:var(--pc, var(--edge)) !important; }
  .chip { display:inline; min-height:auto; padding:0 6px; margin:0 1px; border-radius:999px; font-size:.95em; line-height:1.4; background:transparent; border:1px solid var(--edge); color:var(--text); cursor:pointer; white-space:nowrap; }
  .chip:hover { border-color:var(--accent); }
  .chip .chip-id { color:var(--muted); font-size:.85em; }
  .chip .chip-role { color:var(--muted); font-size:.85em; }
  .chip.wolf .chip-role { color:var(--wolf); }
  .players li.hl { outline:2px solid var(--accent); outline-offset:2px; border-radius:4px; }
  .mention-list { list-style:none; margin:4px 0 0; padding:4px; border:1px solid var(--edge); border-radius:6px; background:var(--panel); max-height:12rem; overflow:auto; }
  .mention-list li { padding:4px 8px; border-radius:4px; cursor:pointer; }
  .mention-list li[aria-selected="true"] { background:var(--accent); color:#16130c; }
  .conn.on::before { content:"● "; color:var(--ok); }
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

// ---------- live updates (server-sent events, with polling as a fallback) ----------

/**
 * Connect to a server-sent event stream. handlers.state(data) gets each snapshot, handlers.speech(data)
 * each speech being written. If the stream can't be opened, handlers.poll() is called every few seconds
 * until it can. handlers.status(live) reports the connection.
 */
function liveConnect(target, handlers) {
  // target is a URL for EventSource, or { url, headers } to read the stream with fetch so secrets stay in headers.
  let es = null, ctrl = null, pollTimer = null, retryTimer = null;
  const stopPoll = () => { if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } };
  const startPoll = () => {
    if (pollTimer || !handlers.poll) return;
    handlers.poll();
    pollTimer = setInterval(handlers.poll, 2500);
  };
  const onEvent = (event, data) => {
    if (event === "state") { stopPoll(); handlers.status && handlers.status(true); handlers.state(JSON.parse(data)); }
    else if (event === "speech" && handlers.speech) handlers.speech(JSON.parse(data));
    else if (event === "draft" && handlers.draft) handlers.draft(JSON.parse(data));
  };
  const lost = (delay) => {
    handlers.status && handlers.status(false);
    startPoll();
    clearTimeout(retryTimer);
    retryTimer = setTimeout(open, delay);
  };
  const openFetch = async (url, headers) => {
    const mine = (ctrl = new AbortController());
    let opened = false;
    try {
      const res = await fetch(url, { headers: { ...headers, accept: "text/event-stream" }, signal: mine.signal, cache: "no-store" });
      // A refused stream (unknown room or player) is retried later; polling shows the reason meanwhile.
      if (!res.ok || !res.body) return lost(5000);
      opened = true;
      handlers.status && handlers.status(true);
      stopPoll();
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          let event = "message", data = "";
          for (const line of block.split("\n")) {
            if (line.startsWith("event: ")) event = line.slice(7);
            else if (line.startsWith("data: ")) data += line.slice(6);
          }
          if (data) onEvent(event, data);
        }
      }
    } catch {
      if (mine.signal.aborted) return;
    }
    if (mine === ctrl) lost(opened ? 2000 : 5000);
  };
  const open = () => {
    clearTimeout(retryTimer);
    if (es) { es.close(); es = null; }
    if (ctrl) { const c = ctrl; ctrl = null; c.abort(); }
    if (!target) { startPoll(); return; }
    if (typeof target === "object") {
      if (typeof ReadableStream === "undefined") { startPoll(); return; }
      openFetch(target.url, target.headers || {});
      return;
    }
    if (typeof EventSource === "undefined") { startPoll(); return; }
    es = new EventSource(target);
    es.addEventListener("state", (e) => onEvent("state", e.data));
    es.addEventListener("speech", (e) => onEvent("speech", e.data));
    es.addEventListener("draft", (e) => onEvent("draft", e.data));
    es.onopen = () => { stopPoll(); handlers.status && handlers.status(true); };
    es.onerror = () => {
      handlers.status && handlers.status(false);
      startPoll();
      // A refused stream (no game yet, unknown player) is closed for good: try again later.
      if (es.readyState === EventSource.CLOSED) retryTimer = setTimeout(open, 5000);
    };
  };
  open();
  return { reconnect(next) { target = next; open(); } };
}

/** Speeches being written, keyed by speaker. Lines marked done are dropped at the next snapshot. */
function speechTracker() {
  const lines = new Map();
  return {
    update(s) {
      if (s.done) { const cur = lines.get(s.actor); if (cur) cur.done = true; }
      else if (s.text) lines.set(s.actor, s);
      else lines.delete(s.actor);
    },
    dropDone() { for (const [k, v] of lines) if (v.done) lines.delete(k); },
    clear() { lines.clear(); },
    html(show = () => true, fmt = esc) {
      return [...lines.values()].filter(show).map((s) => `<div class="ev streaming"${s.done ? "" : ' aria-busy="true"'}>${s.channel === "wolves" ? `<span class="tag wolf">${esc(t("wolvesOnly"))}</span>` : ""}<span class="muted">${fmt(t(s.channel === "wolves" ? "wolvesSpeaking" : "speakingNow", { name: s.speaker }))}</span> ${fmt(s.text)}${s.done ? "" : '<span class="caret" aria-hidden="true">▍</span>'}</div>`).join("");
    },
  };
}


// ---------- player mentions ----------

/**
 * Text with player mentions turned into chips. Mentions are @P3 (what players write) and "Alex (P3)"
 * (how the moderator names players). ctx.players is [{id, name, role?, team?}]; roles are shown only
 * when ctx.showRoles is true, i.e. in the moderator view. Everything else is escaped.
 */
function mentionHtml(text, ctx) {
  text = String(text ?? "");
  const players = (ctx && ctx.players) || [];
  if (!players.length || !text) return esc(text);
  const byId = new Map(players.map((p) => [p.id.toUpperCase(), p]));
  const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const labels = players.map((p) => `${reEsc(p.name)} \\(${reEsc(p.id)}\\)`).sort((a, b) => b.length - a.length);
  const re = new RegExp(`(${labels.join("|")})|@(P\\d+)(?!\\d)`, "gi");
  let out = "", last = 0, m;
  while ((m = re.exec(text))) {
    let p = null;
    if (m[2]) p = byId.get(m[2].toUpperCase());
    else { const id = /\((P\d+)\)$/i.exec(m[1]); p = id && byId.get(id[1].toUpperCase()); }
    if (!p) continue;
    out += esc(text.slice(last, m.index)) + mentionChip(p, ctx);
    last = m.index + m[0].length;
  }
  return out + esc(text.slice(last));
}

// Each seat gets a stable color and icon (from its seat number), the same in every view and replay.
// The name and seat are always written out, so color is never the only way to tell players apart.
const PLAYER_ICONS = ["★", "●", "▲", "◆", "■", "♠", "♣", "♥", "✿", "☾", "☀", "✚"];
function playerStyle(id) {
  const n = Math.max(0, (parseInt(String(id).replace(/\D/g, ""), 10) || 1) - 1);
  return { color: `var(--pc${n % 12})`, icon: PLAYER_ICONS[(n + Math.floor(n / 12) * 5) % 12] };
}
// In the moderator view a seat's icon shows its role instead; plain villagers keep their seat icon.
// Players and spectators only ever get seat icons, so icons never give a role away.
const ROLE_ICONS = { werewolf: "🐺", seer: "🔮", witch: "🧪", hunter: "🏹", guard: "🛡", idiot: "🃏" };
/**
 * The colored icon for a seat. Pass role only where roles may be shown (moderator view).
 * Decorative: the name and seat id (and the role, where shown) are written beside it.
 */
function playerMark(id, role) {
  const st = playerStyle(id);
  const icon = (role && ROLE_ICONS[role]) || st.icon;
  return `<span class="pmark${role && ROLE_ICONS[role] ? " role" : ""}" style="--pc:${st.color}" aria-hidden="true">${icon}</span>`;
}

function mentionChip(p, ctx) {
  const role = ctx && ctx.showRoles && p.role ? `<span class="chip-role"> · ${esc(roleName(p.role))}</span>` : "";
  const wolf = ctx && ctx.showRoles && p.team === "wolves" ? " wolf" : "";
  return `<button type="button" class="chip${wolf}" style="--pc:${playerStyle(p.id).color}" data-player="${esc(p.id)}" title="${esc(t(ctx && ctx.chipHint ? ctx.chipHint : "chipShow", { name: p.name }))}" lang="${langTag(uiLang)}">${playerMark(p.id, ctx && ctx.showRoles ? p.role : null)}${esc(p.name)} <span class="chip-id">${esc(p.id)}</span>${role}</button>`;
}

/**
 * @ autocomplete on a textarea: typing @ and part of a name or seat lists matching players; arrows pick,
 * Enter or Tab inserts @P3, Escape closes. Uses a listbox with aria-activedescendant (a textarea can't
 * take the combobox role), and says how many players match.
 */
function attachMentions(textarea, getPlayers) {
  if (!textarea || textarea._mentions) return;
  textarea._mentions = true;
  const list = document.createElement("ul");
  list.id = textarea.id + "-mentions";
  list.className = "mention-list";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", t("mentionList"));
  list.hidden = true;
  textarea.after(list);
  textarea.setAttribute("aria-controls", list.id);
  const hint = document.createElement("p");
  hint.id = textarea.id + "-mention-hint";
  hint.className = "hint muted";
  hint.textContent = t("mentionHint");
  list.after(hint);
  textarea.setAttribute("aria-describedby", [textarea.getAttribute("aria-describedby"), hint.id].filter(Boolean).join(" "));
  let matches = [], active = 0, start = -1;

  const close = () => { list.hidden = true; matches = []; textarea.removeAttribute("aria-activedescendant"); };
  const show = () => {
    list.innerHTML = matches.map((p, i) => `<li role="option" id="${list.id}-${i}" data-i="${i}" aria-selected="${i === active}">${esc(p.name)} (${esc(p.id)})</li>`).join("");
    list.hidden = !matches.length;
    if (matches.length) textarea.setAttribute("aria-activedescendant", `${list.id}-${active}`);
    else textarea.removeAttribute("aria-activedescendant");
    const sel = list.querySelector('[aria-selected="true"]');
    if (sel) sel.scrollIntoView({ block: "nearest" });
  };
  const pick = (i) => {
    const p = matches[i];
    if (!p) return;
    const v = textarea.value, caret = textarea.selectionStart;
    const before = v.slice(0, start) + `@${p.id} `;
    textarea.value = before + v.slice(caret);
    textarea.setSelectionRange(before.length, before.length);
    close();
    announce(t("mentionAdded", { name: p.name }));
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  };
  textarea.addEventListener("input", () => {
    const caret = textarea.selectionStart;
    const m = /(^|[\s(（,，、])@([^\s@]{0,20})$/u.exec(textarea.value.slice(0, caret));
    if (!m) return close();
    start = caret - m[2].length - 1;
    const q = m[2].toLowerCase();
    const prevCount = matches.length;
    matches = getPlayers().filter((p) => !q || p.name.toLowerCase().includes(q) || p.id.toLowerCase().startsWith(q)).slice(0, 8);
    active = 0;
    show();
    if (matches.length !== prevCount) announce(matches.length ? t("mentionMatches", { n: matches.length }) : t("mentionNone"));
  });
  textarea.addEventListener("keydown", (e) => {
    if (list.hidden || !matches.length) return;
    if (e.key === "ArrowDown") { active = (active + 1) % matches.length; show(); e.preventDefault(); }
    else if (e.key === "ArrowUp") { active = (active - 1 + matches.length) % matches.length; show(); e.preventDefault(); }
    else if (e.key === "Enter" || e.key === "Tab") { pick(active); e.preventDefault(); }
    else if (e.key === "Escape") { close(); e.preventDefault(); e.stopPropagation(); }
  });
  textarea.addEventListener("blur", () => setTimeout(close, 150));
  list.addEventListener("mousedown", (e) => {
    const li = e.target.closest("[data-i]");
    if (li) { e.preventDefault(); pick(Number(li.dataset.i)); }
  });
}
