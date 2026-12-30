import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ExportDialog } from './components/ExportDialog';
import { NodeCanvas } from './components/NodeCanvas';
import { ViewportHandle, ViewportPane } from './components/ViewportPane';
import { compileGraphToGLSL, wouldCreateCycle } from './engine/compiler';
import {
  CATEGORY_META,
  NODE_LIST,
  createGraphNode,
} from './engine/nodeRegistry';
import {
  SHADER_PRESETS,
  cloneGraph,
  parseAndValidateGraphJson,
} from './engine/presets';
import {
  NodeCategory,
  NodeKind,
  ParamValue,
  PreviewMode,
  ShaderDiagnostic,
  ShaderGraph,
} from './types/graph';

const PALETTE_CATEGORIES: NodeCategory[] = ['input', 'generator', 'math', 'color'];

// Give stacked preset cards room for readable controls. Imported positions are user-owned.
function layoutPreset(source: ShaderGraph) {
  const graph = cloneGraph(source);
  for (const node of graph.nodes) {
    if (node.position.y >= 240) node.position.y += 160;
  }
  return graph;
}

export const App: React.FC = () => {
  const initialPreset = SHADER_PRESETS.find(
    (preset) => preset.id === 'bioluminescent-voronoi-reef'
  ) ?? SHADER_PRESETS[0];
  const [editing, setEditing] = useState(false);
  const [activePresetId, setActivePresetId] = useState<string>(initialPreset.id);
  const [graph, setGraph] = useState<ShaderGraph>(() =>
    layoutPreset(initialPreset.graph)
  );
  const [previewMode, setPreviewMode] = useState<PreviewMode>(
    initialPreset.recommendedMode
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState<boolean>(false);
  const [paletteCategory, setPaletteCategory] = useState<NodeCategory>('generator');
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [webglDiagnostics, setWebglDiagnostics] = useState<ShaderDiagnostic[]>([]);
  const [transientNotice, setTransientNotice] = useState<string | null>(null);
  const [copiedBadge, setCopiedBadge] = useState<string | null>(null);

  const viewportRef = useRef<ViewportHandle | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const showNotice = useCallback((msg: string) => {
    setTransientNotice(msg);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setTransientNotice(null);
    }, 4200);
  }, []);

  const showCopied = useCallback((label: string) => {
    setCopiedBadge(label);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedBadge(null);
    }, 2400);
  }, []);

  const compiled = useMemo(() => compileGraphToGLSL(graph), [graph]);

  // Keep last valid compiled shader so WebGL preview stays responsive if a cyclic JSON is loaded
  const lastValidShaderRef = useRef<string>(compiled.fragmentShader);
  if (compiled.ok && compiled.fragmentShader) {
    lastValidShaderRef.current = compiled.fragmentShader;
  }

  const handleSelectPreset = (presetId: string) => {
    const found = SHADER_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setActivePresetId(found.id);
    setGraph(layoutPreset(found.graph));
    setPreviewMode(found.recommendedMode);
    setSelectedNodeId(null);
    setTransientNotice(null);
  };

  const handleRandomizeSeed = () => {
    const nextSeed = Number((Math.random() * 980 + 10).toFixed(2));
    setGraph((prev) => ({
      ...prev,
      seed: nextSeed,
    }));
  };

  const handleAddNode = (kind: NodeKind) => {
    if (kind === 'output' && graph.nodes.some((n) => n.kind === 'output')) {
      showNotice('Only one Fragment Color output node is allowed per graph.');
      return;
    }

    const offsetIdx = graph.nodes.length % 6;
    const newNode = createGraphNode(kind, {
      x: 340 + offsetIdx * 48,
      y: 120 + offsetIdx * 36,
    });

    setGraph((prev) => ({
      ...prev,
      nodes: [...prev.nodes, newNode],
    }));
    setSelectedNodeId(newNode.id);
    setPaletteOpen(false);
  };

  const handleMoveNode = useCallback(
    (nodeId: string, pos: { x: number; y: number }) => {
      setGraph((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) =>
          n.id === nodeId ? { ...n, position: pos } : n
        ),
      }));
    },
    []
  );

  const handleUpdateParam = useCallback(
    (nodeId: string, key: string, value: ParamValue) => {
      setGraph((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) =>
          n.id === nodeId
            ? { ...n, params: { ...n.params, [key]: value } }
            : n
        ),
      }));
    },
    []
  );

  const handleDeleteNode = useCallback((nodeId: string) => {
    setGraph((prev) => {
      const target = prev.nodes.find((n) => n.id === nodeId);
      if (!target || target.kind === 'output') return prev;
      return {
        ...prev,
        nodes: prev.nodes.filter((n) => n.id !== nodeId),
        edges: prev.edges.filter(
          (e) => e.fromNodeId !== nodeId && e.toNodeId !== nodeId
        ),
      };
    });
    setSelectedNodeId((prev) => (prev === nodeId ? null : prev));
  }, []);

  const handleConnectPorts = useCallback(
    (
      fromNodeId: string,
      fromPortId: string,
      toNodeId: string,
      toPortId: string
    ) => {
      setGraph((prev) => {
        if (
          wouldCreateCycle(prev.nodes, prev.edges, {
            fromNodeId,
            fromPortId,
            toNodeId,
            toPortId,
          })
        ) {
          showNotice(
            `Cycle rejected: wiring ${fromNodeId} → ${toNodeId} would create a feedback loop.`
          );
          return prev;
        }

        const filtered = prev.edges.filter(
          (e) => !(e.toNodeId === toNodeId && e.toPortId === toPortId)
        );
        const newEdge = {
          id: `e_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          fromNodeId,
          fromPortId,
          toNodeId,
          toPortId,
        };
        return {
          ...prev,
          edges: [...filtered, newEdge],
        };
      });
    },
    [showNotice]
  );

  const handleDeleteEdge = useCallback((edgeId: string) => {
    setGraph((prev) => ({
      ...prev,
      edges: prev.edges.filter((e) => e.id !== edgeId),
    }));
  }, []);

  const copyToClipboard = useCallback(
    async (label: string, text: string) => {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        }
        showCopied(`${label} copied`);
      } catch {
        showCopied(`${label} ready`);
      }
    },
    [showCopied]
  );

  const handleExportPng = useCallback(() => {
    const dataUrl = viewportRef.current?.exportPng();
    if (!dataUrl) {
      showNotice('Unable to capture WebGL2 snapshot.');
      return;
    }
    const slug = graph.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `shader-loom-${slug || 'material'}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showCopied('PNG exported');
  }, [graph.name, showCopied, showNotice]);

  const graphJsonString = useMemo(
    () => JSON.stringify(graph, null, 2),
    [graph]
  );

  const handleDownloadJson = useCallback(() => {
    const slug = graph.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const blob = new Blob([graphJsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shader-loom-${slug || 'graph'}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showCopied('Graph JSON saved');
  }, [graph.name, graphJsonString, showCopied]);

  const handleImportJson = useCallback((rawJson: string) => {
    const parsed = parseAndValidateGraphJson(rawJson);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error };
    }
    const check = compileGraphToGLSL(parsed.graph);
    if (!check.ok) {
      return { ok: false, error: check.error ?? 'Imported graph contains a cycle.' };
    }
    setGraph(parsed.graph);
    setActivePresetId('');
    setSelectedNodeId(null);
    return { ok: true };
  }, []);

  const hasCompilerProblem = !compiled.ok || webglDiagnostics.length > 0;

  const filteredNodeDefs = useMemo(
    () => NODE_LIST.filter((d) => d.category === paletteCategory && !d.singleton),
    [paletteCategory]
  );

  return (
    <div className={editing ? 'sl-app is-editing' : 'sl-app'}>
      {/* Studio Top Bar */}
      <header className="sl-topbar">
        <div className="sl-brand-cluster">
          <a
            href="https://erviclabs.com"
            className="sl-back-link"
            data-testid="ervic-labs-link"
          >
            ← Ervic Labs
          </a>

          <div className="sl-brand-title-wrap">
            <span className="sl-brand-mark" aria-hidden="true" />
            <span className="sl-brand-name">ShaderLoom</span>
            <span
              className={`sl-status-pill ${
                hasCompilerProblem ? 'is-err' : 'is-ok'
              }`}
              role="status"
              data-testid="compiler-status"
            >
              {hasCompilerProblem ? 'GLSL ERR' : 'Ready'}
            </span>
          </div>
        </div>

        <div className="sl-toolbar-cluster">
          <label className="sl-preset-picker">
            <span className="sl-sr-only">Shader Preset</span>
            <select
              value={activePresetId}
              data-testid="preset-select"
              aria-label="Curated Shader Preset"
              onChange={(e) => handleSelectPreset(e.target.value)}
            >
              {!activePresetId && <option value="" disabled>Imported graph</option>}
              {SHADER_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className="sl-top-btn sl-seed"
            data-testid="randomize-seed-btn"
            onClick={handleRandomizeSeed}
            title="Randomize procedural noise & hash seed"
          >
            ⟳ Seed <code>{graph.seed.toFixed(1)}</code>
          </button>

          <button
            type="button"
            className={`sl-top-btn sl-add ${paletteOpen ? 'is-active' : ''}`}
            data-testid="toggle-palette-btn"
            aria-expanded={paletteOpen}
            onClick={() => setPaletteOpen((v) => !v)}
          >
            + Add Node
          </button>
        </div>
        <button
          type="button"
          className="sl-top-btn is-accent"
          data-testid="open-export-modal-btn"
          onClick={() => setExportModalOpen(true)}
        >
          Export
        </button>
        <nav aria-label="Studio views">
          <button
            aria-pressed={!editing}
            onClick={() => {
              setEditing(false);
              setPaletteOpen(false);
            }}
          >
            Preview
          </button>
          <button aria-pressed={editing} onClick={() => setEditing(true)}>Nodes</button>
        </nav>
      </header>

      {/* Main Split-Pane Studio Workspace */}
      <main className="sl-workspace">
        {/* Left/Bottom: Matte Carbon Node Graph Editor */}
        <section className="sl-editor-pane" aria-label="Visual Shader Node Graph">
          {/* Collapsible Node Spawner Shelf */}
          {paletteOpen && (
            <div className="sl-node-shelf" data-testid="node-palette-shelf">
              <div className="sl-shelf-cats">
                {PALETTE_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`sl-cat-pill ${
                      paletteCategory === cat ? 'is-active' : ''
                    }`}
                    style={
                      {
                        '--cat-accent': CATEGORY_META[cat].accent,
                      } as React.CSSProperties
                    }
                    onClick={() => setPaletteCategory(cat)}
                  >
                    {CATEGORY_META[cat].label}
                  </button>
                ))}
                <button
                  type="button"
                  className="sl-shelf-close"
                  aria-label="Close node library"
                  onClick={() => setPaletteOpen(false)}
                >
                  ✕
                </button>
              </div>
              <div className="sl-shelf-grid">
                {filteredNodeDefs.map((def) => (
                  <button
                    key={def.kind}
                    type="button"
                    className="sl-shelf-card"
                    data-testid={`add-node-${def.kind}`}
                    onClick={() => handleAddNode(def.kind)}
                  >
                    <span className="sl-shelf-title">{def.title}</span>
                    <span className="sl-shelf-desc">{def.description}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {transientNotice && (
            <div
              className="sl-transient-banner"
              role="status"
              data-testid="graph-notice"
            >
              <span>{transientNotice}</span>
              <button
                type="button"
                aria-label="Dismiss notice"
                onClick={() => setTransientNotice(null)}
              >
                ✕
              </button>
            </div>
          )}

          <NodeCanvas
            nodes={graph.nodes}
            edges={graph.edges}
            selectedNodeId={selectedNodeId}
            cycleNodeIds={compiled.cycleNodeIds}
            onSelectNode={setSelectedNodeId}
            onMoveNode={handleMoveNode}
            onUpdateParam={handleUpdateParam}
            onDeleteNode={handleDeleteNode}
            onConnectPorts={handleConnectPorts}
            onDeleteEdge={handleDeleteEdge}
          />

          <footer className="sl-editor-footer">
            <span>
              <strong>{graph.nodes.length}</strong> nodes ·{' '}
              <strong>{graph.edges.length}</strong> wires
            </span>
            <span className="sl-footer-hint">
              Drag output socket → input socket to wire · Click wire to disconnect
            </span>
          </footer>
        </section>

        {/* Right/Top: Live 60 FPS WebGL2 Split Viewport & Export Dock */}
        <ViewportPane
          ref={viewportRef}
          fragmentShader={lastValidShaderRef.current}
          compileError={compiled.error}
          mode={previewMode}
          seed={graph.seed}
          onModeChange={setPreviewMode}
          onDiagnosticsChange={setWebglDiagnostics}
          onCopyGlsl={() =>
            copyToClipboard('Standalone GLSL', compiled.standaloneShader)
          }
          onCopyThree={() =>
            copyToClipboard('Three.js ShaderMaterial', compiled.threeJsSnippet)
          }
          onExportPng={handleExportPng}
          onOpenCodeModal={() => setExportModalOpen(true)}
          copiedBadge={copiedBadge}
        />
      </main>

      <ExportDialog
        open={exportModalOpen}
        feedback={copiedBadge}
        onClose={() => setExportModalOpen(false)}
        standaloneShader={compiled.standaloneShader}
        threeJsSnippet={compiled.threeJsSnippet}
        graphJson={graphJsonString}
        onImportJson={handleImportJson}
        onCopyText={copyToClipboard}
        onDownloadJson={handleDownloadJson}
      />
    </div>
  );
};
