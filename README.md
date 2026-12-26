# ShaderLoom

**ShaderLoom** is a 100% client-side visual node-based WebGL2 GLSL ES 3.00 shader and procedural material studio built for **Ervic Labs** (`https://shader-loom.erviclabs.com`).

## Features

- **Visual Node Graph → Live GLSL ES 3.00 Compiler**:
  - **Inputs**: `UV Coordinates`, `Time Clock`, `Mouse Pointer`
  - **Generators**: `Simplex / Perlin Noise`, `Voronoi Cellular`, `Fractal FBM`, `Plasma Waves`, `SDF Circle / Box / Ring`
  - **Math & Ops**: `Mix / Blend`, `Smoothstep Remap`, `Sin / Cos Harmonics`, `Warp / Domain Distort`, `Kaleidoscope Fold`, `Custom GLSL Expr`
  - **Color & Shading**: `Cosine Spectral Palette`, `Gradient Ramp`, `Fresnel / Rim Lighting`
  - **Output**: `Fragment Color` (ACES filmic tonemap + 3D surface bump & roughness shading)
  - Deterministic topological sort with instant directed-cycle rejection and WebGL2 line-number shader error diagnostics.
- **Live 60 FPS WebGL2 Preview**:
  - Switchable **2D Full-Quad** or lit **3D Sphere / Torus / Plane** preview with pointer-drag orbit, zoom, pause/play clock, and FPS readout.
- **5 Curated Presets + Instant Seed Randomizer**:
  - *Iridescent Liquid Chrome*, *Bioluminescent Voronoi Reef*, *Retro CRT Plasma Synth*, *Procedural Marble & Gold Vein*, and *Cosmic Nebula Warp*.
- **One-Click Export**:
  - Copy clean standalone `#version 300 es` GLSL fragment shader, copy Three.js `THREE.ShaderMaterial` (`GLSL3`) snippet, export crisp PNG snapshot, and save/load JSON node graphs.

## Local Development & Verification

```bash
npm install
npm run dev        # Start Vite dev server
npm run typecheck  # TypeScript strict check
npm test           # Vitest unit tests (topological sort, cycle rejection, GLSL codegen)
npm run build      # Production bundle -> ./dist
npm run test:e2e   # Playwright E2E verification at 1280x800 & 390x844
```
