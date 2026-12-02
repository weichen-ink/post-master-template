import type { GraphNode } from './types';

interface Point { x: number; y: number }
interface Rect { left: number; right: number; top: number; bottom: number }
interface Placement {
  dx: number;
  dy: number;
  width: number;
  height: number;
  lines: string[];
  align: CanvasTextAlign;
}

const directions = Array.from({ length: 8 }, (_, index) => {
  const angle = index * Math.PI / 4;
  return { x: Math.cos(angle), y: Math.sin(angle) };
});
const words = new Intl.Segmenter(undefined, { granularity: 'word' });
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function wrapTitle(title: string, limit: number, measure: (text: string) => number): string[] {
  if (measure(title) <= limit) return [title];

  const lines: string[] = [];
  let line = '';
  const append = (part: string) => {
    if (line && measure((line + part).trimEnd()) > limit) {
      lines.push(line.trimEnd());
      line = part.trimStart();
    } else {
      line += part;
    }
  };

  for (const { segment } of words.segment(title)) {
    if (measure(segment.trimEnd()) <= limit) {
      append(segment);
    } else {
      for (const glyph of graphemes.segment(segment)) append(glyph.segment);
    }
  }
  if (line.trimEnd()) lines.push(line.trimEnd());
  return lines;
}

function bounds(label: Placement, node: Point, scale: number): Rect {
  const x = node.x + label.dx / scale;
  const y = node.y + label.dy / scale;
  const width = label.width / scale;
  const left = label.align === 'left' ? x : x - width / (label.align === 'center' ? 2 : 1);
  const halfHeight = label.height / scale / 2;
  return { left, right: left + width, top: y - halfHeight, bottom: y + halfHeight };
}

function intersection(a: Rect, b: Rect, gap = 0): number {
  return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left) + gap)
    * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) + gap);
}

const area = (rect: Rect) => (rect.right - rect.left) * (rect.bottom - rect.top);
const isInside = (a: Rect, b: Rect) =>
  a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;

export class GraphLabelLayout {
  private labels = new Map<string, Placement>();
  private lastPoints = new Map<string, Point>();
  private lastView: Rect | null = null;
  private lastScale = 1;
  private lastKey = '';

  update(
    ctx: CanvasRenderingContext2D,
    scale: number,
    nodes: GraphNode[],
    candidates: GraphNode[],
    currentId: string,
    font: string,
    fontSize: number
  ): void {
    const { a, e, f } = ctx.getTransform();
    if (a <= 0) return;
    const inset = 9 / scale;
    const view = {
      left: -e / a + inset, right: (ctx.canvas.width - e) / a - inset,
      top: -f / a + inset, bottom: (ctx.canvas.height - f) / a - inset,
    };
    const screenWidth = (view.right - view.left) * scale;
    if (screenWidth < 16 || (view.bottom - view.top) * scale < 16) {
      this.labels.clear();
      this.lastView = null;
      return;
    }

    const moving = candidates.some(node => {
      const previous = this.lastPoints.get(node.id);
      return !previous || Math.hypot(node.x! - previous.x, node.y! - previous.y) * scale > 12;
    });
    const key = candidates.map(node => node.id).join('\n');
    const previousView = this.lastView;
    if (previousView && key === this.lastKey && !moving &&
        Math.abs(Math.log(scale / this.lastScale)) < 0.06 &&
        (['left', 'right', 'top', 'bottom'] as const).every(edge => Math.abs(view[edge] - previousView[edge]) * scale < 10)) {
      return;
    }

    const previousLabels = this.labels;
    this.labels = new Map();
    this.lastPoints = new Map(candidates.map(node => [node.id, { x: node.x!, y: node.y! }]));
    this.lastView = view;
    this.lastScale = scale;
    this.lastKey = key;

    ctx.save();
    // Reserve room for the bold weight used during hover.
    ctx.font = '700 ' + fontSize + 'px ' + font;
    const widths = new Map<string, number>();
    const measure = (value: string) => {
      let width = widths.get(value);
      if (width === undefined) {
        width = ctx.measureText(value).width * scale;
        widths.set(value, width);
      }
      return width;
    };
    const center = nodes.find(node => node.id === currentId);
    const dots = nodes.flatMap(node => {
      if (node.x === undefined || node.y === undefined) return [];
      const radius = (node.id === currentId ? 9 : 5) / scale;
      const rect = { left: node.x - radius, right: node.x + radius, top: node.y - radius, bottom: node.y + radius };
      return intersection(view, rect) ? [{ id: node.id, rect }] : [];
    });
    const visible = candidates
      .filter(node => node.name && node.x! >= view.left && node.x! <= view.right && node.y! >= view.top && node.y! <= view.bottom)
      .map(node => ({ node, width: measure(node.name) }))
      .filter(({ width }) => width > 0)
      .sort((a, b) => Number(b.node.id === currentId) - Number(a.node.id === currentId)
        || Number(previousLabels.has(b.node.id)) - Number(previousLabels.has(a.node.id))
        || b.width - a.width);
    const occupied: Array<{ rect: Rect; current: boolean }> = [];
    const lineHeight = fontSize * scale * 1.22;

    for (const { node, width } of visible) {
      const point = { x: node.x!, y: node.y! };
      const current = node.id === currentId;
      const angle = Math.atan2(point.y - (center?.y ?? 0), point.x - (center?.x ?? 0));
      const blocks = new Map<string, { lines: string[]; width: number; height: number }>();
      for (const maxWidth of [screenWidth, 0.65 * screenWidth, 0.45 * screenWidth, 0.32 * screenWidth]) {
        const lines = wrapTitle(node.name, maxWidth, measure);
        blocks.set(lines.join('\n'), {
          lines,
          width: Math.max(...lines.map(measure)),
          height: lineHeight * lines.length,
        });
      }

      let best: { label: Placement; rect: Rect; cost: number } | undefined;
      const previous = previousLabels.get(node.id);
      for (const direction of directions) {
        const horizontal = Math.abs(direction.x);
        const align = horizontal < 0.4 ? 'center' : direction.x > 0 ? 'left' : 'right';
        const radial = current ? -direction.y : direction.x * Math.cos(angle) + direction.y * Math.sin(angle);
        for (const offset of [0, 12, 24]) {
          for (const block of blocks.values()) {
            const label: Placement = {
              ...block, align,
              dx: direction.x * (11 + offset),
              dy: direction.y * (16 + offset + (block.height - lineHeight) / 2),
            };
            const rect = bounds(label, point, scale);
            if (!isInside(rect, view)) continue;
            const labelArea = area(rect);
            let cost = (1 - radial) * 5 + offset * 0.28 + (block.lines.length - 1) * (current ? 3 : 2);
            if (width > 150 && !current) cost += (1 - horizontal) * 4;
            if (previous && (label.dx !== previous.dx || label.dy !== previous.dy)) cost += 2.5;
            for (const other of occupied) {
              const coverage = intersection(rect, other.rect, 2 / scale) / Math.min(labelArea, area(other.rect));
              cost += (other.current ? 210 : 120) * coverage ** 2;
            }
            for (const dot of dots) {
              if (dot.id !== node.id && intersection(rect, dot.rect) > labelArea * 0.002) cost += 22;
            }
            if (!best || cost < best.cost) best = { label, rect, cost };
          }
        }
      }

      if (best && (current || best.cost < 52)) {
        this.labels.set(node.id, best.label);
        occupied.push({ rect: best.rect, current });
      }
    }
    ctx.restore();
  }

  get(node: GraphNode, scale: number, ctx: CanvasRenderingContext2D) {
    const label = this.labels.get(node.id);
    if (!label || node.x === undefined || node.y === undefined) return;
    const { a, e, f } = ctx.getTransform();
    if (a <= 0) return;
    const rect = bounds(label, { x: node.x, y: node.y }, scale);
    if (rect.left * a + e < 0 || rect.right * a + e > ctx.canvas.width ||
        rect.top * a + f < 0 || rect.bottom * a + f > ctx.canvas.height) return;
    return { lines: label.lines, align: label.align, rect, x: node.x + label.dx / scale };
  }
}
