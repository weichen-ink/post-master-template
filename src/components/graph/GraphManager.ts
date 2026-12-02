/**
 * GraphManager.ts
 * 
 * The central controller for the Graph component.
 * Manages data loading, library singleton, topology, and instance lifecycles.
 */

import type { GraphData, GraphNode, GraphTheme, GraphState, ForceGraphInstance, GraphMode } from './types';
import { GraphRenderer } from './GraphRenderer';
import { GraphLabelLayout } from './GraphLabelLayout';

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

  /**
   * Filters the global graph data to only include neighbors of a certain node.
   */
  getLocalData(centerPath: string): GraphData {
    if (!this.rawData) return { nodes: [], links: [] };
    const neighborSet = this.adjacencyList.get(centerPath) || new Set();
    const localNodes = this.rawData.nodes.filter(n => n.id === centerPath || neighborSet.has(n.id));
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
    currentPath: string,
    theme: GraphTheme,
    onNodeClick: (node: GraphNode) => void
  ): ForceGraphInstance | null {
    if (!this.ForceGraphLib) return null;

    const isMini = mode === 'mini';
    const isLocal = mode === 'local' || isMini;
    const data = isLocal ? this.getLocalData(currentPath) : this.getGlobalData();
    const clonedData = this.cloneData(data);
    const nodeCount = clonedData.nodes.length;

    // Actual canvas dimensions (with safe fallbacks)
    let cWidth = container.clientWidth || (isMini ? 800 : 1100);
    let cHeight = container.clientHeight || (isMini ? 256 : 750);
    let baseLinkDist: number;
    let chargeStrength: number;
    let optimalZoom: number;
    let comfortRadius: number;
    let safeX: number;
    let safeY: number;

    const satelliteCount = isLocal ? Math.max(0, nodeCount - 1) : nodeCount;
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
      const viewportScale = Math.min(1, Math.min(cWidth, cHeight) / 600);
      optimalZoom = Math.max(0.35, Math.min(0.70, 5.0 / Math.sqrt(nodeCount || 1))) * viewportScale;
      comfortRadius = Math.min(cWidth, cHeight) * 0.45 / optimalZoom;
    }

    const verticalPair = isMini && nodeCount === 2 && clonedData.nodes.some(node => node.id === currentPath);
    const pairDistance = () => Math.min(76, cHeight * 0.3, cWidth * 0.3) / optimalZoom;
    const pairY = (id: string) => id === currentPath ? 0 : pairDistance();

    const isolatedPositions = new Map<string, { x: number; y: number }>();
    if (!isLocal) {
      const isolated = clonedData.nodes.filter(node => !this.adjacencyList.get(node.id)?.size);
      const innerRadius = isolated.length === nodeCount ? 0 : comfortRadius * 0.34;
      const outerRadius = comfortRadius * 0.92;
      const step = Math.PI * (3 - Math.sqrt(5));

      isolated.forEach((node, index) => {
        // Even coverage by area keeps unlinked nodes spread across the disk.
        const areaFraction = (index + 0.5) / isolated.length;
        const radius = Math.sqrt(innerRadius ** 2 + areaFraction * (outerRadius ** 2 - innerRadius ** 2));
        const angle = index * step;
        const position = { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
        isolatedPositions.set(node.id, position);
        Object.assign(node, position);
      });
    }

    // Natural diagonal & horizontal initial spread:
    // Tailored to widescreen canvas aspect ratio (prevents vertical clumping).
    if (verticalPair) {
      for (const node of clonedData.nodes) {
        node.x = (Math.random() - 0.5) * 8 / optimalZoom;
        node.y = pairY(node.id) * 0.85 + (Math.random() - 0.5) * 6 / optimalZoom;
      }
    } else if (isLocal && clonedData.nodes.length > 0) {
      const centerNode = clonedData.nodes.find(n => n.id === currentPath);
      const neighborNodes = clonedData.nodes.filter(n => n.id !== currentPath);

      if (centerNode) {
        centerNode.x = 0;
        centerNode.y = 0;
        // Unpinned: allows the constellation to have organic breathing and dynamic reaction
        centerNode.fx = undefined;
        centerNode.fy = undefined;
        centerNode.vx = 0;
        centerNode.vy = 0;
      }

      const N = neighborNodes.length;
      if (N > 0) {
        const initRadius = baseLinkDist * (N > 8 ? 0.85 : 0.62);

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

          const node = neighborNodes[i];
          const radius = initRadius * (0.95 + Math.random() * 0.10);
          node.x = Math.cos(angle) * radius;
          node.y = Math.sin(angle) * radius * (isMini ? 0.75 : 0.9);
          const driftSpeed = 0.12 + Math.random() * 0.10;
          node.vx = -Math.sin(angle) * driftSpeed;
          node.vy = Math.cos(angle) * driftSpeed;
        }
      }
    }

    const state: GraphState = {
      hoveredNode: null,
      hoveredLink: null,
      neighbors: new Set()
    };

    const modalLabels = isMini ? undefined : new GraphLabelLayout();
    container.innerHTML = '';
    const graph = this.ForceGraphLib()(container)
      .graphData(clonedData)
      .backgroundColor(isMini ? 'rgba(0,0,0,0)' : this.currentTheme!.modalBg)
      .width(cWidth)
      .height(cHeight)
      .warmupTicks(0)
      .cooldownTicks(170)
      .d3VelocityDecay(isLocal ? 0.64 : 0.55)
      .enableZoomInteraction(!isMini)
      .nodeLabel(() => null)
      .nodeRelSize(1)
      .nodeVal(() => 1)
      .onRenderFramePost((ctx: CanvasRenderingContext2D, globalScale: number) => {
        if (this.currentTheme) {
          GraphRenderer.renderLabels(ctx, globalScale, this.currentTheme, state, clonedData, isMini, currentPath, mode, modalLabels);
        }
      })
      .nodeCanvasObject((node: GraphNode, ctx: CanvasRenderingContext2D, globalScale: number) => {
        if (this.currentTheme) {
          GraphRenderer.renderNode(node, ctx, this.currentTheme, state, currentPath, globalScale);
        }
      })
      .nodePointerAreaPaint((node: GraphNode, color: string, ctx: CanvasRenderingContext2D, globalScale: number) => {
        GraphRenderer.paintPointerArea(node, color, ctx, globalScale, node.id === currentPath, isMini, modalLabels);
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

    // Keep the linked graph centered and pull each isolated node toward its own position.
    graph.d3Force('center', null);
    if (this.d3Forces?.forceX && this.d3Forces?.forceY) {
      const strength = (node: GraphNode) => {
        if (isLocal) return node.id === currentPath ? 0.5 : (verticalPair ? 0.28 : 0.02);
        return isolatedPositions.has(node.id) ? 0.55 : 0.05;
      };
      graph.d3Force('x', this.d3Forces.forceX((node: GraphNode) => isolatedPositions.get(node.id)?.x ?? 0).strength(strength));
      graph.d3Force('y', this.d3Forces.forceY((node: GraphNode) =>
        verticalPair ? pairY(node.id) : (isolatedPositions.get(node.id)?.y ?? 0)
      ).strength(strength));
    }

    // 2. Many-Body Repulsion: comfortable, generous spread without flying apart
    const chargeForce = graph.d3Force('charge');
    if (chargeForce) {
      const localCharge = chargeStrength * Math.min(1, Math.sqrt(6 / Math.max(1, satelliteCount)));
      chargeForce
        .strength((node: GraphNode) => isLocal ? localCharge : (isolatedPositions.has(node.id) ? -12 : chargeStrength))
        .distanceMax(isMini ? 400 : (mode === 'local' ? 650 : 700));
    }

    // 3. Link Spring: length adapts slightly to title lengths to avoid crowding
    const linkForce = graph.d3Force('link');
    if (linkForce) {
      linkForce.distance((link: any) => {
        if (verticalPair) return pairDistance();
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
      const densityScale = Math.max(0.65, Math.min(1, Math.sqrt(8 / Math.max(1, satelliteCount))));
      const collideRadius = isLocal ? (isMini ? 30 : 45) * densityScale : 14;
      graph.d3Force('collision', this.d3Forces.forceCollide((node: GraphNode) =>
        isolatedPositions.has(node.id) ? 7 : collideRadius
      ).iterations(isLocal ? 2 : 3));
    }

    // 5. Elastic Bounding Barrier: softly prevents nodes from drifting too close to borders
    const centerLimitX = Math.min(verticalPair ? 8 / optimalZoom : 52, cWidth * 0.10 / optimalZoom);
    const centerLimitY = Math.min(verticalPair ? 8 / optimalZoom : 38, cHeight * 0.10 / optimalZoom);
    // Ease in the initial impulses with a small spread in timings across nodes.
    const openingTicks = clonedData.nodes.map(() => 24 + Math.random() * 10);
    let tick = 0;
    let simNodes: GraphNode[] = [];
    const boundingGravity = function(alpha: number) {
      tick++;
      for (let index = 0; index < simNodes.length; index++) {
        const node = simNodes[index];
        const { x = 0, y = 0 } = node;
        const progress = Math.min(1, tick / openingTicks[index]);
        const easing = progress * progress * (3 - 2 * progress);
        const speed = 0.22 + 0.78 * easing;
        node.vx = (node.vx ?? 0) * speed;
        node.vy = (node.vy ?? 0) * speed;
        if (isLocal && node.id === currentPath) {
          // Limit the center's next step while letting the user drag it freely.
          if (node.fx == null) node.vx = Math.max(-centerLimitX - x, Math.min(centerLimitX - x, node.vx));
          if (node.fy == null) node.vy = Math.max(-centerLimitY - y, Math.min(centerLimitY - y, node.vy));
        } else if (isMini) {
          node.vx -= Math.sign(x) * Math.max(0, Math.abs(x) - safeX) * 0.012 * alpha;
          node.vy -= Math.sign(y) * Math.max(0, Math.abs(y) - safeY) * 0.018 * alpha;
        } else {
          const distance = Math.hypot(x, y);
          if (distance <= comfortRadius) continue;
          const pull = ((distance - comfortRadius) / distance) * 0.25 * alpha;
          node.vx -= x * pull;
          node.vy -= y * pull;
        }
      }
    };
    boundingGravity.initialize = (nodes: GraphNode[]) => { simNodes = nodes; };
    graph.d3Force('bounding', boundingGravity);

    // Single-shot, rock-solid camera positioning: set once, NEVER recalculates or twitches
    graph.centerAt(0, 0).zoom(optimalZoom);

    // Responsive Resize Observer (only fires on actual container dimension changes)
    try {
      const observer = new ResizeObserver(entries => {
        for (let entry of entries) {
          const w = entry.contentRect.width;
          const h = entry.contentRect.height;
          if (w > 0 && h > 0) {
            const pairResized = verticalPair && (w !== cWidth || h !== cHeight);
            cWidth = w;
            cHeight = h;
            graph.width(w);
            graph.height(h);
            graph.centerAt(0, 0);
            if (pairResized) {
              graph.d3Force('y')?.y((node: GraphNode) => pairY(node.id));
              linkForce?.distance(pairDistance);
              graph.d3ReheatSimulation();
            }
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
