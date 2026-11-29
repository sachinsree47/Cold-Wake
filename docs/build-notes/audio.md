# audio

## Summary
The audio module is complete: every sound, loop, ambience and music track is synthesised with Web Audio, and the contract file is now a real engine. The signal path is voices > buses (sfx, ambience, music, ui) > world > underwater stage (dry/wet crossfade, two low-pass filters, pressure hum) > master gain > 24 Hz high-pass > compressor > soft wave-shaper limiter > output. There are two generated convolution reverbs on sends: a short wooden room for the cabin and a wide dark decay for the sea. The AudioContext is created lazily and only after a user gesture, so Chrome never logs its autoplay warning; the engine also unlocks itself on the first keydown or pointerdown. Requested state (ambience, loops, music, intensity, flood, underwater, mute, volume) is remembered before unlock and applied when the context starts; one-shots requested before unlock are dropped. Without Web Audio every method is a silent no-op. The synthesis lives in AudioCore, which runs on any BaseAudioContext, so the sandbox can render the real engine through an OfflineAudioContext and measure it. There are 32 one-shot recipes with intensity and per-call random variation, a 24-voice cap that steals the oldest voice with a fade, 8 self-evolving loops driven by small looping control tables, and 7 ambience presets with crossfades and automatically scattered creaks, groans and drips. setFlood drives the cabin water from a trickle to a roar. The five original music tracks are played by a sequencer that queues notes 0.2 s ahead of the audio clock; the flood track has six layers that fade in smoothly with music intensity. I reused the earlier engineer's helpers (dsp, analysis, graph, patch, instruments) with fixes, so no file is orphaned. I did four measure-and-fix rounds. Final numbers: no NaN, no DC, nothing silent; the loudest single sound peaks at 0.79 and the busiest mixes (deck, collision, cabin climax) peak at 0.73 to 0.85. The bell rings about 3 s and is the brightest of the ship sounds; the impact is 93% energy below 200 Hz; the scrape changes level and brightness over its length; doorThump gets louder and brighter with intensity; the flood track goes from 0.065 RMS at intensity 0 to 0.17 at 1; underwater drops the spectral centroid from about 420 Hz to about 85 Hz. In the waltz, 94% of detected note onsets fall within 25 ms of the half-beat grid, and the 3-beat periodicity (0.287) is stronger than 2 beats (0.262) or 4 beats (0.243).

## Files
- src/audio/AudioEngine.js
- src/audio/core.js
- src/audio/sfx.js
- src/audio/loops.js
- src/audio/ambiences.js
- src/audio/music.js
- src/audio/offline.js
- src/audio/graph.js
- src/audio/patch.js
- src/audio/instruments.js
- src/audio/dsp.js (reused unchanged)
- src/audio/analysis.js (reused unchanged)
- src/sandbox/scenes/audio.js
- tools/smoke/audio-extra.mjs

## API additions
- AudioEngine.dispose(): closes the AudioContext, releases every node and removes the auto-unlock listeners
- AudioEngine.history: string[] - last 200 requests ('sfx:bell', 'loop:ocean', 'music:waltz', 'ambience:deck'), kept from the placeholder for tests
- AudioEngine.ambience / music / musicIntensity / flood / underwater: the requested state, readable even before unlock and under Node
- AudioEngine.loops: Map<name, volume> of loops started with startLoop()
- AudioEngine.core: AudioCore | null and AudioEngine.ctx: AudioContext | null - the live engine once started (debugging, sandbox)
- core.js: AudioCore(ctx, { seed }) - the full engine on any BaseAudioContext; also exports MAX_VOICES = 24
- offline.js: renderOffline({ seconds, sampleRate, seed, dt, setup(core), step(core, t) }) -> Promise<AudioBuffer>, and channelsOf(buffer)
- music.js: TRACKS, TrackPlayer, LOOKAHEAD = 0.2; sfx.js: SFX_DEFS; loops.js: LOOP_DEFS; ambiences.js: AMBIENCE_DEFS (recipe data, for tests and tooling)
- Sandbox: window.__sandbox.analyze(group?) with group 'sfx' | 'loops' | 'ambience' | 'music' | 'variants' | 'rhythm' | 'mix'; window.__sandbox.audio is game.audio

## Sandbox URLs
- /sandbox.html?scene=audio  (audition panel; click or press a key first to start audio)
- /sandbox.html?scene=audio with --steps .shots/audio/steps-sfx.json --size 1600x1000  (all one-shots: JSON measurements plus waveform and spectrogram sheet)
- /sandbox.html?scene=audio with --steps .shots/audio/steps-lam.json --size 1600x1000  (loops, ambiences, music)
- /sandbox.html?scene=audio with --steps .shots/audio/steps-r3.json --size 1600x1000  (waltz rhythm report and full-mix scenarios)
- /sandbox.html?scene=audio with --steps .shots/audio/steps-live.json  (live engine: unlock, pause, mute, underwater, stopAll)

## Known issues
- No one has listened to any of this. The sounds I am least sure of: (1) crowd and panic - the voices are glottal pulses through two moving formants and may sound buzzy or robotic rather than like a murmur; (2) gasp - shaped breath noise, kept quiet (gain 0.5), and could still sound artificial; (3) scrape - the shrieking parts are wandering triangle tones and may read as synthetic whistling; (4) the melodic instruments (violin, flute, brass, saw strings) are simple subtractive voices that could sound chip-like; the piano and pads are probably fine; (5) horn - the two-pipe chord may be too clean or organ-like; (6) waterRush at flood 1 is a broad noise wall; (7) the alarm bell's 17 Hz hammer modulation.
- setPaused(true) suspends the whole AudioContext, as the contract says, so interface sounds played in a pause menu while paused are dropped.
- Waltz metre is confirmed but not by a wide margin: 3-beat autocorrelation 0.287 versus 0.262 at 2 beats and 0.243 at 4 beats. The strongest period is 6 beats, because the bass alternates root and fifth over two bars.
- The engine loop is bass-heavy (spectral centroid about 80 Hz); its throb will be faint on laptop speakers.
- The flood music has a fixed tempo (100 bpm): intensity changes density and layering, not speed. New notes follow an intensity change from the next bar (up to 2.4 s later); layer gains start fading straight away, over 1.2 s.
- Loops started with startLoop() are separate from the loops inside an ambience preset, so requesting the same loop both ways plays two copies.
- The 24-voice cap covers one-shots only. Music notes and loops are not counted (the flood track at full intensity has a few dozen notes sounding at once).
- Chrome's DynamicsCompressor adds its own make-up gain. Levels were tuned with it in place, but the absolute loudness of the final mix still needs a listen on real speakers.

## smokePassed
true

## consoleClean
true

## lookAndFixRounds
4

## Integration notes
Call audio.unlock() from a real user gesture handler (TitleState already does). Stateful calls (setAmbience, playMusic, startLoop, setFlood, setMusicIntensity, setUnderwater, setMuted) can be made at any time and take effect when audio starts; one-shots fired before that are silently dropped, so no guards are needed. Cinematic: setAmbience('sea' or 'deck') with playMusic('waltz') for the voyage; play('bell') for the lookout (bright, about 3 s); play('horn') (2.5 s); play('sting', { intensity: 1 }) when the iceberg is seen; then play('impact', { intensity: 1 }) followed about 0.3 s later by play('scrape') (5 s), with iceCrack, iceChunk and rumble scattered as dressing; playMusic('tension'); after the collision setAmbience('seaAfter') (vents steam and adds a distant alarm and shouting by itself). Level: setAmbience('cabinCalm') before the flood or 'cabinFlood' during it; feed setFlood(0..1) every frame (it is smoothed internally) and setMusicIntensity(0..1) for playMusic('flood'), whose layers come in at about 0.1 ticking, 0.3 ostinato, 0.45 string clusters and 0.7 pounding; creaks, groans and drips are scattered automatically and get more frequent with flood. Footsteps: stepDry, stepWet or stepWade by water depth; each call varies by itself, and pitch 0.9 to 1.1 adds more. Door: play('doorRattle') when the player first tries the handle; play('doorThump', { intensity: progress }) gets louder, harder and higher, and starts splintering above 0.45; woodCrack at milestones; doorBurst together with waterSurge for the break. setUnderwater(true) muffles over about 0.75 s and adds a pressure hum. Stingers: objective for each tutorial step; levelComplete and gameOver are on the ui bus, which stopAll() leaves alone, so they survive a state change; playMusic('triumph') plays once (about 9 s) and ends by itself, after which audio.music reads null. UI: uiMove, uiConfirm, uiBack and prompt are quiet period clicks and muted bell tones. Every play() returns immediately; opts.delay schedules sample-accurately. Game does not currently call audio.dispose(); it only matters if the Game itself is torn down.
