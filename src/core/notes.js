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

// A slug longer than this many characters is cut: the file name stays readable.
const SLUG_MAX = 40;

const pad2 = (n) => String(n).padStart(2, '0');
/**
 * The local date as YYYY-MM-DD.
 * @param {number} ms milliseconds since 1970
 * @returns {string}
 */
function dayStamp(ms) {
  const date = new Date(ms);
  return date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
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
      .slice(0, SLUG_MAX)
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
function noteLines(note) {
  const out = ['- ' + (note.note || note.src)];
  if (note.note) out.push('  > ' + note.src);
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
  for (const note of notes) lines.push(...noteLines(note));
  return lines.join('\n') + '\n';
}

/**
 * Every note as one Markdown file, a section for each reading in the order they first appear.
 * @param {Note[]} notes
 * @returns {string}
 */
function allNotesMarkdown(notes) {
  const groups = [];
  const byReading = new Map();
  for (const note of notes) {
    const reading = String(note.id).replace(/-\d+$/, '');
    if (!byReading.has(reading)) {
      byReading.set(reading, { title: note.title, t: note.t, items: [] });
      groups.push(byReading.get(reading));
    }
    byReading.get(reading).items.push(note);
  }
  const lines = ['# All reading notes'];
  for (const group of groups) {
    lines.push('', '## ' + (group.title || 'Reading') + ' (' + dayStamp(group.t) + ')', '');
    for (const note of group.items) lines.push(...noteLines(note));
  }
  return lines.join('\n') + '\n';
}

export { dayStamp, slug, notesFilename, notesMarkdown, allNotesMarkdown };
