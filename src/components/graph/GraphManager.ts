/**
 * GraphManager.ts
 * 
 * The central controller for the Graph component.
 * Manages data loading, library singleton, topology, and instance lifecycles.
 */

import type { GraphData, GraphNode, GraphTheme, GraphState, ForceGraphInstance, GraphMode } from './types';
import { GraphRenderer } from './GraphRenderer';

export class GraphManager {
  private static instance: GraphManager;
  private ForceGraphLib: any = null;
  private rawData: GraphData | null = null;
  private d3Forces: any = null;
  private adjacencyList: Map<string, Set<string>> = new Map();
  private loadPromise: Promise<void> | null = null;
  private currentTheme: GraphTheme | null = null;

  private constructor() {}

  static getInstance(): GraphManager {
    if (!GraphManager.instance) {
      GraphManager.instance = new GraphManager();
    }
    return GraphManager.instance;
  }

  /**
   * Lazily loads ForceGraph library, D3 force modules, and graph data.
   */
  async ensureResources(): Promise<void> {
    if (this.loadPromise) return this.loadPromise;

    this.loadPromise = (async () => {
      try {
        const [{ default: ForceGraph }, { default: rawData }, d3Forces] = await Promise.all([
          import('force-graph'),
          import('../../data/graph.json'),
          import('d3-force')
        ]);
        this.ForceGraphLib = ForceGraph;
        this.rawData = rawData as GraphData;
        this.d3Forces = d3Forces;
        this.buildAdjacencyList();
      } catch (e) {
        console.error('Failed to load graph resources:', e);
        this.loadPromise = null;
        throw e;
      }
    })();

    return this.loadPromise;
  }

  private buildAdjacencyList() {
    if (!this.rawData) return;
    this.adjacencyList = new Map();
    this.rawData.nodes.forEach(n => this.adjacencyList.set(n.id, new Set()));
    this.rawData.links.forEach((l: any) => {
      const s = typeof l.source === 'object' ? l.source.id : l.source;
      const t = typeof l.target === 'object' ? l.target.id : l.target;
      this.adjacencyList.get(s)?.add(t);
      this.adjacencyList.get(t)?.add(s);
    });
  }

  private resolveNodeId(centerSlugOrPath: string): string {
    if (!this.rawData || !centerSlugOrPath) return centerSlugOrPath;
    const direct = this.rawData.nodes.find(
      n => n.id === centerSlugOrPath || n.path === centerSlugOrPath
    );
    if (direct) return direct.id;
    const bySuffix = this.rawData.nodes.find(
      n => n.path === `/posts/${centerSlugOrPath}` || n.path === `/${centerSlugOrPath}` || n.path === `/books/${centerSlugOrPath}`
    );
    if (bySuffix) return bySuffix.id;
    const byName = this.rawData.nodes.find(n => n.name === centerSlugOrPath);
    return byName ? byName.id : centerSlugOrPath;
  }

  /**
   * Filters the global graph data to only include neighbors of a certain node.
   */
  getLocalData(centerSlug: string): GraphData {
    if (!this.rawData) return { nodes: [], links: [] };
    const resolvedId = this.resolveNodeId(centerSlug);
    const neighborSet = this.adjacencyList.get(resolvedId) || new Set();
    const localNodes = this.rawData.nodes.filter(n => n.id === resolvedId || neighborSet.has(n.id));
    const localNodeIds = new Set(localNodes.map(n => n.id));
    const localLinks = this.rawData.links.filter((l: any) => {
      const s = typeof l.source === 'object' ? l.source.id : l.source;
      const t = typeof l.target === 'object' ? l.target.id : l.target;
      return localNodeIds.has(s) && localNodeIds.has(t);
    });
    return { nodes: localNodes, links: localLinks };
  }

  getGlobalData(): GraphData {
    return this.rawData || { nodes: [], links: [] };
  }

  setTheme(theme: GraphTheme) {
    this.currentTheme = theme;
  }

  /**
   * Deep clones graph data for D3 internal state use.
   */
  cloneData(data: GraphData): GraphData {
    return {
      nodes: data.nodes.map(n => ({ ...n })),
      links: data.links.map(l => ({
        source: typeof l.source === 'object' ? l.source.id : l.source,
        target: typeof l.target === 'object' ? l.target.id : l.target
      }))
    };
  }

  /**
   * Creates a new ForceGraph instance tailored for the specified mode.
   * Dynamically estimates canvas dimensions to optimize readability, spacing, and organic aesthetics.
   */
  createInstance(
    container: HTMLElement, 
    mode: GraphMode, 
    currentSlug: string, 
    theme: GraphTheme,
    onNodeClick: (node: GraphNode) => void
  ): ForceGraphInstance | null {
    if (!this.ForceGraphLib) return null;

    const isMini = mode === 'mini';
    const isLocal = mode === 'local' || isMini;
    const data = isLocal ? this.getLocalData(currentSlug) : this.getGlobalData();
    const clonedData = this.cloneData(data);
    const nodeCount = clonedData.nodes.length;

    // Actual canvas dimensions (with safe fallbacks)
    const cWidth = container.clientWidth || (isMini ? 800 : 1100);
    const cHeight = container.clientHeight || (isMini ? 256 : 750);
    const maxTitleLen = Math.max(...clonedData.nodes.map(n => (n.name || '').length), 10);

    // =========================================================================
    // Systematic Parameter Calculation based on Canvas Dimensions & Title Lengths
    // =========================================================================
    let baseLinkDist: number;
    let chargeStrength: number;
    let optimalZoom: number;
    let comfortRadius: number;
    let safeX: number;
    let safeY: number;

    const satelliteCount = isLocal ? Math.max(0, nodeCount - 1) : nodeCount;
    // Sparsity Multiplier: Sparse graphs (N=1 or 2) expand to breathe comfortably;
    // dense graphs smoothly converge to prevent viewport overflow.
    const sparsityFactor = satelliteCount <= 1 ? 1.55 : (satelliteCount <= 2 ? 1.35 : (satelliteCount <= 4 ? 1.15 : 1.0));

    if (mode === 'mini') {
      // 1. In-Page Card (~560px-800px x 200px-260px visible area)
      // Safe boundary ensuring titles with long names stay comfortably inside the card
      safeY = Math.max(50, Math.min(80, cHeight * 0.28));
      safeX = Math.max(100, Math.min(160, cWidth * 0.22));

      // Golden ratio distance: 95px provides generous breathing room while staying well within card borders
      baseLinkDist = satelliteCount <= 1 ? 95 : (satelliteCount <= 2 ? 90 : 80);
      chargeStrength = -130; // Gentle, organic repulsion (avoids blasting nodes out of viewport)
      optimalZoom = 0.95;
      comfortRadius = 100;
    } else if (mode === 'local') {
      // 2. Local Modal Graph (~990px x 650px)
      safeY = Math.max(100, Math.min(160, cHeight * 0.22));
      safeX = Math.max(120, Math.min(220, cWidth * 0.20));

      baseLinkDist = satelliteCount <= 1 ? 110 : (satelliteCount <= 2 ? 100 : 85);
      chargeStrength = -150;
      optimalZoom = 1.25;
      comfortRadius = 120;
    } else {
      // 3. Global Modal Graph (Whole site, 80+ nodes)
      safeY = 400;
      safeX = 500;
      baseLinkDist = 42;
      chargeStrength = -110;
      optimalZoom = Math.max(0.35, Math.min(0.70, 5.0 / Math.sqrt(nodeCount || 1)));
      comfortRadius = 650;
    }

    // Natural diagonal & horizontal initial spread:
    // Tailored to widescreen canvas aspect ratio (prevents vertical clumping).
    if (isLocal && clonedData.nodes.length > 0) {
      const resolvedId = this.resolveNodeId(currentSlug);
      const centerNode = clonedData.nodes.find(n => n.id === resolvedId);
      const neighborNodes = clonedData.nodes.filter(n => n.id !== resolvedId);

      if (centerNode) {
        centerNode.x = 0;
        centerNode.y = 0;
        // Unpinned: allows the constellation to have organic breathing and dynamic reaction
        centerNode.fx = undefined;
        centerNode.fy = undefined;
        (centerNode as any).vx = 0;
        (centerNode as any).vy = 0;
      }

      const N = neighborNodes.length;
      if (N > 0) {
        // Start from an inner cluster radius (40% of baseLinkDist),
        // allowing the constellation to blossom outward with the same organic expansion as the global graph
        const initRadius = Math.max(30, baseLinkDist * 0.40);

        for (let i = 0; i < N; i++) {
          let angle: number;
          if (N === 1) {
            // N = 1: Single satellite spreads along horizontal wide axis with gentle tilt
            const hash = (neighborNodes[0].name || '').split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
            const isRight = hash % 2 === 0;
            const tilt = ((hash % 5) - 2) * 0.08; // -0.16 to +0.16 rad (~ -9° to +9°)
            angle = isRight ? tilt : (Math.PI + tilt);
          } else if (N === 2) {
            // N = 2: Opposite wings along horizontal axis (Left & Right)
            angle = i === 0 ? 0.18 : (Math.PI - 0.18);
          } else {
            // N >= 3: Elliptical distribution, starting from -PI/3 to avoid top vertical title collision
            const baseAngle = -Math.PI / 3 + (2 * Math.PI * i) / N;
            const jitter = (Math.random() - 0.5) * (Math.PI / (N * 2));
            angle = baseAngle + jitter;
          }

          neighborNodes[i].x = Math.cos(angle) * initRadius;
          neighborNodes[i].y = Math.sin(angle) * initRadius;
          // Organic tangential drift impulse: creates a graceful curving blossom arc (unified with global motion)
          const driftSpeed = 0.5;
          (neighborNodes[i] as any).vx = -Math.sin(angle) * driftSpeed + (Math.random() - 0.5) * 0.2;
          (neighborNodes[i] as any).vy = Math.cos(angle) * driftSpeed + (Math.random() - 0.5) * 0.2;
        }
      }
    }

    const state: GraphState = {
      hoveredNode: null,
      hoveredLink: null,
      neighbors: new Set()
    };

    container.innerHTML = '';
    const graph = this.ForceGraphLib()(container)
      .graphData(clonedData)
      .backgroundColor(isMini ? 'rgba(0,0,0,0)' : this.currentTheme!.modalBg)
      .width(cWidth)
      .height(cHeight)
      .warmupTicks(0) // 0 ticks so the blossom/unfurl expansion is fully visible and unified with global
      .cooldownTicks(150) // Unified with global for natural floating deceleration
      .enableZoomInteraction(!isMini)
      .nodeLabel(() => null)
      .nodeRelSize(1)
      .nodeVal(() => 1)
      .onRenderFramePost((ctx: CanvasRenderingContext2D, globalScale: number) => {
        if (this.currentTheme) {
          GraphRenderer.renderLabels(ctx, globalScale, this.currentTheme, state, clonedData, isMini, currentSlug, mode);
        }
      })
      .nodeCanvasObject((node: GraphNode, ctx: CanvasRenderingContext2D, globalScale: number) => {
        if (this.currentTheme) {
          GraphRenderer.renderNode(node, ctx, this.currentTheme, state, currentSlug, globalScale);
        }
      })
      .nodePointerAreaPaint((node: GraphNode, color: string, ctx: CanvasRenderingContext2D, globalScale: number) => {
        GraphRenderer.paintPointerArea(node, color, ctx, globalScale, node.id === currentSlug, isMini);
      })
      .linkColor((link: any) => this.currentTheme ? GraphRenderer.getLinkColor(link, this.currentTheme, state) : '#ccc')
      .linkWidth((link: any) => GraphRenderer.getLinkWidth(link, state, isMini))
      .onNodeHover((node: GraphNode | null) => {
        const isPointer = !!node || !!state.hoveredLink;
        container.style.cursor = isPointer ? 'pointer' : 'default';
        if (state.hoveredNode !== (node?.id || null)) {
          state.hoveredNode = node?.id || null;
          state.neighbors = node ? (this.adjacencyList.get(node.id) || new Set()) : new Set();
          graph.nodeRelSize(1);
        }
      })
      .onLinkHover((link: any) => {
        const isPointer = !!link || !!state.hoveredNode;
        container.style.cursor = isPointer ? 'pointer' : 'default';
        if (state.hoveredLink !== (link || null)) {
          state.hoveredLink = link || null;
          graph.nodeRelSize(1);
        }
      })
      .linkHoverPrecision(6)
      .onNodeDrag((node: GraphNode) => {
        if (!isMini) container.style.cursor = 'grabbing';
      })
      .onNodeClick(onNodeClick);

    // ==========================================
    // Organic D3 Force Physics Configuration
    // ==========================================

    // 1. Center & Positioning Forces:
    // Global mode uses standard forceCenter(0, 0) across all nodes.
    // Local mode uses soft elastic anchor forceX(0) and forceY(0):
    // The core node is softly anchored to origin (strength 0.14) so it can breathe and respond dynamically,
    // while satellites have gentle centering (strength 0.02) to prevent drift.
    if (!isLocal && this.d3Forces && this.d3Forces.forceCenter) {
      graph.d3Force('center', this.d3Forces.forceCenter(0, 0));
      graph.d3Force('x', null);
      graph.d3Force('y', null);
    } else if (isLocal && this.d3Forces && this.d3Forces.forceX && this.d3Forces.forceY) {
      graph.d3Force('center', null);
      graph.d3Force('x', this.d3Forces.forceX(0).strength((node: any) => node.id === currentSlug ? 0.14 : 0.02));
      graph.d3Force('y', this.d3Forces.forceY(0).strength((node: any) => node.id === currentSlug ? 0.14 : 0.02));
    } else {
      graph.d3Force('center', null);
      graph.d3Force('x', null);
      graph.d3Force('y', null);
    }

    // 2. Many-Body Repulsion: comfortable, generous spread without flying apart
    const chargeForce = graph.d3Force('charge');
    if (chargeForce) {
      chargeForce
        .strength(chargeStrength)
        .distanceMax(isMini ? 400 : (mode === 'local' ? 650 : 700));
    }

    // 3. Link Spring: length adapts slightly to title lengths to avoid crowding
    const linkForce = graph.d3Force('link');
    if (linkForce) {
      linkForce.distance((link: any) => {
        if (isLocal) {
          const sLen = (link.source?.name || '').length;
          const tLen = (link.target?.name || '').length;
          const maxLen = Math.max(sLen, tLen);
          const adapt = isMini ? Math.min(18, maxLen * 0.9) : Math.min(26, maxLen * 1.2);
          return baseLinkDist + adapt;
        }
        return baseLinkDist;
      });
    }

    // 4. Collision Force: prevents nodes from overlapping.
    // Use a fixed radius per mode rather than title-length-based (title length is handled by link distance).
    if (this.d3Forces && this.d3Forces.forceCollide) {
      const collideRadius = isMini ? 30 : (mode === 'local' ? 45 : 14);
      graph.d3Force('collision', this.d3Forces.forceCollide(collideRadius).iterations(3));
    }

    // 5. Elastic Bounding Barrier: softly prevents nodes from drifting too close to borders
    let simNodes: any[] = [];
    const boundingGravity = function(alpha: number) {
      if (isMini) {
        // Soft anisotropic barrier matching card boundaries
        for (let i = 0; i < simNodes.length; i++) {
          const n = simNodes[i];
          if (n.id === currentSlug) continue;
          const ny = n.y || 0;
          const nx = n.x || 0;
          if (Math.abs(ny) > safeY) {
            const pullY = (Math.abs(ny) - safeY) * 0.005 * alpha;
            n.vy -= Math.sign(ny) * pullY;
          }
          if (Math.abs(nx) > safeX) {
            const pullX = (Math.abs(nx) - safeX) * 0.003 * alpha;
            n.vx -= Math.sign(nx) * pullX;
          }
        }
      } else {
        for (let i = 0; i < simNodes.length; i++) {
          const n = simNodes[i];
          if (n.id === currentSlug) continue;
          const dist = Math.sqrt((n.x || 0) ** 2 + (n.y || 0) ** 2);
          if (dist > comfortRadius) {
            // Stronger elastic pull: rapidly pulls back nodes that wander outside comfort zone
            const pull = (dist - comfortRadius) * 0.008 * alpha;
            n.vx -= (n.x || 0) * pull;
            n.vy -= (n.y || 0) * pull;
          }
        }
      }
    };
    boundingGravity.initialize = function(_nodes: any[]) { simNodes = _nodes; };
    graph.d3Force('bounding', boundingGravity as any);

    // Single-shot, rock-solid camera positioning: set once, NEVER recalculates or twitches
    graph.centerAt(0, 0).zoom(optimalZoom);

    // Responsive Resize Observer (only fires on actual container dimension changes)
    try {
      const observer = new ResizeObserver(entries => {
        for (let entry of entries) {
          const w = entry.contentRect.width;
          const h = entry.contentRect.height;
          if (w > 0 && h > 0) {
            graph.width(w);
            graph.height(h);
            graph.centerAt(0, 0);
          }
        }
      });
      observer.observe(container);
      (graph as any)._resizeObserver = observer;
    } catch (e) {}

    return graph;
  }

  /**
   * Safely destroys a ForceGraph instance without relying on private internals.
   * Uses the public API to stop simulation and clean up data.
   */
  destroyInstance(graph: ForceGraphInstance | null) {
    if (!graph) return;
    
    // Stop physics simulation
    graph.pauseAnimation();
    
    // Clear data to release node/link objects
    graph.graphData({ nodes: [], links: [] });
    
    // Disconnect ResizeObserver if we attached one
    if ((graph as any)._resizeObserver) {
      (graph as any)._resizeObserver.disconnect();
    }

    // Attempt internal cleanup if available
    if (typeof graph._destructor === 'function') {
      graph._destructor();
    }
  }
}
