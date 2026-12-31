const timers = new Map();
function setMute(tabId, muted) {
  chrome.tabs.update(tabId, { muted }, () => void chrome.runtime.lastError);
}
chrome.runtime.onMessage.addListener((msg, sender) => {
  const tabId = sender?.tab?.id;
  if (!tabId || !msg?.type) return;
  if (msg.type === "SIFT_MUTE_TEMP") {
    const ms = Math.min(Math.max(Number(msg.ms) || 1200, 250), 8000);
    setMute(tabId, true);
    clearTimeout(timers.get(tabId));
    timers.set(tabId, setTimeout(() => { setMute(tabId, false); timers.delete(tabId); }, ms));
  } else if (msg.type === "SIFT_SET_MUTE") {
    clearTimeout(timers.get(tabId));
    setMute(tabId, Boolean(msg.muted));
  }
});
