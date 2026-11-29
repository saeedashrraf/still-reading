/* Diagrams: the diagram library (mermaid.min.js, copied beside the page by the build), and drawing Mermaid code
 * in the sheet's colours. The library is large, so it is fetched only when a diagram is first drawn.
 * Used by the Draw sheet (help/figure.js). */

let mermaidReady = null;
// the note colours: the yellow and dark ink of the sheet's main button, the same in every theme
const NOTE_FILL = '#FFE14D';
const NOTE_INK = '#15181D';
const FONT_SIZE = '15px';
let figCount = 0;
// the library, loading it the first time; a failed load is tried again next time
function loadMermaid() {
  if (!mermaidReady) {
    mermaidReady = new Promise((done, fail) => {
      if (window.mermaid) return done(window.mermaid);
      const script = document.createElement('script');
      script.src = new URL('mermaid.min.js', document.baseURI).href;
      script.onload = () => (window.mermaid ? done(window.mermaid) : fail(new Error('no library')));
      script.onerror = () => {
        mermaidReady = null;
        fail(new Error('The diagram library did not load.'));
      };
      document.head.appendChild(script);
    });
  }
  return mermaidReady;
}
/**
 * Draw Mermaid code as SVG in the sheet's colours.
 * @param {string} code the diagram, in Mermaid's syntax
 * @returns {Promise<string>} the SVG markup; rejects when the library does not load or the code does not parse
 */
export async function drawDiagram(code) {
  const mermaid = await loadMermaid();
  // the sheet wears the colours the other way round, so they are read from the sheet's card
  const css = getComputedStyle(document.querySelector('#sheet .sheet-card') || document.documentElement);
  const v = (name) => css.getPropertyValue(name).trim();
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    fontFamily: v('--font-ui'),
    themeVariables: {
      primaryColor: v('--surface'),
      primaryTextColor: v('--ink'),
      primaryBorderColor: v('--ink'),
      lineColor: v('--ink'),
      secondaryColor: v('--paper'),
      tertiaryColor: v('--paper'),
      textColor: v('--ink'),
      mainBkg: v('--surface'),
      noteBkgColor: NOTE_FILL,
      noteTextColor: NOTE_INK,
      noteBorderColor: NOTE_INK,
      actorBkg: v('--surface'),
      actorBorder: v('--ink'),
      actorTextColor: v('--ink'),
      signalColor: v('--ink'),
      signalTextColor: v('--ink'),
      labelBoxBkgColor: v('--paper'),
      labelTextColor: v('--ink'),
      edgeLabelBackground: v('--surface'),
      fontSize: FONT_SIZE,
    },
  });
  const id = 'srfig' + ++figCount;
  try {
    await mermaid.parse(code);
    const out = await mermaid.render(id, code);
    return out.svg;
  } finally {
    for (const junk of document.querySelectorAll('#' + id + ', #d' + id))
      if (!junk.closest('#sheet-fig')) junk.remove(); // what a failed drawing leaves behind
  }
}
