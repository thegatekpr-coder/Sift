(async function () {
  const settings = await chrome.storage.sync.get({
    enabled: true,
    minLevel: "mild"
  });

  if (!settings.enabled) return;

  const rulesUrl = chrome.runtime.getURL("data/rules.json");
  const rules = await fetch(rulesUrl).then(res => res.json());
  const filter = new SiftFilter(rules);

  const mediaConfig = rules.media || {};
  const muteDurationMs = mediaConfig.muteDurationMs ?? 2500;
  const blurPx = mediaConfig.blurPx ?? 18;
  const sceneRules = Array.isArray(mediaConfig.sceneRules) ? mediaConfig.sceneRules : [];

  const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT"]);

  function walkAndFilter(node) {
    if (!node || SKIP_TAGS.has(node.nodeName)) return;
    if (node.nodeType === Node.ELEMENT_NODE && node.isContentEditable) return;

    if (node.nodeType === Node.TEXT_NODE && node.nodeValue.trim().length > 0) {
      const cleaned = filter.censor(node.nodeValue, settings.minLevel);
      if (cleaned !== node.nodeValue) {
        node.nodeValue = cleaned;
      }
      return;
    }

    for (const child of node.childNodes) {
      walkAndFilter(child);
    }
  }

  let muteTimer = null;
  let blurTimer = null;
  const prevMuteState = new WeakMap();

  function applyMediaAction({ mute = false, blur = false, durationMs = muteDurationMs }) {
    const mediaEls = document.querySelectorAll("video, audio");
    const videos = document.querySelectorAll("video");

    if (mute) {
      mediaEls.forEach(el => {
        if (!prevMuteState.has(el)) prevMuteState.set(el, el.muted);
        el.muted = true;
      });
      clearTimeout(muteTimer);
      muteTimer = setTimeout(() => {
        mediaEls.forEach(el => {
          if (prevMuteState.has(el)) {
            el.muted = prevMuteState.get(el);
            prevMuteState.delete(el);
          }
        });
      }, durationMs);
    }

    if (blur) {
      videos.forEach(v => {
        v.style.filter = `blur(${blurPx}px)`;
        v.style.transition = "filter 120ms ease";
      });
      clearTimeout(blurTimer);
      blurTimer = setTimeout(() => {
        videos.forEach(v => {
          v.style.filter = "";
        });
      }, durationMs);
    }
  }

  function checkCaptionText(text) {
    if (!text) return;
    const analysis = filter.analyze(text);
    if (!analysis.matches.length) return;

    const rank = { mild: 1, moderate: 2, severe: 3 };
    const threshold = rank[settings.minLevel] || 1;
    const hit = analysis.matches.some(m => (rank[m.severity] || 0) >= threshold);
    if (!hit) return;

    const hasSevere = analysis.matches.some(m => m.severity === "severe");
    applyMediaAction({ mute: true, blur: hasSevere, durationMs: muteDurationMs });
  }

  const CAPTION_SELECTOR = [
    ".ytp-caption-segment",
    ".captions-text",
    "[class*='caption']",
    "[class*='subtitle']"
  ].join(",");

  function scanCaptions(root = document.body) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll(CAPTION_SELECTOR).forEach(el => {
      checkCaptionText(el.textContent);
    });
  }

  function enforceSceneRules() {
    if (!sceneRules.length) return;
    const videos = document.querySelectorAll("video");
    videos.forEach(video => {
      const t = video.currentTime;
      for (const rule of sceneRules) {
        if (typeof rule.start === "number" && typeof rule.end === "number" && t >= rule.start && t < rule.end) {
          if (rule.action === "skip" && video.duration > rule.end) {
            video.currentTime = rule.end + 0.1;
          } else if (rule.action === "blur") {
            applyMediaAction({ blur: true, durationMs: 1200 });
          } else if (rule.action === "mute") {
            applyMediaAction({ mute: true, durationMs: 1200 });
          }
        }
      }
    });
  }

  walkAndFilter(document.body);
  scanCaptions(document.body);

  const observer = new MutationObserver(mutations => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        walkAndFilter(node);
        if (node.nodeType === Node.ELEMENT_NODE) {
          scanCaptions(node);
        }
      }
      if (mutation.type === "characterData" && mutation.target?.parentElement) {
        const parent = mutation.target.parentElement;
        if (parent.matches?.(CAPTION_SELECTOR) || parent.closest?.(CAPTION_SELECTOR)) {
          checkCaptionText(parent.textContent);
        }
      }
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true
  });

  setInterval(enforceSceneRules, 500);
})();
