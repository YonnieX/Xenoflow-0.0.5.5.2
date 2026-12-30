# XENOFLOW 0.5.5

Particle-group organization, particle rendering, node-force controls, and background/preset update based on the 0.5.4 development source.

## Changes in 0.5.5
- Particle groups now open into the requested Color, Trail, Life, Forces, and Other sections. The standalone Trails tab has been removed.
- Swirl now supports a signed -3 to +3 range, allowing clockwise/counterclockwise force direction reversal.
- Particle size now supports 1–100 px, independently of opacity and feathering/blur. Blur defaults to zero for a hard, solid edge; opacity and blur have their own controls.
- Each group has its own trail enable, intensity, persistence, and opacity values. Trail rendering remains visual-only and uses the GPU framebuffer path rather than adding physics particles. (Persistence is currently applied through the shared trail buffer's active-group blend, so exact per-group persistence isolation remains a future rendering refinement.)
- Node slider wiring now uses stable slider labels and updates the selected node's live physics values. Node force strength has a stronger response curve; influence radius continues to be used in both the physical falloff and the displayed radius.
- Added a Flowing radial background option with continuous one-way zoom animation.
- Presets now store and restore background style, colors, animation, scale, angle, speed, and intensity alongside particle groups and nodes.
- Updated Android versionName to 0.5.5 and versionCode to 4.

## Validation
- `node --check app.js` passed.
- `node --check engine.js` passed.
- Android assets were synchronized with the root web assets.
- ZIP integrity checked after packaging.
- Android Gradle build and on-device WebGL behavior were not verified in this environment; run the project through Codemagic and test on the target phone before treating this as a release build.
