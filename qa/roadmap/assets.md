# Release asset inventory

The [candidate manifest](charge/revision.txt) identifies all files under public by SHA-256. No existing game asset was replaced.

| Component | Evidence in this checkout | Outstanding check |
|---|---|---|
| Three.js runtime | Version 0.185.1 in the lockfile. [MIT notice](../../public/three-LICENSE.txt) copied verbatim from node_modules/three/LICENSE. | Compare the installed license again after dependency upgrades. |
| Seven JPEG maps | The existing [credits](../../public/assets/textures/CREDITS.md) identify all seven files, five ambientCG source items and the recorded CC0 designation. | Retain credits with the maps. |
| Player mannequin | [Original fetch tool](../../tools/fetch-assets.mjs) references the Three.js examples Xbot.glb on a moving dev branch. The local GLB reports glTF 2.0 and Blender exporter 1.1.46, seven named clips and no embedded images. Its asset metadata has no copyright field. | Obtain a model-specific redistribution record before publication. The runtime package license alone does not establish third-party model provenance. Preserve the existing model and fallback. |
| Audio | [Sound engine](../../src/audio/sound.ts) generates tones, music, noise and the crowd bed in Web Audio. No recorded music or effects are in public. | Validate playback on speakers and headphones. |
| On-ice motion | [Authored clips](../../src/players/hockeyClips.ts) and existing procedural player are source files. | Complete independent animation review. |

Run `npm run build` then `cmp node_modules/three/LICENSE dist/three-LICENSE.txt`. Compare each source map and model against the copied file under dist. The project remains unpublished pending the review above.
