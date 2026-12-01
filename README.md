# Chat Translator for WhatsApp

<div align="center">
  <img src="icons/icon128.png" alt="Chat Translator for WhatsApp Logo" width="128" height="128">

  **Translate WhatsApp Web messages with one click, automatically, and before sending**

  [![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
  [![Manifest V3](https://img.shields.io/badge/Manifest-V3-green.svg)](https://developer.chrome.com/docs/extensions/mv3/)
</div>

---

## Overview

Chat Translator for WhatsApp is a Chrome extension that translates WhatsApp Web messages in place. Tap **Translate** under any message to see it in your language, type in your own language and have the message translated before it sends, or let incoming messages translate themselves as they arrive.

It is loaded from source as an unpacked extension: there is no build step, no bundler and no tracking. The whole extension is plain HTML, CSS and JavaScript on Manifest V3. There is no account, no API key, and nothing is stored on any server — translation goes directly to Google Translate's free endpoints.

### Key features

- **105 languages** — including Banglish (Bengali written in English letters).
- **One-click translation** — tap Translate under any message and the translation appears under the original.
- **Translate before sending** — type in your language and your message is translated the instant you press send. The translation is prepared in the background while you type, so sending is instant and you never see the translation before it goes out. The original stays under the sent message.
- **Automatic translation** — incoming messages are translated automatically as they arrive.
- **Per-chat settings** — turn translation on or off, and pick languages, separately for each chat. Changing one chat never changes another.
- **Swap languages** — swap Chat language and My language with one tap, or swap a single message that is already in your language.
- **Translate all** — translate every visible message at once.
- **Swipe-replies translate** — quoted replies translate their own text, not the quote.
- **Privacy first** — no data stored on any server, no account, no API key needed.

---

## Screenshots

![Translate a message in one click](screenshots/translate-one-click-hq-bar.png)
![Translate incoming messages automatically](screenshots/translate-incoming-automatically-hq-bar.png)
![Translate before you send](screenshots/translate-before-you-send-hq-bar.png)
![Swap languages in one tap](screenshots/swap-languages.png)
![Settings for each chat](screenshots/per-chat-settings.png)
![Translate the whole chat in one tap](screenshots/translate-all.png)
![70+ languages, including Banglish](screenshots/languages-banglish.png)

---

## What's New in v1.43.4

All the updates since v1.33:

- **v1.43.4 — Popup stripped to a signpost.** The popup is now just the header and an "Open WhatsApp Web" button — all the settings controls are gone from it, so nobody can mistake the popup for the app. The settings still live inside WhatsApp Web (the Translation Settings panel) and on the options page.
- **v1.43.3 — Popup says "Settings" and points to WhatsApp Web.** The header tagline is now "Settings", and the note became a prominent banner with a green "Open WhatsApp Web" button that jumps straight to WhatsApp Web (or switches to the tab if it is already open).
- **v1.43.2 — Popup explains itself.** A note at the top of the popup: "This is just settings — translation happens inside WhatsApp Web. Open WhatsApp Web and tap Translate under any message."
- **v1.43.1 — Duplicate translation boxes fixed.** On a message with no text of its own (a voice message), the translation box was placed outside the message, so every tap added another identical box. The box now goes inside the message, so tapping Translate just shows or hides the one box. Voice messages get no Translate button at all — there is no text to translate.
- **v1.43.0 — Language codes on the swap button.** The header swap button now shows the two-letter code of each language on either side of the arrows — left is My language, right is Chat language (for example "EN ⇄ AR"), so you always know which language is on which side.
- **v1.42.0 — Swap button moved to the header.** The swap button now sits in the chat header bar, with the other controls, instead of under the input box.
- **v1.41.0 — Chat stays scrollable with the settings panel open.** The settings panel no longer blocks mouse-wheel scrolling in the chat.
- **v1.40.0 — Compose bar removed, swap button added.** The "English → Arabic" bar under the input box is gone; a small circular swap button sits under the input box instead, and it spins 180° when you tap it.
- **v1.39.0 — Logo is the on/off switch.** The header bar's "TRANSLATION ON" pill is replaced by the extension logo — tap the logo to turn translation on or off for the chat.
- **v1.38.0 — Settings panel in the dark green theme.** The in-page Translation Settings panel (under the header gear) now matches the dark green theme.
- **v1.37.0 — Options page in the dark green theme.** The settings page now matches the dark popup: deep green gradient header, dark cards, green toggle switches and a working swap button.
- **v1.36.0 — Stickers and smoother animation.** A sticker is translated only if it contains real words — a wordless sticker gets no Translate button and no error. Also fixed the "'AUTO' IS AN INVALID SOURCE LANGUAGE" error, and the popup and translation boxes now animate smoothly.
- **v1.35.0 — Dark green popup.** The popup body is now a dark green gradient with layered dark cards, matching the green header.
- **v1.34.0 — Popup rebuilt.** Deep green gradient header with the real logo, white cards, styled dropdowns, swap button on the divider between the two language fields, and a gradient button.

---

## Installation

### Download the extension (recommended)

1. Download the latest release: **[Download the extension (v1.43.4)](https://github.com/mdalamin377966-prog/chat-translator-for-whatsapp/raw/main/chat-translator-for-whatsapp-v1.43.4.zip)**
2. Unzip it anywhere on your computer.
3. Open `chrome://extensions/` and turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the unzipped folder.

After every extension update, press **F5** / **Ctrl+R** on web.whatsapp.com to reload the page.

### From Source (Development)

1. **Clone the repository**:
   ```bash
   git clone https://github.com/mdalamin377966-prog/chat-translator-for-whatsapp.git
   cd chat-translator-for-whatsapp
   ```

   There is no build step — the extension loads straight from the source folder.

2. **Load in Chrome/Edge/Brave**:
   - Navigate to `chrome://extensions/` (or `edge://extensions/`)
   - Enable "Developer mode"
   - Click "Load unpacked"
   - Select the extension folder

### Browser support

Chrome, Edge and Brave (any Chromium browser with Manifest V3) are supported.

---

## Configuration

Open **Translation Settings** from the gear icon in the chat header. Every setting below is saved **per chat** — the values you pick are the defaults for a new chat, and changing them in one chat never changes another.

| Setting | What it does |
|---------|--------------|
| My language | Incoming messages are translated into this language |
| Chat language | Your messages are translated into this language before sending |
| Automatically translate incoming messages | Translates new messages as they arrive (on by default) |
| Automatically translate my messages before sending | Translates your message the instant you press send |
| Enable translation for this chat | Turns the extension on or off for this chat only |

Settings are kept in `chrome.storage.sync`, so they follow your browser profile across devices.

---

## Usage

### Translating a message

Hover any message and tap **Translate** under it. The translation appears under the original — tap again to hide it. If the message is already in your language, a swap button appears instead: one tap translates that message to the other language.

### Sending in another language

Type your message in your own language and press Enter (or click Send). It is translated instantly and sent in the chat language, with your original text shown under the sent message.

### Translating everything at once

Click the translate-all button in the chat header to translate every visible message in one go.

### Per-chat control

Use the toggle in the chat header to turn translation on or off for the chat you are in. Other chats are not affected.

---

## Supported Languages

105 languages, including:

| Language | Language | Language | Language |
|----------|----------|----------|----------|
| English | Arabic | Bengali | Banglish |
| Hindi | Urdu | Spanish | French |
| German | Portuguese | Russian | Japanese |
| Chinese (Simplified) | Chinese (Traditional) | Korean | Turkish |
| Italian | Dutch | Polish | Indonesian |
| Vietnamese | Thai | Persian | Tamil |
| Telugu | Malayalam | Marathi | Gujarati |
| Punjabi | Nepali | Sinhala | Ukrainian |
| Romanian | Greek | Hebrew | Swedish |
| Norwegian | Danish | Finnish | Malay |

…and 60+ more.

---

## Architecture

```
┌─────────────────────────────────────┐
│   popup.html / options.html         │  Popup (signpost to WhatsApp Web)
│  - options.html: settings UI         │  / Options page (settings)
└─────────────┬───────────────────────┘
              │ chrome.storage.sync
              ▼
┌─────────────────────────────────────┐
│   content.js / content.css          │  Content Script
│  - One-click translate              │
│  - Translate before sending         │
│  - Auto-translate incoming          │
└─────────────┬───────────────────────┘
              │ fetch (no key, no account)
              ▼
┌─────────────────────────────────────┐
│   Google Translate endpoints        │  Translation
│  - clients5.google.com              │
│  - translate.googleapis.com         │
│  - MyMemory (fallback)              │
└─────────────────────────────────────┘
```

### File Structure

```
chat-translator-for-whatsapp/
├── manifest.json              # Extension configuration (Manifest V3)
├── content.js                 # Content script: translation, auto-send, per-chat settings
├── content.css                # Styles for translation boxes, buttons and panels
├── languages.js               # Shared list of 105 languages
├── background.js              # Service worker
├── popup.html                 # Extension popup UI
├── popup.js                   # Popup behaviour
├── popup.css                  # Popup styles
├── options.html               # Options page
├── options.js                 # Options behaviour
├── whatsapp-translator-privacy-policy.html  # Privacy policy
├── icons/                     # Extension icons (16, 48, 128px)
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
├── screenshots/               # Screenshots used in this README
│   ├── translate-one-click-hq-bar.png
│   ├── translate-incoming-automatically-hq-bar.png
│   ├── translate-before-you-send-hq-bar.png
│   ├── swap-languages.png
│   ├── per-chat-settings.png
│   ├── translate-all.png
│   └── languages-banglish.png
├── chat-translator-for-whatsapp-v1.43.4.zip   # Ready-to-install release
├── LICENSE                    # MIT License
└── README.md                  # This file
```

---

## Development

### Tech stack

- Manifest V3, no framework and no build step — the files in the repository are the extension
- Vanilla JavaScript for the popup, options page, service worker and content script
- Plain CSS (content.css for the widgets injected into WhatsApp Web, popup.css for the popup)
- No remote fonts, styles or scripts, as required by the extension CSP
- No npm dependencies and no lockfile

### Testing Changes

1. Make your code changes
2. Go to `chrome://extensions/`
3. Click the reload icon on the extension
4. Press F5 / Ctrl+R on web.whatsapp.com and test in your own chat

### Debugging

- **Service Worker**: `chrome://extensions/` → Details → Inspect views: service worker
- **Content Script**: Open DevTools (F12) on web.whatsapp.com
- **Popup**: Right-click extension icon → Inspect popup

---

## Troubleshooting

| Problem | Solution |
|---------|----------|
| No Translate button under messages | Press F5 / Ctrl+R on web.whatsapp.com after loading or reloading the extension |
| Translation is off in one chat but on in others | Translation is per-chat — use the toggle in that chat's header to turn it back on |
| My message sends in my own language, untranslated | "Automatically translate my messages before sending" is off in this chat — turn it on in Translation Settings |
| Translation comes back in the wrong language | Check My language and Chat language in Translation Settings — per-chat settings override the defaults |
| Translation appears in the wrong script (e.g. Hindi text when English was picked) | The extension rejects wrong-script results and retries with the next translation service; if it keeps happening, tap Translate again |

---

## Privacy

- Settings (languages, toggles, per-chat settings) are stored with `chrome.storage.sync`, i.e. in your browser profile. Nothing is sent to any server operated by this project.
- Message text is sent only to Google Translate's free endpoints (`clients5.google.com`, `translate.googleapis.com`, with MyMemory as a fallback) to be translated. There is no account and no API key.
- The extension contains no analytics, no telemetry and no remote assets.
- Full privacy policy: [whatsapp-translator-privacy-policy.html](whatsapp-translator-privacy-policy.html)

---

## Contributing

Contributions are welcome!

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/amazing-feature`
3. Make your changes
4. Test on web.whatsapp.com and verify
5. Commit: `git commit -m 'feat: add amazing feature'`
6. Push: `git push origin feature/amazing-feature`
7. Open a Pull Request

---

## License

This project is licensed under the MIT License — see [LICENSE](LICENSE) for details.

---

## Download

[Download the extension (v1.43.4)](https://github.com/mdalamin377966-prog/chat-translator-for-whatsapp/raw/main/chat-translator-for-whatsapp-v1.43.4.zip)

Unzip it, then load it in Chrome at chrome://extensions with Developer mode on → Load unpacked.

---

## Links

- [Privacy Policy](whatsapp-translator-privacy-policy.html)
- [Product Hunt](https://www.producthunt.com/products/chat-translator-for-whatsapp-2)
- [AlternativeTo](https://alternativeto.net/software/chat-translator-for-whatsapp/)
- [Report a Bug](https://github.com/mdalamin377966-prog/chat-translator-for-whatsapp/issues)
- [Request a Feature](https://github.com/mdalamin377966-prog/chat-translator-for-whatsapp/issues)

---

<div align="center">
  <strong>Chat without language barriers</strong>
</div>
