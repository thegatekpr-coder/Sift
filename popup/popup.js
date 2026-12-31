const enabledEl = document.getElementById("enabled");
const minLevelEl = document.getElementById("minLevel");

chrome.storage.sync.get({ enabled: true, minLevel: "mild" }, settings => {
  enabledEl.checked = settings.enabled;
  minLevelEl.value = settings.minLevel;
});

enabledEl.addEventListener("change", () => {
  chrome.storage.sync.set({ enabled: enabledEl.checked });
});

minLevelEl.addEventListener("change", () => {
  chrome.storage.sync.set({ minLevel: minLevelEl.value });
});
