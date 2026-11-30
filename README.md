# WhatsApp Translator — Chrome Extension

A rebuild of the WhatsApp Translator extension from the screenshots you shared
(Chat Without Language Barriers / Translate Messages with One Click /
Translate Your Messages Before Sending / Features).

It is **not** a copy of the original's code — it is a clean-room rebuild with
the same features, built for WhatsApp Web.

## v1.29 — Banglish added (Bengali in English letters)

User asked to "put banglish also". Banglish is now in the language list (next to Bengali) for both Chat language and My language, in the settings panel, popup and options page. Google has no Banglish language, so it works like this: translating TO Banglish translates to Bengali, then transliterates the Bengali script to Latin letters ("তুমি আজ কেমন আছো" -> "tumi aj kemon acho", "আমি তোমাকে ভালোবাসি" -> "ami tomake bhalobashi"), with Bengali's inherent "o", word-final vowel dropping ("মন" -> "mon"), and স -> "sh" before i/e sounds; Devanagari is transliterated too, since Google sometimes returns it for Bengali. Translating FROM Banglish (a message typed in Roman Bengali like "kemon acho") also works now: the dictionary service just echoes such text unchanged, so an unchanged result from a service that detected a different language is now treated as a failure and the next service is tried instead. Verified with 15 transliteration tests.

## v1.28 — translations no longer come back in the wrong script

User's screenshot: the word "Accha" translated to Hindi ("अच्छा") even though My language is English. Verified the cause: Google's dictionary endpoint returns the word's native-script form for a Romanized word — "Accha" with tl=en comes back as "अच्चा", detected as Hindi — even though English was requested. Fix: a translation result is now checked against the target language's script; if it comes back mostly in another script (e.g. Devanagari when English was asked), it is rejected and the next translation service is tried instead. If every service returns the wrong script, the best result is still shown rather than an error. Boxes already on screen with wrong-script text are treated as stale and re-translated when tapped, and the same check runs for auto-translate and translate-all. Verified with 10 script-check tests (Hindi/Arabic/Bengali/Latin/numbers all classified correctly).

## v1.27 — swap button for messages that are already in your language

User's screenshot: an English OTP message whose translation box just repeated the English text with "(already in English)". Fix: when a message is already in your language, a small green swap button ("⇄ Arabic", or whatever the chat language is) now sits beside the text in the translation box. One tap translates that one message to the other language instead; tapping it again swaps back. The swapped choice sticks for that message — auto-translate and the stale-language cleanup never silently revert it. Only that message is affected; the chat's languages don't change.

## v1.26 — read the whole bubble when the text fragments miss the real words

Second live test in the user's own Chrome (self-chat only, 3:08-3:11 PM): the original v6.7.1 extension is GONE and only ours is running, settings are right (My language English, auto-translate incoming ON) — but tapping Translate on Ahmed's message STILL returned only "(already in English) 2026-11-25 49", even on a freshly sent copy with the exact text. So the Arabic lines are not in [data-testid="msg-text"] / .selectable-text at all in this WhatsApp build — a fragment-only read can't be fixed by collecting more fragments. Fix: the reader now cross-checks the fragments against the whole bubble's text (minus our own buttons/boxes, quoted text, the trailing WhatsApp timestamp and a leading sender-name line). If the bubble has real words the fragments missed, the bubble text is translated instead. That is what finally translates this message.

## v1.25 — read the WHOLE message before translating it (fragment bug)

Live test in the user's own Chrome (self-chat only) on Ahmed's message ("لا تشارك رمز المرور 9497 / تسجيل الدخول للقوات الرقمية / 15:49 2026-11-25"): tapping Translate produced only "(already in English) 2026-11-25 49" — just the date fragment — instead of translating the Arabic lines. Cause: WhatsApp splits a message into several text elements (a linkified number, a date line, etc.), and the code read only the first one, so it translated a fragment of numbers and concluded it was "already in English". Fix: the message text is now collected from every own-text fragment in the message (in order, skipping nested duplicates, never the quoted text) and joined before translating, and the translation box is inserted under the last fragment so it sits under the whole message.

Note from that same test: the extension running in the user's Chrome shows a "WhatsApp Translator v6.7.1" footer and a Google sign-in — that is the ORIGINAL extension from the Chrome Web Store, not this one (this one has no sign-in and no version footer). The user needs to install this zip (Load unpacked) and turn the original off, otherwise the fixes in this zip are never running in their Chrome — and two translator extensions on the same WhatsApp will fight and garble translations.

## v1.24 — a message that fails once no longer stays broken forever

User's screenshot: a short message with an account number, an amount and a date ("اسالنه حواله - قندز / رقم الحساب: *039940* / مبلغ: 6,000.00 SAR / 11:07 2026-11-18") never translated. Verified the translation of that exact text works ("Annual remittance - Kunduz / Account number: *039940* / Amount: 6,000.00 SAR…", and in Bengali "বার্ষিক রেমিট্যান্স - কুন্দুজ…"), so the text itself is fine. The real bug: when a translation attempt fails once (a hiccup, a rate limit, the message still loading), the extension left a "Couldn't translate" box that counted as a finished translation — every later tap on Translate just showed/hid that error instead of retrying, and auto-translate skipped the message too. Fix: the error box is no longer a translation box at all (own class, own styling), so it can never block a retry; tapping Translate after a failure now really tries again, and incoming messages with a failed attempt are retried automatically.

## v1.23 — some messages never translated, others did ("some work, some not")

User's screenshots: a long Arabic message translated fine, but Ahmed's short message ("لا تشارك رمز المرور 9497…") never got a translation. Verified the translation of that exact text works ("Do not share passcode 9497…", and Bengali "পাসকোড 9497 শেয়ার করবেন না"), so the API was not the problem — the message was being given up on. Cause: auto-translate only retried a failed message 5 times, 5s apart, then stopped forever, and a box made by a version before v1.21 had no language tag so it counted as "already translated". Fix: a message with no translation box is now retried forever (10s apart) until it succeeds — never given up on — and untagged old boxes are treated as stale and re-translated. If a message still shows no translation, tapping its Translate button will translate it, and the header "translate all" button re-tries every message without a fresh translation.

## v1.22 — turning translation OFF now actually hides the translations

User's screenshot: header said TRANSLATION OFF, but the English translation box was still showing under the Arabic message. Cause: turning it off removed the Translate buttons but left every translation box on screen. Fix: when translation is off for a chat, all translation boxes in that chat are removed too (only in that chat — other chats are untouched), and the auto-translate markers are reset so turning it back on re-translates those messages.

## v1.21 — changing your language now actually changes the translations (Bengali fix)

User picked My language = Bengali, but translations stayed English. Verified the Bengali translation itself works ("how are you doing today" -> "তুমি আজ কেমন আছো"), so the bug was elsewhere: translation boxes made in the old language stayed on screen, and auto-translate had already marked those messages done, so nothing ever re-translated to Bengali. Fix: every translation box now remembers which language it was made in; changing My language (or swapping languages, or changing it in the popup) clears all old boxes and re-translates everything to the new language, and clicking Translate on a message with a stale-language box re-translates it instead of just showing the old one. Works for every language in the list, not just Bengali — the language code is passed through to Google Translate for all 70+ languages.

## v1.20 — Translate text moved under the bubble (no more overlap)

The text-only Translate button sat beside the bubble, where it overlapped WhatsApp's own round hover button on a message (user's screenshot). It now sits under the bubble instead — right-aligned under my messages, left-aligned under theirs — where it can never overlap anything. Still text only, no pill, no border, no background.

## v1.19 — Translate button is text only, no pill/border

The beside-bubble Translate button no longer has the dark pill, border, background or shadow — it is just the green word "Translate" beside the message (underlined on hover), moved a little closer to the bubble now that it is narrower.

## v1.18 — swipe-reply (quoted) messages now translate

User's screenshot (Ahmed Samir Fcc): a swipe-reply only translated as its quoted text, or not at all, while new single texts translated fine. Cause: a quoted reply contains TWO texts — the quoted original in a small box at the top, and the reply itself underneath — and the code read the FIRST text element it found, which is the quoted one. So it translated the wrong text and put the translation box inside the quote where it couldn't be seen. Fix: the extension now reads only the reply's own text (`[data-testid="msg-text"]`, or the last text span outside any quoted block) for manual Translate, auto-translate incoming, and the original-under-sent-message, and ignores translation boxes stuck inside a quote.

## v1.17 — incoming replies now auto-translate

User's screenshot (Ahmed Samir Fcc, a long message): replies from anyone were not translating automatically. Three causes, all fixed:
- **It was off by default in every new chat.** Auto-translate incoming was false unless you opened settings in THAT chat and turned it on. It is now ON by default for every chat (the per-chat toggle can still turn it off in a chat where you don't want it).
- **A failed first try was never retried.** The old code marked a message "done" before translating it, so a message whose text wasn't loaded yet, or whose translation failed, stayed untranslated forever. Now a message is only marked done after the translation succeeds, and failed ones are retried on later scans (up to 5 tries).
- **Long messages failed.** The whole message was sent as one huge URL query. Messages over 400 characters are now split into sentence chunks and each chunk is translated separately.

## v1.16 — the Arabic is now put IN the box before you press Enter

Live test (v1.15, 2:30 PM, self-chat): the preview showed "English → Arabic: كيف حالك اليوم؟" but Enter still sent the English original — the Enter interception does not work in this WhatsApp build, as if our keydown listener was never there. So the fix changes the approach: when you pause typing, the translation is now put INTO the message box itself (with the original-tracking that stops mixed text, and the idempotent timer from v1.15), and WhatsApp's own Enter then sends the Arabic normally — no interception needed. Enter/Send now also let a fully-translated box through untouched. setInputText now verifies the replacement actually took and retries once if the box still holds the old text.

## v1.15 — fixed the v1.14 regression that killed the preview (and the send)

Live test in the user's own self-chat (2:24 PM): preview did NOT appear and Enter sent the English original. Cause: v1.14 made scan() call schedulePreview(), and scan() runs every 5 seconds and on every DOM mutation — WhatsApp mutates constantly — so the 600ms preview timer was reset over and over and never fired. Fix: a pending preview timer is never reset for the same text (idempotent scheduling), and the label is not wiped while a preview is pending. Also, if translation itself fails, the compose bar now says "translation failed, try again" and a hint says so on Enter, instead of silently sending English.

## v1.14 — preview now survives reopening the chat / refocusing the box

Found by a live check in the user's own Chrome: the preview "English → Arabic: كيف حالك اليوم؟" appeared for a full sentence, but after the chat pane was closed and reopened (draft text still there), the preview did not come back — the compose bar is recreated with the plain label and no input event fires to rebuild it. The translated preview is now stored and restored on every scan when the box still holds the same text.

## v1.13 — sentences: preview instead of translating in place

v1.12 still failed for sentences (your screenshot: "hello" -> "مرحبا" worked, "how are you" sent in English). The in-place live translation kept creating mixed text ("كيف are you") that Google returns unchanged, and the Enter-path state kept drifting out of sync with it. Fixed by removing in-place translation entirely:
- While you type, the box always holds your pure original text. The translation shows as a **preview** in the compose bar: "English → Arabic: كيف حالك" — so you can see the whole sentence will translate before you send.
- On Enter / Send, the full pure original sentence is translated in one go and sent. No mixed text, no state to drift.
- Send-button detection no longer falls back to "footer button:last-of-type" — that is the mic button, and clicking it made the extension think the message was sent when it wasn't.

## v1.12 — auto-translate now works for whole sentences, not just one word

Root cause, verified: the first word was translated in place ("how" -> "كيف"), so the box then held MIXED text ("كيف are you"). Google Translate sees the Arabic, decides the text is already Arabic, and returns it unchanged — so the rest of the sentence never translated. Fix: the extension now keeps the original text you typed separately, and every time it translates the WHOLE original ("how are you" -> "كيف حالك"), never the mixed box text. Typing that happens while a translation is in flight is no longer dropped either — it re-runs after. Same fix applied to the Enter intercept and the manual Translate button under the input box.

## v1.11 — auto-translate before sending, rewritten (was not working at all)

Root cause: the old version only translated at the moment you pressed Enter, then tried to click WhatsApp's Send button with one selector (`[data-testid="send"]`). In the current WhatsApp Web that button is usually a `span[data-icon="send"]` / `aria-label="Send"` inside a plain button, so the click was never found and the message never went out — or went out untranslated. Fixed three ways:
- **Live translate (primary):** when you pause typing for ~1 second, the text in the box is translated, so your normal Enter / Send sends the translation with WhatsApp's own send — no button-clicking needed.
- **Enter intercept (backup):** if you press Enter before the live translate ran, it translates, then tries every known Send button selector, then a real Enter key event on the input.
- **Never swallows a message:** if sending still fails, the translated text stays in the box and a hint says "Translated — press Enter again to send"; the next Enter goes straight through.
- New **"Auto-translate ON" badge** in the compose bar, so you can see at a glance that auto-send is on in THIS chat (it's per-chat — if the badge is missing, the toggle is off in that chat).

## v1.10 — swap languages button

- **Swap button** (the ⇄ icon from your screenshot) between Chat language and My language — in the Translation Settings panel and in the popup. One click swaps them for that chat only, with a smooth 180° spin, and saves the swap per-chat.

## v1.9 — auto-translate before sending actually sends

- **Bug fixed:** auto-send intercepted Enter, translated the text, then tried to send it by dispatching a synthetic Enter key event — WhatsApp ignores synthetic Enter events, so nothing was sent (or the original went out). It now sends by clicking WhatsApp's real Send button (polling until it appears after the text is replaced).
- **Now intercepts both ways of sending:** pressing Enter AND clicking the Send button, at document level, so it works even when WhatsApp recreates the input box (the old per-input listener could be lost).
- If translation fails, your original message is still sent as normal.

## v1.8 — button position from the bubble's real location (still the same problem fix)

- **Root cause:** the button side was decided once, from WhatsApp's class names / colours, which can be wrong or not ready yet — and it was never re-checked. Now the side is decided purely from where the bubble actually is on screen (right half = my message, button on its left; left half = their message, button on its right), and it is re-checked on every scan, on resize, and every 5 seconds. A button placed on the wrong side gets moved.
- **IMPORTANT after updating:** reloading the extension alone does NOT update an already-open WhatsApp tab. After Load unpacked / Reload in chrome://extensions, go to web.whatsapp.com and press **F5 / Ctrl+R** to reload the page. That is what loads the new code.

## v1.7 — my messages: Translate button on the left

- **Bug fixed:** in dark mode, outgoing (my) messages were not recognised as outgoing — the old check only knew the light-green bubble `#d9fdd3`. It now also knows dark green `#005c4b`, plus bubble position as a fallback. That was why the button for my messages was on the right and cut off at the screen edge (only a "T" visible in the screenshot).
- **My messages now get the button on the left side of my text**, incoming messages keep it on the right.
- **Safety net:** after adding a button, the script checks if it would run off-screen and flips it to the other side automatically.

## v1.6 — settings are separate for each conversation

- **Per-chat settings:** every chat now keeps its own enabled, Chat language, My language, auto-translate incoming, and auto-translate before sending — stored in `perChatSettings` by chat name. Changing settings in one chat does not change any other chat.
- **Switching chats loads that chat's settings** automatically (header bar, panel and popup all show the current chat's values). A new chat starts from the global defaults (English / Arabic).
- **Popup** now shows and saves the current chat's settings. The Chrome options page now sets only the defaults for new chats.
- Old per-chat on/off values are migrated automatically.

## v1.5 — small, smooth toggles

- **Bug fixed:** the settings toggles were stretching full-width because the toggle `<label>` was inheriting `flex: 1` from the row label rule. Toggles are now fixed at 36×20px, never stretch, with a smooth eased slide (`cubic-bezier(.4,0,.2,1)`). Same fix for the header bar toggle.
- **Responsive:** on narrow windows the panel shrinks to fit, rows stay compact.

## v1.4 — settings panel as a dropdown, not a centred modal

- **Translation Settings is now a dropdown** anchored just under the header, top-right under the gear — like the original screenshot. No full-screen dim, the chat stays visible behind it. Click the gear again, the X, or anywhere outside to close it.
- **Rows are horizontal again:** label on the left, dropdown / toggle on the right, exactly like the screenshot. The auto-send note sits under its label, with its toggle on the right.

## v1.3 — menu in the header, in-page Translation Settings

- **Menu bar moved into the chat header**, at the yellow-marked empty area just left of the video / search icons (it no longer floats over the messages). Falls back to floating top-right if the header can't be found.
- **Settings gear now opens an in-page Translation Settings panel** (like the screenshot), not the Chrome options page: Enable translation for this chat, Chat language (default Arabic), My language (default English), Automatically translate incoming messages, and Automatically translate my messages before sending — with the note that your message is translated and sent right away, and the original stays under the sent message.
- **Auto-translate before sending:** when that toggle is on, pressing Enter translates your text first, sends the translation, and shows your original underneath the sent message. If translation fails, your original is sent as normal.

## v1.2 — menu bar, no emoji, smooth UI

- **Translate button:** no emoji anymore — plain "Translate" text only.
- **Floating menu bar in WhatsApp Web** (like the user's second screenshot): a dark pill at the top of the chat with green **TRANSLATION ON** / grey **TRANSLATION OFF**, a smooth sliding toggle for this chat, a settings gear (opens the Settings page) and a translate-all button (translates all visible messages). Clean SVG icons only, smooth transitions on the toggle, buttons and bar.
- **Smooth UI:** transitions on the popup buttons, selects and switches too.

## v1.1 — matched to the user's example screenshot

- **Translation box is a little darker:** light mode `#d6d6d6` (was `#e9e9eb`), dark mode `#1d272b` — a shade darker than WhatsApp's dark bubble (`#202c33` / `#242626` in the screenshot), with light text. The extension detects WhatsApp's dark theme automatically.
- **Manual Translate button beside the bubble:** always visible (not only on hover), pill-shaped with a smiley icon like in the screenshot — on the right for incoming messages, on the left for outgoing ones so it never runs off the right edge. On narrow chats it falls back to under the bubble.

## Features

- **Support for 70+ languages** — pick your language and your chat's language in the popup.
- **Translate messages with one click** — hover over any message, click **Translate**, the translation appears underneath the original.
- **Translate before sending** — type in your language, click **Translate** under the message box, your text is replaced by the translation.
- **Automatic translation** — new incoming messages are translated automatically when enabled.
- **Per-conversation control** — enable / disable translation for each chat individually from the popup.
- **Privacy first** — no data is stored on any server. Settings stay in your browser (`chrome.storage`). Translation goes directly from your browser to Google Translate's free endpoint (MyMemory as fallback). No API key needed.

## Install (Chrome / Edge / Brave)

1. Download and unzip `whatsapp-translator.zip` (or use this folder as-is).
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top-right).
4. Click **Load unpacked** and select the `whatsapp-translator-extension` folder.
5. Open https://web.whatsapp.com and log in.
6. Click the extension icon in the toolbar to choose your languages.

## Use

- **Incoming message:** hover it → click **Translate** → translation shows below it. Click again to hide.
- **Outgoing message:** type in your language → click **Translate** under the input box → text is replaced → press Enter to send.
- **Auto:** in the popup, turn on *Automatic translation*.
- **Per chat:** open a chat, open the popup, toggle *Enable for this chat*.
- **Translate all:** in the popup, *Translate all visible messages*.

## Files

| File | What it does |
|---|---|
| `manifest.json` | Manifest V3, permissions, content-script registration |
| `content.js` | Finds WhatsApp messages / input box, adds buttons, calls the translator |
| `content.css` | Translate button, grey translation box, compose bar — styled like the screenshots |
| `languages.js` | The 70+ language list, shared by popup / options / content script |
| `popup.html` / `popup.js` / `popup.css` | Toolbar popup: current chat, per-chat toggle, auto-translate, language pickers |
| `options.html` / `options.js` | Settings page + how-to |
| `background.js` | Sets defaults on install, forwards settings changes to WhatsApp tabs |
| `icons/` | Extension icons |

## Notes / limits

- WhatsApp Web changes its page layout from time to time. If a Translate button stops appearing after a WhatsApp update, reload the page — the script rescans on load and on every new message. If it still doesn't appear, the message selectors in `content.js` (`[data-testid="msg-container"]`, `.selectable-text`, the compose-box input) are the place to update.
- Translation uses Google Translate's free endpoints, which need no key: `clients5.google.com` first (verified working — it translates "Don't forget to buy bread" to "No olvides comprar pan." exactly as in the screenshots), then `translate.googleapis.com`, then MyMemory as a fallback. Google can rate-limit after very heavy use; if that happens, wait a moment and try again.
- This only works on WhatsApp **Web** (web.whatsapp.com) in a desktop browser — not in the phone app.
