/** Turn a character grid into a crisp SVG, one rect per horizontal run of a colour. */
export function pixelIcon(rows: string[], className = 'glyph'): string {
  const rects: string[] = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      const ch = row[x];
      let end = x + 1;
      while (row[end] === ch) end++;
      if (ch !== '.') rects.push(`<rect class="px-${ch === '-' ? 'f' : ch}" x="${x}" y="${y}" width="${end - x}" height="1"/>`);
      x = end;
    }
  });
  return `<svg class="${className}" viewBox="0 0 ${rows[0].length} ${rows.length}" shape-rendering="crispEdges" aria-hidden="true">${rects.join('')}</svg>`;
}

// 9×7 arrows for running text, drawn in currentColor at 1 CSS px per pixel so
// the stroke matches the typewriter face (base.css sizes them).
// They are pixel art rather than ← → characters because neither web font has
// arrow glyphs, and text shouldn't fall back to whatever fonts a visitor has.
const ARROWS = {
  left: ['...c.....', '..c......', '.c.......', 'ccccccccc', '.c.......', '..c......', '...c.....'],
  right: ['.....c...', '......c..', '.......c.', 'ccccccccc', '.......c.', '......c..', '.....c...'],
};

/** An inline pixel arrow, hidden from screen readers (say it in words if it matters). */
export function pixelArrow(dir: keyof typeof ARROWS): string {
  return pixelIcon(ARROWS[dir], 'arrow');
}
