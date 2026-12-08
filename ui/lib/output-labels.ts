/** String keys for the fields of a decision (src/engine/types.ts Decision), shown in the brain panel's move details. */
export const OUTPUT_LABELS: Record<string, string> = {
  speech: "outSpeech",
  target: "outTarget",
  target2: "outTarget2",
  action: "outAction",
  raiseHand: "outRaiseHand",
  interrupt: "outInterrupt",
  longSpeech: "outLongSpeech",
  pass: "outPass",
  run: "outRun",
  withdraw: "outWithdraw",
  destruct: "outDestruct",
  direction: "outDirection",
};

/** Decision fields shown as their own folded sections instead of a labelled row. */
export const OUTPUT_SECTIONS = ["thinking", "notes", "nativeThinking"];
