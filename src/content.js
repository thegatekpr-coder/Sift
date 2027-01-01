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
  const skippedRanges = new Set();
  let manualBlurActive = false;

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

  function setVideoBlur(active) {
    document.querySelectorAll("video").forEach(v => {
      v.style.filter = active ? `blur(${blurPx}px)` : "";
      v.style.transition = "filter 120ms ease";
    });
  }

  function applyMediaAction({ mute = false, blur = false, durationMs = muteDurationMs }) {
    const mediaEls = document.querySelectorAll("video, audio");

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
      setVideoBlur(true);
      clearTimeout(blurTimer);
      blurTimer = setTimeout(() => {
        if (!manualBlurActive) setVideoBlur(false);
      }, durationMs);
    }
  }

  function showGuardModal(title, message, onConfirm) {
    const existing = document.getElementById("sift-guard-modal");
    if (existing) existing.remove();

    const backdrop = document.createElement("div");
    backdrop.id = "sift-guard-modal";
    backdrop.style.cssText = [
      "position:fixed;inset:0;z-index:2147483647;",
      "background:rgba(2,6,23,0.72);backdrop-filter:blur(4px);",
      "display:flex;align-items:center;justify-content:center;padding:16px;"
    ].join("");

    backdrop.innerHTML = `
      <div style="width:100%;max-width:340px;background:#121826;color:#f3f6fb;border:1px solid rgba(255,255,255,0.14);border-radius:14px;padding:16px;font-family:Inter,system-ui,sans-serif;box-shadow:0 20px 40px rgba(0,0,0,0.5);">
        <div style="font-size:15px;font-weight:700;margin-bottom:6px;">${title}</div>
        <div style="font-size:13px;color:#9aa4b2;margin-bottom:14px;line-height:1.4;">${message}</div>
        <div style="display:flex;justify-content:flex-end;gap:8px;">
          <button id="sift-cancel" style="padding:7px 12px;border-radius:8px;border:1px solid rgba(255,255,255,0.16);background:transparent;color:#f3f6fb;font-weight:600;cursor:pointer;">Cancel</button>
          <button id="sift-confirm" style="padding:7px 12px;border-radius:8px;border:none;background:#38bdf8;color:#061018;font-weight:700;cursor:pointer;">Apply</button>
        </div>
      </div>
    `;

    document.body.appendChild(backdrop);
    backdrop.querySelector("#sift-cancel").addEventListener("click", () => backdrop.remove());
    backdrop.querySelector("#sift-confirm").addEventListener("click", () => {
      backdrop.remove();
      onConfirm();
    });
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
    const href = window.location.href;
    const videos = document.querySelectorAll("video");

    videos.forEach((video, idx) => {
      const t = video.currentTime;
      for (const rule of sceneRules) {
        if (rule.matchUrl && !href.includes(rule.matchUrl)) continue;
        if (typeof rule.start !== "number" || typeof rule.end !== "number") continue;
        if (t < rule.start || t >= rule.end) continue;

        const key = `${idx}:${rule.start}-${rule.end}:${rule.action}`;
        if (rule.action === "skip") {
          if (skippedRanges.has(key)) continue;
          const target = Number.isFinite(video.duration) && video.duration > rule.end
            ? rule.end + 0.25
            : t + 15;
          skippedRanges.add(key);
          video.currentTime = target;
        } else if (rule.action === "blur") {
          applyMediaAction({ blur: true, durationMs: 1200 });
        } else if (rule.action === "mute") {
          applyMediaAction({ mute: true, durationMs: 1200 });
        }
      }
    });
  }

  document.addEventListener("keydown", e => {
    if (!e.altKey || !e.shiftKey) return;
    if (e.key.toLowerCase() === "b") {
      e.preventDefault();
      const next = !manualBlurActive;
      showGuardModal(
        next ? "Enable Screen Blur?" : "Disable Screen Blur?",
        next ? "Blur active video elements until toggled off." : "Restore normal video sharpness.",
        () => {
          manualBlurActive = next;
          setVideoBlur(manualBlurActive);
        }
      );
    } else if (e.key.toLowerCase() === "s") {
      e.preventDefault();
      showGuardModal(
        "Skip Ahead 15s?",
        "Jump active video playback forward by 15 seconds.",
        () => {
          document.querySelectorAll("video").forEach(v => {
            v.currentTime = v.currentTime + 15;
          });
        }
      );
    }
  });

  if (document.body) {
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
  }

  setInterval(enforceSceneRules, 500);
})();

let __siftLastMute = 0;
const __siftObs = new MutationObserver(() => {
  const t = (document.body && document.body.innerText) || "";
  if (/\*\*\*\*/.test(t) && Date.now() - __siftLastMute > 1200) {
    __siftLastMute = Date.now();
    chrome.runtime.sendMessage({ type: "SIFT_MUTE_TEMP", ms: 1500 });
  }
});
if (document.body) __siftObs.observe(document.body, { childList: true, subtree: true, characterData: true });





// SIFT_RULE_MUTE_START
(()=>{if(window.__siftRuleMuteInstalled)return;window.__siftRuleMuteInstalled=true;
const rx=new RegExp("(?:\\b(?:"+"f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*|f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*e[\\W_]*d[\\W_]*|f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*e[\\W_]*r[\\W_]*|f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*e[\\W_]*r[\\W_]*s[\\W_]*|f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*e[\\W_]*r[\\W_]*y[\\W_]*|f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*i[\\W_]*n[\\W_]*g[\\W_]*|f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*i[\\W_]*n[\\W_]*|f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*i[\\W_]*n[\\W_]*g[\\W_]*s[\\W_]*|f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*s[\\W_]*|f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*w[\\W_]*i[\\W_]*t[\\W_]*|f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*w[\\W_]*i[\\W_]*t[\\W_]*s[\\W_]*|f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*h[\\W_]*e[\\W_]*a[\\W_]*d[\\W_]*|f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*h[\\W_]*e[\\W_]*a[\\W_]*d[\\W_]*s[\\W_]*|f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*f[\\W_]*a[\\W_]*c[\\W_]*e[\\W_]*|f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*f[\\W_]*a[\\W_]*c[\\W_]*e[\\W_]*s[\\W_]*|f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*o[\\W_]*f[\\W_]*f[\\W_]*|f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*u[\\W_]*p[\\W_]*|m[\\W_]*o[\\W_]*t[\\W_]*h[\\W_]*e[\\W_]*r[\\W_]*f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*|m[\\W_]*o[\\W_]*t[\\W_]*h[\\W_]*e[\\W_]*r[\\W_]*f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*e[\\W_]*d[\\W_]*|m[\\W_]*o[\\W_]*t[\\W_]*h[\\W_]*e[\\W_]*r[\\W_]*f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*e[\\W_]*r[\\W_]*|m[\\W_]*o[\\W_]*t[\\W_]*h[\\W_]*e[\\W_]*r[\\W_]*f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*e[\\W_]*r[\\W_]*s[\\W_]*|m[\\W_]*o[\\W_]*t[\\W_]*h[\\W_]*e[\\W_]*r[\\W_]*f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*i[\\W_]*n[\\W_]*g[\\W_]*|m[\\W_]*o[\\W_]*t[\\W_]*h[\\W_]*e[\\W_]*r[\\W_]*f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*i[\\W_]*n[\\W_]*|m[\\W_]*o[\\W_]*t[\\W_]*h[\\W_]*a[\\W_]*f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*a[\\W_]*|m[\\W_]*o[\\W_]*t[\\W_]*h[\\W_]*a[\\W_]*f[\\W_]*u[\\W_]*c[\\W_]*k[\\W_]*a[\\W_]*s[\\W_]*|m[\\W_]*f[\\W_]*|m[\\W_]*f[\\W_]*s[\\W_]*|b[\\W_]*i[\\W_]*t[\\W_]*c[\\W_]*h[\\W_]*|b[\\W_]*i[\\W_]*t[\\W_]*c[\\W_]*h[\\W_]*e[\\W_]*d[\\W_]*|b[\\W_]*i[\\W_]*t[\\W_]*c[\\W_]*h[\\W_]*e[\\W_]*r[\\W_]*|b[\\W_]*i[\\W_]*t[\\W_]*c[\\W_]*h[\\W_]*e[\\W_]*r[\\W_]*s[\\W_]*|b[\\W_]*i[\\W_]*t[\\W_]*c[\\W_]*h[\\W_]*y[\\W_]*|b[\\W_]*i[\\W_]*t[\\W_]*c[\\W_]*h[\\W_]*i[\\W_]*n[\\W_]*e[\\W_]*s[\\W_]*s[\\W_]*|b[\\W_]*i[\\W_]*t[\\W_]*c[\\W_]*h[\\W_]*i[\\W_]*n[\\W_]*g[\\W_]*|b[\\W_]*i[\\W_]*t[\\W_]*c[\\W_]*h[\\W_]*e[\\W_]*s[\\W_]*|b[\\W_]*i[\\W_]*a[\\W_]*t[\\W_]*c[\\W_]*h[\\W_]*|b[\\W_]*i[\\W_]*a[\\W_]*t[\\W_]*c[\\W_]*h[\\W_]*e[\\W_]*s[\\W_]*|s[\\W_]*o[\\W_]*n[\\W_]*o[\\W_]*f[\\W_]*a[\\W_]*b[\\W_]*i[\\W_]*t[\\W_]*c[\\W_]*h[\\W_]*|s[\\W_]*o[\\W_]*n[\\W_]*o[\\W_]*f[\\W_]*a[\\W_]*b[\\W_]*i[\\W_]*t[\\W_]*c[\\W_]*h[\\W_]*e[\\W_]*s[\\W_]*|s[\\W_]*o[\\W_]*b[\\W_]*"+")\\b|\\*{3,}|[a-z]+\\*+)","i");
const sceneRx=/\b(sex|sexual|orgasm|naked|nude|hookup|make out|lesbian|gay|queer|homosexual)\b/i;
const isNetflix=/netflix\.com/i.test(location.hostname);
let cfg={enabled:true,muteEnabled:true,muteMs:1400,skipEnabled:false,ffEnabled:false,skipSec:15};
let ffTimer=null,prevRate=1;
const syncCfg=d=>{
  if(!d)return;
  if(typeof d.siftEnabled==="boolean")cfg.enabled=d.siftEnabled;
  if(typeof d.siftMuteEnabled==="boolean")cfg.muteEnabled=d.siftMuteEnabled;
  if(typeof d.siftMuteMs==="number")cfg.muteMs=d.siftMuteMs;
  if(typeof d.siftSkipEnabled==="boolean")cfg.skipEnabled=d.siftSkipEnabled;
  if(typeof d.siftFastForwardEnabled==="boolean")cfg.ffEnabled=d.siftFastForwardEnabled;
  if(typeof d.siftSkipSec==="number")cfg.skipSec=d.siftSkipSec;
  if(cfg.skipEnabled&&cfg.ffEnabled){cfg.ffEnabled=false;try{chrome.storage?.sync?.set({siftFastForwardEnabled:false});}catch{}}
};
try{
  chrome.storage?.sync?.get(["siftEnabled","siftMuteEnabled","siftMuteMs","siftSkipEnabled","siftFastForwardEnabled","siftSkipSec"],d=>{if(!chrome.runtime?.lastError)syncCfg(d);});
  chrome.storage?.onChanged?.addListener((ch,area)=>{
    if(area!=="sync")return;
    const patch={};
    for(const k of Object.keys(ch))patch[k]=ch[k].newValue;
    syncCfg(patch);
  });
}catch{}
let lastMute=0,lastAction=0;
const triggerFF=v=>{
  prevRate=v.playbackRate||1;
  v.playbackRate=2.5;
  clearTimeout(ffTimer);
  ffTimer=setTimeout(()=>{try{v.playbackRate=prevRate||1;}catch{}},Math.min(8000,Math.max(1500,cfg.skipSec*400)));
};
const check=()=>{
  if(!cfg.enabled)return;
  const t=(document.body&&document.body.innerText)||"";
  const now=Date.now();
  if(cfg.muteEnabled&&rx.test(t)&&now-lastMute>Math.max(800,cfg.muteMs*0.8)){
    lastMute=now;
    try{chrome.runtime?.sendMessage?.({type:"SIFT_MUTE_TEMP",ms:cfg.muteMs},()=>void chrome.runtime.lastError);}catch{}
  }
  if((cfg.skipEnabled||cfg.ffEnabled)&&sceneRx.test(t)&&now-lastAction>8000){
    const v=document.querySelector("video");
    if(!v||v.seeking||v.readyState<2)return;
    lastAction=now;
    if(cfg.skipEnabled&&!isNetflix&&Number.isFinite(v.currentTime)){v.currentTime=v.currentTime+cfg.skipSec;}
    else if(cfg.ffEnabled){triggerFF(v);}
  }
};
if(!isNetflix){const obs=new MutationObserver(check);if(document.documentElement)obs.observe(document.documentElement,{childList:true,subtree:true,characterData:true});}
setInterval(check,isNetflix?1500:750);
})();
// SIFT_RULE_MUTE_END
