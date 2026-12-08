import { describe, expect, test } from "bun:test";
import { parsePartialJson, replyFields } from "../ui/lib/partial-json.ts";

describe("partial JSON from a streaming reply", () => {
  test("every prefix parses, and the full text matches JSON.parse", () => {
    const full = '```json\n{"assessment": "@P3 is \\"odd\\"\\n", "notes": "watch P5", "target": "P3", "n": -12.5, "ok": true, "x": null, "list": [1, "a"], "o": {"k": 1}}\n```';
    for (let i = 0; i <= full.length; i++) parsePartialJson(full.slice(0, i));
    const r = parsePartialJson(full);
    expect(r.value).toEqual(JSON.parse(full.slice(full.indexOf("{"), full.lastIndexOf("}") + 1)));
    expect(r.open.size).toBe(0);
  });

  test("a string cut off shows as far as it goes and is marked open", () => {
    const r = parsePartialJson('{"assessment":"done","speech":"Hello @P');
    expect(r.value).toEqual({ assessment: "done", speech: "Hello @P" });
    expect([...r.open]).toEqual(["speech"]);
    // An escape cut in half is left out until it is complete.
    expect(parsePartialJson('{"speech":"a\\').value.speech).toBe("a");
    expect(parsePartialJson('{"speech":"a\\u00').value.speech).toBe("a");
  });

  test("literals and numbers wait until complete", () => {
    expect(parsePartialJson('{"raise_hand": tr').value).toEqual({});
    expect(parsePartialJson('{"n": 12').value).toEqual({});
    expect(parsePartialJson('{"n": 12,').value).toEqual({ n: 12 });
    expect(parsePartialJson("no json here").found).toBe(false);
  });

  test("reply fields use the brain log's names", () => {
    const r = replyFields('{"assessment":"a","raise_hand":true,"long_speech":false,"speech":"hi');
    expect(r.fields).toEqual({ thinking: "a", raiseHand: true, longSpeech: false, speech: "hi" });
    expect([...r.open]).toEqual(["speech"]);
  });

  test("Cupid's second pick uses the brain log's name", () => {
    expect(replyFields('{"target":"P2","second_target":"P5"}').fields).toEqual({ target: "P2", target2: "P5" });
  });
});
