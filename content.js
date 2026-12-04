/* WhatsApp Translator — content script for web.whatsapp.com
   Features (from the original screenshots):
   1. One-click translate: hover a message -> Translate button -> translation
      appears under the original, like in the screenshots.
   2. Translate before sending: type in your language, click Translate
      under the input box, your text is replaced by the translation.
   3. Automatic translation of new incoming messages when enabled.
   4. Per-conversation control: enable / disable per chat.
   5. 70+ languages. Privacy first: nothing is stored on a server.
      Translation goes directly to Google Translate's free endpoints
      (clients5.google.com first, then translate.googleapis.com,
      with MyMemory as fallback). Settings live only in chrome.storage.
*/
(() => {
  // ---------- settings: separate for each conversation ----------
  // Global defaults apply to a new chat until you change that chat's
  // settings in its own Translation Settings panel / popup. Every
  // setting — enabled, myLang, partnerLang, autoTranslate,
  // autoSendTranslate — is then stored per chat, by chat name, in
  // perChatSettings: { "Chat Name": { myLang, partnerLang, ... } }.
  const DEFAULTS = {
    myLang: "en",          // translate INCOMING messages to this
    partnerLang: "ar",     // translate OUTGOING messages to this (Arabic, as in the settings screenshot)
    autoTranslate: true, // translate incoming messages automatically — ON by default for every chat, so a reply from anyone is translated without opening settings in that chat first (per-chat toggle can still turn it off)
    autoSendTranslate: false, // translate my messages automatically before sending
    enabled: true,         // global default for new chats
    perChat: {},           // legacy: { "Chat Name": true/false } — migrated on load
    perChatSettings: {}    // { "Chat Name": { enabled, myLang, partnerLang, autoTranslate, autoSendTranslate } }
  };
  let globalDefaults = { myLang: "en", partnerLang: "ar", autoTranslate: true, autoSendTranslate: false, enabled: true };
  let perChatSettings = {};
  let settings = { ...globalDefaults }; // effective settings for the CURRENT chat
  let currentChat = "";
  let translating = new Set();

  function applyChatSettings() {
    const chat = perChatSettings[currentChat] || {};
    // Legacy migration: old perChat boolean becomes per-chat enabled
    const legacy = (DEFAULTS.perChat && currentChat && Object.prototype.hasOwnProperty.call(globalDefaults.perChat || {}, currentChat))
      ? globalDefaults.perChat[currentChat] : undefined;
    settings = {
      myLang: chat.myLang || globalDefaults.myLang,
      partnerLang: chat.partnerLang || globalDefaults.partnerLang,
      autoTranslate: chat.autoTranslate !== undefined ? chat.autoTranslate : globalDefaults.autoTranslate,
      autoSendTranslate: chat.autoSendTranslate !== undefined ? chat.autoSendTranslate : globalDefaults.autoSendTranslate,
      enabled: chat.enabled !== undefined ? chat.enabled : (legacy !== undefined ? legacy : globalDefaults.enabled),
      perChatSettings
    };
  }

  async function loadSettings() {
    try {
      const stored = await chrome.storage.sync.get(DEFAULTS);
      globalDefaults = {
        myLang: stored.myLang || "en",
        partnerLang: stored.partnerLang || "ar",
        autoTranslate: !!stored.autoTranslate,
        autoSendTranslate: !!stored.autoSendTranslate,
        enabled: stored.enabled !== false,
        perChat: stored.perChat || {}
      };
      perChatSettings = stored.perChatSettings || {};
      // Migrate legacy perChat booleans into perChatSettings
      let migrated = false;
      for (const [name, enabled] of Object.entries(globalDefaults.perChat || {})) {
        if (!perChatSettings[name]) { perChatSettings[name] = { enabled: !!enabled }; migrated = true; }
      }
      if (migrated) chrome.storage.sync.set({ perChatSettings });
      applyChatSettings();
    } catch (e) { /* storage unavailable, keep defaults */ }
  }

  // Save one setting for the CURRENT chat only (not for other chats).
  // If no chat is open, it saves the global default for new chats.
  async function saveChatSetting(key, value) {
    settings[key] = value;
    if (currentChat) {
      perChatSettings[currentChat] = { ...(perChatSettings[currentChat] || {}), [key]: value };
      await chrome.storage.sync.set({ perChatSettings });
    } else {
      globalDefaults[key] = value;
      await chrome.storage.sync.set({ [key]: value });
    }
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    loadSettings().then(() => refreshChatState());
  });

  function chatEnabled() {
    return !!settings.enabled;
  }

  // Dark mode (WhatsApp dark theme, as in the user's example screenshot:
  // bubble #242626). Detect from the page background so the translation
  // box and the beside-bubble button use the dark colours in content.css.
  function detectDarkMode() {
    try {
      const el = document.querySelector("#app") || document.body;
      const bg = getComputedStyle(el).backgroundColor || "";
      const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (m) {
        const lum = (0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3]);
        return lum < 100;
      }
      if (document.documentElement.classList.contains("dark")) return true;
    } catch (_) { /* ignore */ }
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  function applyTheme() {
    document.documentElement.classList.toggle("wa-tr-dark-mode", detectDarkMode());
  }

  // ---------- translation ----------
  // No API key needed. Tries, in order:
  //  1. clients5.google.com — the endpoint Chrome's own translator uses.
  //     Verified working: "Don't forget to buy bread" -> "No olvides comprar pan."
  //  2. translate.googleapis.com (client=gtx) — the usual free endpoint.
  //  3. MyMemory — free, no key, but daily quota per IP.
  // Banglish = Bengali written in Latin (English) letters, e.g.
  // "kemon acho" for "কেমন আছো". Google Translate has no Banglish
  // language, so it is a pseudo-language here: translate to Bengali
  // and transliterate the Bengali script to Latin letters. Devanagari
  // is handled too, because Google sometimes returns Devanagari for a
  // Bengali request (e.g. "Accha" -> "अच्चा"). Bengali's inherent
  // vowel is "o" ("কেমন" -> "kemon"), Devanagari's is "a"
  // ("अच्छा" -> "achha"), and a word-final consonant has no inherent
  // vowel in either ("মন" -> "mon", "कर" -> "kar").
  const BN_VOWELS = { "অ": "o", "আ": "a", "ই": "i", "ঈ": "i", "উ": "u", "ঊ": "u", "ঋ": "ri", "এ": "e", "ঐ": "oi", "ও": "o", "ঔ": "ou" };
  const BN_SIGNS = { "া": "a", "ি": "i", "ী": "i", "ু": "u", "ূ": "u", "ৃ": "ri", "ে": "e", "ৈ": "oi", "ো": "o", "ৌ": "ou", "ং": "ng", "ঃ": "h", "ঁ": "n" };
  const BN_CONS = { "ক": "k", "খ": "kh", "গ": "g", "ঘ": "gh", "ঙ": "ng", "চ": "c", "ছ": "ch", "জ": "j", "ঝ": "jh", "ঞ": "n", "ট": "t", "ঠ": "th", "ড": "d", "ঢ": "dh", "ণ": "n", "ত": "t", "থ": "th", "দ": "d", "ধ": "dh", "ন": "n", "প": "p", "ফ": "ph", "ব": "b", "ভ": "bh", "ম": "m", "য": "y", "র": "r", "ল": "l", "শ": "sh", "ষ": "sh", "স": "s", "হ": "h", "ড়": "r", "ঢ়": "rh", "য়": "y" };
  const HI_VOWELS = { "अ": "a", "आ": "a", "इ": "i", "ई": "i", "उ": "u", "ऊ": "u", "ऋ": "ri", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au" };
  const HI_SIGNS = { "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ं": "n", "ः": "h", "ँ": "n" };
  const HI_CONS = { "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "ng", "च": "c", "छ": "ch", "ज": "j", "झ": "jh", "ञ": "n", "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n", "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n", "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r", "ल": "l", "व": "v", "श": "sh", "ष": "sh", "स": "s", "ह": "h", "ड़": "r", "ढ़": "rh" };
  function indicChar(ch) {
    if (BN_VOWELS[ch]) return { k: "vowel", t: BN_VOWELS[ch] };
    if (BN_SIGNS[ch]) return { k: "sign", t: BN_SIGNS[ch] };
    if (BN_CONS[ch]) return { k: "cons", t: BN_CONS[ch], inh: "o" };
    if (ch === "্") return { k: "hasanta" };
    if (HI_VOWELS[ch]) return { k: "vowel", t: HI_VOWELS[ch] };
    if (HI_SIGNS[ch]) return { k: "sign", t: HI_SIGNS[ch] };
    if (HI_CONS[ch]) return { k: "cons", t: HI_CONS[ch], inh: "a" };
    if (ch === "्") return { k: "hasanta" };
    return null;
  }
  function transliterateIndic(text) {
    let out = "";
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      // Decomposed "o" vowel sign: ে + া (Bengali) or े + ा (Devanagari).
      if ((ch === "ে" && text[i + 1] === "া") || (ch === "े" && text[i + 1] === "ा")) { out += "o"; i++; continue; }
      const info = indicChar(ch);
      if (!info) { out += ch; continue; } // Latin, digits, punctuation pass through
      if (info.k === "hasanta") continue;
      if (info.k === "vowel" || info.k === "sign") { out += info.t; continue; }
      // Consonant: add its inherent vowel unless a vowel sign, a
      // hasanta, or a word boundary (end / space / punctuation) follows.
      // In Bengali, স sounds like "sh" before an i/e sound
      // ("ভালোবাসি" -> "bhalobashi", not "bhalobasi").
      let latin = info.t;
      if (ch === "স" && ["ি", "ী", "ে", "ৈ", "য"].includes(text[i + 1])) latin = "sh";
      out += latin;
      const next = text[i + 1];
      if (!next) continue;
      const ni = indicChar(next);
      if (!ni) continue; // boundary — no inherent vowel
      if (ni.k === "sign" || ni.k === "hasanta") continue;
      out += info.inh;
    }
    return out;
  }

  async function translateText(text, targetLang) {
    text = (text || "").trim();
    if (!text) return "";
    // Banglish: translate to Bengali, then transliterate to Latin letters.
    if (targetLang === "bn-Latn") {
      const bn = await translateText(text, "bn");
      return transliterateIndic(bn);
    }
    // Long messages (like the one in the user's screenshot) fail when
    // sent as one huge URL query, so split them into sentence chunks
    // of at most ~400 characters and translate each one.
    if (text.length > 400) {
      const chunks = [];
      const parts = text.split(/(?<=[.!?؟\n،])\s+/);
      let cur = "";
      for (const part of parts) {
        if ((cur + " " + part).trim().length > 400 && cur) { chunks.push(cur.trim()); cur = part; }
        else cur = (cur ? cur + " " : "") + part;
      }
      if (cur.trim()) chunks.push(cur.trim());
      if (chunks.length <= 1) return translateChunk(text, targetLang);
      const out = [];
      for (const chunk of chunks) out.push(await translateChunk(chunk, targetLang));
      return out.join(" ");
    }
    return translateChunk(text, targetLang);
  }

  // Script (writing system) of a language, for catching translations
  // that come back in the wrong script. E.g. the word "Accha" (a Hindi
  // word written in Latin letters) asked for English comes back from
  // Google as "अच्चा" — Devanagari — even though tl=en was requested.
  // Google's dictionary just returns the word's native form. When that
  // happens the result must be rejected so the next translation service
  // is tried, instead of showing Hindi when English was selected.
  // Only enforced for Latin-script targets: for non-Latin targets the
  // output script legitimately varies (e.g. Serbian can be Latin or
  // Cyrillic), so those are accepted as-is.
  const LANG_SCRIPT = {
    "ar": "arabic", "ur": "arabic", "fa": "arabic", "ps": "arabic", "sd": "arabic",
    "hi": "devanagari", "mr": "devanagari", "ne": "devanagari",
    "bn": "bengali", "as": "bengali", "bn-Latn": "latin",
    "ru": "cyrillic", "uk": "cyrillic", "be": "cyrillic", "bg": "cyrillic", "mk": "cyrillic", "sr": "cyrillic", "kk": "cyrillic",
    "zh-CN": "cjk", "zh-TW": "cjk", "ja": "cjk", "ko": "cjk",
    "th": "thai", "he": "hebrew", "hy": "armenian", "ka": "georgian",
    "am": "ethiopic", "km": "khmer", "lo": "lao", "my": "myanmar",
    "si": "sinhala", "ta": "tamil", "te": "telugu", "ml": "malayalam",
    "kn": "kannada", "gu": "gujarati", "pa": "gurmukhi", "el": "greek"
  };
  function scriptOf(text) {
    const counts = {};
    for (const ch of text) {
      const c = ch.codePointAt(0);
      let s = null;
      if ((c >= 0x41 && c <= 0x7A) || (c >= 0xC0 && c <= 0x24F) || (c >= 0x1E00 && c <= 0x1EFF)) s = "latin";
      else if (c >= 0x600 && c <= 0x6FF) s = "arabic";
      else if (c >= 0x900 && c <= 0x97F) s = "devanagari";
      else if (c >= 0x980 && c <= 0x9FF) s = "bengali";
      else if (c >= 0x400 && c <= 0x4FF) s = "cyrillic";
      else if ((c >= 0x4E00 && c <= 0x9FFF) || (c >= 0x3040 && c <= 0x30FF) || (c >= 0xAC00 && c <= 0xD7AF)) s = "cjk";
      else if (c >= 0x0E00 && c <= 0x0E7F) s = "thai";
      else if (c >= 0x590 && c <= 0x5FF) s = "hebrew";
      else if (c >= 0x530 && c <= 0x58F) s = "armenian";
      else if (c >= 0x10A0 && c <= 0x10FF) s = "georgian";
      else if (c >= 0x1200 && c <= 0x137F) s = "ethiopic";
      else if (c >= 0x1780 && c <= 0x17FF) s = "khmer";
      else if (c >= 0x0E80 && c <= 0x0EFF) s = "lao";
      else if (c >= 0x1000 && c <= 0x109F) s = "myanmar";
      else if (c >= 0x0D80 && c <= 0x0DFF) s = "sinhala";
      else if (c >= 0x0B80 && c <= 0x0BFF) s = "tamil";
      else if (c >= 0x0C00 && c <= 0x0C7F) s = "telugu";
      else if (c >= 0x0D00 && c <= 0x0D7F) s = "malayalam";
      else if (c >= 0x0C80 && c <= 0x0CFF) s = "kannada";
      else if (c >= 0x0A80 && c <= 0x0AFF) s = "gujarati";
      else if (c >= 0x0A00 && c <= 0x0A7F) s = "gurmukhi";
      else if (c >= 0x370 && c <= 0x3FF) s = "greek";
      if (s) counts[s] = (counts[s] || 0) + 1;
    }
    let best = null, bestN = 0, total = 0;
    for (const [s, n] of Object.entries(counts)) { total += n; if (n > bestN) { best = s; bestN = n; } }
    return { script: best, letters: bestN, total };
  }
  function wrongScript(out, targetLang) {
    const want = LANG_SCRIPT[targetLang] || "latin";
    if (want !== "latin") return false;
    const { script, letters, total } = scriptOf(out);
    if (!script || total === 0) return false; // no letters — numbers/punctuation only, fine
    return script !== "latin" && letters > total * 0.5;
  }
  // MyMemory does NOT accept "auto" as a source language — it answers
  // "'AUTO' IS AN INVALID SOURCE LANGUAGE" — so guess the source from
  // the text's script instead. Latin-script text can't be guessed
  // reliably, so MyMemory is skipped for it (the Google services
  // handle auto-detect fine and run first anyway).
  const SCRIPT_LANG = {
    arabic: "ar", devanagari: "hi", bengali: "bn", cyrillic: "ru",
    cjk: "zh-CN", thai: "th", hebrew: "he", armenian: "hy",
    georgian: "ka", ethiopic: "am", khmer: "km", lao: "lo",
    myanmar: "my", sinhala: "si", tamil: "ta", telugu: "te",
    malayalam: "ml", kannada: "kn", gujarati: "gu", gurmukhi: "pa",
    greek: "el"
  };
  function detectSourceLang(text) {
    const { script, letters, total } = scriptOf(text);
    if (!script || letters < total * 0.5) return "";
    return SCRIPT_LANG[script] || "";
  }
  // Plain text of a translation box (no swap button, no "(already in …)" note).
  function boxPlainText(box) {
    const clone = box.cloneNode(true);
    clone.querySelectorAll("button").forEach(b => b.remove());
    return (clone.textContent || "").replace(/\s*\(already in [^)]+\)\s*$/i, "").trim();
  }
  // A box whose text is in the wrong script for the language it claims
  // to be (e.g. Hindi text in a box tagged English) is stale, even if
  // its language tag matches — it must be re-translated, not just shown.
  function boxWrongScript(box) {
    const lang = translationLang(box);
    if (!lang) return false;
    return wrongScript(boxPlainText(box), lang);
  }

  async function translateChunk(text, targetLang) {
    // Each attempt returns { out, detected } — the translated text and
    // the source language Google detected ("" when unknown).
    const attempts = [
      async () => {
        const url = "https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl="
          + encodeURIComponent(targetLang) + "&q=" + encodeURIComponent(text);
        const res = await fetch(url);
        if (!res.ok) throw new Error("clients5 HTTP " + res.status);
        const data = await res.json();
        // Response: [["translated text","detected-lang"], ...]
        const out = (Array.isArray(data) ? data.map(p => p[0]).join("") : "").trim();
        const detected = (Array.isArray(data) && data[0] && data[0][1]) || "";
        if (!out || /<html/i.test(out)) throw new Error("Empty clients5 result");
        return { out, detected };
      },
      async () => {
        const url = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl="
          + encodeURIComponent(targetLang) + "&dt=t&q=" + encodeURIComponent(text);
        const res = await fetch(url);
        if (!res.ok) throw new Error("Google translate HTTP " + res.status);
        const data = await res.json();
        const out = (data && data[0] ? data[0].map(s => s[0]).join("") : "").trim();
        const detected = (data && data[2]) || "";
        if (!out) throw new Error("Empty Google result");
        return { out, detected };
      },
      async () => {
        // MyMemory does NOT accept "auto" as a source language — it
        // answers "'AUTO' IS AN INVALID SOURCE LANGUAGE". Guess the
        // source from the text's script instead; skip MyMemory when
        // the script can't be guessed (Latin text — the Google
        // services above handle auto-detect and run first anyway).
        const src = detectSourceLang(text);
        if (!src) throw new Error("MyMemory needs a known source language");
        const url = "https://api.mymemory.translated.net/get?q="
          + encodeURIComponent(text) + "&langpair=" + src + "|" + encodeURIComponent(targetLang);
        const res = await fetch(url);
        const data = await res.json();
        const out = (data && data.responseData && data.responseData.translatedText || "").trim();
        if (!out || /MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(out)) throw new Error("MyMemory quota");
        return { out, detected: "" };
      }
    ];
    let lastErr = null;
    let fallback = "";
    for (const attempt of attempts) {
      try {
        const { out, detected } = await attempt();
        if (wrongScript(out, targetLang)) {
          // Right service, wrong script (e.g. Hindi back for English)
          // — remember it, but try the next service for a proper one.
          if (!fallback) fallback = out;
          throw new Error("Translation came back in the wrong script");
        }
        if (out.trim().toLowerCase() === text.trim().toLowerCase() && detected && detected !== targetLang && detected !== targetLang.split("-")[0]) {
          // The service just echoed the input instead of translating
          // it — this is what the dictionary endpoint does with
          // Romanized text like Banglish ("kemon acho" comes back
          // unchanged, detected as Bengali). Try the next service,
          // which translates transliterated text properly.
          if (!fallback) fallback = out;
          throw new Error("Service returned the input unchanged");
        }
        return out;
      } catch (e) { lastErr = e; }
    }
    // Every service gave the wrong script, echoed the input, or failed:
    // show the best result we got rather than an error box.
    if (fallback) return fallback;
    throw lastErr || new Error("Translation failed. Check your connection and try again.");
  }

  // ---------- WhatsApp DOM helpers ----------
  function getChatTitle() {
    // Header of the open conversation
    const header = document.querySelector('[data-testid="conversation-header"]')
      || document.querySelector("#main header");
    if (!header) return "";
    const titled = header.querySelector("[title]");
    // Prefer the main title span (first [title] in the header is usually the name)
    const spans = header.querySelectorAll("span[title], div[title]");
    for (const el of spans) {
      const t = (el.getAttribute("title") || "").trim();
      if (t && el.closest("div")) return t;
    }
    return (titled ? titled.getAttribute("title") : "") || header.textContent.trim().slice(0, 60);
  }

  // The message's OWN text element — NOT the quoted text.
  // A swipe-reply (quoted) message contains TWO texts: the quoted
  // original in a small quote box at the top, and the reply itself
  // underneath. The old code used querySelector(".selectable-text"),
  // which returns the FIRST match — the quoted text — so a reply was
  // "translated" as its quoted text, and the translation box was
  // inserted inside the quote where it couldn't be seen. That is why
  // only new single texts translated and replies didn't.
  function getOwnTextEl(msgEl) {
    // Modern WhatsApp: [data-testid="msg-text"] is the main text
    // container and does not include the quoted message.
    const main = msgEl.querySelector('[data-testid="msg-text"]');
    if (main) return main;
    // Fallback: all .selectable-text spans except ones inside a quoted
    // block — the reply's own text is the last one left.
    const all = Array.from(msgEl.querySelectorAll(".selectable-text, .copyable-text .selectable-text"));
    const own = all.filter(el => !el.closest('[data-testid="quoted-message"], [class*="quoted"], [class*="Quoted"]'));
    if (own.length) return own[own.length - 1];
    return msgEl.querySelector(".selectable-text")
      || msgEl.querySelector(".copyable-text")
      || msgEl;
  }

  // Every text fragment of the message's OWN text, in order.
  // WhatsApp can split one message into several elements — a linkified
  // number, a date line, a link preview each get their own — so
  // reading only the first [data-testid="msg-text"] can return just a
  // fragment (e.g. only "2026-11-25 49" from a three-line message),
  // and the translation then looks broken or "already in English".
  // Fragments nested inside another fragment are skipped, so nothing
  // is read twice; quoted text is never included.
  function ownTextFragments(msgEl) {
    const cands = Array.from(msgEl.querySelectorAll('[data-testid="msg-text"], .selectable-text'))
      .filter(el => !el.closest('[data-testid="quoted-message"], [class*="quoted"], [class*="Quoted"]'));
    return cands.filter(el => !cands.some(other => other !== el && other.contains(el)));
  }

  // ---------- stickers ----------
  // A sticker is an image, not text — but WhatsApp sometimes attaches
  // a caption to it, and the sticker image itself can carry a label
  // (alt / aria-label / title) with real words in it, e.g. the "الله"
  // calligraphy. Translate a sticker only when it actually contains
  // known words or a sentence; a wordless sticker gets no button, no
  // box and no error.
  function stickerImg(msgEl) {
    return msgEl.querySelector('[data-testid="sticker"]')
      || msgEl.querySelector('img[alt="Sticker" i]')
      || msgEl.querySelector('img[data-testid*="sticker" i]');
  }
  function isSticker(msgEl) { return !!stickerImg(msgEl); }
  function stickerText(msgEl) {
    const parts = [];
    msgEl.querySelectorAll("img").forEach(img => {
      for (const a of ["alt", "aria-label", "title"]) {
        const v = (img.getAttribute(a) || "").trim();
        // The generic "Sticker" label is not a word in the sticker.
        if (v && !/^sticker$/i.test(v)) parts.push(v);
      }
    });
    // A caption typed with the sticker shows up as normal message text.
    const caption = ownTextFragments(msgEl).map(el => (el.innerText || "").trim()).filter(Boolean).join("\n");
    if (caption) parts.push(caption);
    return parts.join(" ").trim();
  }
  function hasKnownWords(text) {
    // At least one word of 2+ letters in any script — emoji,
    // punctuation and numbers alone do not count.
    return /\p{L}{2,}/u.test(text || "");
  }

  function getMessageText(msgEl) {
    // A sticker is an image, not text: translate it only when it
    // carries known words — a caption, or a label on the image itself
    // (e.g. the "الله" calligraphy). Otherwise there is nothing to
    // translate, and trying just fails and shows a useless error.
    if (isSticker(msgEl)) return stickerText(msgEl);
    // WhatsApp renders text in .selectable-text / .copyable-text spans.
    // Use the message's OWN text — never the quoted text at the top
    // of a swipe-reply — and ALL of it, not just the first fragment.
    const fragText = ownTextFragments(msgEl)
      .map(el => (el.innerText || "").trim())
      .filter(Boolean)
      .join("\n");
    // Cross-check against the whole bubble. WhatsApp sometimes renders
    // the real text outside [data-testid="msg-text"] / .selectable-text
    // (a linkified number or date gets its own element), so the
    // fragments can come back as just a date/number fragment — e.g.
    // only "49 2026-11-25" from a three-line Arabic message — and the
    // translation then looks broken or "already in English". If the
    // bubble's full text has real words the fragments missed, trust
    // the bubble instead.
    const junk = new Set();
    msgEl.querySelectorAll(".wa-tr-btn, .wa-tr-translation, .wa-tr-error, [data-testid='quoted-message'], [class*='quoted'], [class*='Quoted']").forEach(el => {
      (el.innerText || "").split("\n").forEach(l => { const t = l.trim(); if (t) junk.add(t); });
    });
    let lines = (msgEl.innerText || "").split("\n").map(l => l.trim()).filter(l => l && !junk.has(l));
    // Trailing WhatsApp timestamp on the last line, e.g. "3:11 PM".
    if (lines.length) lines[lines.length - 1] = lines[lines.length - 1].replace(/\s*\d{1,2}:\d{2}\s?(AM|PM)\s*$/i, "").trim();
    lines = lines.filter(Boolean);
    // Leading sender-name line in a 1:1 chat (the name is the chat title).
    const title = getChatTitle();
    if (title && lines.length > 1 && lines[0] === title) lines.shift();
    const bubble = lines.join("\n");
    const letters = s => (s.match(/\p{L}/gu) || []).length;
    if (bubble && letters(bubble) > letters(fragText) + 5) return bubble;
    if (fragText) return fragText;
    const el = getOwnTextEl(msgEl);
    if (el && el !== msgEl) return (el.innerText || "").trim();
    return bubble;
  }

  function getMessageTextEl(msgEl) {
    // Insert the translation under the LAST text fragment, so it sits
    // under the whole message instead of in the middle of it.
    // For a sticker, the translation goes right under the sticker image.
    if (isSticker(msgEl)) {
      const img = stickerImg(msgEl);
      if (img) return img;
    }
    const frags = ownTextFragments(msgEl);
    if (frags.length) return frags[frags.length - 1];
    return getOwnTextEl(msgEl);
  }

  // Insert a translation box under a message. When the message has no
  // text element of its own (a voice note, a textless message),
  // getMessageTextEl returns the container itself — inserting "after"
  // it would put the box OUTSIDE the container as a sibling, where
  // the "existing box" check never finds it, so every tap adds another
  // identical box. In that case append inside the container instead.
  function insertBoxUnder(msgEl, box) {
    const textEl = getMessageTextEl(msgEl);
    if (textEl && textEl !== msgEl && textEl.parentNode) textEl.parentNode.insertBefore(box, textEl.nextSibling);
    else msgEl.appendChild(box);
  }

  function isOutgoing(msgEl) {
    // 1. message-out / message-in class markers, on the message, its
    //    children or an ancestor (WhatsApp changes these names often,
    //    so check all three places).
    const allClasses = [msgEl, msgEl.parentElement].map(el => (el && el.className) || "").join(" ");
    if (/message-out/.test(allClasses)) return true;
    if (/message-in/.test(allClasses)) return false;
    if (msgEl.querySelector('[class*="message-out"]') || msgEl.closest('[class*="message-out"]')) return true;
    if (msgEl.querySelector('[class*="message-in"]') || msgEl.closest('[class*="message-in"]')) return false;
    // 2. Bubble colour — the reliable marker in both themes:
    //    outgoing green: light #d9fdd3 (217,253,211), dark #005c4b (0,92,75)
    //    incoming: light white, dark #202c33 (32,44,51)
    let el = msgEl.querySelector(".selectable-text") || msgEl;
    for (let i = 0; i < 5 && el; i++) {
      let bg = "";
      try { bg = getComputedStyle(el).backgroundColor || ""; } catch (_) {}
      if (bg && bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent") {
        if (/0,\s*92,\s*75|217,\s*253,\s*211|0,\s*168,\s*132/.test(bg)) return true;
        if (/32,\s*44,\s*51|255,\s*255,\s*255/.test(bg)) return false;
      }
      el = el.parentElement;
    }
    // 3. Position fallback: a bubble on the right half of the chat is mine.
    const panel = document.querySelector('[data-testid="conversation-panel-messages"]') || document.querySelector("#main");
    const textEl = getOwnTextEl(msgEl);
    if (panel && textEl) {
      const pr = panel.getBoundingClientRect();
      const tr = textEl.getBoundingClientRect();
      return tr.left > pr.left + pr.width * 0.45;
    }
    return false;
  }

  // Button placement, done purely from where the bubble actually is
  // on screen — no reliance on WhatsApp's class names or colours,
  // which is why the old version kept putting my messages' button
  // on the right, cut off at the edge.
  //   bubble on the right half of the chat  -> button on its LEFT
  //   bubble on the left half of the chat   -> button on its RIGHT
  // Runs on every scan, so a button that was placed wrong (or before
  // WhatsApp finished laying the chat out) gets corrected.
  function positionButton(msgEl, btn) {
    // The button now sits UNDER the bubble (not beside it), so there
    // is no left/right positioning to do — that beside-bubble position
    // is what overlapped WhatsApp's own round hover button. All this
    // does now is work out which side the bubble is on, so the text
    // aligns under it (right for my messages, left for theirs).
    const panel = document.querySelector('[data-testid="conversation-panel-messages"]') || document.querySelector("#main");
    const textEl = getOwnTextEl(msgEl);
    if (!panel || !textEl) return;
    const pr = panel.getBoundingClientRect();
    const tr = textEl.getBoundingClientRect();
    const onRight = tr.left > pr.left + pr.width * 0.45;
    btn.style.left = "";
    btn.style.right = "";
    msgEl.classList.toggle("wa-tr-outgoing", onRight);
    msgEl.classList.toggle("wa-tr-incoming", !onRight);
  }
  function fixButtonSide(msgEl, btn) { positionButton(msgEl, btn); }

  function findMessages() {
    // Modern WhatsApp Web: [data-testid="msg-container"].
    // Older / fallback: .message-in / .message-out rows.
    let list = Array.from(document.querySelectorAll('[data-testid="msg-container"]'));
    if (!list.length) {
      list = Array.from(document.querySelectorAll(".message-in, .message-out"));
    }
    // Stickers only count when they carry known words — a wordless
    // sticker gets no Translate button and no auto-translation.
    // Voice messages have no text to translate, so they get no
    // Translate button (see isVoiceMessage).
    return list.filter(el => !isVoiceMessage(el) && (isSticker(el) ? hasKnownWords(stickerText(el)) : getMessageText(el).length > 1));
  }

  function findInputBox() {
    return document.querySelector('#main footer div[contenteditable="true"][data-testid="conversation-compose-box-input"]')
      || document.querySelector('div[contenteditable="true"][data-testid="conversation-compose-box-input"]')
      || document.querySelector('#main footer div[contenteditable="true"]')
      || document.querySelector('#main div[contenteditable="true"][data-tab="10"]')
      || document.querySelector('footer div[contenteditable="true"]')
      || document.querySelector('div[contenteditable="true"][data-tab="10"]');
  }

  function findFooter() {
    return document.querySelector('[data-testid="conversation-compose-box"]')
      || document.querySelector("#main footer")
      || document.querySelector("footer");
  }

  // ---------- one-click translate on a message ----------
  function ensureTranslateButton(msgEl) {
    if (msgEl.querySelector(":scope > .wa-tr-btn") || msgEl.dataset.waTrBtn) return;
    if (!chatEnabled()) return;
    msgEl.dataset.waTrBtn = "1";
    msgEl.classList.add("wa-tr-msg");
    // Beside-bubble button goes right for incoming, left for outgoing
    msgEl.classList.toggle("wa-tr-outgoing", isOutgoing(msgEl));
    msgEl.classList.toggle("wa-tr-incoming", !isOutgoing(msgEl));

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "wa-tr-btn";
    btn.textContent = "Translate";
    btn.title = "Translate this message";
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      toggleTranslation(msgEl, btn);
    });
    msgEl.appendChild(btn);
    fixButtonSide(msgEl, btn);
  }

  function removeTranslateButton(msgEl) {
    const btn = msgEl.querySelector(":scope > .wa-tr-btn");
    if (btn) btn.remove();
    delete msgEl.dataset.waTrBtn;
  }

  // A translation box remembers which language it was translated into.
  // If you change your language (e.g. English -> Bengali), a box made
  // in the old language is stale: it must be re-translated, not just
  // shown again. That is why translations stayed English after the
  // user picked Bengali.
  function translationLang(box) { return box && box.dataset ? (box.dataset.waTrLang || "") : ""; }
  function clearAllTranslations() {
    document.querySelectorAll(".wa-tr-translation, .wa-tr-error").forEach(el => el.remove());
    document.querySelectorAll("[data-wa-tr-auto]").forEach(el => {
      delete el.dataset.waTrAuto; delete el.dataset.waTrAutoTries; delete el.dataset.waTrAutoLast;
    });
    document.querySelectorAll(".wa-tr-btn").forEach(b => { b.textContent = "Translate"; });
    previewFor = ""; previewTranslated = "";
  }

  // Fill a translation box with its text. When the text is already in
  // the target language (e.g. an English message when My language is
  // English), the box would just repeat the message — so a swap button
  // is added beside it: one tap translates THIS message only to the
  // other language (the chat language), and tapping it again swaps
  // back. A box the user swapped is marked waTrSwapped so the
  // auto-translate / stale-language logic never silently reverts it.
  function renderTranslationBox(box, original, text, lang) {
    box.dataset.waTrLang = lang;
    if (lang !== settings.myLang) box.dataset.waTrSwapped = "1";
    else delete box.dataset.waTrSwapped;
    box.textContent = "";
    const span = document.createElement("span");
    span.textContent = text;
    box.appendChild(span);
    const already = text.trim().toLowerCase() === original.trim().toLowerCase();
    const other = lang === settings.myLang ? settings.partnerLang : settings.myLang;
    if ((already || lang !== settings.myLang) && other && other !== lang) {
      if (already) span.textContent = text + "  (already in " + langName(lang) + ")";
      const swap = document.createElement("button");
      swap.type = "button";
      swap.className = "wa-tr-swap";
      swap.textContent = "⇄ " + langName(other);
      swap.title = "Translate this message to " + langName(other) + " instead";
      swap.addEventListener("click", async (ev) => {
        ev.stopPropagation();
        ev.preventDefault();
        const target = box.dataset.waTrLang === settings.myLang ? settings.partnerLang : settings.myLang;
        swap.disabled = true;
        swap.textContent = "Translating…";
        try {
          const t2 = await translateText(original, target);
          renderTranslationBox(box, original, t2, target);
        } catch (e) {
          swap.disabled = false;
          swap.textContent = "⇄ " + langName(target);
        }
      });
      box.appendChild(swap);
    }
  }

  async function toggleTranslation(msgEl, btn) {
    // Only a translation under the reply's own text counts — ignore a
    // box stuck inside the quoted part (old bug).
    let existing = Array.from(msgEl.querySelectorAll(".wa-tr-translation"))
      .find(el => !el.closest('[data-testid="quoted-message"], [class*="quoted"]'));
    if (existing && (translationLang(existing) !== settings.myLang || boxWrongScript(existing)) && !existing.dataset.waTrSwapped) {
      // Stale language, wrong script (e.g. Hindi text in a box tagged
      // English), or no language tag at all (a box made by a version
      // before v1.21) — re-translate instead of showing the old one.
      // A box the user deliberately swapped to the other language is
      // never removed here — tapping Translate just shows/hides it.
      existing.remove();
      existing = null;
      delete msgEl.dataset.waTrAuto; delete msgEl.dataset.waTrAutoTries; delete msgEl.dataset.waTrAutoLast;
    }
    if (existing) {
      existing.classList.toggle("wa-tr-hidden");
      btn.textContent = existing.classList.contains("wa-tr-hidden") ? "Translate" : "Hide translation";
      return;
    }
    const original = getMessageText(msgEl);
    if (!original) return;
    const key = original.slice(0, 80) + "|" + msgEl.dataset.waTrBtn;
    if (translating.has(key)) return;
    translating.add(key);
    // A previous failed attempt must not linger — remove its error
    // box now, so a retry starts clean.
    msgEl.querySelectorAll(".wa-tr-error").forEach(el => el.remove());
    btn.disabled = true;
    btn.textContent = "Translating…";
    try {
      const translated = await translateText(original, settings.myLang);
      msgEl.querySelectorAll(".wa-tr-error").forEach(el => el.remove());
      const box = document.createElement("div");
      box.className = "wa-tr-translation" + (isOutgoing(msgEl) ? " wa-tr-out" : " wa-tr-in");
      // Insert directly under the original text
      insertBoxUnder(msgEl, box);
      renderTranslationBox(box, original, translated, settings.myLang);
      btn.textContent = "Hide translation";
    } catch (e) {
      // The error box is deliberately NOT a .wa-tr-translation: if it
      // were, the next tap would just show/hide it instead of
      // retrying, and auto-translate would think the message is done.
      const box = document.createElement("div");
      box.className = "wa-tr-error";
      box.textContent = "Couldn’t translate — tap Translate to try again.";
      insertBoxUnder(msgEl, box);
      btn.textContent = "Translate";
    } finally {
      btn.disabled = false;
      translating.delete(key);
    }
  }

  async function autoTranslateMessage(msgEl) {
    if (isOutgoing(msgEl)) return false; // auto-translate incoming only
    // A translation box stuck inside the quote (from the old bug) does
    // not count — only a box under the reply's own text counts.
    const existingOwn = Array.from(msgEl.querySelectorAll(".wa-tr-translation"))
      .find(el => !el.closest('[data-testid="quoted-message"], [class*="quoted"]'));
    if (existingOwn) {
      if (existingOwn.dataset.waTrSwapped) return true; // user swapped this message to the other language — leave it alone
      if (translationLang(existingOwn) !== settings.myLang || boxWrongScript(existingOwn)) {
        existingOwn.remove(); // stale language, wrong script, or no tag (pre-v1.21 box) — re-translate below
        delete msgEl.dataset.waTrAuto; delete msgEl.dataset.waTrAutoTries; delete msgEl.dataset.waTrAutoLast;
      } else {
        return true;
      }
    }
    const original = getMessageText(msgEl);
    if (!original) return false;
    try {
      const translated = await translateText(original, settings.myLang);
      if (!translated || translated.trim().toLowerCase() === original.trim().toLowerCase()) return true; // already in your language — nothing to do
      const box = document.createElement("div");
      box.className = "wa-tr-translation wa-tr-in wa-tr-auto";
      box.dataset.waTrLang = settings.myLang;
      box.textContent = translated;
      insertBoxUnder(msgEl, box);
      return true;
    } catch (e) {
      logAutoSend("auto-translate incoming failed:", e && e.message);
      return false; // caller retries later — do NOT mark it done
    }
  }

  function langName(code) {
    const list = window.WA_TRANSLATOR_LANGS || [];
    const found = list.find(([c]) => c === code);
    return found ? found[1] : code;
  }
  // Two-letter code for the swap button, e.g. "EN", "AR".
  function langCode2(code) {
    if (code === "bn-Latn") return "BL"; // Banglish, so it differs from Bengali (BN)
    return (code || "").split("-")[0].slice(0, 2).toUpperCase();
  }

  // ---------- translate before sending ----------
  // The old compose bar (language label + Translate button under the
  // box) is gone, and so is the swap button that briefly sat under the
  // box — the swap button now lives up in the header bar with the
  // other controls (see ensureControlBar). Auto-translate before
  // sending still runs silently in the background (setupAutoSend),
  // so Enter still sends translated.

  // ---------- floating menu bar (like the user's second screenshot) ----------
  // Dark pill: green "TRANSLATION ON" / grey "TRANSLATION OFF",
  // a smooth toggle, a settings gear and a translate-all button.
  // No emoji — clean SVG icons only. Icons are built with DOM APIs
  // (createElementNS), never innerHTML, so reviewers see no unsafe
  // HTML insertion.
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function svgIcon(shapes) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    for (const [tag, attrs] of shapes) {
      const child = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [k, v] of Object.entries(attrs)) child.setAttribute(k, v);
      svg.appendChild(child);
    }
    return svg;
  }
  const GEAR_SHAPES = [
    ["circle", { cx: "12", cy: "12", r: "3" }],
    ["path", { d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" }]
  ];
  const LANG_SHAPES = [
    ["path", { d: "M5 8l6 6" }],
    ["path", { d: "M4 14l6-6 2-3" }],
    ["path", { d: "M2 5h12" }],
    ["path", { d: "M7 2h1" }],
    ["path", { d: "M22 22l-5-10-5 10" }],
    ["path", { d: "M14 18h6" }]
  ];
  const SWAP_SHAPES = [
    ["path", { d: "M8 3L4 7l4 4" }],
    ["path", { d: "M4 7h16" }],
    ["path", { d: "M16 21l4-4-4-4" }],
    ["path", { d: "M20 17H4" }]
  ];

  function updateControlBar() {
    const bar = document.querySelector(".wa-tr-bar");
    if (!bar) return;
    const enabled = chatEnabled();
    bar.classList.toggle("wa-tr-bar-off", !enabled);
    const logo = bar.querySelector(".wa-tr-bar-logo");
    if (logo) {
      logo.title = enabled ? "Translation on — click to turn off for this chat" : "Translation off — click to turn on for this chat";
      logo.setAttribute("aria-pressed", enabled ? "true" : "false");
    }
    const swap = bar.querySelector(".wa-tr-bar-swap");
    if (swap) {
      swap.title = "Swap languages (" + langName(settings.myLang) + " ⇄ " + langName(settings.partnerLang) + ")";
      // Left code = My language, right code = Chat language.
      const codes = swap.querySelectorAll(".wa-tr-bar-swap-code");
      if (codes.length === 2) {
        codes[0].textContent = langCode2(settings.myLang);
        codes[1].textContent = langCode2(settings.partnerLang);
      }
    }
  }

  function ensureControlBar() {
    const header = document.querySelector('[data-testid="conversation-header"]')
      || document.querySelector("#main header");
    const existing = document.querySelector(".wa-tr-bar");
    if (existing) {
      // Move it into the header if it ended up elsewhere (e.g. after a
      // WhatsApp re-render) — the marked area is in the header, just
      // left of the video / search icons.
      if (header && existing.parentElement !== header) {
        const last = header.lastElementChild;
        if (last) header.insertBefore(existing, last);
        else header.appendChild(existing);
        existing.classList.remove("wa-tr-bar-floating");
      }
      updateControlBar();
      return;
    }
    const bar = document.createElement("div");
    bar.className = "wa-tr-bar";
    // The logo IS the on/off switch: click it to toggle translation
    // for this chat. On = full green logo, off = grey-green logo.
    // Built with DOM APIs, not innerHTML.
    const logoBtn = el("button", "wa-tr-bar-logo");
    logoBtn.type = "button";
    logoBtn.title = "Translation on — click to turn off for this chat";
    const logoImg = el("img");
    logoImg.src = chrome.runtime.getURL("icons/icon48.png");
    logoImg.alt = "WhatsApp Translator";
    logoBtn.appendChild(logoImg);
    bar.appendChild(logoBtn);
    bar.appendChild(el("span", "wa-tr-bar-divider"));
    const allBtn = el("button", "wa-tr-bar-icon wa-tr-bar-all");
    allBtn.type = "button";
    allBtn.title = "Translate all visible messages";
    allBtn.appendChild(svgIcon(LANG_SHAPES));
    bar.appendChild(allBtn);
    const swapBtn = el("button", "wa-tr-bar-swap");
    swapBtn.type = "button";
    swapBtn.title = "Swap languages";
    swapBtn.appendChild(el("span", "wa-tr-bar-swap-code", langCode2(settings.myLang)));
    swapBtn.appendChild(svgIcon(SWAP_SHAPES));
    swapBtn.appendChild(el("span", "wa-tr-bar-swap-code", langCode2(settings.partnerLang)));
    bar.appendChild(swapBtn);
    const settingsBtn = el("button", "wa-tr-bar-icon wa-tr-bar-settings");
    settingsBtn.type = "button";
    settingsBtn.title = "Translation settings";
    settingsBtn.appendChild(svgIcon(GEAR_SHAPES));
    bar.appendChild(settingsBtn);

    logoBtn.addEventListener("click", async () => {
      await saveChatSetting("enabled", !chatEnabled());
      updateControlBar();
      refreshChatState();
    });
    settingsBtn.addEventListener("click", () => {
      // Gear toggles the dropdown panel (click again to close it)
      if (document.querySelector(".wa-tr-settings-backdrop")) closeSettingsPanel();
      else openSettingsPanel();
    });
    allBtn.addEventListener("click", async () => {
      for (const m of findMessages()) {
        if (m.querySelector(".wa-tr-translation")) continue;
        const btn = m.querySelector(":scope > .wa-tr-btn");
        if (btn) await toggleTranslation(m, btn);
      }
    });
    swapBtn.addEventListener("click", async (ev) => {
      const btn = ev.currentTarget;
      btn.classList.add("wa-tr-swapping");
      setTimeout(() => btn.classList.remove("wa-tr-swapping"), 300);
      const oldMy = settings.myLang;
      const oldPartner = settings.partnerLang;
      await saveChatSetting("myLang", oldPartner);
      await saveChatSetting("partnerLang", oldMy);
      // The cached send-preview was for the old direction — drop it
      // and prepare a fresh one for the new direction.
      previewFor = "";
      previewTranslated = "";
      previewScheduledFor = null;
      clearAllTranslations();
      refreshChatState();
      schedulePreview();
    });
    if (header) {
      // Insert just before the header's last child (the video / search /
      // menu icons) — that is the yellow-marked empty area.
      const last = header.lastElementChild;
      if (last) header.insertBefore(bar, last);
      else header.appendChild(bar);
    } else {
      const main = document.querySelector("#main");
      if (!main) return;
      if (getComputedStyle(main).position === "static") main.style.position = "relative";
      bar.classList.add("wa-tr-bar-floating");
      main.appendChild(bar);
    }
    updateControlBar();
  }

  // ---------- in-page Translation Settings panel (like the screenshot) ----------
  function fillLangOptions(select, selected) {
    for (const [code, name] of (window.WA_TRANSLATOR_LANGS || [])) {
      const opt = document.createElement("option");
      opt.value = code;
      opt.textContent = name;
      if (code === selected) opt.selected = true;
      select.appendChild(opt);
    }
  }
  function toggleRow(labelText) {
    const row = el("div", "wa-tr-settings-row");
    row.appendChild(el("label", null, labelText));
    const toggle = el("label", "wa-tr-settings-toggle");
    const input = el("input");
    input.type = "checkbox";
    toggle.appendChild(input);
    toggle.appendChild(el("span", "wa-tr-settings-slider"));
    row.appendChild(toggle);
    return { row, input };
  }
  // Document listeners that close the panel (added while it is open,
  // removed when it closes — see closeSettingsPanel).
  let settingsDocClick = null;
  let settingsDocKey = null;
  function openSettingsPanel() {
    closeSettingsPanel();
    const backdrop = document.createElement("div");
    backdrop.className = "wa-tr-settings-backdrop";
    // Built with DOM APIs, not innerHTML.
    const panel = el("div", "wa-tr-settings-panel");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Translation Settings");
    const head = el("div", "wa-tr-settings-head");
    head.appendChild(el("h2", null, "Translation Settings"));
    const closeBtn = el("button", "wa-tr-settings-close", "×");
    closeBtn.type = "button";
    closeBtn.title = "Close";
    head.appendChild(closeBtn);
    panel.appendChild(head);
    const enabledRow = toggleRow("Enable translation for this chat");
    enabledRow.input.id = "wa-tr-set-enabled";
    panel.appendChild(enabledRow.row);
    const partnerRow = el("div", "wa-tr-settings-row");
    partnerRow.appendChild(el("label", null, "Chat language"));
    const partnerSelect = el("select");
    partnerSelect.id = "wa-tr-set-partner";
    fillLangOptions(partnerSelect, settings.partnerLang);
    partnerRow.appendChild(partnerSelect);
    panel.appendChild(partnerRow);
    const swapRow = el("div", "wa-tr-swap-row");
    const swapBtn = el("button", "wa-tr-swap-btn");
    swapBtn.type = "button";
    swapBtn.id = "wa-tr-set-swap";
    swapBtn.title = "Swap languages";
    swapBtn.appendChild(svgIcon(SWAP_SHAPES));
    swapRow.appendChild(swapBtn);
    panel.appendChild(swapRow);
    const myRow = el("div", "wa-tr-settings-row");
    myRow.appendChild(el("label", null, "My language"));
    const mySelect = el("select");
    mySelect.id = "wa-tr-set-my";
    fillLangOptions(mySelect, settings.myLang);
    myRow.appendChild(mySelect);
    panel.appendChild(myRow);
    const autoRow = toggleRow("Automatically translate incoming messages");
    autoRow.input.id = "wa-tr-set-auto";
    panel.appendChild(autoRow.row);
    const autosendRow = el("div", "wa-tr-settings-row");
    const autosendText = el("div", "wa-tr-settings-text");
    autosendText.appendChild(el("label", null, "Automatically translate my messages before sending"));
    autosendText.appendChild(el("p", null, "Your message is translated and sent right away, so you won't see the translation before it goes out. The original stays under the sent message."));
    autosendRow.appendChild(autosendText);
    const autosendToggle = el("label", "wa-tr-settings-toggle");
    const autosendInput = el("input");
    autosendInput.type = "checkbox";
    autosendInput.id = "wa-tr-set-autosend";
    autosendToggle.appendChild(autosendInput);
    autosendToggle.appendChild(el("span", "wa-tr-settings-slider"));
    autosendRow.appendChild(autosendToggle);
    panel.appendChild(autosendRow);
    const bugRow = el("div", "wa-tr-settings-row");
    const bugLink = el("a", "wa-tr-bug-link", "Report a bug");
    bugLink.href = "#";
    bugLink.addEventListener("click", (e) => {
      e.preventDefault();
      window.open(chrome.runtime.getURL("options.html") + "#bug-report", "_blank");
      closeSettingsPanel();
    });
    bugRow.appendChild(bugLink);
    panel.appendChild(bugRow);
    backdrop.appendChild(panel);
    document.body.appendChild(backdrop);

    enabledRow.input.checked = chatEnabled();
    autoRow.input.checked = !!settings.autoTranslate;
    autosendInput.checked = !!settings.autoSendTranslate;

    // Every change here saves to THIS chat only — other chats keep
    // their own languages and toggles.
    enabledRow.input.addEventListener("change", async (e) => {
      await saveChatSetting("enabled", e.target.checked);
      updateControlBar();
      refreshChatState();
    });
    partnerSelect.addEventListener("change", async (e) => {
      await saveChatSetting("partnerLang", e.target.value);
      refreshChatState();
    });
    mySelect.addEventListener("change", async (e) => {
      await saveChatSetting("myLang", e.target.value);
      clearAllTranslations(); // old-language boxes must not stay — re-translate everything to the new language
      refreshChatState();
    });
    swapBtn.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.classList.add("wa-tr-swapping");
      setTimeout(() => btn.classList.remove("wa-tr-swapping"), 300);
      const oldMy = settings.myLang;
      const oldPartner = settings.partnerLang;
      await saveChatSetting("myLang", oldPartner);
      await saveChatSetting("partnerLang", oldMy);
      mySelect.value = oldPartner;
      partnerSelect.value = oldMy;
      clearAllTranslations(); // languages swapped — old translations are in the wrong language now
      refreshChatState();
    });
    autoRow.input.addEventListener("change", async (e) => {
      await saveChatSetting("autoTranslate", e.target.checked);
      refreshChatState();
    });
    autosendInput.addEventListener("change", async (e) => {
      await saveChatSetting("autoSendTranslate", e.target.checked);
      refreshChatState();
    });
    closeBtn.addEventListener("click", closeSettingsPanel);
    // The backdrop is pointer-events:none (so the chat stays scrollable
    // while the panel is open), so "click outside to close" lives on
    // the document instead. Clicks inside the panel or on the header
    // bar are ignored here — the gear button toggles the panel itself.
    settingsDocClick = (e) => {
      if (e.target.closest && e.target.closest(".wa-tr-settings-panel, .wa-tr-bar")) return;
      closeSettingsPanel();
    };
    settingsDocKey = (e) => { if (e.key === "Escape") closeSettingsPanel(); };
    document.addEventListener("click", settingsDocClick, true);
    document.addEventListener("keydown", settingsDocKey, true);
  }
  function closeSettingsPanel() {
    const b = document.querySelector(".wa-tr-settings-backdrop");
    if (b) b.remove();
    if (settingsDocClick) {
      document.removeEventListener("click", settingsDocClick, true);
      document.removeEventListener("keydown", settingsDocKey, true);
      settingsDocClick = null;
      settingsDocKey = null;
    }
  }

  // ---------- auto-translate before sending ----------
  // When enabled: Enter / Send translates your text first, sends the
  // translation, and the original stays under the sent message.
  let pendingAutoSend = null; // { original, translated }
  let autoSendBusy = false;
  let autoSendBypass = false;

  function normText(s) {
    return (s || "").replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\u00A0/g, " ").trim();
  }

  function maybeAttachOriginal(msgEl) {
    if (!pendingAutoSend || !isOutgoing(msgEl)) return;
    if (msgEl.querySelector(".wa-tr-translation")) return;
    const text = getMessageText(msgEl);
    if (!text || normText(text) !== normText(pendingAutoSend.translated)) return;
    const box = document.createElement("div");
    box.className = "wa-tr-translation wa-tr-out";
    box.textContent = pendingAutoSend.original;
    const textEl = getMessageTextEl(msgEl);
    if (textEl && textEl.parentNode) textEl.parentNode.insertBefore(box, textEl.nextSibling);
    else msgEl.appendChild(box);
    pendingAutoSend = null;
  }

  function logAutoSend(...args) { try { console.log("[WA-Translator] auto-send:", ...args); } catch (_) {} }

  // Find WhatsApp's real Send button, however the current build marks it.
  function findSendButton() {
    // Current WhatsApp Web uses data-icon="wds-ic-send-filled" (older builds
    // used data-icon="send" or data-testid="send"), wrapped in <button> or [role="button"].
    const root = document.querySelector("#main footer") || document.querySelector("#main") || document;
    const el = root.querySelector('[data-icon="wds-ic-send-filled"]')
      || root.querySelector('span[data-icon="wds-ic-send-filled"]')
      || root.querySelector('[data-icon="send"]')
      || root.querySelector('span[data-icon="send"]')
      || root.querySelector('[data-testid="send"]')
      || root.querySelector('button[aria-label="Send"]')
      || root.querySelector('[role="button"][aria-label="Send"]')
      || root.querySelector('[aria-label="Send"]');
    if (!el) return null;
    return el.closest ? (el.closest('button, [role="button"]') || el) : el;
  }
  function isSendButtonTarget(target) {
    const el = target && target.nodeType === 3 ? target.parentElement : target;
    if (!el || !el.closest) return false;
    return !!el.closest(
      '[data-icon="wds-ic-send-filled"], [data-icon="send"], [data-testid="send"], button[aria-label="Send"], [role="button"][aria-label="Send"], [aria-label="Send"]'
    );
  }

  // Small hint under the input box, e.g. "Translated — press Enter again to send".
  function showAutoSendHint(text) {
    let hint = document.querySelector(".wa-tr-autosend-hint");
    if (!hint) {
      hint = document.createElement("div");
      hint.className = "wa-tr-autosend-hint";
      const footer = findFooter();
      if (footer && footer.parentNode) footer.parentNode.insertBefore(hint, footer.nextSibling);
      else document.body.appendChild(hint);
    }
    hint.textContent = text;
    hint.classList.add("wa-tr-show");
    clearTimeout(hint._timer);
    hint._timer = setTimeout(() => hint.classList.remove("wa-tr-show"), 4000);
  }

  // Click the Send button (polls until Lexical renders/enables it) and
  // verify the compose box actually cleared so we know it truly sent.
  function clickSendButton() {
    return new Promise((resolve) => {
      let timer = null;
      let tries = 0;
      let clicked = false;
      let postClickChecks = 0;
      const check = () => {
        tries++;
        const input = findInputBox();
        const hasText = input && normText(input.innerText || input.textContent).length > 0;

        if (clicked) {
          postClickChecks++;
          if (!hasText) {
            clearInterval(timer);
            autoSendBypass = false;
            autoSendBusy = false;
            resolve(true);
            return;
          }
          if (postClickChecks === 4) {
            const btnRetry = findSendButton();
            if (btnRetry && !btnRetry.disabled && btnRetry.getAttribute("aria-disabled") !== "true") {
              btnRetry.click();
            }
          }
          if (postClickChecks >= 7) {
            clearInterval(timer);
            if (input) {
              const ev = new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true });
              input.dispatchEvent(ev);
            }
            setTimeout(() => {
              const inp2 = findInputBox();
              const stillHasText = inp2 && normText(inp2.innerText || inp2.textContent).length > 0;
              autoSendBypass = false;
              autoSendBusy = false;
              resolve(!stillHasText);
            }, 250);
          }
          return;
        }

        const btn = findSendButton();
        const btnEnabled = btn && !btn.disabled && btn.getAttribute("aria-disabled") !== "true";
        if (btnEnabled && hasText) {
          logAutoSend("clicking Send button", btn);
          autoSendBypass = true;
          clicked = true;
          btn.click();
          return;
        }

        if (tries >= 40) {
          clearInterval(timer);
          if (input && hasText) {
            logAutoSend("no Send button found — dispatching Enter on input");
            autoSendBypass = true;
            const ev = new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true });
            input.dispatchEvent(ev);
            setTimeout(() => {
              const inp2 = findInputBox();
              const stillHasText = inp2 && normText(inp2.innerText || inp2.textContent).length > 0;
              autoSendBypass = false;
              autoSendBusy = false;
              resolve(!stillHasText);
            }, 250);
          } else {
            autoSendBypass = false;
            autoSendBusy = false;
            resolve(!hasText);
          }
        }
      };
      // Click on the first pass — no 100ms wait — then poll twice as
      // fast while verifying the message went out.
      check();
      timer = setInterval(check, 50);
    });
  }

  async function handleAutoSend(input) {
    if (autoSendBusy || autoSendBypass) return "busy";
    const rawText = (input.innerText || input.textContent || "").trim();
    const text = getLiveOriginal(rawText);
    if (!text) return "empty";
    autoSendBusy = true;
    try {
      // Instant send: the preview already translated this exact text
      // while you were typing — reuse it, no network wait, so the
      // message goes out before the translation is ever seen on screen.
      // Only translate now (slower) when you hit send before the
      // preview finished.
      let translated = "";
      if (previewTranslated && normText(previewFor) === normText(text)) {
        translated = previewTranslated;
        logAutoSend("using cached preview translation (instant)");
      } else {
        logAutoSend("translating", JSON.stringify(text), "->", settings.partnerLang);
        translated = await translateText(text, settings.partnerLang);
      }
      if (!translated || normText(translated).toLowerCase() === normText(text).toLowerCase()) {
        autoSendBusy = false;
        logAutoSend("already in target language, sending as-is");
        return "same"; // already in the target language — send as-is
      }
      const cleanTranslated = translated.trim();
      pendingAutoSend = { original: text, translated: cleanTranslated };
      lastLiveTranslated = "";
      liveTranslateOriginal = "";
      previewFor = "";
      previewTranslated = "";
      await setInputText(input, cleanTranslated); // await: Send must not fire before the replacement lands
      logAutoSend("translated to", JSON.stringify(cleanTranslated));
      const sent = await clickSendButton();
      if (!sent) {
        autoSendBusy = false;
        lastLiveTranslated = cleanTranslated;
        liveTranslateOriginal = text;
        logAutoSend("could not send — leaving translated text in the box");
        showAutoSendHint("Translated to " + langName(settings.partnerLang) + " — press Enter again to send");
        autoSendBypass = true; // next Enter goes straight through to WhatsApp
        setTimeout(() => { autoSendBypass = false; }, 5000);
        return "not-sent";
      }
      return "sent";
    } catch (e) {
      autoSendBusy = false;
      logAutoSend("translation failed:", e && e.message);
      return "failed";
    }
  }

  let previewTimer = null;
  let previewBusy = false;
  let previewFor = ""; // box text this preview was made from
  let previewTranslated = ""; // the Arabic preview text, kept so it can be restored on refocus / chat reopen
  let previewScheduledFor = null; // text a pending preview timer was set for — never reset it
  let lastLiveTranslated = ""; // translated text currently in the box
  let liveTranslateOriginal = ""; // the original text you actually typed
  let liveTranslatePending = false;
  let suppressLiveTranslate = false;

  function getLiveOriginal(boxText) {
    const cleanBox = normText(boxText);
    const cleanLast = normText(lastLiveTranslated);
    if (cleanLast && cleanBox.startsWith(cleanLast)) {
      const suffix = cleanBox.slice(cleanLast.length).trim();
      // Box = translation + the original again (a replacement that
      // appended instead of replacing): don't duplicate the original.
      if (normText(suffix) === normText(liveTranslateOriginal)) return liveTranslateOriginal;
      return (liveTranslateOriginal + " " + suffix).replace(/\s{2,}/g, " ").trim();
    }
    if (cleanLast && cleanBox.endsWith(cleanLast)) {
      const prefix = cleanBox.slice(0, cleanBox.length - cleanLast.length).trim();
      // Box = original + translation (same append failure): the prefix
      // IS the original again — don't translate it twice.
      if (normText(prefix) === normText(liveTranslateOriginal)) return liveTranslateOriginal;
      return (liveTranslateOriginal + " " + prefix).replace(/\s{2,}/g, " ").trim();
    }
    liveTranslateOriginal = boxText;
    lastLiveTranslated = "";
    return boxText;
  }

  // The translation is never shown before you send — it is only
  // prepared in the background so sending is instant. (The old
  // language-direction label under the box is gone with the compose
  // bar, so this is now a no-op kept for the call sites.)
  function setPreview() { /* label removed with the compose bar */ }

  function schedulePreview() {
    if (!settings.autoSendTranslate || !chatEnabled()) return;
    if (suppressLiveTranslate || autoSendBusy || autoSendBypass) return;
    const input = findInputBox();
    if (!input) return;
    const text = normText(input.innerText || input.textContent);
    if (!text) {
      setPreview("");
      previewFor = "";
      previewTranslated = "";
      previewScheduledFor = null;
      lastLiveTranslated = "";
      liveTranslateOriginal = "";
      pendingAutoSend = null;
      clearTimeout(previewTimer);
      previewTimer = null;
      return;
    }
    if (text.length < 2 || (lastLiveTranslated && text === normText(lastLiveTranslated))) return;
    if (previewTimer && previewScheduledFor === text) return;
    clearTimeout(previewTimer);
    previewScheduledFor = text;
    previewTimer = setTimeout(async () => {
      previewTimer = null;
      previewScheduledFor = null;
      if (previewBusy || suppressLiveTranslate || autoSendBusy || autoSendBypass) return;
      const cur = findInputBox();
      if (!cur) return;
      const curText = normText(cur.innerText || cur.textContent);
      if (!curText || curText.length < 2 || (lastLiveTranslated && curText === normText(lastLiveTranslated))) return;
      const fullOriginal = getLiveOriginal(curText);
      if (!fullOriginal || fullOriginal.length < 2) return;
      previewBusy = true;
      try {
        const translated = await translateText(fullOriginal, settings.partnerLang);
        if (autoSendBusy || autoSendBypass) return;
        if (!translated || normText(translated).toLowerCase() === normText(fullOriginal).toLowerCase()) {
          setPreview("");
          previewFor = fullOriginal;
          previewTranslated = "";
          return;
        }
        const now = findInputBox();
        const nowText = now ? normText(now.innerText || now.textContent) : "";
        if (nowText !== curText) { liveTranslatePending = true; return; }
        const cleanTranslated = translated.trim();
        // The preview only prepares the translation in the background,
        // so it is ready the instant you press send. Nothing is shown
        // and the box is never touched while you type — the translation
        // happens only when you send (handleAutoSend on Enter / Send).
        previewFor = fullOriginal;
        previewTranslated = cleanTranslated;
        logAutoSend("preview ready:", JSON.stringify(fullOriginal), "->", JSON.stringify(cleanTranslated));
      } catch (e) {
        logAutoSend("preview failed:", e && e.message);
        previewFor = fullOriginal;
      } finally {
        previewBusy = false;
        if (liveTranslatePending && !autoSendBusy && !autoSendBypass) {
          liveTranslatePending = false;
          setTimeout(schedulePreview, 300);
        } else {
          liveTranslatePending = false;
        }
      }
    }, 300);
  }

  let autoSendWired = false;
  function setupAutoSend() {
    if (autoSendWired) return;
    autoSendWired = true;
    document.addEventListener("input", (e) => {
      if (suppressLiveTranslate) return;
      const input = findInputBox();
      if (!input || !input.contains(e.target)) return;
      schedulePreview();
    }, true);
    // Attach on window in capture phase so this ALWAYS runs before
    // WhatsApp Web's document / #app / Lexical handlers.
    window.addEventListener("keydown", async (e) => {
      if ((e.key !== "Enter" && e.code !== "Enter" && e.code !== "NumpadEnter") || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.isComposing || autoSendBypass) return;
      const input = findInputBox();
      if (!input || (!input.contains(e.target) && !input.contains(document.activeElement))) return;
      if (!settings.autoSendTranslate || !chatEnabled()) return;
      const boxText = normText(input.innerText || input.textContent);
      if (!boxText) return;
      if (lastLiveTranslated && boxText === normText(lastLiveTranslated)) {
        lastLiveTranslated = "";
        liveTranslateOriginal = "";
        previewFor = "";
        previewTranslated = "";
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (autoSendBusy) return;
      clearTimeout(previewTimer);
      previewTimer = null;
      previewScheduledFor = null;
      const result = await handleAutoSend(input);
      if (result === "failed" || result === "same") {
        if (result === "failed") {
          showAutoSendHint("Translation failed — check connection, sending original");
        }
        autoSendBypass = true;
        const sent = await clickSendButton();
        if (!sent) { autoSendBypass = false; autoSendBusy = false; }
      }
    }, true);
    window.addEventListener("click", async (e) => {
      if (autoSendBypass) return;
      if (!isSendButtonTarget(e.target)) return;
      const input = findInputBox();
      if (!input) return;
      if (!settings.autoSendTranslate || !chatEnabled()) return;
      const clickBoxText = normText(input.innerText || input.textContent);
      if (!clickBoxText) return;
      if (lastLiveTranslated && clickBoxText === normText(lastLiveTranslated)) {
        lastLiveTranslated = "";
        liveTranslateOriginal = "";
        previewFor = "";
        previewTranslated = "";
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (autoSendBusy) return;
      clearTimeout(previewTimer);
      previewTimer = null;
      previewScheduledFor = null;
      const result = await handleAutoSend(input);
      if (result === "failed" || result === "same") {
        if (result === "failed") {
          showAutoSendHint("Translation failed — check connection, sending original");
        }
        autoSendBypass = true;
        const sent = await clickSendButton();
        if (!sent) { autoSendBypass = false; autoSendBusy = false; }
      }
    }, true);
  }

  // Replace the compose box text.
  //
  // THE BUG this fixes: the old version selected all and called
  // execCommand("insertText") in the same synchronous tick. WhatsApp's
  // Lexical editor keeps its own selection state, synced from the DOM
  // selection only asynchronously (on `selectionchange`, which fires as
  // a separate task) — so at insert time Lexical's cursor was still the
  // old one at the end of the text, and the translation was APPENDED
  // after the original instead of replacing it. Every live-translate
  // preview then re-translated the growing box and appended again, so
  // the box ended up as "how are you doing today?" + the Arabic
  // translation 6 times — and that is what got sent. The delete / paste
  // fallbacks had the same flaw, and the direct textContent fallback
  // was skipped for Lexical editors, so no path ever replaced the text.
  // Now: select all, WAIT a tick for Lexical to sync its internal
  // selection, then insert — and verify, retrying with a fresh
  // selection if the box still doesn't match.
  async function setInputText(input, text) {
    suppressLiveTranslate = true;
    try {
      input.focus();
      const selectAllInInput = () => {
        const sel = window.getSelection();
        if (sel) {
          const range = document.createRange();
          range.selectNodeContents(input);
          sel.removeAllRanges();
          sel.addRange(range);
        }
        document.execCommand("selectAll", false, null);
      };
      const tick = () => new Promise(r => setTimeout(r, 0));
      const readBox = () => normText(input.innerText || input.textContent);
      const want = normText(text);

      for (let attempt = 0; attempt < 2; attempt++) {
        selectAllInInput();
        await tick(); // let Lexical sync its internal selection first
        document.execCommand("insertText", false, text);
        await tick();
        if (readBox() === want) return;
        // Still wrong (appended, or nothing changed): clear the box
        // with a delete, then paste the text in.
        logAutoSend("setInputText retry: box still holds", JSON.stringify(readBox()));
        selectAllInInput();
        await tick();
        document.execCommand("delete", false, null);
        await tick();
        try {
          const dt = new DataTransfer();
          dt.setData("text/plain", text);
          input.dispatchEvent(new ClipboardEvent("paste", {
            bubbles: true,
            cancelable: true,
            clipboardData: dt
          }));
        } catch (_) { /* ignore */ }
        await tick();
        if (readBox() === want) return;
      }
      // Last resort: replace the DOM contents directly and tell
      // Lexical about it with an input event. Previously this was
      // skipped for Lexical editors, which left no working path when
      // every execCommand attempt appended instead of replacing.
      input.textContent = text;
      input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
      try {
        const sel = window.getSelection();
        if (sel) {
          const range = document.createRange();
          range.selectNodeContents(input);
          range.collapse(false);
          sel.removeAllRanges();
          sel.addRange(range);
        }
      } catch (_) { /* ignore */ }
    } finally {
      setTimeout(() => { suppressLiveTranslate = false; }, 50);
    }
  }

  // ---------- scanning / observing ----------
  // ---------- voice messages ----------
  // A voice note has no text to translate, so it gets no Translate
  // button — the same as a sticker with no known words. (The voice
  // transcription feature was removed in v1.46.0.)
  function isVoiceMessage(msgEl) {
    if (!msgEl) return false;
    // The audio element / play button / waveform. WhatsApp does not
    // always put the <audio> element in the DOM until the note is
    // played, so check the player controls and the waveform too.
    // Current WhatsApp (July 2026): data-icon="ptt-status" and the
    // aria-labels "Voice message" / "Play voice message". Earlier
    // icon names (audio-play, ptt-play) no longer exist.
    if (msgEl.querySelector("audio")) return true;
    if (msgEl.querySelector('[data-testid*="audio"], [data-testid*="ptt"], [data-testid*="waveform"], [data-testid*="voice"]')) return true;
    if (msgEl.querySelector('[data-icon*="audio"], [data-icon="ptt-status"]')) return true;
    if (msgEl.querySelector('[aria-label="Voice message"], [aria-label="Play voice message"]')) return true;
    if (msgEl.querySelector("canvas")) return true; // the waveform
    // Fallback: the bubble holds only a duration + playback speed
    // (e.g. "0:33" and "1x") — a text message never looks like that.
    const lines = (msgEl.innerText || "").split("\n").map(l => l.trim()).filter(Boolean);
    const hasDuration = lines.some(l => /^\d{1,2}:\d{2}$/.test(l));
    const hasSpeed = lines.some(l => /^\d+(\.\d+)?x$/.test(l));
    if (hasDuration && hasSpeed) return true;
    return false;
  }
  function scan() {
    applyTheme();
    const title = getChatTitle();
    if (title && title !== currentChat) {
      currentChat = title;
      // Switched chat — load THAT chat's own settings (languages,
      // toggles, enabled). New bubbles are fresh nodes, just re-apply.
      applyChatSettings();
      closeSettingsPanel();
    }
    const enabled = chatEnabled();
    for (const msg of findMessages()) {
      maybeAttachOriginal(msg);
      if (enabled) {
        ensureTranslateButton(msg);
        // Re-positioning reads layout for every message, so doing it
        // on every scan stalls the main thread and makes the popup
        // animation stutter. Re-position at most once every 3s per
        // message (and immediately if it was never positioned) — the
        // button is already placed correctly when it is created, and
        // a wrong side still gets corrected, just not 4 times a second.
        const btn = msg.querySelector(".wa-tr-btn");
        if (btn) {
          const lastPos = parseInt(msg.dataset.waTrPosAt || "0", 10);
          const neverPos = !msg.classList.contains("wa-tr-outgoing") && !msg.classList.contains("wa-tr-incoming");
          if (neverPos || Date.now() - lastPos > 3000) {
            positionButton(msg, btn);
            msg.dataset.waTrPosAt = String(Date.now());
          }
        }
        // Auto-translate incoming: only mark a message done AFTER the
        // translation succeeds. The old code marked it done first, so a
        // message whose text wasn't loaded yet, or whose translation
        // failed, was never tried again — and the v1.17 fix only gave
        // it 5 tries, so a message that kept failing (or was missed
        // while WhatsApp was still loading it) stayed untranslated
        // forever, while other messages worked. That is the "some work,
        // some not" bug. Now it retries forever, 10s apart, until it
        // succeeds — a message with no translation box is never given up on.
        if (settings.autoTranslate && !msg.dataset.waTrAuto) {
          const lastTry = parseInt(msg.dataset.waTrAutoLast || "0", 10);
          if (Date.now() - lastTry > 10000) {
            msg.dataset.waTrAutoLast = String(Date.now());
            autoTranslateMessage(msg).then((ok) => { if (ok) msg.dataset.waTrAuto = "1"; });
          }
        }
      } else {
        removeTranslateButton(msg);
        // Turning translation OFF for this chat must also hide the
        // translations themselves — the old code removed the Translate
        // buttons but left every translation box on screen, so it
        // looked like the toggle did nothing.
        msg.querySelectorAll(".wa-tr-translation, .wa-tr-error").forEach(el => el.remove());
        // Reset the auto-translate markers so turning it back on
        // re-translates these messages instead of thinking they're done.
        delete msg.dataset.waTrAuto; delete msg.dataset.waTrAutoTries; delete msg.dataset.waTrAutoLast;
      }
    }
    if (enabled) {
      // Re-prepare the preview after a chat reopen / refocus: the draft
      // text is still there but no input event fires, so nothing would
      // translate it in the background — and sending would then have to
      // wait on the network instead of using the cached translation.
      const input = findInputBox();
      const curText = input ? normText(input.innerText || input.textContent) : "";
      if (curText && curText !== normText(previewFor) && curText !== normText(lastLiveTranslated)) {
        schedulePreview();
      }
    }
    ensureControlBar();
    setupAutoSend();
  }

  function refreshChatState() {
    currentChat = getChatTitle();
    applyChatSettings();
    // Force re-scan: clear button markers so disabled chats lose buttons
    // and re-enabled chats get them back.
    document.querySelectorAll("[data-wa-tr-btn]").forEach(el => delete el.dataset.waTrBtn);
    scan();
  }

  let scanTimer = null;
  function scheduleScan() {
    if (scanTimer) return;
    scanTimer = setTimeout(() => { scanTimer = null; scan(); }, 250);
  }

  const observer = new MutationObserver((mutations) => {
    // Only rescan when messages / footer actually changed
    for (const m of mutations) {
      if (m.addedNodes.length || m.type === "attributes") { scheduleScan(); return; }
    }
  });

  function startObserving() {
    const root = document.querySelector("#app") || document.body;
    observer.observe(root, { childList: true, subtree: true, attributes: false, characterData: false });
  }

  // ---------- messages from popup / background ----------
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === "WA_TR_GET_CHAT") {
      sendResponse({ chat: getChatTitle(), enabled: chatEnabled(), settings });
      return true;
    }
    if (msg.type === "WA_TR_SET_CHAT_ENABLED") {
      saveChatSetting("enabled", !!msg.enabled).then(() => {
        refreshChatState();
        sendResponse({ ok: true, chat: getChatTitle() });
      });
      return true;
    }
    if (msg.type === "WA_TR_SET_CHAT_SETTING") {
      // From the popup: save one setting for this chat only
      saveChatSetting(msg.key, msg.value).then(() => {
        if (msg.key === "myLang" || msg.key === "partnerLang") clearAllTranslations();
        refreshChatState();
        sendResponse({ ok: true, chat: getChatTitle() });
      });
      return true;
    }
    if (msg.type === "WA_TR_TRANSLATE_ALL") {
      const jobs = findMessages().map(async (m) => {
        const hasFresh = Array.from(m.querySelectorAll(".wa-tr-translation"))
          .some(el => translationLang(el) === settings.myLang && !boxWrongScript(el));
        if (hasFresh) return;
        const btn = m.querySelector(":scope > .wa-tr-btn");
        if (btn) await toggleTranslation(m, btn);
      });
      Promise.allSettled(jobs).then(() => sendResponse({ ok: true }));
      return true;
    }
    if (msg.type === "WA_TR_SETTINGS_UPDATED") {
      loadSettings().then(() => { refreshChatState(); sendResponse({ ok: true }); });
      return true;
    }
  });

  // ---------- boot ----------
  (async () => {
    await loadSettings();
    startObserving();
    scan();
    // WhatsApp Web loads late — rescan a few times at start
    [800, 2000, 4000, 8000].forEach(t => setTimeout(scan, t));
    setInterval(() => { const t = getChatTitle(); if (t !== currentChat) scan(); }, 3000);
    // Re-position buttons when the window is resized / scrolled
    window.addEventListener("resize", () => scheduleScan());
    // Re-check button positions regularly — fixes any button that was
    // placed before WhatsApp finished laying the chat out.
    setInterval(scan, 5000);
  })();
})();