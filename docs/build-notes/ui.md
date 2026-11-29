# ui

## Summary
I finished the UI module. It is a DOM layer over the 3D canvas styled like a 1913 ocean liner: navy-black translucent panels with a double rule and brass corner brackets, brass line work, cream Palatino type for display text, sea-green for water and red for danger. There are no image files or web fonts. UI.js keeps the documented contract and the exact ui.state shape. It owns the modal logic: focus moves with the arrow keys or W/S (A/D in button rows), Enter runs the focused button, Esc or P resumes from pause, the mouse hovers and clicks, and an open modal consumes the inputs it handles. It also handles fade, card, subtitle and toast timing and the mute state. Drawing is split into views:
- menus.js: title, pause, level complete and game over screens.
- cinema.js: fade, letterbox, cards, cross-fading subtitles, skip hint, loading indicator, sound notice.
- hud.js: controls panel, objectives checklist with tick-and-glow, prompt, clamped marker, breath meter, toasts in three tones, danger vignette, underwater wash.
- MashMeter.js: the door meter.
The door meter has a big key cap that punches down, ring ripples, urgent capitals, and a segmented bar that heats from brass through orange to white. Each completed stage cracks its notch and throws sparks, and the shake grows with progress. I reused the earlier engineer's dom.js, art.js, menus.js and cinema.js after review. I rewrote the crack artwork and changed the fade to a CSS transition with an accurate promise; every file is now part of the module. Per-frame setters only touch the DOM when a value changes, and all animation is transforms and opacity. prefers-reduced-motion turns off the shake and the decorative loops. Everything scales from one clamp() root font size. I checked it at 1280x720, 1920x1080 and 900x600 with no overlaps.

## Files
- src/ui/UI.js
- src/ui/hud.js
- src/ui/MashMeter.js
- src/ui/menus.js
- src/ui/cinema.js
- src/ui/dom.js
- src/ui/art.js
- src/ui/ui.css
- src/sandbox/scenes/ui.js
- tools/smoke/ui-extra.mjs

## API additions
- UI.dispose(): clears every timer, resolves any pending fade() / showCard() promise, removes the DOM and resets ui.state
- UI.wrap (DOM only): the .cw root element; it carries the layout classes cw--hud, cw--sub and cw--loading

## Sandbox URLs
- /sandbox.html?scene=ui&screen=title&t=2&freeze=1
- /sandbox.html?scene=ui&screen=pause&t=2&freeze=1
- /sandbox.html?scene=ui&screen=complete&t=2&freeze=1
- /sandbox.html?scene=ui&screen=gameover&t=2&freeze=1
- /sandbox.html?scene=ui&screen=loading
- /sandbox.html?scene=ui&screen=cinematic&t=5&freeze=1
- /sandbox.html?scene=ui&screen=card&black=1
- /sandbox.html?scene=ui&screen=card&pos=lower
- /sandbox.html?scene=ui&screen=hud&t=2&freeze=1
- /sandbox.html?scene=ui&screen=prompt
- /sandbox.html?scene=ui&screen=mash (live simulated hammering; or &p=0.8&t=2&freeze=1)
- /sandbox.html?scene=ui&screen=breath&b=0.2
- /sandbox.html?scene=ui&screen=danger
- /sandbox.html?scene=ui&screen=underwater
- /sandbox.html?scene=ui&screen=toast
- /sandbox.html?scene=ui&screen=everything&p=0.8&t=2&freeze=1

## Known issues
- The underwater wash has no blur. A full-screen backdrop-filter costs too much on an integrated GPU, so the murk comes from a teal gradient, two drifting light-shaft layers and a dark vignette.
- The pause dim uses backdrop-filter: blur(3px). That costs a little GPU time while the paused frame keeps rendering, but only while the pause menu is open.
- The title shimmer animates background-position on the clipped title text, which repaints that text area every frame. That only happens on the title screen.
- showHUD(false) also hides the danger vignette, underwater tint, toasts, prompt and mash meter, because the contract calls it the master switch for everything listed after it. A cinematic that wants the underwater tint has to turn the HUD on, with the controls and objectives off.
- Hiding a modal fades it out over 0.32 s, so for that moment the old screen is still in the DOM, with pointer-events off. Tests that query buttons right after switching modals should scope the selector to the screen class, for example .cw-over .cw-btn.
- The sandbox backdrop is a stand-in seascape built only for judging translucency. It is not the real ship or iceberg.

## smokePassed
true

## consoleClean
true

## lookAndFixRounds
6

## Integration notes
- **Menus:** game states only pass callbacks; the UI handles Enter, Esc/P, the arrow keys, W/A/S/D and the mouse. The primary button has focus when a menu opens. After a one-shot button (anything except Sound) is chosen, the screen fades away over about 0.85 s and ignores further input until you call hideX() or open another modal. That stops Enter firing twice while you await a fade, so call hideX() when you are done; there is no need to guard against repeat presses yourself. The Sound button in the pause menu toggles game.audio.muted. Every screen also follows M presses (handled by Game) live, and a "Sound on/off" notice appears bottom-left.
- **Callbacks:** a missing callback leaves its button inert and the menu stays usable. A callback that throws re-enables the menu and the error is rethrown.
- **Input timing:** Game updates the state before ui.update(), so the UI consumes its inputs in the same frame it handles them.
- **fade(opacity, s, color):** a CSS transition from the current value. The promise resolves when the fade completes. A newer fade() resolves the older promise at once. state.fade is the target value. fade(x, 0) is applied immediately, so a fade started in the same frame begins from x.
- **showCard:** fades in and out over min(0.9 s, 30% of duration) each. It resolves and clears state.card after `duration`. position 'lower' gives a lower-left card with a brass left rule. Cards and subtitles are readable over a fully black fade, which I checked.
- **Subtitles:** a line without a speaker is narration and is set in italics. While a subtitle is showing, the mash meter and the prompt lift above it automatically, so the level can show "It's jammed..." during the mash.
- **showMash:** call it every frame. progress is clamped to 0..1 and stage to 0..stages. When stages equals DOOR_MASH.stages.length, the notches sit at the configured thresholds (0.34 / 0.67). Call pulseMash(1) on every accepted press; strength can be up to 2 for an extra-hard hit. Stage cracks and sparks fire when `stage` increases. hideMash() resets the meter for its next showing.
- **Marker and prompt:** setMarker({x, y}) takes CSS pixels. It is clamped to the screen edges and pulses faster when clamped. showPrompt(text, { key }) normalises key names, so ' ' or 'SPACE' become Space.
- **Objectives:** call setObjectives as often as you like; DOM changes only happen when the list or title changes. Rows are keyed by id, and flashObjective(id) replays the tick-and-glow, so call it right after marking an item done.
- **Toasts:** up to three stack top-centre. tone is 'info' (brass), 'warn' (red) or 'good' (sea-green).
- **Danger and breath:** setDanger(v) gives a heartbeat whose rate and strength rise with v. The breath bar turns red and pulses below 0.3.
- **Sandbox:** /sandbox.html?scene=ui&screen=<name>. window.__sandbox.events records which callbacks fired, and setScreen(name) switches screens.
- **Tests:** node tools/smoke.mjs ui ui-extra (114 checks) both pass. The keyboard and mouse checks with --steps on window.__game.ui.state all passed: Enter on the title, arrows, W/S and Enter in pause, the Sound toggle, Esc and P to resume, Right+Enter on level complete, and a click on Try again.
