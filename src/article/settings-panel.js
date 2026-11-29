/* The Aa panel: theme, accent, text size, layout, step size, voice and rate, reading aids, highlight and clicks.
 * Every choice is saved, applied and the panel drawn again from the settings, so the panel holds no state of
 * its own. The ids on its buttons are what the tests press. */
import { FEW_WORDS } from '../reader/settings.js';
import { hlSpeed } from './highlight.js';
import { SIZES, afterSettings, applySettings, fewWords, saveVoice, voice } from './settings.js';
import { state } from './state.js';
import { ACCENTS, THEMES, accentNow, themeNow } from './themes.js';
import { isThread } from './thread.js';
import { aaTab, btn, el, panel, root, scrollToCur } from './view.js';
import { bestVoice, canSpeak, listenStop, quality, sample, voices } from './voice.js';

// a phone can offer hundreds of voices; past this many the list is too long to choose from
const MAX_VOICES_LISTED = 150;
// the voice's rate and the highlight's speed, as a share of normal: their limits, and the change per tap
const RATE_MIN = 0.7;
const RATE_MAX = 1.5;
const HL_SPEED_MIN = 0.3;
const HL_SPEED_MAX = 1.5;
const SPEED_STEP = 0.1;

/** Draws the panel from the current settings. */
export function paintPanel() {
  panel.textContent = '';
  const row = (label, ...kids) => {
    const d = el('div', 'set');
    d.append(el('span', '', label), ...kids);
    return d;
  };
  // a button that runs a change, then saves, applies and redraws; pressed, when given, is shown as aria-pressed
  const seg = (id, text, run, pressed) => {
    const b = btn('seg', text, () => {
      run();
      saveVoice();
      applySettings();
      afterSettings();
      paintPanel();
    });
    b.id = id;
    if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed));
    return b;
  };
  const down = seg('size-down', 'A−', () => {
    voice.size--;
  });
  down.setAttribute('aria-label', 'Smaller text');
  down.disabled = voice.size <= 0;
  const up = seg('size-up', 'A+', () => {
    voice.size++;
  });
  up.setAttribute('aria-label', 'Larger text');
  up.disabled = voice.size >= SIZES.length - 1;
  // a row of colour swatches: items are [name, label, colour, ink?]; choosing one stores its name under `key`
  const swatchRow = (label, items, key, attr, chosen) => {
    const group = el('div', 'swatches');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    for (const [name, text, colour, ink] of items) {
      const b = btn(typeof ink === 'string' ? 'swt' : 'swt c', '', () => {
        voice[key] = name;
        saveVoice();
        applySettings();
        afterSettings();
        paintPanel();
      });
      b.dataset[attr] = name;
      b.setAttribute('aria-pressed', String(name === chosen));
      b.style.setProperty('--sw', colour);
      if (typeof ink === 'string') b.style.setProperty('--sw-ink', ink);
      const disc = el('i', '', typeof ink === 'string' ? 'Aa' : '');
      disc.setAttribute('aria-hidden', 'true');
      b.append(disc, el('span', '', text));
      group.appendChild(b);
    }
    return row(label, group);
  };
  panel.appendChild(swatchRow('Theme', THEMES, 'theme', 'th', themeNow()[0]));
  panel.appendChild(swatchRow('Accent', ACCENTS, 'accent', 'acc', accentNow()));
  panel.appendChild(row('Text size', down, up));
  const layout = root.dataset.layout;
  panel.appendChild(
    row(
      'Layout',
      ...[
        ['thread', 'Thread'],
        ['flowing', 'Paragraphs'],
        ['stacked', 'One sentence per line'],
      ].map(([k, text]) =>
        seg(
          'layout-' + k,
          text,
          () => {
            voice.layout = k;
          },
          layout === k,
        ),
      ),
    ),
  );
  if (layout === 'thread') {
    const choose = (split) => () => {
      voice.parts = split;
    };
    panel.appendChild(
      row(
        'Each step',
        seg('parts-fine', 'A few words', choose('fine'), voice.parts === 'fine'),
        seg('parts-split', 'Long sentences in parts', choose(true), voice.parts !== false && voice.parts !== 'fine'),
        seg('parts-whole', 'A whole sentence', choose(false), voice.parts === false),
      ),
    );
    if (voice.parts === 'fine') {
      const n = fewWords(),
        bump = (d) => () => {
          voice.words = Math.max(FEW_WORDS.min, Math.min(FEW_WORDS.max, n + d));
        };
      const fewer = seg('words-down', 'Fewer', bump(-1), false),
        more = seg('words-up', 'More', bump(1), false),
        now = el('span', 'rate', String(n));
      fewer.removeAttribute('aria-pressed');
      more.removeAttribute('aria-pressed');
      fewer.disabled = n <= FEW_WORDS.min;
      more.disabled = n >= FEW_WORDS.max;
      now.id = 'words-now';
      panel.appendChild(row('Words in a step', fewer, now, more));
    }
  }
  if (canSpeak) {
    const sel = el('select');
    sel.id = 'voice';
    sel.setAttribute('aria-label', 'Voice');
    const opt = (v, t) => {
      const o = el('option', '', t);
      o.value = v;
      if (voice.name === v) o.selected = true;
      sel.appendChild(o);
    };
    const bv = bestVoice();
    opt('', bv ? 'Best on this phone: ' + bv.name : "The phone's default voice");
    for (const v of voices().slice(0, MAX_VOICES_LISTED))
      opt(v.name, v.name + (v.lang ? ' · ' + v.lang : '') + (quality(v) >= 3 ? ' · natural' : ''));
    sel.addEventListener('change', () => {
      if (state.speaking) listenStop();
      voice.name = sel.value;
      if (state.session) state.session.voiceWords = false;
      saveVoice();
      sample();
    });
    const r = voice.rate || 1;
    const slow = seg('rate-down', 'Slower', () => {
      voice.rate = Math.round(Math.max(RATE_MIN, r - SPEED_STEP) * 10) / 10;
    });
    slow.disabled = r <= RATE_MIN;
    slow.setAttribute('aria-label', 'Read more slowly');
    const fast = seg('rate-up', 'Faster', () => {
      voice.rate = Math.round(Math.min(RATE_MAX, r + SPEED_STEP) * 10) / 10;
    });
    fast.disabled = r >= RATE_MAX;
    fast.setAttribute('aria-label', 'Read faster');
    const now = el('span', 'rate', Math.round(r * 10) / 10 + '×');
    now.id = 'rate-now';
    panel.appendChild(row('Voice', sel, slow, now, fast));
    panel.appendChild(
      el(
        'p',
        'set-note',
        "These are the voices this phone and browser offer. Claude's own voices only work inside Claude, so they cannot be used on other websites. For better ones on Android: Settings, then Text-to-speech output, then install voice data for your language.",
      ),
    );
  } else
    panel.appendChild(
      el(
        'p',
        'set-note',
        'Reading aloud is not offered in this browser. Your phone can also read any screen aloud: on Android, Select to Speak under Accessibility; on an iPhone, Speak Screen.',
      ),
    );
  panel.appendChild(
    row(
      'Reading aids',
      seg(
        'aid-focus',
        'Focus',
        () => {
          voice.focus = voice.focus === false;
        },
        voice.focus !== false,
      ),
      seg(
        'aid-short',
        'Short lines',
        () => {
          voice.short = voice.short !== true;
        },
        voice.short === true,
      ),
      seg(
        'aid-wide',
        'Wider spacing',
        () => {
          voice.wide = voice.wide === false;
        },
        voice.wide !== false,
      ),
    ),
  );
  {
    const hl = [
      seg(
        'hl-sweep',
        'Word by word',
        () => {
          voice.sweep = voice.sweep !== true;
        },
        voice.sweep === true,
      ),
    ];
    if (!isThread())
      hl.push(
        seg(
          'hl-colours',
          'Changing colours',
          () => {
            voice.colours = voice.colours === false;
          },
          voice.colours !== false,
        ),
      ); // in the thread the accent marks your place
    if (canSpeak)
      hl.push(
        seg(
          'hl-voice',
          'Follow the voice',
          () => {
            voice.follow = voice.follow === false;
          },
          voice.follow !== false,
        ),
      );
    panel.appendChild(row('Highlight', ...hl));
  }
  {
    const v = hlSpeed();
    const sl = seg('hl-slower', 'Slower', () => {
      voice.hlSpeed = Math.round(Math.max(HL_SPEED_MIN, v - SPEED_STEP) * 10) / 10;
    });
    sl.disabled = v <= HL_SPEED_MIN || voice.sweep !== true;
    sl.setAttribute('aria-label', 'Slower highlight');
    const fa = seg('hl-faster', 'Faster', () => {
      voice.hlSpeed = Math.round(Math.min(HL_SPEED_MAX, v + SPEED_STEP) * 10) / 10;
    });
    fa.disabled = v >= HL_SPEED_MAX || voice.sweep !== true;
    fa.setAttribute('aria-label', 'Faster highlight');
    const nw = el('span', 'rate', v + '×');
    nw.id = 'hl-speed';
    panel.appendChild(row('Highlight speed', sl, nw, fa));
  }
  panel.appendChild(
    row(
      'Clicks',
      seg(
        'sound-toggle',
        voice.sound === false ? 'Sound off' : 'Sound on',
        () => {
          voice.sound = voice.sound === false;
        },
        voice.sound !== false,
      ),
    ),
  );
}
/** Opens or closes the panel. @param {boolean} [want] true to open, false to close; left out, it toggles */
export function togglePanel(want) {
  const show = want === undefined ? panel.hidden : want;
  if (show) paintPanel();
  panel.hidden = !show;
  aaTab.setAttribute('aria-expanded', String(show));
  if (!show && state.session) scrollToCur();
}
