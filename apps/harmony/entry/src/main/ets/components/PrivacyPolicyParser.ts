export class PolicyBlock {
  kind: string = '';
  text: string = '';

  constructor(kind: string = '', text: string = '') {
    this.kind = kind;
    this.text = text;
  }
}

export function cleanPolicyInlineMarkdown(text: string): string {
  return text
    .replace(/\*\*/g, '')
    .replace(/<(https?:\/\/[^>]+)>/g, '$1')
    .replace(/`/g, '')
    .trim();
}

export function parsePrivacyMarkdown(markdown: string): PolicyBlock[] {
  const blocks: PolicyBlock[] = [];
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  let paragraph: string[] = [];

  const flushParagraph = (): void => {
    if (paragraph.length === 0) {
      return;
    }
    const text = cleanPolicyInlineMarkdown(paragraph.join('\n'));
    if (text.length > 0) {
      blocks.push(new PolicyBlock('p', text));
    }
    paragraph = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.length === 0) {
      flushParagraph();
      continue;
    }
    if (/^---+$/.test(trimmed)) {
      flushParagraph();
      blocks.push(new PolicyBlock('hr', ''));
      continue;
    }
    if (trimmed.startsWith('### ')) {
      flushParagraph();
      blocks.push(new PolicyBlock('h3', cleanPolicyInlineMarkdown(trimmed.substring(4))));
    } else if (trimmed.startsWith('## ')) {
      flushParagraph();
      blocks.push(new PolicyBlock('h2', cleanPolicyInlineMarkdown(trimmed.substring(3))));
    } else if (trimmed.startsWith('# ')) {
      flushParagraph();
      blocks.push(new PolicyBlock('h1', cleanPolicyInlineMarkdown(trimmed.substring(2))));
    } else if (trimmed.startsWith('- ')) {
      flushParagraph();
      const item = cleanPolicyInlineMarkdown(trimmed.substring(2));
      if (item.length > 0) {
        blocks.push(new PolicyBlock('li', item));
      }
    } else {
      paragraph.push(trimmed);
    }
  }
  flushParagraph();
  return blocks;
}

/** Removes the leading h1 and bold metadata line already shown in the header. */
export function policyBodyBlocks(blocks: PolicyBlock[]): PolicyBlock[] {
  const result: PolicyBlock[] = [];
  let skippedTitle = false;
  let skippedMeta = false;
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (!skippedTitle && block.kind === 'h1') {
      skippedTitle = true;
      continue;
    }
    if (!skippedMeta && block.kind === 'p' && block.text.indexOf('生效日期：') === 0 &&
      block.text.indexOf('版本') >= 0) {
      skippedMeta = true;
      continue;
    }
    result.push(block);
  }
  return result;
}

export function policyTitle(blocks: PolicyBlock[]): string {
  for (let i = 0; i < blocks.length; i++) {
    if (blocks[i].kind === 'h1' && blocks[i].text.length > 0) {
      return blocks[i].text;
    }
  }
  return 'EasyRead 隐私政策';
}
