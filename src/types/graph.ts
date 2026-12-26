export type PortType = 'float' | 'vec2' | 'vec3' | 'color';

export type NodeCategory = 'input' | 'generator' | 'math' | 'color' | 'output';

export type NodeKind =
  | 'uv'
  | 'time'
  | 'mouse'
  | 'simplex_noise'
  | 'voronoi'
  | 'fbm'
  | 'plasma'
  | 'sdf_shape'
  | 'mix'
  | 'smoothstep'
  | 'trig'
  | 'warp'
  | 'kaleidoscope'
  | 'cosine_palette'
  | 'gradient_ramp'
  | 'fresnel'
  | 'custom_expr'
  | 'output';

export interface PortSpec {
  id: string;
  label: string;
  type: PortType;
  defaultExpr?: string;
}

export type ParamControl =
  | {
      kind: 'slider';
      key: string;
      label: string;
      min: number;
      max: number;
      step: number;
      defaultValue: number;
    }
  | {
      kind: 'select';
      key: string;
      label: string;
      options: { value: string; label: string }[];
      defaultValue: string;
    }
  | {
      kind: 'color';
      key: string;
      label: string;
      defaultValue: string; // #rrggbb
    }
  | {
      kind: 'toggle';
      key: string;
      label: string;
      defaultValue: boolean;
    }
  | {
      kind: 'code';
      key: string;
      label: string;
      placeholder?: string;
      defaultValue: string;
    };

export type ParamValue = number | string | boolean;

export interface NodeDefinition {
  kind: NodeKind;
  title: string;
  shortTag: string;
  category: NodeCategory;
  description: string;
  singleton?: boolean;
  inputs: PortSpec[];
  outputs: PortSpec[];
  params: ParamControl[];
}

export interface GraphNode {
  id: string;
  kind: NodeKind;
  position: { x: number; y: number };
  params: Record<string, ParamValue>;
}

export interface GraphEdge {
  id: string;
  fromNodeId: string;
  fromPortId: string;
  toNodeId: string;
  toPortId: string;
}

export interface ShaderGraph {
  version: 1;
  name: string;
  seed: number;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export type PreviewMode = '2d-quad' | '3d-sphere' | '3d-torus' | '3d-plane';

export interface ShaderDiagnostic {
  line: number | null;
  message: string;
  sourceSnippet?: string;
}

export interface CompileResult {
  ok: boolean;
  orderedNodeIds: string[];
  cycleNodeIds: string[];
  error: string | null;
  fragmentShader: string;
  standaloneShader: string;
  threeJsSnippet: string;
  nodeVarMap: Record<string, Record<string, string>>;
}
