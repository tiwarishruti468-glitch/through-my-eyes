# Through My Eyes 🤍

A private little world, built for someone who struggles with self-doubt, overthinking, and self-sabotage — so they always have a place to feel loved, appreciated, and held. Warm, calming, minimal. Like receiving a hug from someone who truly loves them.

## Files

| File | Purpose |
|---|---|
| `index.html` | The whole app (design + structure) |
| `data.js` | Every word — 100 reasons, letters, open-when notes, affirmations, moods |
| `app.js` | All the magic — navigation, passcode, favorites, media, voices |

## How to use it

**Open it on a phone** — upload/serve the folder, open `index.html` in a phone browser (Chrome/Safari).

**Make it feel like a real app:**
- **iPhone/Safari:** tap Share → **Add to Home Screen** → name it "Through My Eyes". It opens full-screen with no browser chrome.
- **Android/Chrome:** tap ⋮ menu → **Add to Home Screen** / **Install app**.

Everything is saved **on the device** (localStorage + IndexedDB). Nothing is uploaded anywhere — it's a private space.

## First setup (recommended)

1. Tap **Add to Home Screen** first so it behaves like an app.
2. In **More → Passcode & Privacy**, turn on a 4-digit passcode so only he (and you) can open it.
3. Optional: set **names** in Settings → they appear in the greetings.

## The 8 places inside

1. **Home** — gentle time-of-day greeting, one daily affirmation ("Today's whisper"), the big **"I Need You Right Now ❤️"** button (random heartfelt message / reason / letter excerpt / memory), quick mood check-in, and shortcuts.
2. **Open When…** — 8 sealed envelopes (giving up, anxious, missing me, not enough, need a hug, can't sleep, angry, overwhelmed). Tap the envelope to unseal it — a wax-seal letter unfolds.
3. **Letters to You** — 6 full-length handwritten-style letters for hard days, doubt, distance, quiet moments, running away, and ordinary Tuesdays.
4. **Our Timeline** — add memories with **photos**, **videos**, **captions**, and even **voice notes** (recorded right in the app). Every photo is auto-compressed; voice notes cap at 60 s.
5. **Reasons I Love You** — exactly **100 reasons**, one at a time, with progress bar, shuffle, and Surprise Me.
6. **Your Wins** — she saves his small daily achievements; each one gets confetti 🎉.
7. **Mood Check-in** — 11 moods; picking one leads him through a slow breathing moment, then a tailored message, a physical grounding tip, a small action, and an affirmation.
8. **Favorites** — every ♥ tapped anywhere (messages, reasons, letters, memories, affirmations) is kept here.

## Personalizing

- **Add real photos/videos** via the ＋ on the Our Timeline screen (gallery/camera access).
- **Record voice notes** in the add-memory screen — favorite moments narrated by her voice.
- **Daily affirmation** rotates each day, so he always gets a fresh whisper.
- Letter and reason text can be edited directly in `data.js` to match your real inside jokes and memories.

## Privacy & data

- **Passcode:** SHA-256 hashed + salted, stored only on the device. Wrong code → gentle shake. "Forgot? Start fresh" wipes the device data.
- **Backup:** More → Backup & Reset → Export downloads everything as JSON (photos & voice notes live on-device and stay there).
- **Reset:** clears all local data.

## Notes

- Works fully offline after first load (fonts fall back gracefully).
- Respects `prefers-reduced-motion`.
- Photos bigger than ~1000 px are compressed automatically; videos under 20 MB are stored as-is.
- **Not** connected to any server — no accounts, no tracking, no analytics. Just love. 🤍
