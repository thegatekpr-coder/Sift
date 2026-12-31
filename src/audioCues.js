export function normalizeCueMs(cue, offsetMs = 0) {
  const start = Math.max(0, Number(cue.startMs || 0) + offsetMs);
  const end = Math.max(start + 250, Number(cue.endMs || start + 900) + offsetMs);
  return { startMs: start, endMs: end, action: cue.action || "mute" };
}
export function shouldMuteAt(cues, timeMs, offsetMs = 0) {
  return cues.some((c) => {
    const n = normalizeCueMs(c, offsetMs);
    return timeMs >= n.startMs && timeMs <= n.endMs;
  });
}
