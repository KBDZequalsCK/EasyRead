import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  cleanPolicyInlineMarkdown,
  parsePrivacyMarkdown,
  policyBodyBlocks,
  policyTitle,
} from '../entry/src/main/ets/components/PrivacyPolicyParser.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = process.env.EASYREAD_REPO_ROOT || resolve(here, '../../..');
const componentsDir = join(repoRoot, 'apps/harmony/entry/src/main/ets/components');

function extractStringConstant(source, name) {
  const pattern = new RegExp(`export const ${name}: string =\\s*("(?:\\\\.|[^"\\\\])*")\\s*;`);
  const match = source.match(pattern);
  assert.ok(match, `constant ${name} exported`);
  return JSON.parse(match[1]);
}

const docsMarkdown = readFileSync(join(repoRoot, 'docs/privacy-policy.md'), 'utf8');
const generatedSource = readFileSync(join(componentsDir, 'PrivacyPolicyText.generated.ets'), 'utf8');
const generatedMarkdown = extractStringConstant(generatedSource, 'PRIVACY_POLICY_MARKDOWN');
const generatedVersion = extractStringConstant(generatedSource, 'PRIVACY_POLICY_VERSION');
const generatedDate = extractStringConstant(generatedSource, 'PRIVACY_POLICY_EFFECTIVE_DATE');

test('generated privacy markdown is byte-for-byte identical to docs/privacy-policy.md', () => {
  assert.equal(generatedMarkdown, docsMarkdown);
  assert.ok(generatedVersion.length > 0);
  assert.ok(generatedDate.length > 0);
  assert.ok(generatedMarkdown.includes(generatedVersion));
  assert.ok(generatedMarkdown.includes(generatedDate));
});

test('privacy parser covers every heading and list item and derives body without duplicate header', () => {
  const blocks = parsePrivacyMarkdown(generatedMarkdown);
  const lines = docsMarkdown.replace(/\r\n?/g, '\n').split('\n');
  const h2Titles = lines.filter((line) => line.startsWith('## ')).map((line) => line.slice(3).trim());
  const h3Titles = lines.filter((line) => line.startsWith('### ')).map((line) => line.slice(4).trim());
  const liTexts = lines.filter((line) => line.startsWith('- '))
    .map((line) => cleanPolicyInlineMarkdown(line.slice(2).trim()));

  const parsedH2 = blocks.filter((block) => block.kind === 'h2').map((block) => block.text);
  const parsedH3 = blocks.filter((block) => block.kind === 'h3').map((block) => block.text);
  const parsedLi = blocks.filter((block) => block.kind === 'li').map((block) => block.text);

  assert.deepEqual(parsedH2, h2Titles.map(cleanPolicyInlineMarkdown));
  assert.deepEqual(parsedH3, h3Titles.map(cleanPolicyInlineMarkdown));
  assert.deepEqual(parsedLi, liTexts);
  assert.equal(policyTitle(blocks), h2Titles.length > 0 ? cleanPolicyInlineMarkdown(lines[0].slice(2)) : policyTitle(blocks));

  const body = policyBodyBlocks(blocks);
  assert.equal(body.some((block) => block.kind === 'h1'), false);
  assert.equal(body.some((block) => block.kind === 'p' && block.text.startsWith('生效日期：')), false);
  for (const block of body) {
    assert.equal(block.text.includes('**'), false);
    assert.equal(block.text.includes('`'), false);
  }
  const disclaimers = body.filter((block) => block.text.includes('本应用不收集 IMEI'));
  assert.equal(disclaimers.length, 1, 'IMEI disclaimer comes from markdown once');
});

test('PrivacyPolicy UI imports generated constants and contains no hardcoded 4.0 or date', () => {
  const uiSource = readFileSync(join(componentsDir, 'PrivacyPolicy.ets'), 'utf8');
  assert.match(uiSource, /from '\.\/PrivacyPolicyText\.generated'/);
  assert.match(uiSource, /PRIVACY_POLICY_VERSION/);
  assert.match(uiSource, /PRIVACY_POLICY_EFFECTIVE_DATE/);
  assert.match(uiSource, /parsePrivacyMarkdown/);
  assert.equal(uiSource.includes('4.0'), false);
  assert.equal(uiSource.includes('2026 年 12 月 30 日'), false);
});
