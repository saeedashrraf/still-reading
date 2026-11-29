/* Small helpers every part of the Claude version uses: the core, the sample text, $ for elements by id, HTML
 * escaping, the clock (window.__srNow in tests), reduced motion, plurals, seconds, clamp and inline Markdown.
 * Imported by nearly every module in src/app. */
import SRCore from '../core/index.js';
import SRSample from './sample.js';

/** The core: the text cutting, the tracker and the other pure logic in src/core. */
export const core = SRCore;
/** The built-in text: { title, text }. */
export const Sample = SRSample;
/** The core's tuning values (prior pace, the off-pace threshold and the like). */
export const DEFAULTS = core.DEFAULTS;
/**
 * The page element with this id.
 * @param {string} id
 * @returns {HTMLElement|null}
 */
export const $ = (id) => document.getElementById(id);
/**
 * Text made safe to put inside HTML, attributes included.
 * @param {*} s any value; it is turned into a string first
 * @returns {string}
 */
export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/**
 * The time now in milliseconds, for timing chunks. Tests replace it through window.__srNow.
 * @returns {number}
 */
export const clock = () => (typeof window.__srNow === 'function' ? window.__srNow() : performance.now());
/**
 * Whether the device asks for less motion.
 * @returns {boolean}
 */
export const reduceMotion = () =>
  !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
/**
 * The singular or plural word for a count.
 * @param {number} n
 * @param {string} one the word for exactly one
 * @param {string} many the word for any other count
 * @returns {string}
 */
export const plural = (n, one, many) => (n === 1 ? one : many);
/**
 * Seconds for showing: one decimal below ten seconds, whole seconds above, with " s".
 * @param {number} s seconds
 * @returns {string} for example "4.2 s" or "17 s"
 */
export const fmtS = (s) => (s < 9.95 ? s.toFixed(1) : String(Math.round(s))) + ' s';
/**
 * The number kept between two bounds.
 * @param {number} x
 * @param {number} lo the smallest allowed
 * @param {number} hi the largest allowed
 * @returns {number}
 */
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/**
 * Text as HTML with Markdown's bold, italics and inline code; everything else is escaped and shown as written.
 * @param {string} t
 * @returns {string} HTML
 */
export function inlineHTML(t) {
  let h = esc(t);
  h = h.replace(/`([^`]+)`/g, '<code>$1</code>');
  h = h.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_]+)__/g, '<strong>$1</strong>');
  h = h.replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,;:!?]|$)/g, '$1<em>$2</em>');
  return h.replace(/\*\*/g, '');
}
