// Notes: the sentences a reader marked, as a Markdown file, and the file's name.
// Used by the programs' notes views and downloads.

/* ------------------------------------------------------------------ *
 * Notes: marked sentences as a Markdown file
 * ------------------------------------------------------------------ */

const pad2 = (n) => String(n).padStart(2, '0');
function dayStamp(ms) {
  const d = new Date(ms);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function slug(text) {
  return (
    String(text || '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40)
      .replace(/-+$/, '') || 'reading'
  );
}
const notesFilename = (title, ms) => 'notes-' + dayStamp(ms) + '-' + slug(title) + '.md';
function noteLines(n) {
  const out = ['- ' + (n.note || n.src)];
  if (n.note) out.push('  > ' + n.src);
  return out;
}
function notesMarkdown(title, ms, notes) {
  const lines = [
    '# Notes: ' + (title || 'Reading'),
    '',
    dayStamp(ms) + ', ' + notes.length + (notes.length === 1 ? ' note' : ' notes'),
    '',
  ];
  for (const n of notes) lines.push(...noteLines(n));
  return lines.join('\n') + '\n';
}
function allNotesMarkdown(notes) {
  const groups = [];
  const by = new Map();
  for (const n of notes) {
    const k = String(n.id).replace(/-\d+$/, '');
    if (!by.has(k)) {
      by.set(k, { title: n.title, t: n.t, items: [] });
      groups.push(by.get(k));
    }
    by.get(k).items.push(n);
  }
  const lines = ['# All reading notes'];
  for (const g of groups) {
    lines.push('', '## ' + (g.title || 'Reading') + ' (' + dayStamp(g.t) + ')', '');
    for (const n of g.items) lines.push(...noteLines(n));
  }
  return lines.join('\n') + '\n';
}

export { dayStamp, slug, notesFilename, notesMarkdown, allNotesMarkdown };
