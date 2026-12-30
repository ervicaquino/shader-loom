import { PreviewMode, ShaderDiagnostic } from '../types/graph';
import { parseGlslErrorLog } from './compiler';

interface MeshBuffers {
  vao: WebGLVertexArrayObject;
  indexCount: number;
}

const VERTEX_SHADER_300 = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;

uniform mat4 u_mvp;
uniform mat4 u_model;
uniform vec3 u_cameraPos;
uniform float u_is3d;

out vec2 vUv;
out vec3 vNormal;
out vec3 vViewDir;
out vec3 vWorldPos;

void main() {
  vUv = aUv;
  if (u_is3d < 0.5) {
    vWorldPos = vec3(aPosition.xy, 0.0);
    // Subtle spherical dome normal so Fresnel/Rim nodes look sculpted even in 2D quad mode
    vec2 dome = aPosition.xy * 0.82;
    float domeZ = sqrt(max(0.06, 1.0 - dot(dome, dome)));
    vNormal = normalize(vec3(dome, domeZ));
    vViewDir = vec3(0.0, 0.0, 1.0);
    gl_Position = vec4(aPosition.xy, 0.0, 1.0);
  } else {
    vec4 world = u_model * vec4(aPosition, 1.0);
    vWorldPos = world.xyz;
    vNormal = normalize(mat3(u_model) * aNormal);
    vViewDir = normalize(u_cameraPos - world.xyz);
    gl_Position = u_mvp * vec4(aPosition, 1.0);
  }
}
`;

interface RawGeometry {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array;
}

function createQuadGeometry(): RawGeometry {
  return {
    positions: new Float32Array([
      -1, -1, 0,
       1, -1, 0,
       1,  1, 0,
      -1,  1, 0,
    ]),
    normals: new Float32Array([
      0, 0, 1,
      0, 0, 1,
      0, 0, 1,
      0, 0, 1,
    ]),
    uvs: new Float32Array([
      0, 0,
      1, 0,
      1, 1,
      0, 1,
    ]),
    indices: new Uint16Array([0, 1, 2, 0, 2, 3]),
  };
}

function createSphereGeometry(radius = 1.08, segU = 52, segV = 36): RawGeometry {
  const vertCount = (segU + 1) * (segV + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = new Uint16Array(segU * segV * 6);

  let pIdx = 0;
  let uIdx = 0;
  for (let y = 0; y <= segV; y++) {
    const v = y / segV;
    const phi = v * Math.PI;
    for (let x = 0; x <= segU; x++) {
      const u = x / segU;
      const theta = u * Math.PI * 2;
      const nx = -Math.cos(theta) * Math.sin(phi);
      const ny = Math.cos(phi);
      const nz = Math.sin(theta) * Math.sin(phi);

      positions[pIdx] = nx * radius;
      positions[pIdx + 1] = ny * radius;
      positions[pIdx + 2] = nz * radius;

      normals[pIdx] = nx;
      normals[pIdx + 1] = ny;
      normals[pIdx + 2] = nz;
      pIdx += 3;

      uvs[uIdx] = u;
      uvs[uIdx + 1] = 1 - v;
      uIdx += 2;
    }
  }

  let iIdx = 0;
  for (let y = 0; y < segV; y++) {
    for (let x = 0; x < segU; x++) {
      const a = y * (segU + 1) + x;
      const b = a + segU + 1;
      indices[iIdx++] = a;
      indices[iIdx++] = b;
      indices[iIdx++] = a + 1;
      indices[iIdx++] = b;
      indices[iIdx++] = b + 1;
      indices[iIdx++] = a + 1;
    }
  }

  return { positions, normals, uvs, indices };
}

function createTorusGeometry(majorR = 0.86, tubeR = 0.36, radialSeg = 60, tubularSeg = 32): RawGeometry {
  const vertCount = (radialSeg + 1) * (tubularSeg + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = new Uint16Array(radialSeg * tubularSeg * 6);

  let pIdx = 0;
  let uIdx = 0;
  for (let j = 0; j <= tubularSeg; j++) {
    const v = j / tubularSeg;
    const phi = v * Math.PI * 2;
    for (let i = 0; i <= radialSeg; i++) {
      const u = i / radialSeg;
      const theta = u * Math.PI * 2;

      const cx = majorR * Math.cos(theta);
      const cz = majorR * Math.sin(theta);

      const px = (majorR + tubeR * Math.cos(phi)) * Math.cos(theta);
      const py = tubeR * Math.sin(phi);
      const pz = (majorR + tubeR * Math.cos(phi)) * Math.sin(theta);

      const nx = px - cx;
      const ny = py;
      const nz = pz - cz;
      const nLen = Math.hypot(nx, ny, nz) || 1;

      positions[pIdx] = px;
      positions[pIdx + 1] = py;
      positions[pIdx + 2] = pz;

      normals[pIdx] = nx / nLen;
      normals[pIdx + 1] = ny / nLen;
      normals[pIdx + 2] = nz / nLen;
      pIdx += 3;

      uvs[uIdx] = u * 2;
      uvs[uIdx + 1] = v;
      uIdx += 2;
    }
  }

  let iIdx = 0;
  for (let j = 0; j < tubularSeg; j++) {
    for (let i = 0; i < radialSeg; i++) {
      const a = (radialSeg + 1) * j + i;
      const b = (radialSeg + 1) * (j + 1) + i;
      indices[iIdx++] = a;
      indices[iIdx++] = b;
      indices[iIdx++] = a + 1;
      indices[iIdx++] = b;
      indices[iIdx++] = b + 1;
      indices[iIdx++] = a + 1;
    }
  }

  return { positions, normals, uvs, indices };
}

function createPlaneGeometry(size = 1.9, seg = 28): RawGeometry {
  const vertCount = (seg + 1) * (seg + 1);
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = new Uint16Array(seg * seg * 6);

  let pIdx = 0;
  let uIdx = 0;
  for (let z = 0; z <= seg; z++) {
    const v = z / seg;
    for (let x = 0; x <= seg; x++) {
      const u = x / seg;
      const px = (u - 0.5) * size;
      const pz = (v - 0.5) * size;
      // Gentle studio cloth contour so specular highlights catch across the plane
      const py = 0.08 * Math.sin(px * 2.2) * Math.cos(pz * 2.2);
      const dx = 0.08 * 2.2 * Math.cos(px * 2.2) * Math.cos(pz * 2.2);
      const dz = -0.08 * 2.2 * Math.sin(px * 2.2) * Math.sin(pz * 2.2);
      const nLen = Math.hypot(-dx, 1, -dz);

      positions[pIdx] = px;
      positions[pIdx + 1] = py;
      positions[pIdx + 2] = pz;

      normals[pIdx] = -dx / nLen;
      normals[pIdx + 1] = 1 / nLen;
      normals[pIdx + 2] = -dz / nLen;
      pIdx += 3;

      uvs[uIdx] = u;
      uvs[uIdx + 1] = 1 - v;
      uIdx += 2;
    }
  }

  let iIdx = 0;
  for (let z = 0; z < seg; z++) {
    for (let x = 0; x < seg; x++) {
      const a = z * (seg + 1) + x;
      const b = a + seg + 1;
      indices[iIdx++] = a;
      indices[iIdx++] = b;
      indices[iIdx++] = a + 1;
      indices[iIdx++] = b;
      indices[iIdx++] = b + 1;
      indices[iIdx++] = a + 1;
    }
  }

  return { positions, normals, uvs, indices };
}

// Minimal 4x4 column-major matrix math
function mat4Identity(): Float32Array {
  const m = new Float32Array(16);
  m[0] = 1;
  m[5] = 1;
  m[10] = 1;
  m[15] = 1;
  return m;
}

function mat4Perspective(fovRad: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1.0 / Math.tan(fovRad / 2);
  const nf = 1 / (near - far);
  const out = new Float32Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

function mat4LookAt(eye: [number, number, number], target: [number, number, number], up: [number, number, number]): Float32Array {
  let zx = eye[0] - target[0];
  let zy = eye[1] - target[1];
  let zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len;
  zy /= len;
  zz /= len;

  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len;
  xy /= len;
  xz /= len;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  const out = new Float32Array(16);
  out[0] = xx;
  out[1] = yx;
  out[2] = zx;
  out[3] = 0;
  out[4] = xy;
  out[5] = yy;
  out[6] = zy;
  out[7] = 0;
  out[8] = xz;
  out[9] = yz;
  out[10] = zz;
  out[11] = 0;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
  return out;
}

function mat4Multiply(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      out[col * 4 + row] =
        a[0 * 4 + row] * b[col * 4 + 0] +
        a[1 * 4 + row] * b[col * 4 + 1] +
        a[2 * 4 + row] * b[col * 4 + 2] +
        a[3 * 4 + row] * b[col * 4 + 3];
    }
  }
  return out;
}

function mat4RotateY(angle: number): Float32Array {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const out = mat4Identity();
  out[0] = c;
  out[2] = -s;
  out[8] = s;
  out[10] = c;
  return out;
}

export class ShaderLoomRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private vertexShader: WebGLShader | null = null;
  private program: WebGLProgram | null = null;
  private meshes: Partial<Record<PreviewMode, MeshBuffers>> = {};

  private mode: PreviewMode = '3d-sphere';
  private isPlaying = true;
  private elapsed = 0;
  private lastFrameTs = 0;
  private rafId: number | null = null;
  private seed = 14.72;
  private pointer: [number, number] = [0.5, 0.5];

  // Orbit camera angles
  private yaw = 0.55;
  private pitch = 0.34;
  private distance = 2.85;
  private autoTurntable = true;

  private isSoftwareRenderer = false;
  private fpsSamples: number[] = [];
  private onFpsUpdate?: (fps: number) => void;

  constructor(canvas: HTMLCanvasElement, onFpsUpdate?: (fps: number) => void) {
    this.canvas = canvas;
    this.onFpsUpdate = onFpsUpdate;
    this.initContext();
  }

  private initContext(): void {
    const gl = this.canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      depth: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });

    if (!gl) {
      return;
    }

    this.gl = gl;

    // Detect software SwiftShader / llvmpipe in headless CI so we keep frame pacing nimble
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '')
      : String(gl.getParameter(gl.RENDERER) ?? '');
    if (/swiftshader|llvmpipe|software/i.test(rendererStr)) {
      this.isSoftwareRenderer = true;
    }

    const vs = gl.createShader(gl.VERTEX_SHADER);
    if (!vs) return;
    gl.shaderSource(vs, VERTEX_SHADER_300);
    gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
      gl.deleteShader(vs);
      return;
    }
    this.vertexShader = vs;

    this.meshes['2d-quad'] = this.uploadMesh(createQuadGeometry());
    this.meshes['3d-sphere'] = this.uploadMesh(createSphereGeometry());
    this.meshes['3d-torus'] = this.uploadMesh(createTorusGeometry());
    this.meshes['3d-plane'] = this.uploadMesh(createPlaneGeometry());

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
  }

  public isSupported(): boolean {
    return this.gl !== null;
  }

  private uploadMesh(geom: RawGeometry): MeshBuffers {
    const gl = this.gl!;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);

    const posBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, geom.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const normBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, geom.normals, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

    const uvBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, geom.uvs, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);

    const idxBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geom.indices, gl.STATIC_DRAW);

    gl.bindVertexArray(null);
    return { vao, indexCount: geom.indices.length };
  }

  public compileFragmentShader(fragmentSource: string): {
    ok: boolean;
    diagnostics: ShaderDiagnostic[];
  } {
    const gl = this.gl;
    if (!gl || !this.vertexShader) {
      return {
        ok: false,
        diagnostics: [{ line: null, message: 'WebGL2 context unavailable in this browser.' }],
      };
    }

    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    if (!fs) {
      return {
        ok: false,
        diagnostics: [{ line: null, message: 'Unable to allocate WebGL2 fragment shader.' }],
      };
    }

    gl.shaderSource(fs, fragmentSource);
    gl.compileShader(fs);

    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(fs) ?? 'Unknown GLSL compile error';
      gl.deleteShader(fs);
      return {
        ok: false,
        diagnostics: parseGlslErrorLog(log, fragmentSource),
      };
    }

    const prog = gl.createProgram();
    if (!prog) {
      gl.deleteShader(fs);
      return {
        ok: false,
        diagnostics: [{ line: null, message: 'Unable to allocate WebGL2 program.' }],
      };
    }

    gl.attachShader(prog, this.vertexShader);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog) ?? 'Shader program link error';
      gl.deleteProgram(prog);
      return {
        ok: false,
        diagnostics: parseGlslErrorLog(log, fragmentSource),
      };
    }

    if (this.program) {
      gl.deleteProgram(this.program);
    }
    this.program = prog;
    this.renderFrame();
    return { ok: true, diagnostics: [] };
  }

  public setMode(mode: PreviewMode): void {
    this.mode = mode;
    if (mode === '3d-plane') {
      this.pitch = 0.62;
      this.distance = 3.9;
    } else if (mode === '3d-torus') {
      this.pitch = 0.67;
      this.distance = 4.15;
    } else if (mode === '3d-sphere') {
      this.pitch = 0.3;
      this.distance = 3.6;
    }
    this.renderFrame();
  }

  public setPlaying(playing: boolean): void {
    this.isPlaying = playing;
    if (playing) {
      this.lastFrameTs = performance.now();
    }
  }

  public resetTime(): void {
    this.elapsed = 0;
    this.renderFrame();
  }

  public setSeed(seed: number): void {
    this.seed = seed;
    this.renderFrame();
  }

  public setPointer(normX: number, normY: number): void {
    this.pointer = [
      Math.max(0, Math.min(1, normX)),
      Math.max(0, Math.min(1, normY)),
    ];
    if (!this.isPlaying) {
      this.renderFrame();
    }
  }

  public orbitBy(deltaYaw: number, deltaPitch: number): void {
    this.autoTurntable = false;
    this.yaw += deltaYaw;
    this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch + deltaPitch));
    if (!this.isPlaying) {
      this.renderFrame();
    }
  }

  public zoomBy(delta: number): void {
    this.distance = Math.max(1.65, Math.min(5.2, this.distance + delta));
    if (!this.isPlaying) {
      this.renderFrame();
    }
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastFrameTs = performance.now();

    const loop = (now: number) => {
      const dtMs = now - this.lastFrameTs;
      const minInterval = this.isSoftwareRenderer ? 45 : 0;

      if (dtMs >= minInterval) {
        const dtSec = Math.min(dtMs / 1000, 0.1);
        this.lastFrameTs = now;

        if (this.isPlaying) {
          this.elapsed += dtSec;
          if (this.autoTurntable && this.mode !== '2d-quad') {
            this.yaw += dtSec * 0.28;
          }
        }

        if (dtMs > 0) {
          const instFps = 1000 / dtMs;
          this.fpsSamples.push(instFps);
          if (this.fpsSamples.length > 20) {
            this.fpsSamples.shift();
          }
          if (this.onFpsUpdate && this.fpsSamples.length % 5 === 0) {
            const avg =
              this.fpsSamples.reduce((acc, v) => acc + v, 0) /
              this.fpsSamples.length;
            this.onFpsUpdate(Math.min(60, Math.round(avg)));
          }
        }

        this.renderFrame();
      }

      this.rafId = requestAnimationFrame(loop);
    };

    this.rafId = requestAnimationFrame(loop);
  }

  public stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public resizeIfNeeded(forceHighRes = false): void {
    const gl = this.gl;
    if (!gl) return;
    const rect = this.canvas.getBoundingClientRect();
    const dpr = forceHighRes
      ? Math.min(window.devicePixelRatio || 1, 2)
      : this.isSoftwareRenderer
        ? 0.55
        : Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(2, Math.floor((rect.width || 640) * dpr));
    const height = Math.max(2, Math.floor((rect.height || 480) * dpr));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  public renderFrame(): void {
    const gl = this.gl;
    if (!gl || !this.program) return;

    this.resizeIfNeeded();

    gl.clearColor(0.047, 0.055, 0.075, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.program);

    const is3d = this.mode !== '2d-quad';
    const aspect = this.canvas.width / Math.max(this.canvas.height, 1);

    const camX = this.distance * Math.cos(this.pitch) * Math.sin(this.yaw);
    const camY = this.distance * Math.sin(this.pitch);
    const camZ = this.distance * Math.cos(this.pitch) * Math.cos(this.yaw);
    const eye: [number, number, number] = [camX, camY, camZ];

    // Frame the mesh against the shorter side, including in tall preview panes.
    const halfFov = Math.atan(Math.tan(21 * Math.PI / 180) / Math.min(1, aspect));
    const proj = mat4Perspective(2 * halfFov, aspect, 0.1, 25.0);
    const view = mat4LookAt(eye, [0, 0, 0], [0, 1, 0]);
    const model = mat4RotateY(0);
    const mvp = mat4Multiply(proj, mat4Multiply(view, model));

    const set1f = (name: string, val: number) => {
      const loc = gl.getUniformLocation(this.program!, name);
      if (loc) gl.uniform1f(loc, val);
    };
    const set2f = (name: string, x: number, y: number) => {
      const loc = gl.getUniformLocation(this.program!, name);
      if (loc) gl.uniform2f(loc, x, y);
    };
    const set3f = (name: string, x: number, y: number, z: number) => {
      const loc = gl.getUniformLocation(this.program!, name);
      if (loc) gl.uniform3f(loc, x, y, z);
    };
    const setMat4 = (name: string, m: Float32Array) => {
      const loc = gl.getUniformLocation(this.program!, name);
      if (loc) gl.uniformMatrix4fv(loc, false, m);
    };

    set1f('u_time', this.elapsed);
    set2f('u_resolution', this.canvas.width, this.canvas.height);
    set2f('u_mouse', this.pointer[0], this.pointer[1]);
    set1f('u_seed', this.seed);
    set1f('u_is3d', is3d ? 1.0 : 0.0);
    set3f('u_cameraPos', eye[0], eye[1], eye[2]);
    setMat4('u_mvp', mvp);
    setMat4('u_model', model);

    const mesh = this.meshes[this.mode] ?? this.meshes['2d-quad'];
    if (mesh) {
      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0);
      gl.bindVertexArray(null);
    }
  }

  public capturePngDataUrl(): string {
    this.resizeIfNeeded(true);
    this.renderFrame();
    const url = this.canvas.toDataURL('image/png');
    this.resizeIfNeeded(false);
    return url;
  }

  public destroy(): void {
    this.stop();
    if (this.gl && this.program) {
      this.gl.deleteProgram(this.program);
    }
  }
}
