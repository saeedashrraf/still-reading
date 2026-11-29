// Checks the notes file: its exact name (date and slug of the title) and its exact Markdown, for one reading and
// for all of them.
'use strict';
const assert = require('node:assert/strict');
const { test } = require('../helpers/core-test.js');
const core = require('../helpers/core.js');

module.exports = () => {
  test('notes: file name and Markdown are exact', () => {
    const ms = new Date(2026, 10, 22, 9, 30).getTime();
    assert.equal(
      core.notesFilename('Why does bread go stale faster in the fridge?', ms),
      'notes-2026-11-22-why-does-bread-go-stale-faster-in-the-fr.md',
    );
    assert.equal(core.notesFilename('', ms), 'notes-2026-11-22-reading.md');
    assert.equal(core.notesFilename('Ünïcödé ßtraße — test!', ms), 'notes-2026-11-22-unicode-tra-e-test.md');
    const notes = [
      {
        id: 'a1-3',
        t: ms,
        title: 'Bread',
        si: 3,
        src: 'It runs fastest just above freezing.',
        note: 'Starch hardens fastest just above freezing.',
      },
      { id: 'a1-7', t: ms, title: 'Bread', si: 7, src: 'Freeze what you will not eat soon.', note: '' },
    ];
    assert.equal(
      core.notesMarkdown('Bread', ms, notes),
      '# Notes: Bread\n\n2026-11-22, 2 notes\n\n- Starch hardens fastest just above freezing.\n  > It runs fastest just above freezing.\n- Freeze what you will not eat soon.\n',
    );
    const all = core.allNotesMarkdown(
      notes.concat([{ id: 'b2-0', t: ms, title: 'Sky', si: 0, src: 'Blue light scatters most.', note: '' }]),
    );
    assert.equal(
      all,
      '# All reading notes\n\n## Bread (2026-11-22)\n\n- Starch hardens fastest just above freezing.\n  > It runs fastest just above freezing.\n- Freeze what you will not eat soon.\n\n## Sky (2026-11-22)\n\n- Blue light scatters most.\n',
    );
  });
};
