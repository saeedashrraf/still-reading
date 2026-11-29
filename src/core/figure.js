// A figure Claude was asked to draw for a sentence, checked and cleaned before anything is drawn.
// Used by the Claude version's figure help (in Help). Claude's answer is not trusted: every text is cut to a
// length the page can show, and a Mermaid diagram that could style, link or run script is refused.

// What the figure sheet has room for: texts in characters, lists in entries. Longer texts are cut, extra entries
// dropped.
const MAX = {
  title: 80,
  why: 200,
  label: 60,
  note: 110,
  items: 6,
  code: 4000,
  column: 40,
  columns: 5,
  cell: 90,
  rows: 8,
  barLabel: 40,
  bars: 8,
  unit: 16,
  sideTitle: 40,
  point: 90,
  points: 4,
};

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
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let parsed;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch (e) {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  // a text on one line, at most n characters; '' for anything that is not a string
  const str = (v, n) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
  const title = str(parsed.title, MAX.title);
  if (parsed.kind === 'none') return { kind: 'none', why: str(parsed.why, MAX.why) };
  if (parsed.kind === 'flow' || parsed.kind === 'parts') {
    const items = (Array.isArray(parsed.items) ? parsed.items : [])
      .map((x) =>
        typeof x === 'string'
          ? { label: str(x, MAX.label), note: '' }
          : x && typeof x === 'object'
            ? { label: str(x.label, MAX.label), note: str(x.note, MAX.note) }
            : null,
      )
      .filter((x) => x && x.label)
      .slice(0, MAX.items);
    if (items.length < 2) return null;
    if (parsed.kind === 'flow') return { kind: 'flow', title, items };
    const whole = str(parsed.whole, MAX.label) || title;
    return whole ? { kind: 'parts', title, whole, items } : null;
  }
  if (parsed.kind === 'diagram') {
    // Mermaid text. Only known kinds of diagram, and nothing that styles, links or scripts.
    const code = String(typeof parsed.code === 'string' ? parsed.code : '')
      .replace(/\r/g, '')
      .split('\n')
      .filter((ln) => !/^\s*%%/.test(ln) && !/^\s*(click|href|link|style|classDef|linkStyle)\b/i.test(ln))
      .join('\n')
      .trim()
      .slice(0, MAX.code);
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
  if (parsed.kind === 'table') {
    const columns = (Array.isArray(parsed.columns) ? parsed.columns : [])
      .map((c) => str(String(c), MAX.column))
      .filter(Boolean)
      .slice(0, MAX.columns);
    const rows = (Array.isArray(parsed.rows) ? parsed.rows : [])
      .filter((row) => Array.isArray(row))
      .map((row) => columns.map((_, k) => str(row[k] === undefined || row[k] === null ? '' : String(row[k]), MAX.cell)))
      .filter((row) => row.some(Boolean))
      .slice(0, MAX.rows);
    return columns.length >= 2 && rows.length >= 1 ? { kind: 'table', title, columns, rows } : null;
  }
  if (parsed.kind === 'bars') {
    const items = (Array.isArray(parsed.items) ? parsed.items : [])
      .map((x) =>
        x && typeof x === 'object'
          ? { label: str(x.label, MAX.barLabel), value: typeof x.value === 'number' ? x.value : Number.NaN }
          : null,
      )
      .filter((x) => x && x.label && Number.isFinite(x.value) && x.value >= 0)
      .slice(0, MAX.bars);
    return items.length >= 2 && items.some((x) => x.value > 0)
      ? { kind: 'bars', title, unit: str(parsed.unit, MAX.unit), items }
      : null;
  }
  if (parsed.kind === 'compare') {
    const sides = (Array.isArray(parsed.sides) ? parsed.sides : [])
      .map((x) =>
        x && typeof x === 'object'
          ? {
              title: str(x.title, MAX.sideTitle),
              points: (Array.isArray(x.points) ? x.points : [])
                .map((p) => str(p, MAX.point))
                .filter(Boolean)
                .slice(0, MAX.points),
            }
          : null,
      )
      .filter((x) => x && x.title && x.points.length);
    return sides.length === 2 ? { kind: 'compare', title, sides } : null;
  }
  return null;
}

export { parseFigure };
