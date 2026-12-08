/**
 * Say something to screen readers without moving focus. urgent=true interrupts (use for "your turn").
 * The live regions are added to the page once, outside React, so re-renders never reset them.
 */
export function announce(msg: string | null | undefined, urgent = false) {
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
  const target = el;
  target.textContent = "";
  setTimeout(() => {
    target.textContent = msg;
  }, 60);
}

/** Copies text, and says so; if the clipboard is blocked, reads the text out instead. */
export async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    announce(done);
  } catch {
    announce(text);
  }
}
