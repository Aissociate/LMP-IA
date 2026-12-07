// Extraction du texte principal d'une page web, sans dépendance : le code est
// volontairement indépendant de Deno pour pouvoir être testé hors du serveur.

export interface Article {
  title: string;
  text: string;
}

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»',
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', ndash: '–', mdash: '—',
  euro: '€', deg: '°', copy: '©', reg: '®', trade: '™', middot: '·', bull: '•', sect: '§',
  agrave: 'à', acirc: 'â', auml: 'ä', ccedil: 'ç', egrave: 'è', eacute: 'é', ecirc: 'ê', euml: 'ë',
  icirc: 'î', iuml: 'ï', ocirc: 'ô', ouml: 'ö', ugrave: 'ù', ucirc: 'û', uuml: 'ü', oelig: 'œ', aelig: 'æ',
  Agrave: 'À', Acirc: 'Â', Ccedil: 'Ç', Egrave: 'È', Eacute: 'É', Ecirc: 'Ê', Icirc: 'Î', Ocirc: 'Ô',
  Ugrave: 'Ù', Ucirc: 'Û', OElig: 'Œ', AElig: 'Æ',
};

export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (match, code: string) => {
    if (code[0] === '#') {
      const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      try {
        return point > 0 ? String.fromCodePoint(point) : match;
      } catch {
        return match;
      }
    }
    return ENTITIES[code] ?? match;
  });
}

/** Retire les éléments <tag>…</tag>, y compris quand ils se répètent. */
function dropElements(html: string, tags: string[]): string {
  let out = html;
  for (const tag of tags) {
    const pattern = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?</${tag}\\s*>`, 'gi');
    let previous: string;
    do {
      previous = out;
      out = out.replace(pattern, ' ');
    } while (out !== previous);
  }
  return out;
}

function toText(html: string): string {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<li\b[^>]*>/gi, '\n- ')
      .replace(/<h[1-6]\b[^>]*>/gi, '\n\n')
      .replace(/<\/(td|th)\s*>/gi, ' | ')
      .replace(/<\/?(p|div|section|article|main|h[1-6]|ul|ol|table|tr|blockquote|pre|figure|figcaption|dl|dt|dd|hr)\b[^>]*>/gi, '\n\n')
      // Les balises en ligne disparaissent sans laisser d'espace (« <a>mot</a>, » reste « mot, »).
      .replace(/<\/?(a|span|b|i|em|strong|u|sup|sub|abbr|code|small|mark|cite|time|q|font)\b[^>]*>/gi, '')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/[ \t\u00a0\r\f\v]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function metaContent(html: string, key: string): string {
  const tag = html.match(new RegExp(`<meta\\b[^>]*(?:property|name)\\s*=\\s*["']${key}["'][^>]*>`, 'i'))?.[0];
  const content = tag?.match(/content\s*=\s*"([^"]*)"/i)?.[1] ?? tag?.match(/content\s*=\s*'([^']*)'/i)?.[1];
  return content ? decodeEntities(content).trim() : '';
}

function blocks(html: string, tag: string): string[] {
  return html.match(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?</${tag}\\s*>`, 'gi')) || [];
}

const MIN_ARTICLE_CHARS = 500;

export function extractArticle(html: string): Article {
  const title = (
    metaContent(html, 'og:title') ||
    toText(html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] || '') ||
    toText(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i)?.[1] || '')
  ).replace(/\s+/g, ' ').slice(0, 200);

  const body = html.match(/<body\b[^>]*>([\s\S]*)<\/body\s*>/i)?.[1] ?? html;
  const cleaned = dropElements(
    body.replace(/<!--[\s\S]*?-->/g, ' '),
    ['script', 'style', 'noscript', 'svg', 'iframe', 'template', 'form', 'nav', 'footer', 'aside', 'button', 'select', 'dialog']
  );

  // L'article est en général dans <article> ou <main> ; sinon on garde toute la page.
  const candidates = [...blocks(cleaned, 'article'), ...blocks(cleaned, 'main')]
    .map(toText)
    .sort((a, b) => b.length - a.length);
  const whole = toText(cleaned);
  const text = candidates[0] && candidates[0].length >= MIN_ARTICLE_CHARS ? candidates[0] : whole;

  return { title, text };
}
