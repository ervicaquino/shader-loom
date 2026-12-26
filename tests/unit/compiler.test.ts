import { describe, expect, it } from 'vitest';
import {
  coerceGlslExpr,
  compileGraphToGLSL,
  parseGlslErrorLog,
  topologicalSort,
  wouldCreateCycle,
} from '../../src/engine/compiler';
import { createGraphNode } from '../../src/engine/nodeRegistry';
import {
  SHADER_PRESETS,
  parseAndValidateGraphJson,
} from '../../src/engine/presets';
import { GraphEdge, GraphNode, ShaderGraph } from '../../src/types/graph';

describe('ShaderLoom topological graph sorting & cycle rejection', () => {
  it('sorts a diamond DAG deterministically so dependencies always precede consumers', () => {
    const nodes: GraphNode[] = [
      createGraphNode('output', { x: 900, y: 100 }, 'out'),
      createGraphNode('mix', { x: 600, y: 100 }, 'mix1'),
      createGraphNode('simplex_noise', { x: 300, y: 40 }, 'noiseA'),
      createGraphNode('voronoi', { x: 300, y: 200 }, 'vorB'),
      createGraphNode('uv', { x: 40, y: 100 }, 'uv0'),
    ];
    const edges: GraphEdge[] = [
      { id: 'e1', fromNodeId: 'uv0', fromPortId: 'uv', toNodeId: 'noiseA', toPortId: 'coords' },
      { id: 'e2', fromNodeId: 'uv0', fromPortId: 'uv', toNodeId: 'vorB', toPortId: 'coords' },
      { id: 'e3', fromNodeId: 'noiseA', fromPortId: 'value', toNodeId: 'mix1', toPortId: 'a' },
      { id: 'e4', fromNodeId: 'vorB', fromPortId: 'edge', toNodeId: 'mix1', toPortId: 'b' },
      { id: 'e5', fromNodeId: 'mix1', fromPortId: 'result', toNodeId: 'out', toPortId: 'color' },
    ];

    const res = topologicalSort(nodes, edges);
    expect(res.ok).toBe(true);
    expect(res.error).toBeNull();
    expect(res.cycleNodeIds).toEqual([]);

    const idx = (id: string) => res.orderedNodeIds.indexOf(id);
    expect(idx('uv0')).toBeLessThan(idx('noiseA'));
    expect(idx('uv0')).toBeLessThan(idx('vorB'));
    expect(idx('noiseA')).toBeLessThan(idx('mix1'));
    expect(idx('vorB')).toBeLessThan(idx('mix1'));
    expect(idx('mix1')).toBeLessThan(idx('out'));
  });

  it('rejects self-loop cycles cleanly', () => {
    const nodes: GraphNode[] = [
      createGraphNode('warp', { x: 100, y: 100 }, 'warp1'),
      createGraphNode('output', { x: 300, y: 100 }, 'out'),
    ];
    const edges: GraphEdge[] = [
      {
        id: 'self',
        fromNodeId: 'warp1',
        fromPortId: 'warped',
        toNodeId: 'warp1',
        toPortId: 'coords',
      },
    ];

    const res = topologicalSort(nodes, edges);
    expect(res.ok).toBe(false);
    expect(res.cycleNodeIds).toEqual(['warp1']);
    expect(res.error).toContain('Self-cycle');
  });

  it('rejects multi-node directed cycles and identifies cycle participants', () => {
    const nodes: GraphNode[] = [
      createGraphNode('uv', { x: 0, y: 0 }, 'uv0'),
      createGraphNode('warp', { x: 200, y: 0 }, 'warpA'),
      createGraphNode('kaleidoscope', { x: 400, y: 0 }, 'kaleidB'),
      createGraphNode('fbm', { x: 600, y: 0 }, 'fbmC'),
      createGraphNode('output', { x: 800, y: 0 }, 'out'),
    ];
    const edges: GraphEdge[] = [
      { id: 'e0', fromNodeId: 'uv0', fromPortId: 'uv', toNodeId: 'warpA', toPortId: 'coords' },
      { id: 'e1', fromNodeId: 'warpA', fromPortId: 'warped', toNodeId: 'kaleidB', toPortId: 'coords' },
      { id: 'e2', fromNodeId: 'kaleidB', fromPortId: 'folded', toNodeId: 'fbmC', toPortId: 'coords' },
      // Back-edge creating warpA -> kaleidB -> fbmC -> warpA cycle
      { id: 'e3', fromNodeId: 'fbmC', fromPortId: 'turbulence', toNodeId: 'warpA', toPortId: 'offset' },
    ];

    const res = topologicalSort(nodes, edges);
    expect(res.ok).toBe(false);
    expect(res.cycleNodeIds).toContain('warpA');
    expect(res.cycleNodeIds).toContain('kaleidB');
    expect(res.cycleNodeIds).toContain('fbmC');
    expect(res.cycleNodeIds).not.toContain('uv0');

    const compile = compileGraphToGLSL({
      version: 1,
      name: 'Cyclic Graph',
      seed: 1,
      nodes,
      edges,
    });
    expect(compile.ok).toBe(false);
    expect(compile.error).toContain('Directed cycle rejected');
  });

  it('proactively detects candidate cycle edges via wouldCreateCycle', () => {
    const nodes: GraphNode[] = [
      createGraphNode('warp', { x: 100, y: 0 }, 'a'),
      createGraphNode('kaleidoscope', { x: 300, y: 0 }, 'b'),
      createGraphNode('output', { x: 500, y: 0 }, 'out'),
    ];
    const edges: GraphEdge[] = [
      { id: 'e1', fromNodeId: 'a', fromPortId: 'warped', toNodeId: 'b', toPortId: 'coords' },
    ];

    expect(
      wouldCreateCycle(nodes, edges, {
        fromNodeId: 'b',
        fromPortId: 'folded',
        toNodeId: 'a',
        toPortId: 'offset',
      })
    ).toBe(true);

    expect(
      wouldCreateCycle(nodes, edges, {
        fromNodeId: 'b',
        fromPortId: 'folded',
        toNodeId: 'out',
        toPortId: 'color',
      })
    ).toBe(false);
  });
});

describe('ShaderLoom GLSL ES 3.00 code generation & presets', () => {
  it('coerces between float, vec2, vec3, and color port types cleanly', () => {
    expect(coerceGlslExpr('v', 'float', 'vec2')).toBe('vec2(v)');
    expect(coerceGlslExpr('v', 'float', 'color')).toBe('vec3(v)');
    expect(coerceGlslExpr('p', 'vec2', 'float')).toBe('(p).x');
    expect(coerceGlslExpr('p', 'vec2', 'vec3')).toBe('vec3(p, 0.0)');
    expect(coerceGlslExpr('c', 'color', 'vec3')).toBe('c');
    expect(coerceGlslExpr('c', 'color', 'vec2')).toBe('(c).xy');
    expect(coerceGlslExpr('c', 'color', 'float')).toContain('dot(c, vec3(');
  });

  it('compiles all 5 curated presets into valid GLSL ES 3.00 and Three.js ShaderMaterial snippets', () => {
    expect(SHADER_PRESETS.length).toBe(5);
    for (const preset of SHADER_PRESETS) {
      const compiled = compileGraphToGLSL(preset.graph);
      expect(compiled.ok).toBe(true);
      expect(compiled.fragmentShader).toContain('#version 300 es');
      expect(compiled.fragmentShader).toContain('out vec4 fragColor;');
      expect(compiled.standaloneShader).toContain('gl_FragCoord.xy');
      expect(compiled.threeJsSnippet).toContain('new THREE.ShaderMaterial');
      expect(compiled.threeJsSnippet).toContain('glslVersion: THREE.GLSL3');
    }
  });

  it('emits valid GLSL statements for mouse, smoothstep, sdf_shape, and custom_expr nodes', () => {
    const graph: ShaderGraph = {
      version: 1,
      name: 'All Remaining Nodes Spec',
      seed: 7.5,
      nodes: [
        createGraphNode('mouse', { x: 0, y: 0 }, 'm1'),
        createGraphNode('sdf_shape', { x: 200, y: 0 }, 'sdf1', { shape: 'box', radius: 0.4 }),
        createGraphNode('smoothstep', { x: 400, y: 0 }, 'st1', { edge0: 0.1, edge1: 0.9, invert: true }),
        createGraphNode('custom_expr', { x: 600, y: 0 }, 'cx1', { expr: 'pow(x, 2.0)' }),
        createGraphNode('output', { x: 800, y: 0 }, 'out1'),
      ],
      edges: [
        { id: 'e1', fromNodeId: 'm1', fromPortId: 'pos', toNodeId: 'sdf1', toPortId: 'coords' },
        { id: 'e2', fromNodeId: 'sdf1', fromPortId: 'mask', toNodeId: 'st1', toPortId: 'value' },
        { id: 'e3', fromNodeId: 'st1', fromPortId: 'result', toNodeId: 'cx1', toPortId: 'x' },
        { id: 'e4', fromNodeId: 'cx1', fromPortId: 'outVal', toNodeId: 'out1', toPortId: 'color' },
      ],
    };

    const compiled = compileGraphToGLSL(graph);
    expect(compiled.ok).toBe(true);
    expect(compiled.fragmentShader).toContain('u_mouse');
    expect(compiled.fragmentShader).toContain('sl_sdBox');
    expect(compiled.fragmentShader).toContain('1.0 - smoothstep(0.1, 0.9');
    expect(compiled.fragmentShader).toContain('pow(x, 2.0);');
  });

  it('parses WebGL2 shader error logs with line numbers and source snippets', () => {
    const src = ['#version 300 es', 'void main() {', '  float a = unknown_fn(1.0);', '}'].join('\n');
    const rawLog = "ERROR: 0:3: 'unknown_fn' : no matching overloaded function found";
    const diags = parseGlslErrorLog(rawLog, src);
    expect(diags).toHaveLength(1);
    expect(diags[0].line).toBe(3);
    expect(diags[0].message).toContain('unknown_fn');
    expect(diags[0].sourceSnippet).toBe('float a = unknown_fn(1.0);');
  });

  it('round-trips JSON graph export/import validation', () => {
    const raw = JSON.stringify(SHADER_PRESETS[0].graph);
    const parsed = parseAndValidateGraphJson(raw);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.graph.name).toBe('Iridescent Liquid Chrome');
      expect(parsed.graph.nodes.length).toBe(SHADER_PRESETS[0].graph.nodes.length);
    }

    const invalid = parseAndValidateGraphJson('{"nodes":[],"edges":[]}');
    expect(invalid.ok).toBe(false);
  });
});
