// The moving map that links a note to its topics.

import { Platform } from 'obsidian';
import { calm } from './library';
import type { Topic } from './types';

interface Spot { button: HTMLElement; line: SVGElement; pulse: SVGElement; i: number; x: number; y: number; w?: number; h?: number }

const FRAME = Platform.isMobile ? 45 : 12; // the shortest time between drawings, in milliseconds

export class TopicMap {
  el: HTMLElement;
  live: boolean;
  covered: () => boolean;
  last: number;
  svg: SVGElement;
  core: HTMLElement;
  nodes: Spot[];
  seen: IntersectionObserver;
  sized: ResizeObserver;
  frame: number;
  size: number[];

  constructor(el: HTMLElement, label: string, topics: Topic[], onPick: (topic: Topic) => void, covered: () => boolean) {
    const spots = [[0.27, 0.12], [0.82, 0.2], [0.12, 0.5], [0.68, 0.93], [0.24, 0.77], [0.88, 0.56]];
    this.el = el;
    this.live = true;
    this.covered = covered;
    this.last = 0;
    this.svg = el.createSvg('svg', { attr: { 'aria-hidden': 'true' } });
    this.core = el.createDiv({ cls: 'sh-core', text: label });
    this.nodes = topics.map((t, i) => {
      const button = el.createEl('button', { text: t.name });
      button.addEventListener('click', () => onPick(t));
      const line = this.svg.createSvg('path');
      const pulse = this.svg.createSvg('path', { cls: 'sh-pulse' });
      pulse.style.animationDelay = `${-i * 0.8}s`;
      return { button, line, pulse, i, x: spots[i][0], y: spots[i][1] };
    });
    this.seen = new IntersectionObserver((r) => {
      this.live = r[0].isIntersecting;
      if (this.live) this.start();
    });
    this.seen.observe(el);
    this.sized = new ResizeObserver(() => {
      this.measure();
      this.draw(performance.now());
    });
    [el, ...this.nodes.map((n) => n.button)].forEach((part) => this.sized.observe(part));
  }

  start() {
    if (!this.frame) this.frame = window.requestAnimationFrame((t) => this.step(t));
  }

  step(t: number) {
    this.frame = 0;
    if (t - this.last > FRAME) {
      this.last = t;
      const covered = this.covered();
      this.el.toggleClass('sh-still', covered);
      if (!covered) this.draw(t);
    }
    if (this.live && !calm()) this.start();
  }

  /** Sizes are read here and not while drawing, because reading them makes the browser lay the page out again. */
  measure() {
    this.size = [this.el.clientWidth, this.el.clientHeight];
    this.nodes.forEach((n) => { n.w = n.button.offsetWidth; n.h = n.button.offsetHeight; });
  }

  draw(t: number) {
    if (!this.size || !this.size[0]) return;
    const [w, h] = this.size;
    const cx = w / 2;
    const cy = h / 2;
    this.core.style.transform = `translate(${cx - 38}px, ${cy - 38}px)`;
    for (const n of this.nodes) {
      const half = n.w / 2;
      const x = Math.max(half, Math.min(w - half, n.x * w + Math.sin(t / 1700 + n.i * 2) * 9));
      const y = n.y * h + Math.cos(t / 2100 + n.i * 1.7) * 9;
      n.button.style.transform = `translate(${x - half}px, ${y - n.h / 2}px)`;
      const d = `M${cx} ${cy}Q${(cx + x) / 2 + (y - cy) * 0.18} ${(cy + y) / 2 - (x - cx) * 0.18} ${x} ${y}`;
      n.line.setAttribute('d', d);
      n.pulse.setAttribute('d', d);
    }
  }

  stop() {
    this.live = false;
    window.cancelAnimationFrame(this.frame);
    this.seen.disconnect();
    this.sized.disconnect();
  }
}
