import {
  CompileResult,
  GraphEdge,
  GraphNode,
  ParamValue,
  PortType,
  ShaderDiagnostic,
  ShaderGraph,
} from '../types/graph';
import { NODE_DEFINITIONS } from './nodeRegistry';

export interface TopoSortResult {
  ok: boolean;
  orderedNodeIds: string[];
  cycleNodeIds: string[];
  error: string | null;
}

/**
 * Deterministic topological sort using Kahn's algorithm with cycle extraction.
 * Rejects self-loops and multi-node directed cycles cleanly.
 */
export function topologicalSort(
  nodes: GraphNode[],
  edges: GraphEdge[]
): TopoSortResult {
  const nodeMap = new Map<string, GraphNode>();
  const orderIndex = new Map<string, number>();

  nodes.forEach((n, idx) => {
    nodeMap.set(n.id, n);
    orderIndex.set(n.id, idx);
  });

  const adj = new Map<string, Set<string>>();
  const inDegree = new Map<string, number>();

  for (const n of nodes) {
    adj.set(n.id, new Set());
    inDegree.set(n.id, 0);
  }

  for (const e of edges) {
    if (!nodeMap.has(e.fromNodeId) || !nodeMap.has(e.toNodeId)) {
      continue;
    }
    if (e.fromNodeId === e.toNodeId) {
      return {
        ok: false,
        orderedNodeIds: [],
        cycleNodeIds: [e.fromNodeId],
        error: `Self-cycle detected on node "${e.fromNodeId}".`,
      };
    }
    const targets = adj.get(e.fromNodeId)!;
    if (!targets.has(e.toNodeId)) {
      targets.add(e.toNodeId);
      inDegree.set(e.toNodeId, (inDegree.get(e.toNodeId) ?? 0) + 1);
    }
  }

  const queue: string[] = [];
  for (const n of nodes) {
    if ((inDegree.get(n.id) ?? 0) === 0) {
      queue.push(n.id);
    }
  }
  queue.sort((a, b) => (orderIndex.get(a) ?? 0) - (orderIndex.get(b) ?? 0));

  const orderedNodeIds: string[] = [];

  while (queue.length > 0) {
    const current = queue.shift()!;
    orderedNodeIds.push(current);

    const neighbors = Array.from(adj.get(current) ?? []);
    neighbors.sort((a, b) => (orderIndex.get(a) ?? 0) - (orderIndex.get(b) ?? 0));

    for (const next of neighbors) {
      const deg = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, deg);
      if (deg === 0) {
        queue.push(next);
        queue.sort((a, b) => (orderIndex.get(a) ?? 0) - (orderIndex.get(b) ?? 0));
      }
    }
  }

  if (orderedNodeIds.length !== nodes.length) {
    const visitedSet = new Set(orderedNodeIds);
    const cycleNodeIds = nodes
      .map((n) => n.id)
      .filter((id) => !visitedSet.has(id));
    return {
      ok: false,
      orderedNodeIds: [],
      cycleNodeIds,
      error: `Directed cycle rejected in shader graph (${cycleNodeIds.join(' → ')}).`,
    };
  }

  return {
    ok: true,
    orderedNodeIds,
    cycleNodeIds: [],
    error: null,
  };
}

export function wouldCreateCycle(
  nodes: GraphNode[],
  edges: GraphEdge[],
  candidate: Omit<GraphEdge, 'id'>
): boolean {
  if (candidate.fromNodeId === candidate.toNodeId) return true;
  const nextEdges: GraphEdge[] = [
    ...edges.filter(
      (e) =>
        !(
          e.toNodeId === candidate.toNodeId &&
          e.toPortId === candidate.toPortId
        )
    ),
    { id: '__probe__', ...candidate },
  ];
  return !topologicalSort(nodes, nextEdges).ok;
}

export function coerceGlslExpr(
  expr: string,
  fromType: PortType,
  toType: PortType
): string {
  if (fromType === toType) return expr;
  if (
    (fromType === 'vec3' && toType === 'color') ||
    (fromType === 'color' && toType === 'vec3')
  ) {
    return expr;
  }

  if (fromType === 'float') {
    if (toType === 'vec2') return `vec2(${expr})`;
    return `vec3(${expr})`;
  }

  if (fromType === 'vec2') {
    if (toType === 'float') return `(${expr}).x`;
    return `vec3(${expr}, 0.0)`;
  }

  // fromType is vec3 or color
  if (toType === 'vec2') return `(${expr}).xy`;
  return `dot(${expr}, vec3(0.2126, 0.7152, 0.0722))`;
}

function glslFloat(val: ParamValue, fallback = 0): string {
  const num = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  const fixed = Number(num.toFixed(5));
  return Number.isInteger(fixed) ? `${fixed}.0` : `${fixed}`;
}

function hexToGlslVec3(hexValue: ParamValue, fallback = '#808080'): string {
  const raw = typeof hexValue === 'string' && /^#[0-9a-fA-F]{6}$/.test(hexValue)
    ? hexValue
    : fallback;
  const r = parseInt(raw.slice(1, 3), 16) / 255;
  const g = parseInt(raw.slice(3, 5), 16) / 255;
  const b = parseInt(raw.slice(5, 7), 16) / 255;
  return `vec3(${glslFloat(r)}, ${glslFloat(g)}, ${glslFloat(b)})`;
}

function sanitizeIdentifier(id: string): string {
  return id.replace(/[^a-zA-Z0-9_]/g, '_');
}

const GLSL_STDLIB = `
// --- ShaderLoom Procedural Kernel Library (GLSL ES 3.00) ---
const float SL_PI = 3.14159265359;
const float SL_TAU = 6.28318530718;

vec2 sl_centeredUv() {
  vec2 p = vUv * 2.0 - 1.0;
  float aspect = u_resolution.x / max(u_resolution.y, 1.0);
  if (u_is3d < 0.5) {
    p.x *= aspect;
  }
  return p;
}

vec2 sl_seedOffset() {
  return vec2(
    fract(sin(u_seed * 12.9898) * 43758.5453) * 37.0,
    fract(cos(u_seed * 78.233) * 29432.1357) * 37.0
  );
}

vec2 sl_hash22(vec2 p) {
  p += sl_seedOffset();
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float sl_hash21(vec2 p) {
  p += sl_seedOffset();
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// 2D Simplex Noise (Ashima / Gustavson formulation adapted with seed)
float sl_snoise(vec2 v) {
  v += sl_seedOffset() * 0.25;
  const vec4 C = vec4(0.211324865405187, 0.366025403784439,
                     -0.577350269189626, 0.024390243902439);
  vec2 i  = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute_vec3(permute_vec3(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x  = a0.x  * x0.x  + h.x  * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

// Gradient Perlin Noise 2D
float sl_pnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  vec2 ga = sl_hash22(i + vec2(0.0, 0.0)) * 2.0 - 1.0;
  vec2 gb = sl_hash22(i + vec2(1.0, 0.0)) * 2.0 - 1.0;
  vec2 gc = sl_hash22(i + vec2(0.0, 1.0)) * 2.0 - 1.0;
  vec2 gd = sl_hash22(i + vec2(1.0, 1.0)) * 2.0 - 1.0;
  float va = dot(ga, f - vec2(0.0, 0.0));
  float vb = dot(gb, f - vec2(1.0, 0.0));
  float vc = dot(gc, f - vec2(0.0, 1.0));
  float vd = dot(gd, f - vec2(1.0, 1.0));
  return mix(mix(va, vb, u.x), mix(vc, vd, u.x), u.y) * 1.4142;
}

// Cellular Voronoi returning vec3(f1, edgeDistance(f2-f1), cellHash)
vec3 sl_voronoi(vec2 x, float drift, float jitter) {
  vec2 n = floor(x);
  vec2 f = fract(x);
  vec2 mg = vec2(0.0);
  vec2 mr = vec2(0.0);
  float md = 8.0;
  float cellHash = 0.0;

  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 rnd = sl_hash22(n + g);
      vec2 o = mix(vec2(0.5), 0.5 + 0.48 * sin(drift + SL_TAU * rnd), jitter);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md) {
        md = d;
        mr = r;
        mg = g;
        cellHash = rnd.x;
      }
    }
  }

  float md2 = 8.0;
  for (int j = -2; j <= 2; j++) {
    for (int i = -2; i <= 2; i++) {
      vec2 g = mg + vec2(float(i), float(j));
      vec2 rnd = sl_hash22(n + g);
      vec2 o = mix(vec2(0.5), 0.5 + 0.48 * sin(drift + SL_TAU * rnd), jitter);
      vec2 r = g + o - f;
      if (dot(mr - r, mr - r) > 0.00001) {
        md2 = min(md2, dot(0.5 * (mr + r), normalize(r - mr)));
      }
    }
  }
  return vec3(sqrt(max(md, 0.0)), clamp(md2, 0.0, 1.0), cellHash);
}

// Rotated multi-octave FBM
float sl_fbm(vec2 p, int octaves, float lacunarity, float gain, float flow) {
  float sum = 0.0;
  float amp = 0.5;
  float norm = 0.0;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 6; i++) {
    if (i >= octaves) break;
    sum += amp * (sl_snoise(p + vec2(flow * 0.23 * float(i + 1), -flow * 0.17)) * 0.5 + 0.5);
    norm += amp;
    p = rot * p * lacunarity;
    amp *= gain;
  }
  return sum / max(norm, 0.0001);
}

float sl_sdBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

vec3 sl_aces(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
`.replace(
  /permute_vec3/g,
  'sl_permute3'
);

const GLSL_PERMUTE_HEADER = `
vec3 sl_permute3(vec3 x) {
  return mod(((x * 34.0) + 1.0) * x, 289.0);
}
`;

export function compileGraphToGLSL(graph: ShaderGraph): CompileResult {
  const sort = topologicalSort(graph.nodes, graph.edges);
  if (!sort.ok) {
    return {
      ok: false,
      orderedNodeIds: [],
      cycleNodeIds: sort.cycleNodeIds,
      error: sort.error,
      fragmentShader: '',
      standaloneShader: '',
      threeJsSnippet: '',
      nodeVarMap: {},
    };
  }

  const nodeMap = new Map<string, GraphNode>();
  for (const node of graph.nodes) {
    nodeMap.set(node.id, node);
  }

  // Index incoming edges by "toNodeId::toPortId"
  const incomingEdge = new Map<string, GraphEdge>();
  for (const edge of graph.edges) {
    if (nodeMap.has(edge.fromNodeId) && nodeMap.has(edge.toNodeId)) {
      incomingEdge.set(`${edge.toNodeId}::${edge.toPortId}`, edge);
    }
  }

  const nodeVarMap: Record<string, Record<string, string>> = {};
  const bodyLines: string[] = [];

  const resolveInput = (node: GraphNode, portId: string): { expr: string; connected: boolean } => {
    const def = NODE_DEFINITIONS[node.kind];
    const portSpec = def.inputs.find((p) => p.id === portId);
    if (!portSpec) {
      return { expr: '0.0', connected: false };
    }

    const edge = incomingEdge.get(`${node.id}::${portId}`);
    if (edge) {
      const srcNode = nodeMap.get(edge.fromNodeId);
      if (srcNode) {
        const srcDef = NODE_DEFINITIONS[srcNode.kind];
        const srcPort = srcDef.outputs.find((p) => p.id === edge.fromPortId);
        const srcVar = nodeVarMap[srcNode.id]?.[edge.fromPortId];
        if (srcPort && srcVar) {
          return {
            expr: coerceGlslExpr(srcVar, srcPort.type, portSpec.type),
            connected: true,
          };
        }
      }
    }

    return {
      expr: portSpec.defaultExpr ?? '0.0',
      connected: false,
    };
  };

  let outputColorExpr = 'vec3(0.10, 0.14, 0.22)';
  let outputEmissiveExpr = 'vec3(0.0)';
  let outputRoughnessExpr = '0.28';
  let outputDispExpr = '0.0';
  let outputExposure = '1.05';
  let outputTonemap = true;

  for (const nodeId of sort.orderedNodeIds) {
    const node = nodeMap.get(nodeId)!;
    const sid = sanitizeIdentifier(node.id);
    const p = node.params;
    nodeVarMap[node.id] = {};

    bodyLines.push(`  // [${NODE_DEFINITIONS[node.kind].shortTag}] ${NODE_DEFINITIONS[node.kind].title} (${node.id})`);

    switch (node.kind) {
      case 'uv': {
        const scale = glslFloat(p.scale, 1);
        const centered = Boolean(p.centered);
        const uvVar = `n_${sid}_uv`;
        const radVar = `n_${sid}_radial`;
        const angVar = `n_${sid}_angle`;
        const baseUv = centered ? 'sl_centeredUv()' : 'vUv';
        bodyLines.push(`  vec2 ${uvVar} = (${baseUv}) * ${scale};`);
        bodyLines.push(`  float ${radVar} = length(${uvVar});`);
        bodyLines.push(`  float ${angVar} = atan(${uvVar}.y, ${uvVar}.x) / SL_TAU + 0.5;`);
        nodeVarMap[node.id] = { uv: uvVar, radial: radVar, angle: angVar };
        break;
      }

      case 'time': {
        const speed = glslFloat(p.speed, 1);
        const offset = glslFloat(p.offset, 0);
        const tVar = `n_${sid}_time`;
        const sVar = `n_${sid}_sinTime`;
        const cVar = `n_${sid}_cosTime`;
        bodyLines.push(`  float ${tVar} = u_time * ${speed} + ${offset};`);
        bodyLines.push(`  float ${sVar} = sin(${tVar});`);
        bodyLines.push(`  float ${cVar} = cos(${tVar});`);
        nodeVarMap[node.id] = { time: tVar, sinTime: sVar, cosTime: cVar };
        break;
      }

      case 'mouse': {
        const centered = Boolean(p.centered);
        const posVar = `n_${sid}_pos`;
        const distVar = `n_${sid}_dist`;
        if (centered) {
          bodyLines.push(
            `  vec2 ${posVar} = (u_mouse * 2.0 - 1.0) * vec2(u_resolution.x / max(u_resolution.y, 1.0), 1.0);`
          );
          bodyLines.push(`  float ${distVar} = length(sl_centeredUv() - ${posVar});`);
        } else {
          bodyLines.push(`  vec2 ${posVar} = u_mouse;`);
          bodyLines.push(`  float ${distVar} = length(vUv - ${posVar});`);
        }
        nodeVarMap[node.id] = { pos: posVar, dist: distVar };
        break;
      }

      case 'simplex_noise': {
        const coords = resolveInput(node, 'coords').expr;
        const phase = resolveInput(node, 'phase').expr;
        const scale = glslFloat(p.scale, 3.2);
        const contrast = glslFloat(p.contrast, 1);
        const fn = p.variant === 'perlin' ? 'sl_pnoise' : 'sl_snoise';
        const rawVar = `n_${sid}_raw`;
        const valVar = `n_${sid}_value`;
        const ridgeVar = `n_${sid}_ridge`;
        const fieldVar = `n_${sid}_field`;
        bodyLines.push(
          `  float ${rawVar} = ${fn}((${coords}) * ${scale} + vec2(${phase} * 0.35, -${phase} * 0.27));`
        );
        bodyLines.push(
          `  float ${valVar} = clamp(pow(clamp(${rawVar} * 0.5 + 0.5, 0.0, 1.0), ${contrast}), 0.0, 1.0);`
        );
        bodyLines.push(`  float ${ridgeVar} = 1.0 - abs(${rawVar});`);
        bodyLines.push(
          `  vec3 ${fieldVar} = vec3(${valVar}, ${ridgeVar}, ${fn}((${coords}) * ${scale} + vec2(5.2, 1.3 + ${phase} * 0.2)) * 0.5 + 0.5);`
        );
        nodeVarMap[node.id] = { value: valVar, ridge: ridgeVar, field: fieldVar };
        break;
      }

      case 'voronoi': {
        const coords = resolveInput(node, 'coords').expr;
        const drift = resolveInput(node, 'jitterTime').expr;
        const scale = glslFloat(p.scale, 5.5);
        const jitter = glslFloat(p.jitter, 0.88);
        const packVar = `n_${sid}_vor`;
        const f1Var = `n_${sid}_f1`;
        const edgeVar = `n_${sid}_edge`;
        const idVar = `n_${sid}_cellId`;
        bodyLines.push(
          `  vec3 ${packVar} = sl_voronoi((${coords}) * ${scale}, ${drift}, ${jitter});`
        );
        bodyLines.push(`  float ${f1Var} = clamp(${packVar}.x, 0.0, 1.0);`);
        bodyLines.push(`  float ${edgeVar} = 1.0 - smoothstep(0.0, 0.14, ${packVar}.y);`);
        bodyLines.push(`  float ${idVar} = ${packVar}.z;`);
        nodeVarMap[node.id] = { f1: f1Var, edge: edgeVar, cellId: idVar };
        break;
      }

      case 'fbm': {
        const coords = resolveInput(node, 'coords').expr;
        const flow = resolveInput(node, 'flow').expr;
        const scale = glslFloat(p.scale, 2.4);
        const octaves = Math.max(1, Math.min(6, Math.round(Number(p.octaves ?? 5))));
        const lacunarity = glslFloat(p.lacunarity, 2.04);
        const gain = glslFloat(p.gain, 0.52);
        const hVar = `n_${sid}_height`;
        const tVar = `n_${sid}_turbulence`;
        bodyLines.push(
          `  float ${hVar} = sl_fbm((${coords}) * ${scale}, ${octaves}, ${lacunarity}, ${gain}, ${flow});`
        );
        bodyLines.push(
          `  vec2 ${tVar} = vec2(${hVar}, sl_fbm((${coords}) * ${scale} + vec2(3.7, -2.4), ${octaves}, ${lacunarity}, ${gain}, -${flow} * 0.85)) * 2.0 - 1.0;`
        );
        nodeVarMap[node.id] = { height: hVar, turbulence: tVar };
        break;
      }

      case 'plasma': {
        const coords = resolveInput(node, 'coords').expr;
        const phase = resolveInput(node, 'phase').expr;
        const scale = glslFloat(p.scale, 3.6);
        const comp = glslFloat(p.complexity, 1.25);
        const qVar = `n_${sid}_q`;
        const wVar = `n_${sid}_wave`;
        const rgbVar = `n_${sid}_rgb`;
        bodyLines.push(`  vec2 ${qVar} = (${coords}) * ${scale};`);
        bodyLines.push(
          `  float ${wVar} = 0.5 + 0.166 * (sin(${qVar}.x + ${phase}) + sin(${qVar}.y * ${comp} - ${phase} * 0.8) + sin((${qVar}.x + ${qVar}.y) * 0.75 + ${phase} * 0.6) + cos(length(${qVar}) * (1.2 + ${comp}) - ${phase} * 1.15));`
        );
        bodyLines.push(
          `  vec3 ${rgbVar} = 0.5 + 0.5 * cos(SL_TAU * (${wVar} + vec3(0.0, 0.18, 0.36)) + ${phase} * 0.25);`
        );
        nodeVarMap[node.id] = { wave: wVar, rgbWave: rgbVar };
        break;
      }

      case 'sdf_shape': {
        const coords = resolveInput(node, 'coords').expr;
        const radius = glslFloat(p.radius, 0.48);
        const thickness = glslFloat(p.thickness, 0.07);
        const softness = glslFloat(p.softness, 0.03);
        const shape = String(p.shape ?? 'ring');
        const dVar = `n_${sid}_dist`;
        const mVar = `n_${sid}_mask`;
        const gVar = `n_${sid}_glow`;
        if (shape === 'circle') {
          bodyLines.push(`  float ${dVar} = length(${coords}) - ${radius};`);
        } else if (shape === 'box') {
          bodyLines.push(
            `  float ${dVar} = sl_sdBox(${coords}, vec2(${radius}), ${radius} * 0.22);`
          );
        } else {
          bodyLines.push(
            `  float ${dVar} = abs(length(${coords}) - ${radius}) - ${thickness};`
          );
        }
        bodyLines.push(`  float ${mVar} = 1.0 - smoothstep(0.0, ${softness}, ${dVar});`);
        bodyLines.push(
          `  float ${gVar} = clamp(0.035 / (abs(${dVar}) + 0.032), 0.0, 1.5);`
        );
        nodeVarMap[node.id] = { dist: dVar, mask: mVar, glow: gVar };
        break;
      }

      case 'mix': {
        const a = resolveInput(node, 'a').expr;
        const b = resolveInput(node, 'b').expr;
        const factorIn = resolveInput(node, 'factor');
        const fExpr = factorIn.connected
          ? `clamp(${factorIn.expr}, 0.0, 1.0)`
          : glslFloat(p.fallbackFactor, 0.5);
        const mode = String(p.mode ?? 'lerp');
        const rVar = `n_${sid}_result`;
        if (mode === 'add') {
          bodyLines.push(`  vec3 ${rVar} = (${a}) + (${b}) * (${fExpr});`);
        } else if (mode === 'multiply') {
          bodyLines.push(`  vec3 ${rVar} = mix(${a}, (${a}) * (${b}), ${fExpr});`);
        } else if (mode === 'screen') {
          bodyLines.push(
            `  vec3 ${rVar} = mix(${a}, 1.0 - (1.0 - clamp(${a}, 0.0, 1.0)) * (1.0 - clamp(${b}, 0.0, 1.0)), ${fExpr});`
          );
        } else {
          bodyLines.push(`  vec3 ${rVar} = mix(${a}, ${b}, ${fExpr});`);
        }
        nodeVarMap[node.id] = { result: rVar };
        break;
      }

      case 'smoothstep': {
        const val = resolveInput(node, 'value').expr;
        const e0 = glslFloat(p.edge0, 0.2);
        const e1 = glslFloat(
          Number(p.edge1 ?? 0.8) === Number(p.edge0 ?? 0.2)
            ? Number(p.edge0 ?? 0.2) + 0.001
            : p.edge1,
          0.8
        );
        const invert = Boolean(p.invert);
        const rVar = `n_${sid}_result`;
        const core = `smoothstep(${e0}, ${e1}, ${val})`;
        bodyLines.push(`  float ${rVar} = ${invert ? `1.0 - ${core}` : core};`);
        nodeVarMap[node.id] = { result: rVar };
        break;
      }

      case 'trig': {
        const val = resolveInput(node, 'value').expr;
        const freq = glslFloat(p.frequency, 6.28);
        const phase = glslFloat(p.phase, 0);
        const remap = Boolean(p.remap01);
        const sVar = `n_${sid}_sin`;
        const cVar = `n_${sid}_cos`;
        const arg = `(${val}) * ${freq} + ${phase}`;
        bodyLines.push(
          `  float ${sVar} = ${remap ? `sin(${arg}) * 0.5 + 0.5` : `sin(${arg})`};`
        );
        bodyLines.push(
          `  float ${cVar} = ${remap ? `cos(${arg}) * 0.5 + 0.5` : `cos(${arg})`};`
        );
        nodeVarMap[node.id] = { sinOut: sVar, cosOut: cVar };
        break;
      }

      case 'warp': {
        const coords = resolveInput(node, 'coords').expr;
        const offset = resolveInput(node, 'offset').expr;
        const strength = glslFloat(p.strength, 0.55);
        const twist = glslFloat(p.twist, 0);
        const baseVar = `n_${sid}_base`;
        const angVar = `n_${sid}_ang`;
        const outVar = `n_${sid}_warped`;
        bodyLines.push(`  vec2 ${baseVar} = (${coords}) + (${offset}) * ${strength};`);
        bodyLines.push(`  float ${angVar} = length(${baseVar}) * ${twist};`);
        bodyLines.push(
          `  vec2 ${outVar} = mat2(cos(${angVar}), -sin(${angVar}), sin(${angVar}), cos(${angVar})) * ${baseVar};`
        );
        nodeVarMap[node.id] = { warped: outVar };
        break;
      }

      case 'kaleidoscope': {
        const coords = resolveInput(node, 'coords').expr;
        const spin = resolveInput(node, 'spin').expr;
        const seg = glslFloat(Math.max(2, Math.round(Number(p.segments ?? 6))), 6);
        const zoom = glslFloat(p.zoom, 1.2);
        const radVar = `n_${sid}_r`;
        const aVar = `n_${sid}_a`;
        const secVar = `n_${sid}_sector`;
        const outVar = `n_${sid}_folded`;
        bodyLines.push(`  float ${radVar} = length(${coords}) * ${zoom};`);
        bodyLines.push(
          `  float ${aVar} = atan((${coords}).y, (${coords}).x) + (${spin}) * 0.35;`
        );
        bodyLines.push(`  float ${secVar} = floor((${aVar} / SL_TAU + 0.5) * ${seg}) / ${seg};`);
        bodyLines.push(
          `  ${aVar} = abs(mod(${aVar}, SL_TAU / ${seg}) - SL_PI / ${seg});`
        );
        bodyLines.push(`  vec2 ${outVar} = vec2(cos(${aVar}), sin(${aVar})) * ${radVar};`);
        nodeVarMap[node.id] = { folded: outVar, sector: secVar };
        break;
      }

      case 'cosine_palette': {
        const tExpr = resolveInput(node, 't').expr;
        const a = hexToGlslVec3(p.bias, '#7f8799');
        const b = hexToGlslVec3(p.amp, '#85808f');
        const c = hexToGlslVec3(p.freq, '#ffffff');
        const d = hexToGlslVec3(p.phase, '#1459a8');
        const cycles = glslFloat(p.cycles, 1);
        const outVar = `n_${sid}_color`;
        bodyLines.push(
          `  vec3 ${outVar} = clamp(${a} + ${b} * cos(SL_TAU * (${c} * ((${tExpr}) * ${cycles}) + ${d})), 0.0, 1.35);`
        );
        nodeVarMap[node.id] = { color: outVar };
        break;
      }

      case 'gradient_ramp': {
        const fExpr = `clamp(${resolveInput(node, 'factor').expr}, 0.0, 1.0)`;
        const stopA = hexToGlslVec3(p.stopA, '#0b101b');
        const stopB = hexToGlslVec3(p.stopB, '#1e8e99');
        const stopC = hexToGlslVec3(p.stopC, '#d8fff4');
        const mid = glslFloat(Math.min(0.95, Math.max(0.05, Number(p.midpoint ?? 0.5))), 0.5);
        const fVar = `n_${sid}_f`;
        const outVar = `n_${sid}_color`;
        bodyLines.push(`  float ${fVar} = ${fExpr};`);
        bodyLines.push(
          `  vec3 ${outVar} = (${fVar} < ${mid}) ? mix(${stopA}, ${stopB}, ${fVar} / ${mid}) : mix(${stopB}, ${stopC}, (${fVar} - ${mid}) / (1.0 - ${mid}));`
        );
        nodeVarMap[node.id] = { color: outVar };
        break;
      }

      case 'fresnel': {
        const baseCol = resolveInput(node, 'baseColor').expr;
        const rimCol = resolveInput(node, 'rimColor').expr;
        const bump = resolveInput(node, 'bump').expr;
        const power = glslFloat(p.power, 2.8);
        const intensity = glslFloat(p.intensity, 1.35);
        const specular = glslFloat(p.specular, 0.65);
        const nVar = `n_${sid}_N`;
        const vVar = `n_${sid}_V`;
        const rimVar = `n_${sid}_rim`;
        const specVar = `n_${sid}_spec`;
        const outVar = `n_${sid}_lit`;
        bodyLines.push(
          `  vec3 ${nVar} = normalize(vNormal + clamp(vec3(dFdx(${bump}), dFdy(${bump}), 0.0) * 1.25, -0.38, 0.38));`
        );
        bodyLines.push(`  vec3 ${vVar} = normalize(vViewDir);`);
        bodyLines.push(
          `  float ${rimVar} = pow(1.0 - clamp(dot(${nVar}, ${vVar}), 0.0, 1.0), ${power});`
        );
        bodyLines.push(
          `  float ${specVar} = pow(max(dot(reflect(-normalize(vec3(0.55, 0.72, 0.85)), ${nVar}), ${vVar}), 0.0), 28.0) * ${specular};`
        );
        bodyLines.push(
          `  vec3 ${outVar} = (${baseCol}) + (${rimCol}) * (${rimVar} * ${intensity}) + vec3(${specVar});`
        );
        nodeVarMap[node.id] = { litColor: outVar, rimMask: rimVar };
        break;
      }

      case 'custom_expr': {
        const xExpr = resolveInput(node, 'x').expr;
        const uvExpr = resolveInput(node, 'uv').expr;
        const rawCode = String(p.expr ?? 'x').trim() || 'x';
        const outVar = `n_${sid}_custom`;
        bodyLines.push(`  float ${outVar};`);
        bodyLines.push(`  {`);
        bodyLines.push(`    float x = ${xExpr};`);
        bodyLines.push(`    vec2 uv = ${uvExpr};`);
        bodyLines.push(`    ${outVar} = ${rawCode};`);
        bodyLines.push(`  }`);
        nodeVarMap[node.id] = { outVal: outVar };
        break;
      }

      case 'output': {
        outputColorExpr = resolveInput(node, 'color').expr;
        outputEmissiveExpr = resolveInput(node, 'emissive').expr;
        outputRoughnessExpr = resolveInput(node, 'roughness').expr;
        outputDispExpr = resolveInput(node, 'displacement').expr;
        outputExposure = glslFloat(p.exposure, 1.05);
        outputTonemap = Boolean(p.tonemap ?? true);
        break;
      }
    }
  }

  const fragmentBody = bodyLines.join('\n');

  const fragmentShader = `#version 300 es
precision highp float;

in vec2 vUv;
in vec3 vNormal;
in vec3 vViewDir;
in vec3 vWorldPos;

uniform float u_time;
uniform vec2 u_resolution;
uniform vec2 u_mouse;
uniform float u_seed;
uniform float u_is3d;

out vec4 fragColor;
${GLSL_PERMUTE_HEADER}${GLSL_STDLIB}
void main() {
${fragmentBody}

  vec3 baseColor = max(${outputColorExpr}, vec3(0.0));
  vec3 emissiveColor = max(${outputEmissiveExpr}, vec3(0.0));
  float roughness = clamp(${outputRoughnessExpr}, 0.04, 1.0);
  float heightSignal = ${outputDispExpr};

  vec3 finalRgb = baseColor + emissiveColor;

  if (u_is3d > 0.5) {
    vec3 bumpGrad = clamp(vec3(dFdx(heightSignal), dFdy(heightSignal), 0.0) * 1.35, -0.42, 0.42);
    vec3 N = normalize(vNormal - bumpGrad);
    vec3 V = normalize(vViewDir);
    vec3 L1 = normalize(vec3(0.62, 0.78, 0.58));
    vec3 L2 = normalize(vec3(-0.68, -0.25, 0.52));
    vec3 H1 = normalize(L1 + V);

    float diff1 = max(dot(N, L1), 0.0);
    float diff2 = max(dot(N, L2), 0.0) * 0.38;
    float shininess = mix(96.0, 8.0, roughness);
    float spec = pow(max(dot(N, H1), 0.0), shininess) * mix(0.85, 0.08, roughness);
    float hemi = 0.32 + 0.24 * (N.y * 0.5 + 0.5);
    float rim = pow(1.0 - max(dot(N, V), 0.0), 3.2) * mix(0.45, 0.10, roughness);

    finalRgb = baseColor * (hemi + diff1 * 0.88 + diff2 * vec3(0.58, 0.78, 1.0))
             + vec3(spec)
             + baseColor * rim
             + emissiveColor;
  }

  finalRgb *= ${outputExposure};
  ${outputTonemap ? 'finalRgb = sl_aces(finalRgb);' : 'finalRgb = clamp(finalRgb, 0.0, 1.0);'}
  fragColor = vec4(finalRgb, 1.0);
}
`;

  const standaloneShader = `#version 300 es
// Generated by ShaderLoom (${graph.name}) — https://shader-loom.erviclabs.com
precision highp float;

uniform float u_time;
uniform vec2 u_resolution;
uniform vec2 u_mouse;
uniform float u_seed;

out vec4 fragColor;

// Standalone 2D quad compatibility bindings
vec2 vUv;
vec3 vNormal;
vec3 vViewDir = vec3(0.0, 0.0, 1.0);
const float u_is3d = 0.0;
${GLSL_PERMUTE_HEADER}${GLSL_STDLIB}
void main() {
  vUv = gl_FragCoord.xy / max(u_resolution.xy, vec2(1.0));
  vec2 dome = (vUv * 2.0 - 1.0) * 0.82;
  float domeZ = sqrt(max(0.05, 1.0 - dot(dome, dome)));
  vNormal = normalize(vec3(dome, domeZ));

${fragmentBody}

  vec3 finalRgb = (max(${outputColorExpr}, vec3(0.0)) + max(${outputEmissiveExpr}, vec3(0.0))) * ${outputExposure};
  ${outputTonemap ? 'finalRgb = sl_aces(finalRgb);' : 'finalRgb = clamp(finalRgb, 0.0, 1.0);'}
  fragColor = vec4(finalRgb, 1.0);
}
`;

  const threeJsSnippet = `import * as THREE from 'three';

// Generated by ShaderLoom — "${graph.name}" (https://shader-loom.erviclabs.com)
export function createShaderLoomMaterial() {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      u_time: { value: 0 },
      u_resolution: { value: new THREE.Vector2(1024, 1024) },
      u_mouse: { value: new THREE.Vector2(0.5, 0.5) },
      u_seed: { value: ${Number(graph.seed.toFixed(3))} },
      u_is3d: { value: 1.0 },
    },
    vertexShader: /* glsl */ \`
      out vec2 vUv;
      out vec3 vNormal;
      out vec3 vViewDir;
      out vec3 vWorldPos;

      void main() {
        vUv = uv;
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPosition.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPosition.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    \`,
    fragmentShader: /* glsl */ \`${fragmentShader.replace(/^#version 300 es\n/, '').replace(/`/g, '\\`')}\`,
  });
}
`;

  return {
    ok: true,
    orderedNodeIds: sort.orderedNodeIds,
    cycleNodeIds: [],
    error: null,
    fragmentShader,
    standaloneShader,
    threeJsSnippet,
    nodeVarMap,
  };
}

export function parseGlslErrorLog(
  rawLog: string,
  shaderSource: string
): ShaderDiagnostic[] {
  const lines = shaderSource.split('\n');
  const diagnostics: ShaderDiagnostic[] = [];

  for (const rawLine of rawLog.split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Match WebGL2 ANGLE / Chromium / Safari / Firefox formats: "ERROR: 0:42: 'foo' : undeclared identifier"
    const match = trimmed.match(/ERROR:\s*\d+:(\d+):\s*(.+)/i);
    if (match) {
      const lineNum = parseInt(match[1], 10);
      diagnostics.push({
        line: Number.isFinite(lineNum) ? lineNum : null,
        message: match[2].trim(),
        sourceSnippet:
          lineNum >= 1 && lineNum <= lines.length
            ? lines[lineNum - 1].trim()
            : undefined,
      });
    } else {
      diagnostics.push({
        line: null,
        message: trimmed,
      });
    }
  }

  return diagnostics;
}
