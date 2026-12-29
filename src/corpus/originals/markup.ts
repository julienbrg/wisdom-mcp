import { decodeEntities, squash } from './source.js';

const VOID = new Set(['br', 'hr', 'img', 'input', 'link', 'meta', 'wbr']);
const BLOCK =
  /^(?:p|div|br|h[1-6]|li|dd|dt|dl|ul|ol|table|tr|blockquote|center|hr|l|lg|head|row|section)$/;
const LINE = /^(?:br|l)$/;

/**
 * The text of an HTML or TEI page, one paragraph or line of verse per line, without the elements
 * `skip` picks out by their tag and attributes.
 */
export function markupText(
  markup: string,
  skip: (tag: string, attributes: string) => boolean,
): string {
  let out = '';
  const open: string[] = [];
  let skipped = -1;
  const tokens = markup.replace(/<!--[\s\S]*?-->|<[?!][^>]*>/g, '').split(/(<[^>]+>)/);
  for (const token of tokens) {
    const m = token.match(/^<(\/?)([\w:-]+)([^>]*?)(\/?)>$/);
    if (!m) {
      if (skipped < 0) out += token.replace(/\s+/g, ' ');
      continue;
    }
    const [, closing, name, attributes, empty] = m;
    const tag = name.toLowerCase();
    if (skipped < 0 && BLOCK.test(tag)) out += LINE.test(tag) && closing ? '' : '\n';
    if (closing) {
      const at = open.lastIndexOf(tag);
      if (at >= 0) open.length = at;
      if (at >= 0 && at <= skipped) skipped = -1;
    } else if (!empty && !VOID.has(tag)) {
      if (skipped < 0 && skip(tag, attributes)) skipped = open.length;
      open.push(tag);
    }
  }
  return decodeEntities(out).split('\n').map(squash).filter(Boolean).join('\n');
}
