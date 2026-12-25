// The small analog clock beside the vault's name. Its colors come from the theme's accent.

/** Draws the clock and returns the function that moves its hands to the time now. */
export function drawClock(parent: HTMLElement) {
  const svg = parent.createSvg('svg', { cls: 'sh-clock', attr: { viewBox: '-50 -50 100 100', 'aria-hidden': 'true' } });
  svg.createSvg('circle', { attr: { r: 47 } });
  [0, 90, 180, 270].forEach((at) => svg.createSvg('line', { cls: 'sh-mark', attr: { y1: -38, y2: -35, transform: `rotate(${at})` } }));
  const hours = svg.createSvg('line', { attr: { y2: -20 } });
  const minutes = svg.createSvg('line', { attr: { y2: -31 } });
  const tick = () => {
    const now = new Date();
    const minute = now.getMinutes() + now.getSeconds() / 60;
    hours.setAttribute('transform', `rotate(${(now.getHours() % 12) * 30 + minute / 2})`);
    minutes.setAttribute('transform', `rotate(${minute * 6})`);
  };
  tick();
  return tick;
}
