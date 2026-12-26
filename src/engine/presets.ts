import { GraphNode, NodeKind, ShaderGraph } from '../types/graph';
import { NODE_DEFINITIONS, createDefaultParams } from './nodeRegistry';

export interface ShaderPreset {
  id: string;
  name: string;
  tagline: string;
  recommendedMode: '2d-quad' | '3d-sphere' | '3d-torus' | '3d-plane';
  accent: string;
  graph: ShaderGraph;
}

export const SHADER_PRESETS: ShaderPreset[] = [
  {
    id: 'iridescent-liquid-chrome',
    name: 'Iridescent Liquid Chrome',
    tagline: 'Domain-warped FBM liquid metal with spectral thin-film reflections & Fresnel sheen',
    recommendedMode: '3d-sphere',
    accent: '#38d9f5',
    graph: {
      version: 1,
      name: 'Iridescent Liquid Chrome',
      seed: 14.72,
      nodes: [
        {
          id: 'uv_1',
          kind: 'uv',
          position: { x: 40, y: 40 },
          params: { scale: 1.05, centered: true },
        },
        {
          id: 'time_1',
          kind: 'time',
          position: { x: 40, y: 270 },
          params: { speed: 0.65, offset: 1.2 },
        },
        {
          id: 'fbm_flow',
          kind: 'fbm',
          position: { x: 300, y: 40 },
          params: { scale: 1.45, octaves: 4, lacunarity: 2.0, gain: 0.5 },
        },
        {
          id: 'warp_1',
          kind: 'warp',
          position: { x: 300, y: 340 },
          params: { strength: 0.52, twist: 0.45 },
        },
        {
          id: 'fbm_detail',
          kind: 'fbm',
          position: { x: 560, y: 40 },
          params: { scale: 1.55, octaves: 4, lacunarity: 2.02, gain: 0.48 },
        },
        {
          id: 'trig_chrome',
          kind: 'trig',
          position: { x: 560, y: 340 },
          params: { frequency: 4.8, phase: 0.6, remap01: true },
        },
        {
          id: 'palette_irid',
          kind: 'cosine_palette',
          position: { x: 820, y: 40 },
          params: {
            bias: '#7d889e',
            amp: '#768299',
            freq: '#ffffff',
            phase: '#18549e',
            cycles: 0.95,
          },
        },
        {
          id: 'fresnel_1',
          kind: 'fresnel',
          position: { x: 820, y: 330 },
          params: { power: 2.5, intensity: 1.45, specular: 1.1 },
        },
        {
          id: 'out_main',
          kind: 'output',
          position: { x: 1085, y: 180 },
          params: { exposure: 1.1, tonemap: true },
        },
      ],
      edges: [
        { id: 'e1', fromNodeId: 'uv_1', fromPortId: 'uv', toNodeId: 'fbm_flow', toPortId: 'coords' },
        { id: 'e2', fromNodeId: 'time_1', fromPortId: 'time', toNodeId: 'fbm_flow', toPortId: 'flow' },
        { id: 'e3', fromNodeId: 'uv_1', fromPortId: 'uv', toNodeId: 'warp_1', toPortId: 'coords' },
        { id: 'e4', fromNodeId: 'fbm_flow', fromPortId: 'turbulence', toNodeId: 'warp_1', toPortId: 'offset' },
        { id: 'e5', fromNodeId: 'warp_1', fromPortId: 'warped', toNodeId: 'fbm_detail', toPortId: 'coords' },
        { id: 'e6', fromNodeId: 'time_1', fromPortId: 'time', toNodeId: 'fbm_detail', toPortId: 'flow' },
        { id: 'e7', fromNodeId: 'fbm_detail', fromPortId: 'height', toNodeId: 'trig_chrome', toPortId: 'value' },
        { id: 'e8', fromNodeId: 'trig_chrome', fromPortId: 'sinOut', toNodeId: 'palette_irid', toPortId: 't' },
        { id: 'e9', fromNodeId: 'palette_irid', fromPortId: 'color', toNodeId: 'fresnel_1', toPortId: 'baseColor' },
        { id: 'e10', fromNodeId: 'trig_chrome', fromPortId: 'cosOut', toNodeId: 'fresnel_1', toPortId: 'rimColor' },
        { id: 'e11', fromNodeId: 'fbm_detail', fromPortId: 'height', toNodeId: 'fresnel_1', toPortId: 'bump' },
        { id: 'e12', fromNodeId: 'fresnel_1', fromPortId: 'litColor', toNodeId: 'out_main', toPortId: 'color' },
        { id: 'e13', fromNodeId: 'fbm_detail', fromPortId: 'height', toNodeId: 'out_main', toPortId: 'displacement' },
      ],
    },
  },
  {
    id: 'bioluminescent-voronoi-reef',
    name: 'Bioluminescent Voronoi Reef',
    tagline: 'Living cellular membranes drifting over abyssal teal currents with neon rim glow',
    recommendedMode: '3d-torus',
    accent: '#34e09b',
    graph: {
      version: 1,
      name: 'Bioluminescent Voronoi Reef',
      seed: 42.18,
      nodes: [
        {
          id: 'uv_1',
          kind: 'uv',
          position: { x: 40, y: 50 },
          params: { scale: 1.2, centered: true },
        },
        {
          id: 'time_1',
          kind: 'time',
          position: { x: 40, y: 270 },
          params: { speed: 0.85, offset: 0 },
        },
        {
          id: 'noise_cur',
          kind: 'simplex_noise',
          position: { x: 300, y: 50 },
          params: { variant: 'simplex', scale: 2.3, contrast: 1.0 },
        },
        {
          id: 'warp_reef',
          kind: 'warp',
          position: { x: 300, y: 310 },
          params: { strength: 0.34, twist: 0.25 },
        },
        {
          id: 'vor_cells',
          kind: 'voronoi',
          position: { x: 560, y: 150 },
          params: { scale: 5.4, jitter: 0.92 },
        },
        {
          id: 'ramp_abyss',
          kind: 'gradient_ramp',
          position: { x: 820, y: 40 },
          params: {
            stopA: '#04101c',
            stopB: '#0c4f6c',
            stopC: '#29e8b5',
            midpoint: 0.56,
          },
        },
        {
          id: 'ramp_glow',
          kind: 'gradient_ramp',
          position: { x: 820, y: 300 },
          params: {
            stopA: '#000000',
            stopB: '#12c7e8',
            stopC: '#82ffda',
            midpoint: 0.42,
          },
        },
        {
          id: 'mix_bio',
          kind: 'mix',
          position: { x: 1080, y: 60 },
          params: { mode: 'add', fallbackFactor: 0.95 },
        },
        {
          id: 'out_main',
          kind: 'output',
          position: { x: 1080, y: 300 },
          params: { exposure: 1.15, tonemap: true },
        },
      ],
      edges: [
        { id: 'e1', fromNodeId: 'uv_1', fromPortId: 'uv', toNodeId: 'noise_cur', toPortId: 'coords' },
        { id: 'e2', fromNodeId: 'time_1', fromPortId: 'time', toNodeId: 'noise_cur', toPortId: 'phase' },
        { id: 'e3', fromNodeId: 'uv_1', fromPortId: 'uv', toNodeId: 'warp_reef', toPortId: 'coords' },
        { id: 'e4', fromNodeId: 'noise_cur', fromPortId: 'field', toNodeId: 'warp_reef', toPortId: 'offset' },
        { id: 'e5', fromNodeId: 'warp_reef', fromPortId: 'warped', toNodeId: 'vor_cells', toPortId: 'coords' },
        { id: 'e6', fromNodeId: 'time_1', fromPortId: 'time', toNodeId: 'vor_cells', toPortId: 'jitterTime' },
        { id: 'e7', fromNodeId: 'vor_cells', fromPortId: 'f1', toNodeId: 'ramp_abyss', toPortId: 'factor' },
        { id: 'e8', fromNodeId: 'vor_cells', fromPortId: 'edge', toNodeId: 'ramp_glow', toPortId: 'factor' },
        { id: 'e9', fromNodeId: 'ramp_abyss', fromPortId: 'color', toNodeId: 'mix_bio', toPortId: 'a' },
        { id: 'e10', fromNodeId: 'ramp_glow', fromPortId: 'color', toNodeId: 'mix_bio', toPortId: 'b' },
        { id: 'e11', fromNodeId: 'vor_cells', fromPortId: 'edge', toNodeId: 'mix_bio', toPortId: 'factor' },
        { id: 'e12', fromNodeId: 'mix_bio', fromPortId: 'result', toNodeId: 'out_main', toPortId: 'color' },
        { id: 'e13', fromNodeId: 'ramp_glow', fromPortId: 'color', toNodeId: 'out_main', toPortId: 'emissive' },
        { id: 'e14', fromNodeId: 'vor_cells', fromPortId: 'f1', toNodeId: 'out_main', toPortId: 'displacement' },
      ],
    },
  },
  {
    id: 'retro-crt-plasma-synth',
    name: 'Retro CRT Plasma Synth',
    tagline: 'Analog harmonic plasma waves locked inside a phosphor SDF reticle & scanline raster',
    recommendedMode: '2d-quad',
    accent: '#ff5d8f',
    graph: {
      version: 1,
      name: 'Retro CRT Plasma Synth',
      seed: 84.5,
      nodes: [
        {
          id: 'uv_1',
          kind: 'uv',
          position: { x: 40, y: 60 },
          params: { scale: 1.15, centered: true },
        },
        {
          id: 'time_1',
          kind: 'time',
          position: { x: 40, y: 270 },
          params: { speed: 1.25, offset: 0.4 },
        },
        {
          id: 'plasma_1',
          kind: 'plasma',
          position: { x: 300, y: 50 },
          params: { scale: 3.6, complexity: 1.4 },
        },
        {
          id: 'sdf_ring',
          kind: 'sdf_shape',
          position: { x: 300, y: 260 },
          params: { shape: 'ring', radius: 0.56, thickness: 0.04, softness: 0.025 },
        },
        {
          id: 'palette_crt',
          kind: 'cosine_palette',
          position: { x: 560, y: 40 },
          params: {
            bias: '#684e8f',
            amp: '#7a5ea6',
            freq: '#ffffff',
            phase: '#3d1575',
            cycles: 1.3,
          },
        },
        {
          id: 'trig_scan',
          kind: 'trig',
          position: { x: 560, y: 310 },
          params: { frequency: 22, phase: 0, remap01: true },
        },
        {
          id: 'ramp_neon',
          kind: 'gradient_ramp',
          position: { x: 820, y: 260 },
          params: {
            stopA: '#090614',
            stopB: '#ff3d8b',
            stopC: '#58f5ff',
            midpoint: 0.5,
          },
        },
        {
          id: 'mix_reticle',
          kind: 'mix',
          position: { x: 820, y: 40 },
          params: { mode: 'add', fallbackFactor: 0.85 },
        },
        {
          id: 'mix_scan',
          kind: 'mix',
          position: { x: 1080, y: 60 },
          params: { mode: 'multiply', fallbackFactor: 0.24 },
        },
        {
          id: 'out_main',
          kind: 'output',
          position: { x: 1080, y: 280 },
          params: { exposure: 1.18, tonemap: true },
        },
      ],
      edges: [
        { id: 'e1', fromNodeId: 'uv_1', fromPortId: 'uv', toNodeId: 'plasma_1', toPortId: 'coords' },
        { id: 'e2', fromNodeId: 'time_1', fromPortId: 'time', toNodeId: 'plasma_1', toPortId: 'phase' },
        { id: 'e3', fromNodeId: 'uv_1', fromPortId: 'uv', toNodeId: 'sdf_ring', toPortId: 'coords' },
        { id: 'e4', fromNodeId: 'plasma_1', fromPortId: 'wave', toNodeId: 'palette_crt', toPortId: 't' },
        { id: 'e5', fromNodeId: 'uv_1', fromPortId: 'radial', toNodeId: 'trig_scan', toPortId: 'value' },
        { id: 'e6', fromNodeId: 'sdf_ring', fromPortId: 'glow', toNodeId: 'ramp_neon', toPortId: 'factor' },
        { id: 'e7', fromNodeId: 'palette_crt', fromPortId: 'color', toNodeId: 'mix_reticle', toPortId: 'a' },
        { id: 'e8', fromNodeId: 'ramp_neon', fromPortId: 'color', toNodeId: 'mix_reticle', toPortId: 'b' },
        { id: 'e9', fromNodeId: 'sdf_ring', fromPortId: 'glow', toNodeId: 'mix_reticle', toPortId: 'factor' },
        { id: 'e10', fromNodeId: 'mix_reticle', fromPortId: 'result', toNodeId: 'mix_scan', toPortId: 'a' },
        { id: 'e11', fromNodeId: 'trig_scan', fromPortId: 'sinOut', toNodeId: 'mix_scan', toPortId: 'b' },
        { id: 'e12', fromNodeId: 'mix_scan', fromPortId: 'result', toNodeId: 'out_main', toPortId: 'color' },
      ],
    },
  },
  {
    id: 'procedural-marble-gold-vein',
    name: 'Procedural Marble & Gold Vein',
    tagline: 'Polished obsidian-alabaster stone striated with harmonic gilded mineral seams',
    recommendedMode: '3d-sphere',
    accent: '#d6a85a',
    graph: {
      version: 1,
      name: 'Procedural Marble & Gold Vein',
      seed: 27.9,
      nodes: [
        {
          id: 'uv_1',
          kind: 'uv',
          position: { x: 40, y: 50 },
          params: { scale: 1.25, centered: true },
        },
        {
          id: 'time_1',
          kind: 'time',
          position: { x: 40, y: 270 },
          params: { speed: 0.2, offset: 2.1 },
        },
        {
          id: 'fbm_vein',
          kind: 'fbm',
          position: { x: 300, y: 40 },
          params: { scale: 1.85, octaves: 5, lacunarity: 2.04, gain: 0.52 },
        },
        {
          id: 'warp_stone',
          kind: 'warp',
          position: { x: 300, y: 330 },
          params: { strength: 0.76, twist: 0.15 },
        },
        {
          id: 'noise_band',
          kind: 'simplex_noise',
          position: { x: 560, y: 40 },
          params: { variant: 'perlin', scale: 2.1, contrast: 1.1 },
        },
        {
          id: 'trig_marble',
          kind: 'trig',
          position: { x: 560, y: 300 },
          params: { frequency: 7.5, phase: 0.8, remap01: true },
        },
        {
          id: 'step_gold',
          kind: 'smoothstep',
          position: { x: 820, y: 320 },
          params: { edge0: 0.88, edge1: 0.98, invert: false },
        },
        {
          id: 'ramp_stone',
          kind: 'gradient_ramp',
          position: { x: 820, y: 40 },
          params: {
            stopA: '#0f131c',
            stopB: '#485468',
            stopC: '#e8edf5',
            midpoint: 0.54,
          },
        },
        {
          id: 'ramp_gold',
          kind: 'gradient_ramp',
          position: { x: 1080, y: 40 },
          params: {
            stopA: '#6e4e1e',
            stopB: '#cfa052',
            stopC: '#fff1cc',
            midpoint: 0.48,
          },
        },
        {
          id: 'mix_final',
          kind: 'mix',
          position: { x: 1080, y: 310 },
          params: { mode: 'lerp', fallbackFactor: 0.5 },
        },
        {
          id: 'out_main',
          kind: 'output',
          position: { x: 1335, y: 180 },
          params: { exposure: 1.08, tonemap: true },
        },
      ],
      edges: [
        { id: 'e1', fromNodeId: 'uv_1', fromPortId: 'uv', toNodeId: 'fbm_vein', toPortId: 'coords' },
        { id: 'e2', fromNodeId: 'time_1', fromPortId: 'time', toNodeId: 'fbm_vein', toPortId: 'flow' },
        { id: 'e3', fromNodeId: 'uv_1', fromPortId: 'uv', toNodeId: 'warp_stone', toPortId: 'coords' },
        { id: 'e4', fromNodeId: 'fbm_vein', fromPortId: 'turbulence', toNodeId: 'warp_stone', toPortId: 'offset' },
        { id: 'e5', fromNodeId: 'warp_stone', fromPortId: 'warped', toNodeId: 'noise_band', toPortId: 'coords' },
        { id: 'e6', fromNodeId: 'noise_band', fromPortId: 'value', toNodeId: 'trig_marble', toPortId: 'value' },
        { id: 'e7', fromNodeId: 'trig_marble', fromPortId: 'sinOut', toNodeId: 'ramp_stone', toPortId: 'factor' },
        { id: 'e8', fromNodeId: 'trig_marble', fromPortId: 'cosOut', toNodeId: 'step_gold', toPortId: 'value' },
        { id: 'e9', fromNodeId: 'step_gold', fromPortId: 'result', toNodeId: 'ramp_gold', toPortId: 'factor' },
        { id: 'e10', fromNodeId: 'ramp_stone', fromPortId: 'color', toNodeId: 'mix_final', toPortId: 'a' },
        { id: 'e11', fromNodeId: 'ramp_gold', fromPortId: 'color', toNodeId: 'mix_final', toPortId: 'b' },
        { id: 'e12', fromNodeId: 'step_gold', fromPortId: 'result', toNodeId: 'mix_final', toPortId: 'factor' },
        { id: 'e13', fromNodeId: 'mix_final', fromPortId: 'result', toNodeId: 'out_main', toPortId: 'color' },
        { id: 'e14', fromNodeId: 'trig_marble', fromPortId: 'sinOut', toNodeId: 'out_main', toPortId: 'displacement' },
      ],
    },
  },
  {
    id: 'cosmic-nebula-warp',
    name: 'Cosmic Nebula Warp',
    tagline: 'Kaleidoscopic polar star-forming filaments twisted through ultraviolet deep-space dust',
    recommendedMode: '2d-quad',
    accent: '#a37cf0',
    graph: {
      version: 1,
      name: 'Cosmic Nebula Warp',
      seed: 99.31,
      nodes: [
        {
          id: 'uv_1',
          kind: 'uv',
          position: { x: 40, y: 60 },
          params: { scale: 1.1, centered: true },
        },
        {
          id: 'time_1',
          kind: 'time',
          position: { x: 40, y: 270 },
          params: { speed: 0.55, offset: 0.9 },
        },
        {
          id: 'kaleid_1',
          kind: 'kaleidoscope',
          position: { x: 300, y: 50 },
          params: { segments: 6, zoom: 1.25 },
        },
        {
          id: 'fbm_dust',
          kind: 'fbm',
          position: { x: 300, y: 280 },
          params: { scale: 2.3, octaves: 5, lacunarity: 2.08, gain: 0.53 },
        },
        {
          id: 'warp_vortex',
          kind: 'warp',
          position: { x: 560, y: 50 },
          params: { strength: 0.72, twist: 1.25 },
        },
        {
          id: 'noise_ridge',
          kind: 'simplex_noise',
          position: { x: 560, y: 280 },
          params: { variant: 'simplex', scale: 2.8, contrast: 1.3 },
        },
        {
          id: 'palette_nebula',
          kind: 'cosine_palette',
          position: { x: 820, y: 40 },
          params: {
            bias: '#382a66',
            amp: '#6e5ca8',
            freq: '#ffffff',
            phase: '#236e96',
            cycles: 1.15,
          },
        },
        {
          id: 'sdf_core',
          kind: 'sdf_shape',
          position: { x: 820, y: 310 },
          params: { shape: 'circle', radius: 0.14, thickness: 0.05, softness: 0.12 },
        },
        {
          id: 'mix_star',
          kind: 'mix',
          position: { x: 1080, y: 60 },
          params: { mode: 'add', fallbackFactor: 0.75 },
        },
        {
          id: 'out_main',
          kind: 'output',
          position: { x: 1080, y: 290 },
          params: { exposure: 1.22, tonemap: true },
        },
      ],
      edges: [
        { id: 'e1', fromNodeId: 'uv_1', fromPortId: 'uv', toNodeId: 'kaleid_1', toPortId: 'coords' },
        { id: 'e2', fromNodeId: 'time_1', fromPortId: 'time', toNodeId: 'kaleid_1', toPortId: 'spin' },
        { id: 'e3', fromNodeId: 'kaleid_1', fromPortId: 'folded', toNodeId: 'fbm_dust', toPortId: 'coords' },
        { id: 'e4', fromNodeId: 'time_1', fromPortId: 'time', toNodeId: 'fbm_dust', toPortId: 'flow' },
        { id: 'e5', fromNodeId: 'kaleid_1', fromPortId: 'folded', toNodeId: 'warp_vortex', toPortId: 'coords' },
        { id: 'e6', fromNodeId: 'fbm_dust', fromPortId: 'turbulence', toNodeId: 'warp_vortex', toPortId: 'offset' },
        { id: 'e7', fromNodeId: 'warp_vortex', fromPortId: 'warped', toNodeId: 'noise_ridge', toPortId: 'coords' },
        { id: 'e8', fromNodeId: 'time_1', fromPortId: 'time', toNodeId: 'noise_ridge', toPortId: 'phase' },
        { id: 'e9', fromNodeId: 'noise_ridge', fromPortId: 'ridge', toNodeId: 'palette_nebula', toPortId: 't' },
        { id: 'e10', fromNodeId: 'uv_1', fromPortId: 'uv', toNodeId: 'sdf_core', toPortId: 'coords' },
        { id: 'e11', fromNodeId: 'palette_nebula', fromPortId: 'color', toNodeId: 'mix_star', toPortId: 'a' },
        { id: 'e12', fromNodeId: 'sdf_core', fromPortId: 'glow', toNodeId: 'mix_star', toPortId: 'b' },
        { id: 'e13', fromNodeId: 'noise_ridge', fromPortId: 'ridge', toNodeId: 'mix_star', toPortId: 'factor' },
        { id: 'e14', fromNodeId: 'mix_star', fromPortId: 'result', toNodeId: 'out_main', toPortId: 'color' },
      ],
    },
  },
];

export function cloneGraph(graph: ShaderGraph): ShaderGraph {
  return {
    version: 1,
    name: graph.name,
    seed: graph.seed,
    nodes: graph.nodes.map((n) => ({
      id: n.id,
      kind: n.kind,
      position: { x: n.position.x, y: n.position.y },
      params: { ...n.params },
    })),
    edges: graph.edges.map((e) => ({ ...e })),
  };
}

export function parseAndValidateGraphJson(rawText: string): {
  ok: true;
  graph: ShaderGraph;
} | {
  ok: false;
  error: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Graph payload must be a JSON object.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.nodes) || !Array.isArray(obj.edges)) {
    return { ok: false, error: 'Graph JSON must contain "nodes" and "edges" arrays.' };
  }

  const sanitizedNodes: GraphNode[] = [];
  for (const rawNode of obj.nodes) {
    if (!rawNode || typeof rawNode !== 'object') {
      return { ok: false, error: 'Malformed node entry in graph.' };
    }
    const rn = rawNode as Record<string, unknown>;
    const kind = String(rn.kind ?? '') as NodeKind;
    if (!(kind in NODE_DEFINITIONS)) {
      return { ok: false, error: `Unknown node kind "${String(rn.kind)}".` };
    }
    const id = String(rn.id ?? '').trim();
    if (!id) {
      return { ok: false, error: 'Every node must have a non-empty string id.' };
    }
    const posObj = (rn.position && typeof rn.position === 'object' ? rn.position : {}) as Record<string, unknown>;
    const x = Number.isFinite(Number(posObj.x)) ? Number(posObj.x) : 100;
    const y = Number.isFinite(Number(posObj.y)) ? Number(posObj.y) : 100;

    const defaults = createDefaultParams(kind);
    const incomingParams =
      rn.params && typeof rn.params === 'object'
        ? (rn.params as Record<string, unknown>)
        : {};
    const mergedParams = { ...defaults };
    for (const [k, v] of Object.entries(incomingParams)) {
      if (
        k in defaults &&
        (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean')
      ) {
        mergedParams[k] = v;
      }
    }

    sanitizedNodes.push({
      id,
      kind,
      position: { x, y },
      params: mergedParams,
    });
  }

  if (!sanitizedNodes.some((n) => n.kind === 'output')) {
    return { ok: false, error: 'Graph must contain an "output" Fragment Color node.' };
  }

  const edges = obj.edges
    .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object'))
    .map((e, i) => ({
      id: String(e.id ?? `edge_${i}`),
      fromNodeId: String(e.fromNodeId ?? ''),
      fromPortId: String(e.fromPortId ?? ''),
      toNodeId: String(e.toNodeId ?? ''),
      toPortId: String(e.toPortId ?? ''),
    }));

  return {
    ok: true,
    graph: {
      version: 1,
      name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : 'Imported Shader',
      seed: Number.isFinite(Number(obj.seed)) ? Number(obj.seed) : 13.37,
      nodes: sanitizedNodes,
      edges,
    },
  };
}
