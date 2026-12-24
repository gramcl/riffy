# Riffy

Riffy is a local-first guitar workbench for writing chord progressions, rhythms and riffs and arranging them into songs. Through phase 9.7, editing, recording, transcription, playback and local teaching work without an account or AI key. Live coaching uses an optional Node server.

Start with chords, a riff, a recording or an empty song. **Add to song** copies your progression, riff or transcription draft into a new section. Choose a section name and confirm the bar count. Edit the copy independently, or use **Undo** in Song to remove it. You can also write directly in Song. On phones, tap the sliders beside the guitar voices for Tone, Room and Strum.

## Try two loops

1. **Phase 0:** Choose **Try an example**, then tap **D** in the chord palette. Press **Play** with Loop on at 96 BPM. Follow Em, C, G and D through two passes (20 seconds). Check that the moving waveform matches what you hear and Stop cuts the sound immediately.
2. **Phase 1:** Undo the D. In **Compare endings**, choose D, Am and B7 in turn. Each preview restarts at bar one and loops back to Em. Which ending makes you want to return to Em? **Play original** returns to the three saved bars. Reject a preview or apply B7, undo, redo and reload.

3. **Phase 1.5:** Play the loop and switch from **Steel-string** to **Clean electric** and **Overdriven**. Listen to how long each chord rings. Try **Strum** at zero, then 60 ms across six strings. Move **Tone** toward Warm to soften the attack or increase **Room** for more reflections. Changing the sound restarts active playback from bar one, including an ending preview. Reset sound restores the acoustic defaults. Sound settings last for the session and do not change your project or backups.

Type space-separated chords and press Enter to append them. Select a bar to see its frets and move, duplicate or remove it. Choose **Replace bar** before tapping a replacement. Tab and Enter operate the buttons. Outside text fields, Ctrl/Cmd+Z undoes and Shift+Ctrl/Cmd+Z redoes. Escape stops playback outside inputs.

The browser autosaves projects in IndexedDB for this site. Before switching browsers, changing preview URLs or clearing site data, download a full backup of each project you want to keep. **Import JSON** replaces the current score and can be undone until reload. Previews and undo history stay in memory.

## Phase 2: choose an ending by ear

Start with **Em C G** and select **Where could this go?** Guide compares the entire loop, from the last bar back to the first. Listen to D, Am and B7 twice each in local or mock mode. Pick one and describe what you heard before choosing **Reveal theory**. For B7, play fret 1 then fret 2 on the D string. Can you hear D♯ rise to E?

**Hint** gives a constraint without naming an ending. **Show me** adds a physical exercise to each choice. The finger limit counts fretted strings, one finger each. If no other shape fits, relax the limit. **Why?** and the question field start a new turn about the auditioned ending. Only **Apply** changes your loop. Undo removes that one bar. At 16 bars, remove a bar before asking again.

### Choose how the teacher answers

- **Local:** Leave `OPENAI_API_KEY` unset. Riffy ranks verified shapes and uses listening prompts based on the movement between shapes. It recognises simple preferences like “stronger” or “contrast”; it cannot answer arbitrary questions. If the API is unreachable, slow or invalid, the browser uses the same local rules.
- **Mock:** Run `RIFFY_TEACHER=mock npm run dev` for deterministic, network-free provider tests. The panel labels these answers **Mock suggestions** even when a key is present.
- **Live:** Set `OPENAI_API_KEY` in the server process's secret environment, unset `RIFFY_TEACHER`, then start the app. Optionally set `RIFFY_MODEL` (default `gpt-4.1-mini`) to an OpenAI model supporting structured output. Never use a `VITE_` prefix for credentials. Run `npm run build && npm start` for the Node server on `PORT` (default 3000). Keep this single-player server private: there is no user authentication or spending quota. Live turns may incur provider charges.

An explicit question sends the current loop, project ID, revision, BPM, available shapes, help level, finger limit and any chosen ending to `/api/teacher`. `server/api.ts` sends only the musical facts, preferences and question to OpenAI, with storage disabled. Do not put private details in the question. Hint needs no model. Editing, playback, reveal, apply and undo stay local. `src/teacher.ts` computes candidates and validates responses on both sides. The model selects IDs and supplies listening cues in one structured call, capped at four steps and 20 seconds. The app derives the theory and guitar instructions from the frets. `src/TeacherPanel.tsx` cancels superseded turns. Score edits discard pending suggestions and invalidate old targets.

## Phase 3: write a groove

1. Select Em and choose **Four downs** under Groove. **Apply groove**, then export a backup. Choose **Push beat 3**. Switch between **Original** and **Variation** while counting “1 & 2 & 3 & 4 &”. Gold marks the two changed slots. Can you hear the third downstroke land on the & of 2 instead of 3?
2. **Discard** keeps the original. **Apply groove** changes only this bar. **Copy to all bars** replaces all rhythms in one undoable edit. Export the second version, reopen it and slow the tempo to 80 BPM.
3. Choose a tool, then tap a slot. **Sustain** extends a downstroke or upstroke. **Rest** cuts it. **Mute** plays a short damped stroke. **Accent** toggles emphasis on an attack. **Reset bar** restores the original single ringing chord.
4. Enable **Count-in** for four clicks before playback and **Metronome** for a continuing pulse. Changing either stops playback. Use **Loop bar** to practise the selection or **Play** for the full progression. Practice settings and unaccepted variations stay out of backups.

`src/GroovePanel.tsx` and `src/groove.ts` edit eight optional eighth-note slots per bar. Each slot's position and following sustains determine the start tick and duration in `src/music.ts`. Version 1 bars without a pattern keep their original open-string overlap. `src/audio.ts` places the count-in before the Web Audio loop start, so it never repeats.

## Phase 4: develop a riff in tab

1. Switch to **Riff tab**. Choose **Try E5 · G5 · A5 · G5** or enter `022xxx`, `355xxx`, `577xxx`, `355xxx` on beats 1–4. Read those shapes from the bottom row up. Leave the top three strings blank. Length **2/8** gives each chord one beat.
2. Tap a string at the beat you want, then tap a fret number below that bar. **0** plays the open string. Use **13+** for higher frets. With a keyboard, move with the arrow keys, type a fret from 0 to 24 and press Enter. Stack notes in one column for simultaneous attacks. A purple line holds a note. **Erase note** removes one attack; **Rest column** cuts all strings at that point. Accent and palm mute apply to the selected attack. Expand **Event summary** for the counts, strings, frets, lengths and articulations.
3. Choose **Repeat bar 1**, then **Rest last beat**. Compare **Original** and **Variation**. Listen for space before the return to E5. Discard, then try **Push last attack** to move the final chord one eighth earlier. Only **Apply variation** saves a preview. Undo restores the previous phrase.
4. Slow to 80 BPM, enable **Count-in** and loop the phrase. Can you keep counting beat 4 through the gap? Retuning to Drop D lowers string 6 by two semitones and leaves the frets unchanged. The editor asks before retuning a populated riff.

Chords and one two-bar riff share tempo, history and a backup. Play uses the visible editor. The optional `riff` in version 1 keeps its own tuning, length and notes. Old backups need no migration. `src/RiffPanel.tsx` edits notes in eighths. `src/riff.ts` validates string occupancy and bar boundaries, then compiles to the same timed notes as chord playback. Palm mute uses a short decay. `src/guitar.ts` pitch-shifts the nearest sample for unrecorded frets, including low D. Very high frets can have a shorter decay. Tab uses simultaneous attacks, so the chord strum slider is hidden.

## Phase 5: arrange a song

1. Open **Song** and choose **Try a 40-bar song**, write directly in Song or add a copy of your current chords or riff. **Add** starts a new section. **Append** extends the selected section. Later edits in Chords or Riff tab leave these copies alone.
2. Select a position, name it and add playing notes. Intensity is a visual cue for the player and does not change volume. Use **Repeat** to link another position. Drag a row or use the arrows to move it. The editor lists all positions affected by an edit.
3. In the example, change the chord at bar 20 and check bar 36. Select position 5, choose **Make independent** and change bar 36 to B7. Does the return to Em in the outro feel different? Try the teacher's suggestion or add a bar of silence before the next section.
4. **Play** runs the song once by default. The example lasts 100 seconds at 96 BPM before any count-in. **Print sheet** prints the same order with chord changes, tab, rests, tuning and repeat labels. Export a JSON backup to keep an editable copy.

## Phase 5.5: write directly in Song

Choose a section preset, then **Write a chord progression**. Tap a quick chord or type `Em C G Dma`. Tap the speaker to hear Dmaj7, choose its name to complete the last chord, then press Enter. The numbers show frets from low E to high E. Dmaj7 uses × × 0 2 2 2. **Chords** and **Song** both support all 12 roots with major, m, 7, maj7, m7, sus2, sus4, 5 and dim. Sharp and flat equivalents share a shape and a display name.

Tap a bar number and **Edit groove**. **Play section** auditions just that section, including rests. **Play** in the top toolbar plays the whole song. Use **Add next section** for a new part, or extend the selected part with another chord clip or riff. **Write a guitar riff** opens the fret pad inside the song. **Repeat** shares edits, while **Copy independently** starts a separate version immediately.

## Phase 6: revisit clips and lessons

Open **Clip library** from any editor. Choose a chord progression, riff or song clip, then give it a name, key, tags and technique. Search terms combine, so `80 blues` finds clips matching both. Filter by key to distinguish E from Em. **Preview** plays up to two bars at the saved tempo. **Copy to song** adds an independent section at the current project tempo.

In **Player profile**, choose the default teaching style and restrict suggestions to open shapes. **Reveal theory** explains how each ending returns to your first chord. Review your lessons and applied endings in the profile, mark concept progress or clear your history without losing preferences or music. The library, profile and history live in this browser, outside project exports and teacher requests. Only the resulting shape list and teaching style affect requests.

## Phase 7: practise with a band

In **Song**, create a section or try the 40-bar example. Choose **Try bass & drums**, then **Play band**. Compare with **Guitar only**. Tap an eighth-note cell to add or remove a bass, kick, snare or hi-hat attack. One rhythm repeats across the song. Bass follows each chord root, or the first note in a riff bar. Empty riff bars and gaps between clips stay silent.

Choose **Bass style** and **Drum style** independently. Try **Root & fifth** with **Country train**, **Driving eighths** with **Indie rock**, or **Octave bounce** with **Funk**. Changing a style previews just that part against the other part. Tap **Play band** to listen. Editing the grid shows **Custom** when the pattern no longer matches a style.

For a matched rhythm section, choose the same style in both menus. **Grunge** leaves space around a half-time snare. **Heavy rock** locks the bass to paired kick hits. **Blues** plays a shuffled boogie line over a swung hi-hat. Only the parts set to Blues swing, so you can try straight bass against shuffled drums.

**Keep band** saves the rhythm with the song, including in JSON backups. **Discard** drops the preview. Subsequent rhythm changes and **Remove band** support Undo. Use **Play section** with Loop and Count-in to practise one part. Mute the guide guitar and play along. Mute, solo, volume and pan work during playback and reset on reload.

## Phase 8: capture a performance

Open **Takes** from any editor. Turn on **Count-in** for four clicks at the project tempo, or press **Record** to start immediately. Only Record requests microphone access. Watch the input meter, play your idea and press **Stop recording** to release the microphone.

Move **Start** and **End** to isolate a phrase. Turn on **Repeat** and press **Play take** to practise over it. **Reset trim** restores the full recording. Choose **Attach to section** to reopen the take from Song, including from linked repeats. Linking a take does not mix it into the arrangement. Deleting a take removes its audio and link without changing the song.

**Download original** saves the full, untrimmed audio. Use a `.riffy` backup to keep recordings, trims and links together. If storage fills up, download the unsaved take before reloading or free space and retry.

## Phase 9: turn a take into a tab draft

Set the project tempo, capo and tuning in **Riff tab**. Play one note at a time and damp unused strings. You can pick a ringing note again without leaving a gap. In **Takes**, trim the start to beat one and choose **Transcribe to tab**. Riffy analyses up to two bars from that point on your device. It does not detect tempo, chords or separate instruments in a mix.

Compare **Original** with **Tab preview**. Each row is one bar of eighth notes. A question mark flags uncertain pitch or timing. Tap a beat to change pitch, move it, adjust length or choose another string and fret. Choose **Rest** to remove an attack. Tap an empty beat and pick a pitch to add one. The suggested fingering favours low frets; audio alone cannot tell which string you used.

Choose **Add to song** to keep the draft as a separate section, or apply it to the riff editor. **Undo** reverses the edit. Closing Takes, changing the selection or switching recordings discards the draft. The original audio and existing song sections stay intact.

### Microphone benchmark: 77 of 80 notes matched

The detector checks for a fresh pick by comparing loudness and high-frequency energy with the preceding 30 ms. It estimates background level from the take, votes across pitch estimates and listens for sustained changes without a fresh attack. A brief harmonic is less likely to set the pitch for a whole note.

The pilot used [GuitarSet 1.1.0](https://doi.org/10.5281/zenodo.3371780) by Qingyang Xi, Rachel M. Bittner, Johan Pauwels, Xuzhou Ye and Juan P. Bello ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Development passages came from players 00 and 02. The test used ten different microphone recordings from players 03–05. Each excerpt fits two bars and has eight labelled attacks at least 180 ms apart, notes at least 110 ms long and no more than 25 ms overlap. We matched exact rounded MIDI pitch and onset within 100 ms, one-to-one, before quantisation.

| Detector | Matches | Extra predictions | Precision | Recall | Median absolute onset error |
| --- | ---: | ---: | ---: | ---: | ---: |
| Initial | 56/80 | 6 | 90.3% | 70.0% | 9.8 ms |
| Revised | 77/80 | 4 | 95.1% | 96.3% | 11.8 ms |

One octave error and two closely spaced notes accounted for the three misses. These results do not measure fingering, duration, grid placement or phone microphone quality. To reproduce with FFmpeg, extract `annotation.zip` and `audio_mono-mic.zip` into the same directory and run `node tests/transcription.bench.ts /path/to/extracted-files`. No recordings ship with the app.

Without a directory, `node tests/transcription.bench.ts` checks ten arrangements of the bundled steel-string and clean electric samples after an Opus round trip. All 80 predictions matched all 80 labels (5.7 ms median absolute onset error).

In one scripted Chromium touch comparison on arrangements 1, 2 and 6, each target used eight quarter notes. Reviewing the pitches and adjusting six lengths per riff took 0.52, 0.55 and 0.53 seconds. From **Transcribe** through **Apply**, the runs took 0.79, 0.81 and 0.80 seconds versus 1.10, 1.11 and 1.13 seconds tapping cells and frets manually. These timings measure browser automation, excluding recording and listening. They cannot establish a speed advantage for a player.

Time a player entering three riffs both ways, including listening and corrections, before deciding whether assistance saves time.

## Phase 9.6: keep multiple projects and back up recordings

Open **Projects** to create, switch, rename, duplicate or archive songs. Your previous score and recordings start together in the first project. Use **Takes** beside another project to copy individual recordings. Projects have independent recordings and undo histories. The clip library and player profile stay shared.

In **Backup & export**, choose **Download full backup** for the score, saved band, original recordings, trims, sync and section links. **Restore as new project** opens a `.riffy` backup or score-only JSON alongside your work. Backups exclude the shared library and profile. Sound and mixer controls reset when switching projects.

Choose Chords, Riff or Song to export stereo WAV, MIDI notes or a text sheet. WAV uses the current sound and mix. MIDI approximates pitch changes with notes. Use the sheet for fingerings and the full backup for editable techniques. These three exports exclude microphone recordings.

## Phase 9.7: record with the band and shape the guitar part

In Song, put on wired headphones and choose **Takes → Record over song**. Play after four clicks. Recording stops at the end. Replay together and move **Take sync** left if the take sounds late or right if early. Replay follows the current arrangement, so duplicate the project before changing tempo or structure if you want to keep the original backing.

Set a capo to raise guitar and bass together while keeping the written shapes and frets relative to the capo. In **Riff tab**, choose a tuning, select a note and set picking strength or a technique such as slide, bend, vibrato, hammer-on or pull-off. Try Drive and Delay alongside Room.

## Run and verify

Use Node.js 22.18+ with native TypeScript support (tested on 26.15.1) and npm. Serve on localhost or HTTPS.

```sh
npm ci
npx playwright install chromium
npm run dev
```

In a second terminal:

| Command | Result on 24 December 2026 |
| --- | --- |
| `npm run typecheck` | passed, no diagnostics |
| `npm run lint` | passed, no findings |
| `npm test` | passed, 47 tests in 10 files |
| `npm run build` | passed, Vite warned about the inline sample bundle size and Lucide's `use client` directives |
| `npm run e2e` | passed, 26 Chromium journeys against a fresh production build |

## Phase checklist

| Phase | Check | Status |
| --- | --- | --- |
| 0 | Exact Em and D pitches, muted strings, all ten chord tone sets and string numbering | passed |
| 0 | 0, 2.5, 5, 7.5 second starts and 10 second cycle across 20 calculated loops | passed |
| 0 | Invalid frets, unknown shapes and zero BPM rejected; restart, stop and remount cleanup | passed |
| 0 | Chromium generated a non-silent ten-second buffer and marked bars 1–4 twice | passed |
| 0 | Plain MIDI 48 and 55 through the same transport with fake output: starts at 0 and 2.5 s, lengths 0.625 and 0.3125 s, loop at 5 s including silence, Stop disconnects the buffer | passed |
| 0 | A person heard both passes, checked highlight alignment and immediate silence on Stop | untested |
| 1 | Em C G includes G major and E minor; single chords show multiple possibilities | passed |
| 1 | D, Am and B7 previews, rejection, apply once, undo, redo and reload at 97 BPM | passed |
| 1 | B7 remains available with no exact key; F and Fmaj7 are distinct and an unknown chord rejects the whole entry | passed |
| 1 | Clean-context JSON round trip preserves events; malformed and future files leave work intact; failed save offers export | passed |
| 1 | Pre-change v1 Em C G backup re-exports unchanged and preserves all 17 strummed pitches, attacks and durations at 96 BPM | passed |
| 1 | Keyboard editing and comparison in a 390 px Chromium viewport without model access | passed |
| 1 | Player feedback and physical device listening | untested |
| 1.5 | Strum timing, open-string overlap, damping, all three sampled voices offline after page load, sliders, reset and fallback recovery | passed |
| 1.5 | Human evaluation of timbre, balance and feel | untested |
| 2 | D, Am and B7 preview audio matches the corresponding manual endings; D♯ moves to E on the D string | passed |
| 2 | Mock follow-up retains B7, Hint conceals solutions, and previews, tempo changes and apply send no teacher requests | passed |
| 2 | Repeated chords, ambiguous keys, shape limits, invalid IDs, duplicates, late edits, double apply, timeout, missing key and offline playback | passed |
| 2 | OpenAI SDK with simulated provider responses, including invalid selection fallback | passed |
| 2 | Live provider teaching turn (separate from model access and mock checks) | untested |
| 2 | Player assessment of clarity, physical playability, audible differences and independent variation | untested |
| 3 | At 96 BPM eighths are 312.5 ms apart. Both downstroke patterns last 2.5 seconds with identical pitches. Upstrokes, mute, rest, sustain and accent produce distinct events | passed |
| 3 | Both rhythms round-trip at 96 BPM and compile at 80 BPM. Chromium checks changed slots, discard, apply, copy, undo, redo, slower reload and click audio at 390 px | passed |
| 3 | Guitarist reopens both versions, counts the moved stroke aloud and plays along at a slower tempo | untested |
| 4 | Keyboard entry of E5 G5 A5 G5, repeat, three removed notes, unchanged first bar audio energy, discard, apply, undo and pitch order after shifting the attack | passed |
| 4 | Drop D confirmation, MIDI 40 to 38, reload, JSON round trip, all three sounds, simultaneous notes, overlap rejection, accents, palm muting and summary at 390 px | passed |
| 4 | Guitarist plays both bars slowly and explains the effect of the final rest | untested |
| 5 | 40 bars at 96 BPM, exact boundary attacks, linked and detached choruses, drag and arrow moves, reload, export, mixed chord/tab sheet and authored rests | passed |
| 5 | Guitarist performs an original arrangement and explains a recurring idea and contrast | untested |
| 5.5 | All 108 chord pitch sets and backup shapes, autocomplete, audible preview buffer, inline groove and tab edits, independent copies, section versus song duration | passed |
| 6 | Five saved ideas, two in E, filtered playback at 80 BPM, independent song edits, open-only requests, no matches, preference removal and separate history deletion | passed |
| 7 | Chord roots, rests, linked sections, ten drum loops each at 96 and 120 BPM, live mixing, count-in and unchanged guitar notes after removal | passed |
| 7 | Guitarist plays along with the guide muted | untested |
| 8 | Chromium simulated microphone: 20-second take, trimmed loop, section link, reload, identical original download, mic release, no HTTP requests and independent deletion | passed |
| 8 | Simulated permission denial, storage exhaustion and interrupted capture preserve earlier recording and song | passed |
| 8 | Record a guitar with a physical phone microphone | untested |
| 9 | Offline draft, playback comparison, alternate string, pitch and timing edits, discard, replace, undo and unchanged original | passed |
| 9 | Held-out GuitarSet microphone excerpts, 85% precision and recall targets | passed |
| 9 | Player correction time | untested |
| 9.5 | Start from an idea and copy it into an independent song section | passed |
| 9.6 | Migrate existing work, isolate projects, restore backups and export WAV, MIDI and text | passed |
| 9.7 | Simulated recording with accompaniment, timing correction, expressive tab and capo playback | passed |
| 9.6–10 | Guitar Pro transfer, physical microphone timing and drift on the target device | untested |

## Implementation notes

`src/music.ts` keeps version 1 bars and shapes as the editable guitar part. `backup` and `restore` still check the catalogue and frets. `compile` resolves tuning, strum and damping into timed pitches. Key matching uses the same voicings and `keysForPitches` accepts pitches alone. The teacher still checks guitar fingerings and revisions before offering edits.

`src/timing.ts` converts a `NoteSequence` at 480 ticks per beat into seconds. Its explicit length preserves trailing silence. `src/App.tsx` passes that sequence and `guitarOutput` to `Transport.play` in `src/audio.ts` for both previews and ordinary playback. Web Audio loops equal-length buffers on one clock. Animation frames only read position. Stop invalidates pending loads and silences every track.

The optional `song` in version 1 references sections in performance order. Each section stores clips separately from their placements on one guitar track. `src/song.ts` combines section, placement and note offsets once. Song length includes silence. The editor limits songs to 128 bars and sections to 32 placements to bound whole-buffer rendering. Older backups load without migration. `src/band.ts` derives bass and drum parts from the same placements and the optional song rhythm. Each track has its own gain and pan. Practice clicks bypass the track mix.

`src/guitar.ts` renders the strums using [FluidR3 samples](public/guitar-credits.txt) from Frank Wen via MIDI.js Soundfonts, licensed under [CC BY 3.0 US](https://creativecommons.org/licenses/by/3.0/us/). Vite embeds 20 MP3s per guitar so changing instruments works offline after loading. Samples are indexed by pitch, not separate recordings of every string and fret. Notes decay after roughly three seconds, so slower tempos can leave space before the next chord. If decoding fails, Riffy offers synth playback and retries on Play.

`src/App.tsx` and `src/style.css` provide the editor and comparisons. `src/main.tsx` opens storage and leaves unreadable data untouched. `src/*.test.*` covers domain and interaction checks; `tests/workbench.spec.ts` runs the browser journeys. The root HTML, npm lockfile, TypeScript, ESLint and Playwright configuration set up the app and checks.

Next: try a 30-minute player session. Spend five minutes entering a section, five comparing by ear, five playing the change, ten writing a different ending without suggestions and five reopening and explaining the idea. Record what you heard and one next step.
