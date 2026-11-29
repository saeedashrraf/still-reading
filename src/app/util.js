/* Small helpers every part of the Claude version uses: the core, the sample text, $ for elements by id, HTML
 * escaping, the clock (window.__srNow in tests), reduced motion, plurals, seconds, clamp and inline Markdown.
 * Imported by nearly every module in src/app. */
import SRCore from '../core/index.js';
import SRSample from './sample.js';

export const core = SRCore;
export const Sample = SRSample;
export const DEFAULTS = core.DEFAULTS;
export const $ = (id) => document.getElementById(id);
export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const clock = () => (typeof window.__srNow === 'function' ? window.__srNow() : performance.now());
export const reduceMotion = () =>
  !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
export const plural = (n, one, many) => (n === 1 ? one : many);
export const fmtS = (s) => (s < 9.95 ? s.toFixed(1) : String(Math.round(s))) + ' s';
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// Bold, italics and inline code from Markdown; everything else is shown as written.
export function inlineHTML(t) {
  let h = esc(t);
  h = h.replace(/`([^`]+)`/g, '<code>$1</code>');
  h = h.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_]+)__/g, '<strong>$1</strong>');
  h = h.replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');
  return h.replace(/\*\*/g, '');
}
