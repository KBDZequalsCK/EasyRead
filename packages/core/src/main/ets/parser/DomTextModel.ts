/**
 * Pure DOM -> TextModel extraction shared with Windows text-model-core.js.
 * Mirrors pager.js buildTextIndex() character for character. No HTML parser or
 * platform DOM package is imported here: callers pass an already parsed DOM
 * root that satisfies DomLikeNode.
 */

export interface DomLikeNode {
  nodeType: number;
  firstChild?: DomLikeNode | null;
  nextSibling?: DomLikeNode | null;
  tagName?: string;
  nodeValue?: string | null;
  getAttribute?(name: string): string | null;
}

export interface DomTextChapterLink {
  anchor?: string;
}

export interface DomTextModelChapter {
  text: string;
  start: number;
  length: number;
}

export interface DomTextModelResult {
  chapters: DomTextModelChapter[];
  totalLength: number;
}

interface DomTextIndex {
  text: string;
  elementStarts: Map<DomLikeNode, number>;
  byId: Map<string, DomLikeNode>;
  byName: Map<string, DomLikeNode>;
  length: number;
}

interface DomTextWalkState {
  parts: string[];
  elementStarts: Map<DomLikeNode, number>;
  byId: Map<string, DomLikeNode>;
  byName: Map<string, DomLikeNode>;
  length: number;
}

const BLOCK_TAGS: RegExp = /^(P|DIV|H1|H2|H3|H4|H5|H6|LI|TR|BLOCKQUOTE|SECTION|ARTICLE|PRE|FIGURE)$/;
const SKIP_TAGS: string[] = ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'];

function callGetAttribute(el: DomLikeNode, name: string): string | null {
  if (typeof el.getAttribute === 'function') {
    return el.getAttribute(name);
  }
  return null;
}

function attrOf(el: DomLikeNode, name: string): string {
  const value = callGetAttribute(el, name);
  return value !== null && value !== undefined ? value : '';
}

function addBreak(state: DomTextWalkState): void {
  state.parts.push('\n');
  state.length += 1;
}

function walkDom(element: DomLikeNode, state: DomTextWalkState): void {
  let child: DomLikeNode | null | undefined = element.firstChild;
  while (child !== null && child !== undefined) {
    if (child.nodeType === 3) {
      const value: string = child.nodeValue !== undefined && child.nodeValue !== null ? child.nodeValue : '';
      if (value.length > 0) {
        state.parts.push(value);
        state.length += value.length;
      }
    } else if (child.nodeType === 1) {
      const tag: string = String(child.tagName !== undefined && child.tagName !== null ? child.tagName : '').toUpperCase();
      if (SKIP_TAGS.indexOf(tag) === -1) {
        state.elementStarts.set(child, state.length);
        const id = callGetAttribute(child, 'id');
        const name = callGetAttribute(child, 'name');
        if (id !== null && id !== undefined && id.length > 0 && !state.byId.has(id)) {
          state.byId.set(id, child);
        }
        if (name !== null && name !== undefined && name.length > 0 && !state.byName.has(name)) {
          state.byName.set(name, child);
        }
        if (tag === 'BR') {
          addBreak(state);
        } else {
          walkDom(child, state);
          if (BLOCK_TAGS.test(tag)) {
            addBreak(state);
          }
        }
      }
    }
    child = child.nextSibling;
  }
}

/** Full concatenated text of a DOM subtree using pager.js's break rules. */
function collectTextIndex(root: DomLikeNode): DomTextIndex {
  const state: DomTextWalkState = {
    parts: [],
    elementStarts: new Map<DomLikeNode, number>(),
    byId: new Map<string, DomLikeNode>(),
    byName: new Map<string, DomLikeNode>(),
    length: 0,
  };
  walkDom(root, state);
  return {
    text: state.parts.join(''),
    elementStarts: state.elementStarts,
    byId: state.byId,
    byName: state.byName,
    length: state.length,
  };
}

function findDescendant(root: DomLikeNode, predicate: (el: DomLikeNode) => boolean): DomLikeNode | null {
  let child: DomLikeNode | null | undefined = root.firstChild;
  while (child !== null && child !== undefined) {
    if (child.nodeType === 1) {
      if (predicate(child)) {
        return child;
      }
      const inner = findDescendant(child, predicate);
      if (inner !== null) {
        return inner;
      }
    }
    child = child.nextSibling;
  }
  return null;
}

/** Resolve a chapter anchor to its DOM start offset exactly like pager.js goToAnchor. */
function anchorOffset(anchor: string, index: DomTextIndex): number | null {
  if (anchor.length === 0) {
    return null;
  }
  const parts = String(anchor).split('::');
  let target: DomLikeNode | null = null;
  if (parts.length > 1) {
    const section = index.byId.get(parts[0]);
    if (section !== undefined) {
      let inner: DomLikeNode | null = null;
      if (parts[1].length > 0) {
        inner = findDescendant(section, (el: DomLikeNode): boolean => attrOf(el, 'id') === parts[1]);
        if (inner === null) {
          inner = findDescendant(section, (el: DomLikeNode): boolean => attrOf(el, 'name') === parts[1]);
        }
      }
      target = inner !== null ? inner : section;
    }
  } else {
    const byIdTarget = index.byId.get(parts[0]);
    const byNameTarget = index.byName.get(parts[0]);
    target = byIdTarget !== undefined ? byIdTarget : (byNameTarget !== undefined ? byNameTarget : null);
  }
  if (target === null || !index.elementStarts.has(target)) {
    return null;
  }
  const offset = index.elementStarts.get(target);
  return offset !== undefined ? offset : null;
}

/**
 * Build `{ chapters: [{ text, start, length }], totalLength }` from an element
 * containing the book body and chapter links carrying `anchor` strings. Pure
 * and synchronous: no DOM parsing happens here.
 */
export function modelFromDomRoot(
  root: DomLikeNode | null,
  chapters: (DomTextChapterLink | null)[] | null = null
): DomTextModelResult {
  if (root === null || root === undefined) {
    return { chapters: [], totalLength: 0 };
  }

  const index = collectTextIndex(root);
  const text = index.text;
  const length = index.length;
  if (length === 0) {
    return { chapters: [], totalLength: 0 };
  }

  const bounds: number[] = [0];
  const chapterList: (DomTextChapterLink | null)[] = chapters !== null && Array.isArray(chapters) ? chapters : [];
  for (const chapter of chapterList) {
    const anchor: string = chapter !== null && chapter !== undefined && typeof chapter.anchor === 'string' ? chapter.anchor : '';
    const raw = anchorOffset(anchor, index);
    if (raw === null) {
      continue;
    }
    const offset = Math.min(Math.max(raw, 0), length);
    if (offset > bounds[bounds.length - 1]) {
      bounds.push(offset);
    }
  }
  if (length > bounds[bounds.length - 1]) {
    bounds.push(length);
  }

  const modelChapters: DomTextModelChapter[] = [];
  let cursor = 0;
  for (let i = 0; i + 1 < bounds.length; i++) {
    const slice = text.slice(bounds[i], bounds[i + 1]);
    if (slice.length === 0) {
      continue;
    }
    modelChapters.push({ text: slice, start: cursor, length: slice.length });
    cursor += slice.length;
  }
  return { chapters: modelChapters, totalLength: cursor };
}
