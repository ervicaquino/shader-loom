import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ShaderLoomRenderer } from '../engine/webglRenderer';
import { PreviewMode, ShaderDiagnostic } from '../types/graph';

export interface ViewportHandle {
  exportPng: () => string | null;
}

interface ViewportPaneProps {
  fragmentShader: string;
  compileError: string | null;
  mode: PreviewMode;
  seed: number;
  onModeChange: (mode: PreviewMode) => void;
  onDiagnosticsChange: (diags: ShaderDiagnostic[]) => void;
  onCopyGlsl: () => void;
  onCopyThree: () => void;
  onExportPng: () => void;
  onOpenCodeModal: () => void;
  copiedBadge: string | null;
}

const MODE_OPTIONS: { id: PreviewMode; label: string }[] = [
  { id: '2d-quad', label: '2D Quad' },
  { id: '3d-sphere', label: 'Sphere' },
  { id: '3d-torus', label: 'Torus' },
  { id: '3d-plane', label: 'Plane' },
];

export const ViewportPane = React.forwardRef<ViewportHandle, ViewportPaneProps>(
  (
    {
      fragmentShader,
      compileError,
      mode,
      seed,
      onModeChange,
      onDiagnosticsChange,
      onCopyGlsl,
      onCopyThree,
      onExportPng,
      onOpenCodeModal,
      copiedBadge,
    },
    ref
  ) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const rendererRef = useRef<ShaderLoomRenderer | null>(null);
    const orbitDragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
      active: false,
      lastX: 0,
      lastY: 0,
    });

    const [isPlaying, setIsPlaying] = useState(true);
    const [fps, setFps] = useState(60);
    const [webglSupported, setWebglSupported] = useState(true);
    const [localDiags, setLocalDiags] = useState<ShaderDiagnostic[]>([]);

    useImperativeHandle(ref, () => ({
      exportPng: () => {
        if (!rendererRef.current) return null;
        return rendererRef.current.capturePngDataUrl();
      },
    }));

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const renderer = new ShaderLoomRenderer(canvas, (nextFps) => {
        setFps(nextFps);
      });
      rendererRef.current = renderer;

      if (!renderer.isSupported()) {
        setWebglSupported(false);
        return;
      }

      renderer.setMode(mode);
      renderer.setSeed(seed);
      renderer.start();

      const ro = new ResizeObserver(() => {
        renderer.renderFrame();
      });
      ro.observe(canvas);

      return () => {
        ro.disconnect();
        renderer.destroy();
        rendererRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
      const renderer = rendererRef.current;
      if (!renderer || !fragmentShader) return;
      const result = renderer.compileFragmentShader(fragmentShader);
      setLocalDiags(result.diagnostics);
      onDiagnosticsChange(result.diagnostics);
    }, [fragmentShader, onDiagnosticsChange]);

    useEffect(() => {
      rendererRef.current?.setMode(mode);
    }, [mode]);

    useEffect(() => {
      rendererRef.current?.setSeed(seed);
    }, [seed]);

    const togglePlay = () => {
      const next = !isPlaying;
      setIsPlaying(next);
      rendererRef.current?.setPlaying(next);
    };

    const handleResetTime = () => {
      rendererRef.current?.resetTime();
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      orbitDragRef.current = {
        active: true,
        lastX: e.clientX,
        lastY: e.clientY,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const nx = (e.clientX - rect.left) / rect.width;
        const ny = 1.0 - (e.clientY - rect.top) / rect.height;
        rendererRef.current?.setPointer(nx, ny);
      }

      if (orbitDragRef.current.active && mode !== '2d-quad') {
        const dx = e.clientX - orbitDragRef.current.lastX;
        const dy = e.clientY - orbitDragRef.current.lastY;
        orbitDragRef.current.lastX = e.clientX;
        orbitDragRef.current.lastY = e.clientY;
        rendererRef.current?.orbitBy(-dx * 0.0085, dy * 0.0085);
      }
    };

    const handlePointerUp = () => {
      orbitDragRef.current.active = false;
    };

    const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
      if (mode === '2d-quad') return;
      e.preventDefault();
      rendererRef.current?.zoomBy(e.deltaY * 0.0025);
    };

    const hasErrors = Boolean(compileError) || localDiags.length > 0;

    return (
      <section className="sl-viewport-pane" aria-label="Live WebGL2 Shader Preview">
        <div className="sl-viewport-stage">
          <div className="sl-subject">
            <canvas
              ref={canvasRef}
              className="sl-webgl-canvas"
              data-testid="webgl2-canvas"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
            />

            {!webglSupported && (
              <div className="sl-webgl-fallback">
                WebGL2 is disabled or unavailable in this browser context.
              </div>
            )}
          </div>
          {/* Top Viewport Mode Switcher + Telemetry */}
          <div className="sl-viewport-hud-top">
            <div
              className="sl-mode-segmented"
              role="group"
              aria-label="Preview Geometry Mode"
            >
              {MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`mode-${opt.id}`}
                  className={`sl-mode-btn ${mode === opt.id ? 'is-active' : ''}`}
                  aria-pressed={mode === opt.id}
                  onClick={() => onModeChange(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="sl-telemetry-cluster">
              <span className="sl-fps-pill" data-testid="fps-readout">
                <span className="sl-live-dot" />
                {isPlaying ? `${fps} FPS` : 'PAUSED'}
              </span>
            </div>
          </div>

          {/* Bottom Transport & Orbit Hint */}
          <div className="sl-viewport-hud-bottom">
            <div className="sl-transport-group">
              <button
                type="button"
                className="sl-hud-pill-btn"
                data-testid="play-pause-btn"
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pause shader clock' : 'Play shader clock'}
              >
                {isPlaying ? '❚❚ Pause' : '▶ Play'}
              </button>
              <button
                type="button"
                className="sl-hud-pill-btn"
                onClick={handleResetTime}
                aria-label="Reset shader clock to zero"
              >
                ↺ t=0
              </button>
            </div>

            <span className="sl-orbit-hint">
              {mode === '2d-quad'
                ? 'Move pointer to drive Mouse'
                : 'Drag to orbit · Scroll to zoom'}
            </span>
          </div>
        </div>

        {/* Instant Error Diagnostics Strip (renders immediately on cycle or GLSL syntax error) */}
        {hasErrors && (
          <div
            className="sl-diagnostics-panel"
            role="alert"
            data-testid="glsl-diagnostics"
          >
            <div className="sl-diag-title">GLSL Compiler Diagnostics</div>
            {compileError && <div className="sl-diag-item">{compileError}</div>}
            {localDiags.map((d, idx) => (
              <div key={idx} className="sl-diag-item">
                {d.line !== null && (
                  <code className="sl-diag-line">Line {d.line}</code>
                )}
                <span>{d.message}</span>
                {d.sourceSnippet && (
                  <pre className="sl-diag-snippet">{d.sourceSnippet}</pre>
                )}
              </div>
            ))}
          </div>
        )}

        {/* One-Click Export & Code Bar */}
        <div className="sl-export-dock">
          <div className="sl-export-dock-head">
            <span className="sl-dock-label">ONE-CLICK EXPORT</span>
            {copiedBadge && (
              <span className="sl-copied-toast" role="status">
                ✓ {copiedBadge}
              </span>
            )}
          </div>
          <div className="sl-export-actions">
            <button
              type="button"
              className="sl-export-btn"
              data-testid="copy-glsl-btn"
              onClick={onCopyGlsl}
            >
              Copy GLSL
            </button>
            <button
              type="button"
              className="sl-export-btn"
              data-testid="copy-three-btn"
              onClick={onCopyThree}
            >
              Copy Three.js
            </button>
            <button
              type="button"
              className="sl-export-btn"
              data-testid="export-png-btn"
              onClick={onExportPng}
            >
              Save PNG
            </button>
            <button
              type="button"
              className="sl-export-btn is-accent"
              data-testid="inspect-code-btn"
              onClick={onOpenCodeModal}
            >
              Code &amp; JSON
            </button>
          </div>
        </div>
      </section>
    );
  }
);

ViewportPane.displayName = 'ViewportPane';
