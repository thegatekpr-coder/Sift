const timers = new Map();
chrome.runtime.onMessage.addListener((msg, sender) => {
  const tabId = sender?.tab?.id;
  if (!tabId || msg?.type !== "SIFT_MUTE_TEMP") return;
  const ms = Math.min(Math.max(Number(msg.ms) || 1500, 300), 8000);
  chrome.tabs.update(tabId, { muted: true });
  clearTimeout(timers.get(tabId));
  timers.set(tabId, setTimeout(() => { chrome.tabs.update(tabId, { muted: false }); timers.delete(tabId); }, ms));
});
