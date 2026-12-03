# Voice pipeline (Chronicles of Iron & Aether)

The game speaks with recorded voices: the hero's battle cries and the townspeople's lines (`src/assets/voice`, loaded by
`src/core/VoiceBank.ts`). One TTS call produces a whole clip (one voice, up to 1500 chars, one line per paragraph); these tools
cut the clip into line files and write `manifest.json`.

1. `npx esbuild tools/voice/collect_lines.ts --bundle --platform=node --format=cjs --outfile=/tmp/collect_lines.cjs && node /tmp/collect_lines.cjs alive json > tools/voice/lines_alive.json`
   — every line an NPC can say while the island's monster lives.
2. `python3 tools/voice/build_texts.py` — `voice_raw/<clip>.txt` (what to speak) + `.json` (line list). Roles map to voices:
   hero = voice-00 (+ `hero2` extra barks), captain 01, smith 02, herbalist 03, beastmaster 04, elder 05, merchant 06, villager1 07, villager2 08.
3. Generate each `.txt` with its voice and save as `voice_raw/<clip>.wav` (the archived copies are `.flac`).
4. Cut (needs `pip install imageio-ffmpeg faster-whisper`):
   - `python3 tools/voice/build_assets.py voice_out` — cuts at the pauses (DP over silences).
   - `python3 tools/voice/align_asr.py` then `python3 tools/voice/build_assets.py voice_out2 --asr` — cuts at the pauses between the recognised words.
   - `python3 tools/voice/verify_asr.py <dir> tiny.en <report.json>` for each, then `python3 tools/voice/merge_assets.py` keeps the better cut per line.
5. Copy the result into `src/assets/voice`. Lines are found by role + FNV hash of their exact text (see `lineHash`), so a line without a clip just keeps the typing blips.


## Second session: foes, Sovereigns and more townsfolk

Text lives in `src/data/foeBarks.ts` (foe barks by kind), `src/data/bossLines.ts` (each Sovereign: two intros, phase II, taunt, hurt, defeat)
and `src/data/npcVariants.ts` (per-role greetings, night lines, fear / thanks, tips, gossip, class remarks).

1. `npx esbuild tools/voice/build_texts_j.ts --bundle --platform=node --format=cjs --outfile=/tmp/bt_j.cjs && node /tmp/bt_j.cjs`
   (run from the project root; `ROLES=smith,herbalist` limits the townsfolk clips) -> `voice_raw/<clip>.txt|json`.
   Clips and voices: `bossdeep` voice-09, `bossnoble` voice-10, `bossfem` voice-11 (Zephyra + the female foe barks), `foem` voice-14 (male foe barks),
   `npc2_<role>` the role's own voice (captain 01, smith 02, herbalist 03, beastmaster 04, elder 05, merchant 06, villager1 07, villager2 08).
2. Generate each `.txt` with its voice -> `voice_raw/<clip>.wav` (one call per clip, at most 10 per turn; the TTS filter refuses graphic threats:
   keep the lines theatrical, not gory).
3. `python3 tools/voice/align_asr.py <clips...>` (recogniser word times), then `python3 tools/voice/build_extra.py <clips...>`:
   cuts the lines, dresses each Sovereign's voice (ffmpeg presets in `build_extra.py`: stone, furnace, ghost layers, choir ...),
   levels them and merges `boss`, `foe` and `npc` entries into `src/assets/voice/manifest.json`.
4. Until `foem.wav` exists the male foe barks are the female takes lowered in pitch (`foe/m`); record `foem`, delete `src/assets/voice/foe/m`, rebuild.

Runtime: `VoiceBank.foe(tag, kind, {rate})` (own channel, pitch shift per foe type), `VoiceBank.boss(island, text)`, `VoiceBank.npc(role, text)`.
The manifest is fetched at start-up (not bundled), so a re-recorded session needs no rebuild of the code.
