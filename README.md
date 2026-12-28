# ShaderLoom

**Live demo:** https://shader-loom.erviclabs.com · Part of [Ervic Labs](https://erviclabs.com)

ShaderLoom is a node-based shader editor that runs in the browser. You connect nodes on a canvas, a compiler turns the graph into a GLSL ES 3.00 fragment shader, and a WebGL2 preview renders it live on a 2D quad or a lit 3D surface. The app is static and has no backend.

## Compiler

`src/engine/compiler.ts` turns a graph into shader source in three steps:

1. **Ordering.** A deterministic topological sort (Kahn's algorithm) puts every node after the nodes it depends on. Self-loops and directed cycles are rejected, and the nodes that form the cycle are reported. `wouldCreateCycle` lets the editor refuse a connection before it is made.
2. **Type coercion.** Ports carry a type (`float`, `vec2`, `vec3`, or color). When a connection joins different types, the compiler inserts the conversion.
3. **Code generation.** Each node emits GLSL for its outputs. The generated shader starts with `#version 300 es` and a small standard library that includes noise functions and an ACES filmic tonemap, which the output node can apply.

If WebGL2 rejects the shader, the compiler parses the driver's info log into line numbers with source snippets, so errors point back to the generated code.

## Node library

`src/engine/nodeRegistry.ts` defines 18 node types in five groups:

- **Inputs:** UV coordinates, time, mouse pointer
- **Generators:** simplex noise, Voronoi, fractal Brownian motion, plasma, SDF shapes
- **Math:** mix, smoothstep, trigonometric functions, domain warp, kaleidoscope, custom GLSL expression
- **Color and shading:** cosine palette, gradient ramp, Fresnel rim lighting
- **Output:** fragment color

Five presets are included: Iridescent Liquid Chrome, Bioluminescent Voronoi Reef, Retro CRT Plasma Synth, Procedural Marble & Gold Vein, and Cosmic Nebula Warp.

## Preview and export

`src/engine/webglRenderer.ts` compiles the generated shader with WebGL2 and draws it on a full-screen quad or on a sphere, torus, or plane with lighting and orbit controls. The preview can be paused, and it shows a frame-rate readout.

The export dialog can copy the standalone fragment shader, copy a Three.js `ShaderMaterial` snippet (`GLSL3`), save a PNG snapshot, and save or load the graph as JSON. Imported graphs are validated.

## Code map

| Path | Role |
| --- | --- |
| `src/engine/compiler.ts` | Topological sort, cycle detection, type coercion, GLSL generation, error-log parsing |
| `src/engine/nodeRegistry.ts` | Node definitions: ports, parameters, and GLSL templates |
| `src/engine/presets.ts` | Built-in graphs |
| `src/engine/webglRenderer.ts` | WebGL2 preview, meshes, camera |
| `src/components/NodeCanvas.tsx` | Graph editor |
| `src/components/ViewportPane.tsx` | Preview pane |
| `src/components/ExportDialog.tsx` | Shader, Three.js, PNG, and JSON export |

Stack: Vite, React 18, TypeScript, WebGL2. Three.js is not a runtime dependency; the app only generates Three.js code for export.

## Local development

```bash
npm ci
npm run dev          # start Vite
npm run typecheck    # tsc --noEmit
npm test             # Vitest: sorting, cycle rejection, type coercion, preset compilation, error parsing, JSON round-trip
npm run build        # tsc -b && vite build, output to dist/
npm run test:e2e     # Playwright at 1280×800 and 390×844 (needs: npx playwright install chromium)
```

CI (`.github/workflows/ci.yml`) runs typecheck, unit tests, the build, and the Playwright suite on pushes and pull requests.

## Deploy

Static hosting. `wrangler.jsonc` describes a static-assets Worker that serves `dist/`. No environment variables or bindings are needed.
