// A figure Claude was asked to draw for a sentence, checked and cleaned before anything is drawn.
// Used by the Claude version's figure help (in Help). Claude's answer is not trusted: every text is cut to a
// length the page can show, and a Mermaid diagram that could style, link or run script is refused.

/**
 * The figure in Claude's answer, or null when there is none worth drawing. The answer holds one JSON object
 * (anything around it is ignored); only a known kind with enough in it is kept.
 * @param {string} raw Claude's answer
 * @returns {null | { kind: 'none', why: string }
 *   | { kind: 'flow', title: string, items: Array<{ label: string, note: string }> }
 *   | { kind: 'parts', title: string, whole: string, items: Array<{ label: string, note: string }> }
 *   | { kind: 'diagram', title: string, code: string, type: string }
 *   | { kind: 'table', title: string, columns: string[], rows: string[][] }
 *   | { kind: 'bars', title: string, unit: string, items: Array<{ label: string, value: number }> }
 *   | { kind: 'compare', title: string, sides: Array<{ title: string, points: string[] }> }}
 *   'none' is Claude saying why the sentence has no figure; type is the diagram's kind ('flowchart', 'pie')
 */
function parseFigure(raw) {
  if (typeof raw !== 'string') return null;
  const a = raw.indexOf('{');
  const b = raw.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  let o;
  try {
    o = JSON.parse(raw.slice(a, b + 1));
  } catch (e) {
    return null;
  }
  if (!o || typeof o !== 'object') return null;
  // a text on one line, at most n characters; '' for anything that is not a string
  const str = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
  const title = str(o.title, 80);
  if (o.kind === 'none') return { kind: 'none', why: str(o.why, 200) };
  if (o.kind === 'flow' || o.kind === 'parts') {
    const items = (Array.isArray(o.items) ? o.items : [])
      .map((x) =>
        typeof x === 'string'
          ? { label: str(x, 60), note: '' }
          : x && typeof x === 'object'
            ? { label: str(x.label, 60), note: str(x.note, 110) }
            : null,
      )
      .filter((x) => x && x.label)
      .slice(0, 6);
    if (items.length < 2) return null;
    if (o.kind === 'flow') return { kind: 'flow', title, items };
    const whole = str(o.whole, 60) || title;
    return whole ? { kind: 'parts', title, whole, items } : null;
  }
  if (o.kind === 'diagram') {
    // Mermaid text. Only known kinds of diagram, and nothing that styles, links or scripts.
    const code = String(typeof o.code === 'string' ? o.code : '')
      .replace(/\r/g, '')
      .split('\n')
      .filter((ln) => !/^\s*%%/.test(ln) && !/^\s*(click|href|link|style|classDef|linkStyle)\b/i.test(ln))
      .join('\n')
      .trim()
      .slice(0, 4000);
    const head =
      /^(sequenceDiagram|classDiagram|flowchart\s+(TD|TB|BT|LR|RL)|graph\s+(TD|TB|BT|LR|RL)|stateDiagram(-v2)?|erDiagram|mindmap|timeline|journey|gantt|pie|quadrantChart|xychart-beta|gitGraph|requirementDiagram|C4(Context|Container|Component)|sankey-beta|architecture-beta|block-beta|kanban|radar-beta|treemap-beta)(?![\w-])/.exec(
        code,
      );
    if (
      !head ||
      code.split('\n').length < 2 ||
      /<\s*(script|img|iframe|a\b|svg|foreignObject)|javascript:|\bon(click|load|error|mouse\w+|focus)\s*=/i.test(code)
    )
      return null;
    return { kind: 'diagram', title, code, type: head[1].split(/\s|-/)[0] };
  }
  if (o.kind === 'table') {
    const columns = (Array.isArray(o.columns) ? o.columns : [])
      .map((c) => str(String(c), 40))
      .filter(Boolean)
      .slice(0, 5);
    const rows = (Array.isArray(o.rows) ? o.rows : [])
      .filter((r) => Array.isArray(r))
      .map((r) => columns.map((_, k) => str(r[k] === undefined || r[k] === null ? '' : String(r[k]), 90)))
      .filter((r) => r.some(Boolean))
      .slice(0, 8);
    return columns.length >= 2 && rows.length >= 1 ? { kind: 'table', title, columns, rows } : null;
  }
  if (o.kind === 'bars') {
    const items = (Array.isArray(o.items) ? o.items : [])
      .map((x) =>
        x && typeof x === 'object'
          ? { label: str(x.label, 40), value: typeof x.value === 'number' ? x.value : Number.NaN }
          : null,
      )
      .filter((x) => x && x.label && Number.isFinite(x.value) && x.value >= 0)
      .slice(0, 8);
    return items.length >= 2 && items.some((x) => x.value > 0)
      ? { kind: 'bars', title, unit: str(o.unit, 16), items }
      : null;
  }
  if (o.kind === 'compare') {
    const sides = (Array.isArray(o.sides) ? o.sides : [])
      .map((x) =>
        x && typeof x === 'object'
          ? {
              title: str(x.title, 40),
              points: (Array.isArray(x.points) ? x.points : [])
                .map((p) => str(p, 90))
                .filter(Boolean)
                .slice(0, 4),
            }
          : null,
      )
      .filter((x) => x && x.title && x.points.length);
    return sides.length === 2 ? { kind: 'compare', title, sides } : null;
  }
  return null;
}

export { parseFigure };
