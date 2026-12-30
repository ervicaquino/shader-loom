import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CATEGORY_META,
  NODE_DEFINITIONS,
  PORT_TYPE_META,
} from '../engine/nodeRegistry';
import {
  GraphEdge,
  GraphNode,
  ParamControl,
  ParamValue,
  PortType,
} from '../types/graph';

interface NodeCanvasProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  selectedNodeId: string | null;
  cycleNodeIds: string[];
  onSelectNode: (id: string | null) => void;
  onMoveNode: (id: string, pos: { x: number; y: number }) => void;
  onUpdateParam: (nodeId: string, key: string, value: ParamValue) => void;
  onDeleteNode: (nodeId: string) => void;
  onConnectPorts: (
    fromNodeId: string,
    fromPortId: string,
    toNodeId: string,
    toPortId: string
  ) => void;
  onDeleteEdge: (edgeId: string) => void;
}

interface PendingWire {
  fromNodeId: string;
  fromPortId: string;
  portType: PortType;
  cursorWorld: { x: number; y: number };
}

const NODE_WIDTH = 234;
const HEADER_HEIGHT = 54;
const PORT_ROW_HEIGHT = 26;
const PORT_SECTION_PAD = 8;

/**
 * Deterministic port anchor calculation in world coordinates so SVG bezier
 * noodles align to port sockets immediately without DOM layout thrashing.
 */
function getPortWorldAnchor(
  node: GraphNode,
  portId: string,
  direction: 'input' | 'output'
): { x: number; y: number; type: PortType } | null {
  const def = NODE_DEFINITIONS[node.kind];
  if (direction === 'output') {
    const idx = def.outputs.findIndex((p) => p.id === portId);
    if (idx === -1) return null;
    return {
      x: node.position.x + NODE_WIDTH,
      y:
        node.position.y +
        HEADER_HEIGHT +
        PORT_SECTION_PAD +
        idx * PORT_ROW_HEIGHT +
        PORT_ROW_HEIGHT / 2,
      type: def.outputs[idx].type,
    };
  } else {
    const idx = def.inputs.findIndex((p) => p.id === portId);
    if (idx === -1) return null;
    const outputsHeight = def.outputs.length * PORT_ROW_HEIGHT;
    return {
      x: node.position.x,
      y:
        node.position.y +
        HEADER_HEIGHT +
        PORT_SECTION_PAD +
        outputsHeight +
        idx * PORT_ROW_HEIGHT +
        PORT_ROW_HEIGHT / 2,
      type: def.inputs[idx].type,
    };
  }
}

function buildBezierPath(x1: number, y1: number, x2: number, y2: number): string {
  const dx = Math.abs(x2 - x1);
  const curvature = Math.max(58, Math.min(180, dx * 0.52));
  return `M ${x1} ${y1} C ${x1 + curvature} ${y1}, ${x2 - curvature} ${y2}, ${x2} ${y2}`;
}

const compact = window.matchMedia('(max-width: 960px)');
function subscribeLayout(notify: () => void) {
  compact.addEventListener('change', notify);
  return () => compact.removeEventListener('change', notify);
}

export const NodeCanvas: React.FC<NodeCanvasProps> = ({
  nodes,
  edges,
  selectedNodeId,
  cycleNodeIds,
  onSelectNode,
  onMoveNode,
  onUpdateParam,
  onDeleteNode,
  onConnectPorts,
  onDeleteEdge,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 24, y: 24 });

  const mobile = React.useSyncExternalStore(
    subscribeLayout,
    () => compact.matches
  );
  const [zoom, setZoom] = useState<number>(0.72);
  const [pendingWire, setPendingWire] = useState<PendingWire | null>(null);
  const [tapSource, setTapSource] = useState<{
    nodeId: string;
    portId: string;
    portType: PortType;
  } | null>(null);

  const dragStateRef = useRef<
    | {
        mode: 'pan';
        startClientX: number;
        startClientY: number;
        origPanX: number;
        origPanY: number;
      }
    | {
        mode: 'node';
        nodeId: string;
        startClientX: number;
        startClientY: number;
        origX: number;
        origY: number;
      }
    | null
  >(null);

  const nodeMap = useMemo(() => {
    const m = new Map<string, GraphNode>();
    for (const n of nodes) m.set(n.id, n);
    return m;
  }, [nodes]);

  const clientToWorld = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan.x, pan.y, zoom]
  );

  const fitGraphToViewport = useCallback(() => {
    const el = containerRef.current;
    if (!el || nodes.length === 0) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 40 || rect.height <= 88) return;

    const cards = Array.from(el.querySelectorAll<HTMLElement>('[data-node-card]'));
    if (cards.length !== nodes.length) return;
    const minX = Math.min(...nodes.map(n => n.position.x));
    const minY = Math.min(...nodes.map(n => n.position.y));
    const maxX = Math.max(...nodes.map(n => n.position.x + NODE_WIDTH));
    // Compensate for the overview transform before measuring wrapped labels.
    const widthFit = (rect.width - 40) / (maxX - minX);
    el.style.setProperty('--node-type-size', `${Math.min(23, Math.max(18, 12.2 / widthFit))}px`);
    const maxY = Math.max(...nodes.map((n, i) => n.position.y + cards[i].offsetHeight));
    const toolbar = 56;
    const fit = Math.min(
      1,
      widthFit,
      (rect.height - toolbar - 32) / (maxY - minY)
    );
    setZoom(fit);
    setPan({
      x: (rect.width - (minX + maxX) * fit) / 2,
      y: (rect.height + toolbar - (minY + maxY) * fit) / 2,
    });
  }, [nodes]);

  // Fit on initial mount and whenever a completely different preset graph is loaded
  const graphSignature = useMemo(
    () => nodes.map((n) => n.id).join('|'),
    [nodes]
  );
  const fitRef = useRef(fitGraphToViewport);
  fitRef.current = fitGraphToViewport;
  React.useLayoutEffect(() => {
    if (mobile || !containerRef.current) return;
    const observer = new ResizeObserver(() => fitRef.current());
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [graphSignature, mobile]);

  useEffect(() => {
    const handleWindowMove = (e: PointerEvent) => {
      const st = dragStateRef.current;
      if (st) {
        if (st.mode === 'pan') {
          setPan({
            x: st.origPanX + (e.clientX - st.startClientX),
            y: st.origPanY + (e.clientY - st.startClientY),
          });
        } else if (st.mode === 'node') {
          const dx = (e.clientX - st.startClientX) / zoom;
          const dy = (e.clientY - st.startClientY) / zoom;
          onMoveNode(st.nodeId, {
            x: Math.round(st.origX + dx),
            y: Math.round(st.origY + dy),
          });
        }
      }
      if (pendingWire) {
        setPendingWire((prev) =>
          prev
            ? { ...prev, cursorWorld: clientToWorld(e.clientX, e.clientY) }
            : null
        );
      }
    };

    const handleWindowUp = () => {
      dragStateRef.current = null;
      if (pendingWire) {
        setPendingWire(null);
      }
    };

    window.addEventListener('pointermove', handleWindowMove);
    window.addEventListener('pointerup', handleWindowUp);
    return () => {
      window.removeEventListener('pointermove', handleWindowMove);
      window.removeEventListener('pointerup', handleWindowUp);
    };
  }, [clientToWorld, onMoveNode, pendingWire, zoom]);

  const handleBackgroundPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-node-card], [data-canvas-hud]')) {
      return;
    }
    onSelectNode(null);
    setTapSource(null);
    dragStateRef.current = {
      mode: 'pan',
      startClientX: e.clientX,
      startClientY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    };
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('select, input, textarea')) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.08 : 0.92;
    const nextZoom = Math.max(0.32, Math.min(1.75, zoom * factor));
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    setPan({
      x: mx - ((mx - pan.x) / zoom) * nextZoom,
      y: my - ((my - pan.y) / zoom) * nextZoom,
    });
    setZoom(Number(nextZoom.toFixed(3)));
  };

  const connectedInputs = useMemo(() => {
    const set = new Set<string>();
    for (const e of edges) {
      set.add(`${e.toNodeId}::${e.toPortId}`);
    }
    return set;
  }, [edges]);

  const renderedEdges = useMemo(() => {
    return edges
      .map((edge) => {
        const srcNode = nodeMap.get(edge.fromNodeId);
        const dstNode = nodeMap.get(edge.toNodeId);
        if (!srcNode || !dstNode) return null;
        const src = getPortWorldAnchor(srcNode, edge.fromPortId, 'output');
        const dst = getPortWorldAnchor(dstNode, edge.toPortId, 'input');
        if (!src || !dst) return null;
        return {
          edge,
          path: buildBezierPath(src.x, src.y, dst.x, dst.y),
          fromColor: PORT_TYPE_META[src.type].color,
          toColor: PORT_TYPE_META[dst.type].color,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [edges, nodeMap]);

  const pendingPath = useMemo(() => {
    if (!pendingWire) return null;
    const srcNode = nodeMap.get(pendingWire.fromNodeId);
    if (!srcNode) return null;
    const src = getPortWorldAnchor(srcNode, pendingWire.fromPortId, 'output');
    if (!src) return null;
    return {
      path: buildBezierPath(
        src.x,
        src.y,
        pendingWire.cursorWorld.x,
        pendingWire.cursorWorld.y
      ),
      color: PORT_TYPE_META[pendingWire.portType].color,
    };
  }, [nodeMap, pendingWire]);

  const renderParamControl = (node: GraphNode, ctrl: ParamControl) => {
    const val = node.params[ctrl.key] ?? ctrl.defaultValue;

    switch (ctrl.kind) {
      case 'slider': {
        const num = typeof val === 'number' ? val : ctrl.defaultValue;
        const pct = ((num - ctrl.min) / Math.max(ctrl.max - ctrl.min, 0.0001)) * 100;
        return (
          <label key={ctrl.key} className="sl-param-row">
            <span className="sl-param-head">
              <span>{ctrl.label}</span>
              <code className="sl-param-val">{num.toFixed(ctrl.step >= 1 ? 0 : 2)}</code>
            </span>
            <input
              type="range"
              min={ctrl.min}
              max={ctrl.max}
              step={ctrl.step}
              value={num}
              aria-label={`${node.id} ${ctrl.label}`}
              style={{ '--progress': `${pct}%` } as React.CSSProperties}
              onChange={(e) =>
                onUpdateParam(node.id, ctrl.key, parseFloat(e.target.value))
              }
            />
          </label>
        );
      }

      case 'select':
        return (
          <label key={ctrl.key} className="sl-param-row">
            <span className="sl-param-head">
              <span>{ctrl.label}</span>
            </span>
            <select
              value={String(val)}
              aria-label={`${node.id} ${ctrl.label}`}
              onChange={(e) => onUpdateParam(node.id, ctrl.key, e.target.value)}
            >
              {ctrl.options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        );

      case 'color':
        return (
          <label key={ctrl.key} className="sl-param-row sl-param-inline">
            <span>{ctrl.label}</span>
            <span className="sl-color-wrap">
              <input
                type="color"
                value={String(val)}
                aria-label={`${node.id} ${ctrl.label}`}
                onChange={(e) => onUpdateParam(node.id, ctrl.key, e.target.value)}
              />
              <code>{String(val).toUpperCase()}</code>
            </span>
          </label>
        );

      case 'toggle':
        return (
          <label key={ctrl.key} className="sl-param-row sl-param-inline sl-checkbox-label">
            <input
              type="checkbox"
              className="visually-hidden"
              checked={Boolean(val)}
              aria-label={`${node.id} ${ctrl.label}`}
              onChange={(e) => onUpdateParam(node.id, ctrl.key, e.target.checked)}
            />
            <span>{ctrl.label}</span>
          </label>
        );

      case 'code':
        return (
          <label key={ctrl.key} className="sl-param-row">
            <span className="sl-param-head">
              <span>{ctrl.label}</span>
            </span>
            <input
              type="text"
              className="sl-code-input"
              value={String(val)}
              placeholder={ctrl.placeholder}
              aria-label={`${node.id} ${ctrl.label}`}
              spellCheck={false}
              onChange={(e) => onUpdateParam(node.id, ctrl.key, e.target.value)}
            />
          </label>
        );
    }
  };

  const listRef = useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    if (mobile && selectedNodeId) {
      const item = listRef.current?.querySelector('details[open]');
      item?.scrollIntoView({ block: 'start' });
    }
  }, [mobile, selectedNodeId]);

  if (mobile) {
    const sources = nodes.flatMap((source, i) => {
      const definition = NODE_DEFINITIONS[source.kind];
      return definition.outputs.map(output => ({
        nodeId: source.id,
        id: JSON.stringify([source.id, output.id]),
        label: `${i + 1}. ${definition.title} · ${output.label}`,
      }));
    });
    return (
      <div ref={listRef} className="sl-node-list" role="group" aria-label="Graph nodes" key={graphSignature}>
        {nodes.map((node, index) => {
          const def = NODE_DEFINITIONS[node.kind];
          return (
            <details
              key={node.id}
              data-node-kind={node.kind}
              data-node-id={node.id}
              open={selectedNodeId ? selectedNodeId === node.id : index === 0}
              style={{ '--node-accent': CATEGORY_META[def.category].accent } as React.CSSProperties}>
              <summary>{index + 1}. {def.title}</summary>
              <div className="sl-node-params">
                {def.inputs.map(port => {
                  const edge = edges.find(e => e.toNodeId === node.id && e.toPortId === port.id);
                  return (
                    <label className="sl-param-row" key={port.id}>
                      {port.label}
                      <select data-port-id={port.id} aria-label={port.label}
                        value={edge ? JSON.stringify([edge.fromNodeId, edge.fromPortId]) : ''}
                        onChange={event => {
                          if (!event.target.value) {
                            if (edge) onDeleteEdge(edge.id);
                            return;
                          }
                          const [source, output] = JSON.parse(event.target.value);
                          onConnectPorts(source, output, node.id, port.id);
                        }}>
                        <option value="">Disconnected</option>
                        {sources.filter(source => source.nodeId !== node.id).map(source => (
                          <option key={source.id} value={source.id}>{source.label}</option>
                        ))}
                      </select>
                    </label>
                  );
                })}
                {def.params.map(ctrl => renderParamControl(node, ctrl))}
                {!def.singleton && (
                  <button className="sl-top-btn" onClick={() => onDeleteNode(node.id)}>Remove {def.title}</button>
                )}
              </div>
            </details>
          );
        })}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="sl-graph-canvas"
      data-testid="node-graph-canvas"
      onPointerDown={handleBackgroundPointerDown}
      onWheel={handleWheel}
    >
      {/* Port Type Legend & Graph Navigation HUD */}
      <div className="sl-canvas-hud-top" data-canvas-hud>
        <div className="sl-port-legend" aria-label="Typed Port Legend">
          {(Object.keys(PORT_TYPE_META) as PortType[]).map((pt) => (
            <span key={pt} className="sl-legend-pill">
              <span
                className="sl-port-dot"
                style={{ backgroundColor: PORT_TYPE_META[pt].color }}
              />
              {PORT_TYPE_META[pt].label}
            </span>
          ))}
        </div>

        <div className="sl-zoom-controls">
          {tapSource && (
            <span className="sl-tap-wire-hint">
              Tap an input port to connect ·{' '}
              <button type="button" onClick={() => setTapSource(null)}>
                Cancel
              </button>
            </span>
          )}
          <button
            type="button"
            className="sl-hud-btn"
            onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.12).toFixed(2))))}
            aria-label="Zoom out graph"
            title="Zoom out"
          >
            −
          </button>
          <span className="sl-zoom-readout">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            className="sl-hud-btn"
            onClick={() => setZoom((z) => Math.min(1.65, Number((z + 0.12).toFixed(2))))}
            aria-label="Zoom in graph"
            title="Zoom in"
          >
            +
          </button>
          <button
            type="button"
            className="sl-hud-btn"
            onClick={fitGraphToViewport}
            data-testid="fit-graph-btn"
            title="Fit all nodes into view"
          >
            Fit
          </button>
        </div>
      </div>

      {/* Transformed World Plane */}
      <div
        className="sl-world-layer"
        style={{
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
        }}
      >
        {/* Smooth Cubic Bezier Noodles */}
        <svg
          className="sl-noodle-svg"
          width="4000"
          height="3000"
          viewBox="0 0 4000 3000"
        >
          <defs>
            {renderedEdges.map(({ edge, fromColor, toColor }) => (
              <linearGradient
                key={`grad_${edge.id}`}
                id={`grad_${edge.id}`}
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor={fromColor} />
                <stop offset="100%" stopColor={toColor} />
              </linearGradient>
            ))}
          </defs>

          {renderedEdges.map(({ edge, path }) => (
            <g
              key={edge.id}
              className="sl-noodle-group"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteEdge(edge.id);
              }}
            >
              <title>Click wire to disconnect</title>
              <path d={path} className="sl-noodle-hit" />
              <path
                d={path}
                className="sl-noodle-glow"
                stroke={`url(#grad_${edge.id})`}
              />
              <path
                d={path}
                className="sl-noodle-core"
                stroke={`url(#grad_${edge.id})`}
              />
            </g>
          ))}

          {pendingPath && (
            <path
              d={pendingPath.path}
              className="sl-noodle-pending"
              stroke={pendingPath.color}
            />
          )}
        </svg>

        {/* Node Cards */}
        {nodes.map((node) => {
          const def = NODE_DEFINITIONS[node.kind];
          const catMeta = CATEGORY_META[def.category];
          const isSelected = selectedNodeId === node.id;
          const isInCycle = cycleNodeIds.includes(node.id);

          return (
            <div
              key={node.id}
              data-node-card
              data-node-id={node.id}
              data-node-kind={node.kind}
              className={`sl-node-card ${isSelected ? 'is-selected' : ''} ${
                isInCycle ? 'is-cycle-error' : ''
              }`}
              style={{
                width: `${NODE_WIDTH}px`,
                transform: `translate3d(${node.position.x}px, ${node.position.y}px, 0)`,
                '--node-accent': catMeta.accent,
              } as React.CSSProperties}
              onPointerDown={() => onSelectNode(node.id)}
            >
              {/* Drag Header */}
              <div
                className="sl-node-header"
                style={{ height: `${HEADER_HEIGHT}px` }}
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).closest('button')) return;
                  e.stopPropagation();
                  onSelectNode(node.id);
                  dragStateRef.current = {
                    mode: 'node',
                    nodeId: node.id,
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    origX: node.position.x,
                    origY: node.position.y,
                  };
                }}
              >
                <span className="sl-node-title">{def.title}</span>
                {!def.singleton && (
                  <button
                    type="button"
                    className="sl-node-del"
                    aria-label={`Delete ${def.title} node`}
                    title="Remove node"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteNode(node.id);
                    }}
                  >
                    ×
                  </button>
                )}
              </div>

              {/* Typed Ports Block */}
              <div
                className="sl-node-ports"
                style={{ paddingTop: `${PORT_SECTION_PAD}px` }}
              >
                {def.outputs.map((port) => {
                  const meta = PORT_TYPE_META[port.type];
                  const isTapActive =
                    tapSource?.nodeId === node.id && tapSource.portId === port.id;
                  return (
                    <div
                      key={port.id}
                      className="sl-port-row sl-port-out"
                      style={{ height: `${PORT_ROW_HEIGHT}px` }}
                    >
                      <span className="sl-port-label">{port.label}</span>
                      <button
                        type="button"
                        data-port-dir="output"
                        data-port-id={port.id}
                        className={`sl-port-socket sl-socket-out ${
                          isTapActive ? 'is-armed' : ''
                        }`}
                        style={{
                          '--port-color': meta.color,
                        } as React.CSSProperties}
                        aria-label={`Output ${port.label} (${meta.label})`}
                        title={`Drag or tap to wire ${port.label} (${meta.label})`}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setTapSource({
                            nodeId: node.id,
                            portId: port.id,
                            portType: port.type,
                          });
                          setPendingWire({
                            fromNodeId: node.id,
                            fromPortId: port.id,
                            portType: port.type,
                            cursorWorld: clientToWorld(e.clientX, e.clientY),
                          });
                        }}
                      />
                    </div>
                  );
                })}

                {def.inputs.map((port) => {
                  const meta = PORT_TYPE_META[port.type];
                  const isWired = connectedInputs.has(`${node.id}::${port.id}`);
                  return (
                    <div
                      key={port.id}
                      className="sl-port-row sl-port-in"
                      style={{ height: `${PORT_ROW_HEIGHT}px` }}
                    >
                      <button
                        type="button"
                        data-port-dir="input"
                        data-port-id={port.id}
                        className={`sl-port-socket sl-socket-in ${
                          isWired ? 'is-wired' : ''
                        }`}
                        style={{
                          '--port-color': meta.color,
                        } as React.CSSProperties}
                        aria-label={`Input ${port.label} (${meta.label})`}
                        title={
                          isWired
                            ? `${port.label} (${meta.label}) — click to disconnect or drop wire to replace`
                            : `Connect to ${port.label} (${meta.label})`
                        }
                        onPointerUp={(e) => {
                          if (pendingWire) {
                            e.stopPropagation();
                            onConnectPorts(
                              pendingWire.fromNodeId,
                              pendingWire.fromPortId,
                              node.id,
                              port.id
                            );
                            setPendingWire(null);
                            setTapSource(null);
                          }
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (tapSource && tapSource.nodeId !== node.id) {
                            onConnectPorts(
                              tapSource.nodeId,
                              tapSource.portId,
                              node.id,
                              port.id
                            );
                            setTapSource(null);
                            return;
                          }
                          if (isWired) {
                            const existing = edges.find(
                              (ed) =>
                                ed.toNodeId === node.id && ed.toPortId === port.id
                            );
                            if (existing) onDeleteEdge(existing.id);
                          }
                        }}
                      />
                      <span className="sl-port-label">{port.label}</span>
                    </div>
                  );
                })}
              </div>

              {/* Inline Parameter Controls */}
              {def.params.length > 0 && (
                <div
                  className="sl-node-params"
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  {def.params.map((ctrl) => renderParamControl(node, ctrl))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
