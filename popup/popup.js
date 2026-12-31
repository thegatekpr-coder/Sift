const enabledEl = document.getElementById("enabled");
const minLevelEl = document.getElementById("minLevel");
const statusPill = document.getElementById("statusPill");
const backdrop = document.getElementById("modalBackdrop");
const modalTitle = document.getElementById("modalTitle");
const modalBody = document.getElementById("modalBody");
const cancelBtn = document.getElementById("cancelBtn");
const confirmBtn = document.getElementById("confirmBtn");

let currentState = { enabled: true, minLevel: "mild" };
let pendingAction = null;

function renderState() {
  enabledEl.checked = currentState.enabled;
  minLevelEl.value = currentState.minLevel;
  statusPill.textContent = currentState.enabled ? "Active" : "Paused";
}

function openModal({ title, body, onConfirm, onCancel }) {
  modalTitle.textContent = title;
  modalBody.textContent = body;
  pendingAction = { onConfirm, onCancel };
  backdrop.classList.add("open");
}

function closeModal() {
  backdrop.classList.remove("open");
  pendingAction = null;
}

chrome.storage.sync.get({ enabled: true, minLevel: "mild" }, settings => {
  currentState = { ...currentState, ...settings };
  renderState();
});

enabledEl.addEventListener("change", () => {
  const nextEnabled = enabledEl.checked;
  openModal({
    title: nextEnabled ? "Enable Sift Filtering?" : "Pause Sift Filtering?",
    body: nextEnabled
      ? "Text nodes on pages will be scanned and masked again."
      : "No text will be masked while paused.",
    onConfirm: () => {
      currentState.enabled = nextEnabled;
      chrome.storage.sync.set({ enabled: nextEnabled });
      renderState();
    },
    onCancel: () => renderState()
  });
});

minLevelEl.addEventListener("change", () => {
  const nextLevel = minLevelEl.value;
  openModal({
    title: "Update Severity Threshold?",
    body: `Switch minimum filtering level to "${nextLevel}".`,
    onConfirm: () => {
      currentState.minLevel = nextLevel;
      chrome.storage.sync.set({ minLevel: nextLevel });
      renderState();
    },
    onCancel: () => renderState()
  });
});

cancelBtn.addEventListener("click", () => {
  if (pendingAction?.onCancel) pendingAction.onCancel();
  closeModal();
});

confirmBtn.addEventListener("click", () => {
  if (pendingAction?.onConfirm) pendingAction.onConfirm();
  closeModal();
});
