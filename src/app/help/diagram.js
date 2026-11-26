/* Diagrams: the diagram library, fetched only when a diagram is first drawn, and drawing Mermaid code in the
 * sheet's colours. Used by the Draw sheet (help/figure.js). */

// The diagram library is large, so it is fetched only when a diagram is first drawn.
let mermaidReady = null;
let figCount = 0;
function loadMermaid() {
  if (!mermaidReady) {
    mermaidReady = new Promise((done, fail) => {
      if (window.mermaid) return done(window.mermaid);
      const sc = document.createElement('script');
      sc.src = new URL('mermaid.min.js', document.baseURI).href;
      sc.onload = () => (window.mermaid ? done(window.mermaid) : fail(new Error('no library')));
      sc.onerror = () => {
        mermaidReady = null;
        fail(new Error('The diagram library did not load.'));
      };
      document.head.appendChild(sc);
    });
  }
  return mermaidReady;
}
export async function drawDiagram(code) {
  const mermaid = await loadMermaid();
  const css = getComputedStyle(document.querySelector('#sheet .sheet-card') || document.documentElement); // the sheet wears the colours the other way round
  const v = (n) => css.getPropertyValue(n).trim();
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
      noteBkgColor: '#FFE14D',
      noteTextColor: '#15181D',
      noteBorderColor: '#15181D',
      actorBkg: v('--surface'),
      actorBorder: v('--ink'),
      actorTextColor: v('--ink'),
      signalColor: v('--ink'),
      signalTextColor: v('--ink'),
      labelBoxBkgColor: v('--paper'),
      labelTextColor: v('--ink'),
      edgeLabelBackground: v('--surface'),
      fontSize: '15px',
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
