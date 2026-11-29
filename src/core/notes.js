// Notes: the sentences a reader marked, as a Markdown file, and the file's name.
// Used by the programs' notes views and downloads.

/**
 * @typedef {object} Note one marked sentence
 * @property {string} id the reading's id, then "-" and a number: notes of one reading share what comes before it
 * @property {number} t when the reading took place, in milliseconds since 1970
 * @property {string} title the reading's title
 * @property {string} src the sentence marked
 * @property {string} [note] the note Claude wrote for it, if any
 */

const pad2 = (n) => String(n).padStart(2, '0');
/**
 * The local date as YYYY-MM-DD.
 * @param {number} ms milliseconds since 1970
 * @returns {string}
 */
function dayStamp(ms) {
  const d = new Date(ms);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
/**
 * A title as a file-name part: lower case, accents dropped, anything else between letters and digits a hyphen,
 * at most 40 characters; 'reading' when nothing is left.
 * @param {string} text
 * @returns {string}
 */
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
/**
 * The file name of one reading's notes: notes-<date>-<title>.md.
 * @param {string} title
 * @param {number} ms when the reading took place
 * @returns {string}
 */
const notesFilename = (title, ms) => 'notes-' + dayStamp(ms) + '-' + slug(title) + '.md';
// A note as Markdown lines: the note, with the sentence quoted under it; or the sentence alone.
function noteLines(n) {
  const out = ['- ' + (n.note || n.src)];
  if (n.note) out.push('  > ' + n.src);
  return out;
}
/**
 * One reading's notes as a Markdown file.
 * @param {string} title
 * @param {number} ms when the reading took place
 * @param {Note[]} notes
 * @returns {string}
 */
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
/**
 * Every note as one Markdown file, a section for each reading in the order they first appear.
 * @param {Note[]} notes
 * @returns {string}
 */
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
