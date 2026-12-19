# Third-party assets

Studio constructs the field, markings, chassis, rollers, and contact shading locally. The supplied 10100 Labs design kit provides the horizontal logo, favicon, binary mark proportions and design tokens. The kit did not specify a separate redistribution license for these brand assets. Phase 00 contains no imported CAD, third-party 3D models, game artwork or external texture downloads.

| Asset           | Source                                                                                                | License shipped with Studio                                                 |
| --------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Rapier 3D WASM  | [@dimforge/rapier3d-compat 0.21.0](https://github.com/dimforge/rapier.js)                             | [Apache License 2.0](apps/studio/public/licenses/rapier.txt)                |
| Manrope         | [Manrope](https://github.com/googlefonts/manrope), via @fontsource-variable/manrope                   | [SIL Open Font License 1.1](apps/studio/public/licenses/manrope.txt)        |
| JetBrains Mono  | [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono), via @fontsource-variable/jetbrains-mono | [SIL Open Font License 1.1](apps/studio/public/licenses/jetbrains-mono.txt) |
| Interface icons | [Lucide](https://github.com/lucide-icons/lucide), via lucide-react                                    | [ISC and included MIT notices](apps/studio/public/licenses/lucide.txt)      |

The original project [MIT license](LICENSE) applies to TWIN code. Dependencies retain their respective licenses. Update the bundled notices when replacing these assets.

## STEP import

Studio uses [occt-import-js 0.0.23](https://github.com/kovacsv/occt-import-js/tree/0.0.23) and its [Open CASCADE Technology source revision](https://github.com/kovacsv/occt-import-js/tree/0.0.23/occt) to tessellate STEP files. The JavaScript loader and WASM are distributed unchanged as separate assets, with [LGPL 2.1](apps/studio/public/licenses/occt-lgpl-2.1.txt) and the [Open CASCADE exception](https://github.com/Open-Cascade-SAS/OCCT/blob/V7_6_1/OCCT_LGPL_EXCEPTION.txt). The tagged importer source includes the build scripts and the pinned OCCT submodule.

The offline `pnpm step:glb` converter runs the same unchanged occt-import-js build in Node and simplifies meshes with [meshoptimizer 1.1.1](https://github.com/zeux/meshoptimizer/tree/v1.1.1) under the MIT license. meshoptimizer is a development dependency for this tool only and is not bundled into Studio. Converted GLB files are derived from the source CAD and keep its licensing terms.

## Phase 02 fixtures

The [generator](apps/studio/fixtures/generate.ts) builds the Atlas reference assembly, its test variants and the chassis from original TWIN geometry. The [example files](apps/studio/public/examples), the [original two-solid STEP fixture](apps/studio/fixtures/workbench.step) and deliberately invalid import samples are distributed under the repository MIT license. The blue spine is an orientation aid. No DAISY or vendor CAD is included. User-supplied assets retain their own licensing terms. Source and license fields travel with the robot definition and are supplied by the user.

## Java companion

The generated Gradle 9.1.0 wrapper uses the Gradle [license](runtimes/java/gradle/LICENSE) and [notice](runtimes/java/gradle/NOTICE). The binary distribution SHA-256 is pinned in [wrapper properties](runtimes/java/gradle/wrapper/gradle-wrapper.properties). Verify the wrapper JAR and distribution against [Gradle's checksums](https://gradle.org/release-checksums/). Neither Gradle nor the JDK is bundled into Studio.

The compatibility classes and example are original TWIN source. The [design record](docs/LINK.md) lists reference APIs and runtimes reviewed. No FIRST SDK, SimLoop or third-party simulator implementation is included.

## Competition fields

The [BIOBUZZ reference](docs/ENVIRONMENTS.md) uses original TWIN primitive geometry under the repository MIT license. FIRST and FIRST Tech Challenge are marks of FIRST. BIOBUZZ is a FIRST game. TWIN is independent and unofficial. The [FIRST field resources](https://ftc-resources.firstinspires.org/ftc/field) were used for dimensional research. Redistribution permission for the original drawings, STEP files, decals and marks was not established. None are included in this field. Locally opened field metadata is supplied by its author. Check rights before sharing.

## Pedro Pathing Core 3.0.1

Copyright (c) 2026, Pedro Pathing. [BSD 3-Clause license and disclaimer](runtimes/java/src/main/resources/META-INF/Pedro-LICENSE.txt), also distributed in the companion JAR at `META-INF/Pedro-LICENSE.txt`. [Release source](https://github.com/Pedro-Pathing/PedroPathing/tree/v3.0.1) and [Maven Central source archive](https://repo.maven.apache.org/maven2/com/pedropathing/core/3.0.1/core-3.0.1-sources.jar). SHA-256 `0d6bd6c6073410db615dcf312395d832b78148275f470d9c21b791d3ea43cf38`.

TWIN compiles the published Java sources with the worker simulation clock substituted for calls to `System.nanoTime()`. Upstream notices stay in the generated sources. The independent TWIN adapter, example routines, geometry and tuning are local additions. No endorsement by Pedro Pathing is implied.
