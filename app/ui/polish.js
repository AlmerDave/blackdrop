// anime.js touches for the HTML parts: letters that rise out of a blur and digits that roll.
// The goo itself stays in the shader. Without anime.js, or with reduced motion on, everything simply appears.
'use strict';
// eslint-disable-next-line no-unused-vars
const polish = (() => {
  const A = window.anime;
  const quiet = () => !A || lessMotion();
  const settle = A && A.createSpring({ stiffness: 190, damping: 16 });
  const isDigit = (ch) => ch >= '0' && ch <= '9';
  const span = (cls, text) => {
    const s = document.createElement('span');
    if (cls) s.className = cls;
    if (text !== undefined) s.textContent = text;
    return s;
  };
  // Animated pieces are hidden from screen readers; a plain copy of the text is read instead.
  const visualOnly = (...kids) => {
    const v = span();
    v.setAttribute('aria-hidden', 'true');
    v.append(...kids);
    return v;
  };

  /** Writes text into el letter by letter, each letter rising out of a blur. */
  function reveal(el, text, instant) {
    const letters = [...text].map((ch) => span('ch', ch));
    el.replaceChildren(span('sr', text), visualOnly(...letters));
    if (instant || quiet()) return;
    A.animate(letters, {
      opacity: [0, 1], translateY: ['0.6em', '0em'], filter: ['blur(6px)', 'blur(0px)'],
      delay: A.stagger(18), duration: 650, ease: 'outExpo',
    });
  }

  /** A setter that shows text in el, its digits rolling like a counter when they change. set.reset() rolls them all next time. */
  function roller(el) {
    let shown = null;
    let strips = [];
    const set = (text) => {
      if (text === shown) return;
      const fresh = shown === null || text.length !== shown.length
        || [...text].some((ch, i) => isDigit(ch) !== isDigit(shown[i]));
      if (fresh) {
        const cells = [];
        strips = [...text].map((ch) => {
          if (!isDigit(ch)) { cells.push(span('sep', ch)); return null; }
          const strip = span('strip');
          for (let d = 0; d < 10; d++) strip.append(span('', String(d)));
          const cell = span('roll');
          cell.append(strip);
          cells.push(cell);
          return strip;
        });
        el.replaceChildren(span('sr', text), visualOnly(...cells));
      } else {
        el.firstChild.textContent = text;
      }
      [...text].forEach((ch, i) => {
        const strip = strips[i];
        if (!strip || (!fresh && ch === shown[i])) return;
        const y = -Number(ch) * 10 + '%'; // the strip holds 0-9, so each digit is a tenth of its height
        if (quiet()) strip.style.transform = 'translateY(' + y + ')';
        else A.animate(strip, { translateY: y, ease: settle });
      });
      shown = text;
    };
    set.reset = () => { shown = null; };
    return set;
  }

  return { reveal, roller };
})();
