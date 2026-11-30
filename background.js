// WhatsApp Translator — background service worker (Manifest V3)
// No data is stored on any server. This worker only sets defaults
// on install and forwards settings changes to the open WhatsApp tab.

const DEFAULTS = {
  myLang: "en",
  partnerLang: "ar",
  autoTranslate: true,
  autoSendTranslate: false,
  enabled: true,
  perChat: {},
  perChatSettings: {}
};

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === "install") {
    const stored = await chrome.storage.sync.get(Object.keys(DEFAULTS));
    const toSet = {};
    for (const [k, v] of Object.entries(DEFAULTS)) {
      if (stored[k] === undefined) toSet[k] = v;
    }
    if (Object.keys(toSet).length) await chrome.storage.sync.set(toSet);
  }
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.type === "WA_TR_OPEN_OPTIONS") {
    chrome.runtime.openOptionsPage();
  }
});

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== "sync") return;
  const tabs = await chrome.tabs.query({ url: "https://web.whatsapp.com/*" });
  for (const tab of tabs) {
    chrome.tabs.sendMessage(tab.id, { type: "WA_TR_SETTINGS_UPDATED" }).catch(() => {});
  }
});
