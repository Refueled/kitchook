/** Skip examples and author comments before interpreting section headings. */
function* visibleLines(body: string): Generator<string> {
  let fence = '';
  let commentPrefix: string | null = null;

  for (let line of body.split(/\r?\n/)) {
    if (fence) {
      const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
      if (close?.[1].startsWith(fence)) fence = '';
      continue;
    }

    if (commentPrefix === null) {
      // Check the info string before comments: it can itself contain '<!--'.
      const open = /^ {0,3}(`{3,})(?!`)[^`]*$|^ {0,3}(~{3,})/.exec(line);
      if (open) {
        fence = open[1] || open[2];
        continue;
      }
    }

    // Keep text on either side of a multiline comment on one logical line.
    // Ignore literal comment markers inside matching inline backtick runs.
    let pos = 0;
    while (pos < line.length) {
      if (commentPrefix !== null) {
        const end = line.indexOf('-->', pos);
        if (end < 0) break;
        const prefix = commentPrefix ? `${commentPrefix} ` : '';
        line = prefix + line.slice(end + 3).trimStart();
        pos = prefix.length;
        commentPrefix = null;
        continue;
      }
      const start = line.indexOf('<!--', pos);
      if (start < 0) break;
      const spans = /(?<!`)(`+)(?!`).*?(?<!`)\1(?!`)/g;
      spans.lastIndex = pos;
      const span = spans.exec(line);
      if (span && span.index < start) {
        pos = spans.lastIndex;
        continue;
      }
      commentPrefix = line.slice(0, start).trimEnd();
      pos = start + 4;
    }
    if (commentPrefix === null) yield line.trimEnd();
  }
  if (commentPrefix) yield commentPrefix;
}

/** Return lines inside every level-two heading whose text ends in "Ingredients". */
export function getIngredientSectionLines(body: string): string[] {
  const lines: string[] = [];
  let collecting = false;
  for (const line of visibleLines(body)) {
    const heading = /^ {0,3}(#{1,2})(?:[ \t]+(.*))?$/.exec(line);
    if (heading) {
      const title = (heading[2] ?? '').replace(/[ \t]+#+$/, '').trim();
      collecting = heading[1] === '##' && /ingredients$/i.test(title);
    } else if (collecting) {
      lines.push(line);
    }
  }
  return lines;
}

/** Preserve the compact text representation used by the MiniSearch document. */
export function compactMarkdown(markdown: string): string {
  return markdown
    .replace(/<!--[^]*?-->/g, ' ')
    .replace(/[`*_~>[\]#()-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Extract compact searchable text from every matching ingredient section. */
export function extractIngredientSections(body: string): string {
  return compactMarkdown(getIngredientSectionLines(body).join('\n'));
}

/** Extract human-readable ingredient lines without list markers or subsection headings. */
export function extractIngredientLines(body: string): string[] {
  const ingredients: string[] = [];
  for (const sectionLine of getIngredientSectionLines(body)) {
    const line = sectionLine.trim();
    if (!line || /^#{1,6}(?:\s|$)/.test(line)) continue;
    const withoutListMarker = line
      .replace(/^[-+*]\s+(?:\[[ xX]\]\s+)?/, '')
      .replace(/^\d+[.)]\s+/, '')
      .trim();
    if (withoutListMarker) ingredients.push(withoutListMarker);
  }
  return ingredients;
}
