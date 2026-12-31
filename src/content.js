(async function () {
  const settings = await chrome.storage.sync.get({
    enabled: true,
    minLevel: "mild"
  });

  if (!settings.enabled) return;

  const rulesUrl = chrome.runtime.getURL("data/rules.json");
  const rules = await fetch(rulesUrl).then(res => res.json());
  const filter = new SiftFilter(rules);

  function walkAndFilter(node) {
    if (["SCRIPT", "STYLE", "TEXTAREA", "INPUT"].includes(node.nodeName)) return;
    if (node.nodeType === Node.ELEMENT_NODE && node.isContentEditable) return;

    if (node.nodeType === Node.TEXT_NODE && node.nodeValue.trim().length > 0) {
      const cleaned = filter.censor(node.nodeValue, settings.minLevel);
      if (cleaned !== node.nodeValue) {
        node.nodeValue = cleaned;
      }
    } else {
      for (const child of node.childNodes) {
        walkAndFilter(child);
      }
    }
  }

  walkAndFilter(document.body);

  const observer = new MutationObserver(mutations => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        walkAndFilter(node);
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
})();
