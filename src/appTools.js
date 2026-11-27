// v7.8 — small pure helpers for the editor (no React, no DOM writes), so node tests can reach them.

// ---------- item 1 — single-key tool shortcuts (Jordan 27 Nov 2026: "S switches to select/edit, P to pan.") ----------
// Case-insensitive, no Ctrl / Cmd / Alt, ignored while typing in a field. S keeps the current
// selection (it only changes the tool); Escape is handled separately and is unchanged.
export const SHORTCUT_TOOLS = { s: "select", p: "pan" };
export const isTypingTarget = (t) =>
  !!t && (["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) || !!t.isContentEditable);
export function toolForKey(e) {
  if (!e || e.ctrlKey || e.metaKey || e.altKey) return null;
  if (isTypingTarget(e.target)) return null;
  return SHORTCUT_TOOLS[String(e.key || "").toLowerCase()] || null;
}

// ---------- item 2 — "Request a change" (Jordan 27 Nov 2026) ----------
// The app is static (no server), so a request is a Markdown file the browser downloads; the
// bml-refinement pre-flight moves markup_request_*.md from Downloads into 04_Inbox/.
export function brisbaneStamp(date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Brisbane", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date).map((p) => [p.type, p.value]));
  const d = `${parts.year}-${parts.month}-${parts.day}`, hm = `${parts.hour}:${parts.minute}`;
  return { date: d, time: hm, file: `${d}_${parts.hour}${parts.minute}` };
}

export function buildChangeRequest({ text, appVersion, buildDate = "", jobName = "", floor = "", room = "", selection = "", now = new Date() }) {
  const t = brisbaneStamp(now);
  const lines = [
    `<!-- Generated: ${t.date} ${t.time} Australia/Brisbane -->`,
    `# Markup app change request, ${t.date} ${t.time}`,
    "",
    String(text ?? ""),
    "",
    "## Context",
    "",
    `- App: bml-floorplan-markup ${appVersion}${buildDate ? ` (build ${buildDate})` : ""}`,
    `- Job: ${jobName.trim() || "(no job name)"}`,
    `- Active floor: ${floor.trim() || "(unlabelled)"}`,
    `- Active room: ${room || "(none)"}`,
    `- Selected: ${selection || "(nothing selected)"}`,
    "",
  ];
  return { filename: `markup_request_${t.file}.md`, content: lines.join("\n") };
}
