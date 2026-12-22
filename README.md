# Riffy

Riffy is a local guitar workbench for writing and comparing chord progressions. It needs no account, backend or AI key. This release covers phases 0, 1 and 1.5.

## Try two loops

1. **Phase 0:** Choose **Try an example**, then tap **D** in the chord palette. Press **Play** with Loop on at 96 BPM. Follow Em, C, G and D through two passes (20 seconds). Check that the moving waveform matches what you hear and Stop cuts the sound immediately.
2. **Phase 1:** Undo the D. In **Compare endings**, choose D, Am and B7 in turn. Each preview restarts at bar one and loops back to Em. Which ending makes you want to return to Em? **Play original** returns to the three saved bars. Reject a preview or apply B7, undo, redo and reload.

3. **Phase 1.5:** Play the loop and switch from **Steel-string** to **Clean electric** and **Overdriven**. Listen to how long each chord rings. Try **Strum** at zero, then 60 ms across six strings. Move **Tone** toward Warm to soften the attack or increase **Room** for more reflections. Changing the sound restarts active playback from bar one, including an ending preview. Reset sound restores the acoustic defaults. Sound settings last for the session and do not change your project or backups.

Type space-separated chords and press Enter to append them. Select a bar to see its frets and move, duplicate or remove it. Choose **Replace bar** before tapping a replacement. Tab and Enter operate the buttons. Outside text fields, Ctrl/Cmd+Z undoes and Shift+Ctrl/Cmd+Z redoes. Escape stops playback outside inputs.

The browser saves one current idea per origin in IndexedDB. Use **Export** before switching browsers, changing preview URLs or clearing site data. Import replaces the current idea and can be undone until reload. Previews and undo history stay in memory.

## Run and verify

Use a recent Node.js release (tested on 26.15.1) and npm. Serve on localhost or HTTPS.

```sh
npm ci
npx playwright install chromium
npm run dev
```

In a second terminal:

| Command | Result on 22 December 2026 |
| --- | --- |
| `npm run typecheck` | passed, no diagnostics |
| `npm run lint` | passed, no findings |
| `npm test` | passed, 9 tests in 3 files |
| `npm run build` | passed, Vite warned about the inline sample bundle size and Lucide's `use client` directives |
| `npm run e2e` | passed, 4 Chromium journeys against a fresh production build |

## Phase checklist

| Phase | Check | Status |
| --- | --- | --- |
| 0 | Exact Em and D pitches, muted strings, all ten chord tone sets and string numbering | passed |
| 0 | 0, 2.5, 5, 7.5 second starts and 10 second cycle across 20 calculated loops | passed |
| 0 | Invalid frets, unknown shapes and zero BPM rejected; restart, stop and remount cleanup | passed |
| 0 | Chromium generated a non-silent ten-second buffer and marked bars 1–4 twice | passed |
| 0 | A person heard both passes, checked highlight alignment and immediate silence on Stop | untested |
| 1 | Em C G includes G major and E minor; single chords show multiple possibilities | passed |
| 1 | D, Am and B7 previews, rejection, apply once, undo, redo and reload at 97 BPM | passed |
| 1 | B7 remains available with no exact key; Fmaj7 is distinct and F rejects the whole entry | passed |
| 1 | Clean-context JSON round trip preserves events; malformed and future files leave work intact; failed save offers export | passed |
| 1 | Keyboard editing and comparison in a 390 px Chromium viewport without model access | passed |
| 1 | Player feedback and physical device listening | untested |
| 1.5 | Strum timing, open-string overlap, damping, all three sampled voices offline after page load, sliders, reset and fallback recovery | passed |
| 1.5 | Human evaluation of timbre, balance and feel | untested |

## Implementation notes

`src/music.ts` owns the versioned catalogue, validation, timing, backup and key matching. Backups carry the used shapes and reject mismatches rather than changing the sound. `src/audio.ts` plays a single Web Audio buffer. The audio clock repeats it; animation frames only read position.

`src/guitar.ts` renders the strums using [FluidR3 samples](public/guitar-credits.txt) from Frank Wen via MIDI.js Soundfonts, licensed under [CC BY 3.0 US](https://creativecommons.org/licenses/by/3.0/us/). Vite embeds 20 MP3s per guitar so changing instruments works offline after loading. Samples are indexed by pitch, not separate recordings of every string and fret. Notes decay after roughly three seconds, so slower tempos can leave space before the next chord. If decoding fails, Riffy offers synth playback and retries on Play.

`src/App.tsx` and `src/style.css` provide the editor and comparisons. `src/main.tsx` opens storage and leaves unreadable data untouched. `src/*.test.*` covers domain and interaction checks; `tests/workbench.spec.ts` runs the browser journeys. The root HTML, npm lockfile, TypeScript, ESLint and Playwright configuration set up the app and checks.

Next: complete the listening check above. Phase 2 is the first teacher release and is outside this build.
