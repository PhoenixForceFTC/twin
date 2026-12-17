# Third-party assets

Studio constructs the field, markings, chassis, rollers, and contact shading locally. The supplied 10100 Labs design kit provides the horizontal logo, favicon, binary mark proportions and design tokens. The kit did not specify a separate redistribution license for these brand assets. Phase 00 contains no imported CAD, third-party 3D models, game artwork or external texture downloads.

| Asset           | Source                                                                                                | License shipped with Studio                                                 |
| --------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Rapier 3D WASM  | [@dimforge/rapier3d-compat 0.21.0](https://github.com/dimforge/rapier.js)                             | [Apache License 2.0](apps/studio/public/licenses/rapier.txt)                |
| Manrope         | [Manrope](https://github.com/googlefonts/manrope), via @fontsource-variable/manrope                   | [SIL Open Font License 1.1](apps/studio/public/licenses/manrope.txt)        |
| JetBrains Mono  | [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono), via @fontsource-variable/jetbrains-mono | [SIL Open Font License 1.1](apps/studio/public/licenses/jetbrains-mono.txt) |
| Interface icons | [Lucide](https://github.com/lucide-icons/lucide), via lucide-react                                    | [ISC and included MIT notices](apps/studio/public/licenses/lucide.txt)      |

The original project [MIT license](LICENSE) applies to TWIN code. Dependencies retain their respective licenses. Update the bundled notices when replacing these assets.

## Phase 02 fixtures

The [generator](apps/studio/fixtures/generate.ts) builds the Atlas reference assembly, its test variants and the chassis from original TWIN geometry. The [example files](apps/studio/public/examples) and deliberately invalid import samples are distributed under the repository MIT license. The blue spine is an orientation aid. No DAISY or vendor CAD is included. User-supplied assets retain their own licensing terms. Source and license fields travel with the robot definition and are supplied by the user.
