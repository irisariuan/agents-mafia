// Live updates: server-sent events, with polling as a fallback.

export interface LiveHandlers<S = any> {
  /** Each snapshot. */
  state: (data: S) => void;
  /** Each speech being written. */
  speech?: (data: SpeechChunk) => void;
  /** Moderator only: a decision in progress. */
  draft?: (data: DraftChunk) => void;
  /** Called every few seconds while the stream can't be opened. */
  poll?: () => void;
  /** Reports the connection. */
  status?: (live: boolean) => void;
}

export interface SpeechChunk {
  actor: string;
  speaker: string;
  channel: "public" | "wolves";
  kind?: string;
  text: string;
  done?: boolean;
}

export interface DraftChunk {
  actor: string;
  kind: string;
  text?: string;
  thinking?: string;
  done?: boolean;
}

/** A URL for EventSource, or { url, headers } to read the stream with fetch so secrets stay in headers. */
export type LiveTarget = string | { url: string; headers?: Record<string, string> } | null;

export function liveConnect(target: LiveTarget, handlers: LiveHandlers) {
  let es: EventSource | null = null;
  let ctrl: AbortController | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  const stopPoll = () => {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  };
  const startPoll = () => {
    if (pollTimer || !handlers.poll || closed) return;
    handlers.poll();
    pollTimer = setInterval(() => handlers.poll?.(), 2500);
  };
  const onEvent = (event: string, data: string) => {
    if (event === "state") {
      stopPoll();
      handlers.status?.(true);
      handlers.state(JSON.parse(data));
    } else if (event === "speech") handlers.speech?.(JSON.parse(data));
    else if (event === "draft") handlers.draft?.(JSON.parse(data));
  };
  const lost = (delay: number) => {
    if (closed) return;
    handlers.status?.(false);
    startPoll();
    clearTimeout(retryTimer);
    retryTimer = setTimeout(open, delay);
  };
  const openFetch = async (url: string, headers: Record<string, string>) => {
    const mine = (ctrl = new AbortController());
    let opened = false;
    try {
      const res = await fetch(url, { headers: { ...headers, accept: "text/event-stream" }, signal: mine.signal, cache: "no-store" });
      // A refused stream (unknown room or player) is retried later; polling shows the reason meanwhile.
      if (!res.ok || !res.body) return lost(5000);
      opened = true;
      handlers.status?.(true);
      stopPoll();
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i: number;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          let event = "message";
          let data = "";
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
    if (es) {
      es.close();
      es = null;
    }
    if (ctrl) {
      const c = ctrl;
      ctrl = null;
      c.abort();
    }
    if (closed) return;
    if (!target) return startPoll();
    if (typeof target === "object") {
      if (typeof ReadableStream === "undefined") return startPoll();
      void openFetch(target.url, target.headers || {});
      return;
    }
    if (typeof EventSource === "undefined") return startPoll();
    const src = (es = new EventSource(target));
    for (const name of ["state", "speech", "draft"]) src.addEventListener(name, (e) => onEvent(name, (e as MessageEvent).data));
    src.onopen = () => {
      stopPoll();
      handlers.status?.(true);
    };
    src.onerror = () => {
      handlers.status?.(false);
      startPoll();
      // A refused stream (no game yet, unknown player) is closed for good: try again later.
      if (src.readyState === EventSource.CLOSED) retryTimer = setTimeout(open, 5000);
    };
  };
  open();
  return {
    reconnect(next: LiveTarget) {
      target = next;
      open();
    },
    close() {
      closed = true;
      stopPoll();
      open();
    },
  };
}

/** Speeches being written, keyed by speaker and channel. Lines marked done are dropped at the next snapshot. */
export class SpeechLines {
  private lines = new Map<string, SpeechChunk>();
  update(s: SpeechChunk) {
    const key = `${s.actor}:${s.channel}`;
    if (s.done) {
      const cur = this.lines.get(key);
      if (cur) this.lines.set(key, { ...cur, done: true });
    } else if (s.text) this.lines.set(key, s);
    else this.lines.delete(key);
  }
  dropDone() {
    for (const [k, v] of this.lines) if (v.done) this.lines.delete(k);
  }
  list(): SpeechChunk[] {
    return [...this.lines.values()];
  }
}
