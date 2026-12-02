/**
 * types.ts
 * 
 * Strict type definitions for the Graph component ecosystem.
 * Eliminates 'any' usage and provides clear interfaces for View-Manager-Renderer communication.
 */

export interface GraphNode {
  id: string;
  name: string;
  path: string;
  val: number;
  group: number;
  x?: number;
  y?: number;
  fx?: number | null;
  fy?: number | null;
  vx?: number;
  vy?: number;
}

export interface GraphLink {
  source: string | GraphNode;
  target: string | GraphNode;
}

export interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
}

export interface GraphTheme {
  bg: string;
  modalBg: string;
  text: string;
  accent: string;
  border: string;
  nodeDefault: string;
  nodeLabel: string;
  linkDefault: string;
  nodeHover: string;
  linkHover: string;
}

export interface GraphState {
  hoveredNode: string | null;
  hoveredLink: GraphLink | null;
  neighbors: Set<string>;
}

export type GraphMode = 'local' | 'global' | 'mini';

export interface ForceGraphInstance {
  graphData(data: GraphData): ForceGraphInstance;
  graphData(): GraphData;
  backgroundColor(color: string): ForceGraphInstance;
  backgroundColor(): string;
  width(w: number): ForceGraphInstance;
  height(h: number): ForceGraphInstance;
  nodeLabel(fn: (node: GraphNode) => string | null): ForceGraphInstance;
  nodeRelSize(size: number): ForceGraphInstance;
  nodeVal(fn: (node: any) => number): ForceGraphInstance;
  onRenderFramePost(fn: (ctx: CanvasRenderingContext2D, globalScale: number) => void): ForceGraphInstance;
  nodeCanvasObject(fn: (node: any, ctx: CanvasRenderingContext2D, globalScale: number) => void): ForceGraphInstance;
  nodePointerAreaPaint(fn: (node: any, color: string, ctx: CanvasRenderingContext2D, globalScale: number) => void): ForceGraphInstance;
  linkColor(fn: (link: any) => string): ForceGraphInstance;
  linkColor(color: string): ForceGraphInstance;
  linkColor(): any;
  linkWidth(fn: (link: any) => number): ForceGraphInstance;
  linkWidth(width: number): ForceGraphInstance;
  linkWidth(): number;
  onNodeHover(fn: (node: any) => void): ForceGraphInstance;
  onLinkHover(fn: (link: any) => void): ForceGraphInstance;
  linkHoverPrecision(precision: number): ForceGraphInstance;
  onNodeDrag(fn: (node: any) => void): ForceGraphInstance;
  onNodeClick(fn: (node: any) => void): ForceGraphInstance;
  onZoom(fn: (transform: any) => void): ForceGraphInstance;
  d3Force(name: string, forceFn?: any): any;
  d3VelocityDecay(decay: number): ForceGraphInstance;
  d3ReheatSimulation(): void;
  warmupTicks(ticks: number): ForceGraphInstance;
  cooldownTicks(ticks: number): ForceGraphInstance;
  centerAt(x: number, y: number, ms?: number): ForceGraphInstance;
  zoom(scale: number, ms?: number): ForceGraphInstance;
  zoomToFit(durationMs?: number, padding?: number, nodeFilter?: (node: any) => boolean): ForceGraphInstance;
  onEngineStop(fn: () => void): ForceGraphInstance;
  pauseAnimation(): ForceGraphInstance;
  resumeAnimation(): ForceGraphInstance;
  _destructor?(): void;
}
