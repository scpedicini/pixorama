/** Turn a character grid into a crisp SVG, one rect per horizontal run of a colour. */
export function pixelIcon(rows: string[]): string {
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
  return `<svg class="glyph" viewBox="0 0 ${rows[0].length} ${rows.length}" shape-rendering="crispEdges" aria-hidden="true">${rects.join('')}</svg>`;
}
