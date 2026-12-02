/**
 * GraphRenderer.ts
 * 
 * Stateless implementation of the Force-Graph drawing engine.
 * Decouples "how to draw" from "when to draw" and "what to draw".
 */

import type { GraphNode, GraphData, GraphTheme, GraphState, GraphLink, GraphMode } from './types';
import type { GraphLabelLayout } from './GraphLabelLayout';

const HOVER_OPACITY = 0.35;
const FONT_FAMILY = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

const BASE_NODE_RADIUS = 2.8;
const CURRENT_NODE_RADIUS = 5.2;

const BASE_FONT_SIZE = 12;

export class GraphRenderer {
  /**
   * Calculates consistent layout parameters for a node's label and radius.
   * Labels are always a single line, positioned radially away from the center.
   * - Right satellites: text extends to the right (left-aligned)
   * - Left satellites: text extends to the left (right-aligned)
   * - Top/bottom center satellites: text above/below the dot (centered)
   * - Current page: title centered above the dot
   */
  static getLabelLayout(
    node: GraphNode, 
    globalScale: number = 1, 
    isCurrentPage: boolean = false,
    _isMini: boolean = false
  ) {
    const scale = Math.max(globalScale, 0.2);
    const fontSize = BASE_FONT_SIZE / scale;
    const baseR = isCurrentPage ? CURRENT_NODE_RADIUS : BASE_NODE_RADIUS;
    const r = baseR / scale;
    const gap = 5 / scale;

    let align: CanvasTextAlign = 'center';
    let labelX = node.x ?? 0;
    let labelY: number;

    if (isCurrentPage) {
      align = 'center';
      labelX = node.x ?? 0;
      labelY = (node.y ?? 0) - (r + gap + fontSize * 0.5);
    } else {
      const nx = node.x ?? 0;
      const ny = node.y ?? 0;

      // Radial horizontal alignment based on x position relative to center
      if (nx > 25) {
        align = 'left';
        labelX = nx + r + gap;
        labelY = ny;
      } else if (nx < -25) {
        align = 'right';
        labelX = nx - (r + gap);
        labelY = ny;
      } else {
        // Near-vertical axis: place above or below dot
        align = 'center';
        labelX = nx;
        if (ny < 0) {
          labelY = ny - (r + gap + fontSize * 0.5);
        } else {
          labelY = ny + (r + gap + fontSize * 0.85);
        }
      }
    }

    return { fontSize, r, labelX, labelY, align };
  }

  /**
   * Custom pointer area paint on the offscreen shadow canvas.
   * Covers the node circle, the text label bounding box, AND the space between them,
   * enabling seamless hover highlights and click navigation directly from text.
   */
  static paintPointerArea(
    node: GraphNode,
    color: string,
    ctx: CanvasRenderingContext2D,
    globalScale: number,
    isCurrentPage: boolean = false,
    isMini: boolean = false,
    modalLabels?: GraphLabelLayout
  ) {
    if (node.x === undefined || node.y === undefined) return;

    ctx.save();
    const scale = Math.max(globalScale, 0.2);
    const { fontSize, r, labelX, labelY, align } = GraphRenderer.getLabelLayout(node, scale, isCurrentPage, isMini);
    ctx.fillStyle = color;

    // 1. Circle hit area
    ctx.beginPath();
    ctx.arc(node.x, node.y, r + 6 / scale, 0, 2 * Math.PI, false);
    ctx.fill();

    if (modalLabels) {
      const label = modalLabels.get(node, globalScale, ctx);
      if (label) {
        const { left, top, right, bottom } = label.rect;
        const padding = 2 / scale;
        ctx.fillRect(left - padding, top - padding, right - left + padding * 2, bottom - top + padding * 2);
      }
      ctx.restore();
      return;
    }

    // 2. Text label hit area + connecting bridge
    if (node.name) {
      ctx.font = `${fontSize}px ${FONT_FAMILY}`;
      const textWidth = ctx.measureText(node.name).width;
      const padX = 8 / scale;
      const padY = 4 / scale;
      const boxW = textWidth + padX * 2;
      const boxH = fontSize * 1.35 + padY * 2;

      let boxX: number;
      if (align === 'left') {
        boxX = labelX - padX;
      } else if (align === 'right') {
        boxX = labelX - textWidth - padX;
      } else {
        boxX = labelX - boxW / 2;
      }

      ctx.fillRect(boxX, labelY - boxH / 2, boxW, boxH);

      // Connecting bridge between circle and text box
      const minY = Math.min(node.y, labelY - boxH / 2);
      const maxY = Math.max(node.y, labelY + boxH / 2);
      const minX = Math.min(node.x, boxX);
      const maxX = Math.max(node.x, boxX + boxW);
      ctx.fillRect(minX, minY, maxX - minX, maxY - minY);
    }
    ctx.restore();
  }

  /**
   * Renders a single node on the canvas.
   */
  static renderNode(
    node: GraphNode, 
    ctx: CanvasRenderingContext2D, 
    theme: GraphTheme, 
    state: GraphState, 
    currentPath: string,
    globalScale: number = 1
  ) {
    const isHovered = node.id === state.hoveredNode;
    const isLinkEndpoint = state.hoveredLink ? (
      (typeof state.hoveredLink.source === 'object' ? state.hoveredLink.source.id : state.hoveredLink.source) === node.id ||
      (typeof state.hoveredLink.target === 'object' ? state.hoveredLink.target.id : state.hoveredLink.target) === node.id
    ) : false;
    const isNeighbor = state.hoveredNode ? state.neighbors.has(node.id) : false;
    const isCurrentPage = node.id === currentPath;
    
    const isDirectHighlight = isHovered || isLinkEndpoint;
    const isRelated = isDirectHighlight || isNeighbor;
    const hasAnyHover = !!(state.hoveredNode || state.hoveredLink);

    const scale = Math.max(globalScale, 0.2);
    const { r } = GraphRenderer.getLabelLayout(node, scale, isCurrentPage);
    const dotColor = isCurrentPage ? theme.accent : (isRelated ? theme.nodeHover : theme.nodeDefault);

    // Fade non-related nodes when something is hovered
    if (hasAnyHover && !isRelated && !isCurrentPage) {
      ctx.globalAlpha = HOVER_OPACITY;
    } else {
      ctx.globalAlpha = 1;
    }

    if (isCurrentPage) {
      // Current page node: brand blue dot + soft halo
      const haloMargin = 3.5 / scale;
      ctx.beginPath();
      ctx.arc(node.x!, node.y!, r + haloMargin, 0, 2 * Math.PI, false);
      ctx.fillStyle = theme.accent;
      ctx.globalAlpha = 0.16;
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.beginPath();
      ctx.arc(node.x!, node.y!, r, 0, 2 * Math.PI, false);
      ctx.fillStyle = theme.accent;
      ctx.fill();
    } else {
      // Satellite node: solid circle dot with subtle hover halo
      if (isDirectHighlight || isNeighbor) {
        const haloMargin = (isDirectHighlight ? 3.0 : 2.2) / scale;
        ctx.beginPath();
        ctx.arc(node.x!, node.y!, r + haloMargin, 0, 2 * Math.PI, false);
        ctx.fillStyle = dotColor;
        ctx.globalAlpha = isDirectHighlight ? 0.12 : 0.06;
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      ctx.beginPath();
      ctx.arc(node.x!, node.y!, r, 0, 2 * Math.PI, false);
      ctx.fillStyle = dotColor;
      ctx.fill();
    }

    ctx.globalAlpha = 1;
  }

  /**
   * Renders labels for all nodes on top of the graph.
   */
  static renderLabels(
    ctx: CanvasRenderingContext2D, 
    globalScale: number, 
    theme: GraphTheme, 
    state: GraphState, 
    graphData: GraphData, 
    isMini: boolean,
    currentPath: string,
    mode?: GraphMode,
    modalLabels?: GraphLabelLayout
  ) {
    const scale = Math.max(globalScale, 0.2);
    const fontSize = BASE_FONT_SIZE / scale;
    ctx.textBaseline = 'middle';
    
    const backgroundNodes: GraphNode[] = [];
    const contextNodes: GraphNode[] = [];
    const labelCandidates: GraphNode[] = [];
    let hoveredNodeObj: GraphNode | null = null;

    const hasAnyHover = !!(state.hoveredNode || state.hoveredLink);
    const isLocalGraph = isMini || mode === 'local' || graphData.nodes.length <= 15;

    graphData.nodes.forEach(node => {
      if (node.x === undefined || node.y === undefined) return;

      const isHovered = node.id === state.hoveredNode;
      const isLinkEndpoint = state.hoveredLink ? (
        (typeof state.hoveredLink.source === 'object' ? state.hoveredLink.source.id : state.hoveredLink.source) === node.id ||
        (typeof state.hoveredLink.target === 'object' ? state.hoveredLink.target.id : state.hoveredLink.target) === node.id
      ) : false;
      const isNeighbor = state.hoveredNode ? state.neighbors.has(node.id) : false;
      const isCurrentPage = node.id === currentPath;

      let shouldShow = false;
      if (isLocalGraph) {
        shouldShow = true;
      } else {
        shouldShow = (isHovered || isLinkEndpoint || isNeighbor || isCurrentPage || globalScale > 1.15);
      }

      if (!shouldShow) return;
      if (modalLabels) labelCandidates.push(node);

      if (isHovered) {
        hoveredNodeObj = node;
      } else if (isLinkEndpoint || isNeighbor || isCurrentPage) {
        contextNodes.push(node);
      } else {
        backgroundNodes.push(node);
      }
    });

    if (modalLabels) {
      modalLabels.update(ctx, globalScale, graphData.nodes, labelCandidates, currentPath, FONT_FAMILY, fontSize);
    }

    const drawLabel = (node: GraphNode) => {
      if (modalLabels) {
        const label = modalLabels.get(node, globalScale, ctx);
        if (!label) return;
        ctx.textAlign = label.align;
        const lineHeight = (label.rect.bottom - label.rect.top) / label.lines.length;
        for (const [index, line] of label.lines.entries()) {
          ctx.fillText(line, label.x, label.rect.top + lineHeight * (index + 0.5));
        }
        return;
      }

      const { labelX, labelY, align } = GraphRenderer.getLabelLayout(node, globalScale, node.id === currentPath, isMini);
      ctx.textAlign = align;
      ctx.fillText(node.name, labelX, labelY);
    };

    // Layer 1: Background nodes (dimmed when something is hovered)
    ctx.save();
    ctx.globalAlpha = hasAnyHover ? 0.38 : 0.85;
    ctx.font = `${fontSize}px ${FONT_FAMILY}`;
    ctx.fillStyle = theme.nodeDefault;
    ctx.shadowColor = isMini ? theme.bg : theme.modalBg;
    ctx.shadowBlur = 4;

    for (const node of backgroundNodes) {
      drawLabel(node);
    }
    ctx.restore();

    // Layer 2: Context nodes (neighbors, link endpoints, and current page)
    ctx.save();
    for (const node of contextNodes) {
      const isCurrentPage = node.id === currentPath;
      const isLinkEndpoint = state.hoveredLink ? (
        (typeof state.hoveredLink.source === 'object' ? state.hoveredLink.source.id : state.hoveredLink.source) === node.id ||
        (typeof state.hoveredLink.target === 'object' ? state.hoveredLink.target.id : state.hoveredLink.target) === node.id
      ) : false;
      const isNeighbor = state.hoveredNode ? state.neighbors.has(node.id) : false;

      let isHighlighted = false;
      let alpha = 1.0;

      if (hasAnyHover) {
        if (isNeighbor || isLinkEndpoint) {
          isHighlighted = true;
          alpha = 1.0;
        } else if (isCurrentPage) {
          isHighlighted = false;
          alpha = 0.65;
        } else {
          alpha = 0.32;
        }
      } else {
        isHighlighted = isCurrentPage;
        alpha = isCurrentPage ? 1.0 : 0.85;
      }

      ctx.globalAlpha = alpha;
      ctx.font = `${isHighlighted ? '600 ' : ''}${fontSize}px ${FONT_FAMILY}`;
      ctx.fillStyle = isHighlighted ? theme.text : theme.nodeDefault;
      ctx.shadowColor = isMini ? theme.bg : theme.modalBg;
      ctx.shadowBlur = isHighlighted ? 6 : 3;
      drawLabel(node);
    }
    ctx.restore();

    // Layer 3: Hovered node (rendered last, always on top)
    if (hoveredNodeObj) {
      const node: GraphNode = hoveredNodeObj;
      const isCurrentPage = node.id === currentPath;
      const scale = Math.max(globalScale, 0.2);
      const { r } = GraphRenderer.getLabelLayout(node, scale, isCurrentPage, isMini);

      // Re-render hovered dot on top
      ctx.save();
      ctx.globalAlpha = 1.0;
      if (isCurrentPage) {
        const haloMargin = 4.0 / scale;
        ctx.beginPath();
        ctx.arc(node.x!, node.y!, r + haloMargin, 0, 2 * Math.PI, false);
        ctx.fillStyle = theme.accent;
        ctx.globalAlpha = 0.20;
        ctx.fill();

        ctx.globalAlpha = 1.0;
        ctx.beginPath();
        ctx.arc(node.x!, node.y!, r, 0, 2 * Math.PI, false);
        ctx.fillStyle = theme.accent;
        ctx.fill();
      } else {
        const haloMargin = 3.0 / scale;
        ctx.beginPath();
        ctx.arc(node.x!, node.y!, r + haloMargin, 0, 2 * Math.PI, false);
        ctx.fillStyle = theme.nodeHover;
        ctx.globalAlpha = 0.12;
        ctx.fill();

        ctx.globalAlpha = 1.0;
        ctx.beginPath();
        ctx.arc(node.x!, node.y!, r, 0, 2 * Math.PI, false);
        ctx.fillStyle = theme.nodeHover;
        ctx.fill();
      }
      ctx.restore();

      // Bold single-line label for hovered node
      ctx.save();
      ctx.globalAlpha = 1.0;
      ctx.font = `700 ${fontSize}px ${FONT_FAMILY}`;
      ctx.fillStyle = theme.text;
      ctx.shadowColor = isMini ? theme.bg : theme.modalBg;
      ctx.shadowBlur = 8;
      drawLabel(node);
      ctx.restore();
    }
  }

  /**
   * Calculates the color for a link based on the current state.
   */
  static getLinkColor(link: GraphLink, theme: GraphTheme, state: GraphState): string {
    const sourceId = typeof link.source === 'object' ? link.source.id : link.source;
    const targetId = typeof link.target === 'object' ? link.target.id : link.target;
    
    // 1. Direct hover on a link
    if (state.hoveredLink) {
      const hSourceId = typeof state.hoveredLink.source === 'object' ? state.hoveredLink.source.id : state.hoveredLink.source;
      const hTargetId = typeof state.hoveredLink.target === 'object' ? state.hoveredLink.target.id : state.hoveredLink.target;
      const isThisLink = (sourceId === hSourceId && targetId === hTargetId) || (sourceId === hTargetId && targetId === hSourceId);
      return isThisLink ? theme.linkHover : 'rgba(0,0,0,0)';
    }

    // 2. Hover on a node
    if (state.hoveredNode) {
      if (sourceId === state.hoveredNode || targetId === state.hoveredNode) {
        return theme.linkHover;
      }
      return 'rgba(0,0,0,0)';
    }
    
    return theme.linkDefault;
  }

  /**
   * Calculates the width for a link based on the current state.
   */
  static getLinkWidth(link: GraphLink, state: GraphState, isMini: boolean): number {
    const sourceId = typeof link.source === 'object' ? link.source.id : link.source;
    const targetId = typeof link.target === 'object' ? link.target.id : link.target;
    
    // 1. Direct hover on a link
    if (state.hoveredLink) {
      const hSourceId = typeof state.hoveredLink.source === 'object' ? state.hoveredLink.source.id : state.hoveredLink.source;
      const hTargetId = typeof state.hoveredLink.target === 'object' ? state.hoveredLink.target.id : state.hoveredLink.target;
      const isThisLink = (sourceId === hSourceId && targetId === hTargetId) || (sourceId === hTargetId && targetId === hSourceId);
      return isThisLink ? (isMini ? 1.0 : 1.2) : 0.5;
    }

    // 2. Hover on a node
    if (state.hoveredNode) {
      const isRelated = sourceId === state.hoveredNode || targetId === state.hoveredNode;
      return isRelated ? (isMini ? 1.0 : 1.2) : 0.5;
    }

    // Default visible wire width
    return isMini ? 0.6 : 0.75;
  }
}
