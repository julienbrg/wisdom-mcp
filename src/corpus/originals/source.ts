interface SourceUnit {
  body: string;
  url: string;
  /** Where it is not the one of the whole text. */
  license?: string;
  /** Where it is not the work's. */
  language?: string;
}

/** A segment of a SuttaCentral translation, with the root text paragraph it belongs to. */
export interface BilaraSegment {
  id: string;
  unit: string;
  text: string;
  heading: boolean;
}

export interface SourceText {
  license: string;
  units: Map<string, SourceUnit>;
  /** The translation's segments, for a work aligned on them. */
  segments?: BilaraSegment[];
  /** Units are Stephanus sections, and ranges run over them. */
  stephanus?: boolean;
  /** Units are cards of a poem, named by their lines, and ranges run over them. */
  cards?: boolean;
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  thinsp: ' ',
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e: string) => {
    if (e[0] === '#')
      return String.fromCodePoint(parseInt(e.slice(e[1] === 'x' ? 2 : 1), e[1] === 'x' ? 16 : 10));
    return ENTITIES[e] ?? m;
  });
}

export function squash(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}
