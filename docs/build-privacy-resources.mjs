#!/usr/bin/env node
/**
 * Generates the in-app privacy policy payloads from docs/privacy-policy.md.
 *
 * Outputs (one Markdown source of truth, four native consumers):
 * - apps/harmony/entry/src/main/ets/components/PrivacyPolicyText.generated.ets
 * - apps/windows/src/js/privacy-policy.generated.js
 * - apps/android/web/src/services/PrivacyPolicyData.generated.ts
 * - apps/mac/Sources/EasyRead/PrivacyPolicyText.generated.swift
 *
 * Pass --check to fail without writing when any generated output is stale.
 * The check covers the public web page (docs/privacy/index.html) as well, so
 * one command verifies every generated artifact of the privacy policy.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkPrivacyPage, renderPrivacyBody } from './build-privacy-page.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const markdown = readFileSync(join(here, 'privacy-policy.md'), 'utf8');

const versionLine = markdown.split('\n').map((line) => line.trim()).find((line) =>
  line.startsWith('**生效日期：')) || '';
const match = versionLine.match(/生效日期：([^·*]+)·\s*版本\s*([^*]+)\*\*/);
if (!match) {
  throw new Error('无法从 docs/privacy-policy.md 解析生效日期与版本号');
}
const effectiveDate = match[1].trim();
const version = match[2].trim();

const harmonyOut = join(root, 'apps/harmony/entry/src/main/ets/components/PrivacyPolicyText.generated.ets');
const harmonyText = `// Generated from docs/privacy-policy.md by docs/build-privacy-resources.mjs. Do not edit.
export const PRIVACY_POLICY_VERSION: string = ${JSON.stringify(version)};
export const PRIVACY_POLICY_EFFECTIVE_DATE: string = ${JSON.stringify(effectiveDate)};
export const PRIVACY_POLICY_MARKDOWN: string = ${JSON.stringify(markdown)};
`;

const windowsOut = join(root, 'apps/windows/src/js/privacy-policy.generated.js');
const windowsPayload = JSON.stringify({
  version,
  effectiveDate,
  markdown,
  html: renderPrivacyBody(markdown),
});
const windowsText = `/* Generated from docs/privacy-policy.md by docs/build-privacy-resources.mjs. Do not edit. */
(function (root) {
  var data = ${windowsPayload};
  root.EASYREAD_PRIVACY = data;
  if (typeof module !== 'undefined' && module.exports) module.exports = data;
})(typeof window !== 'undefined' ? window : globalThis);
`;

const androidOut = join(root, 'apps/android/web/src/services/PrivacyPolicyData.generated.ts');
const androidText = `// Generated from docs/privacy-policy.md by docs/build-privacy-resources.mjs. Do not edit.
export const PRIVACY_POLICY_VERSION: string = ${JSON.stringify(version)};
export const PRIVACY_POLICY_EFFECTIVE_DATE: string = ${JSON.stringify(effectiveDate)};
export const PRIVACY_POLICY_MARKDOWN: string = ${JSON.stringify(markdown)};
`;

const macOut = join(root, 'apps/mac/Sources/EasyRead/PrivacyPolicyText.generated.swift');
const markdownBase64 = Buffer.from(markdown, 'utf8').toString('base64');
const macText = `// Generated from docs/privacy-policy.md by docs/build-privacy-resources.mjs. Do not edit.
import Foundation

enum PrivacyPolicyText {
    static let version: String = ${JSON.stringify(version)}
    static let effectiveDate: String = ${JSON.stringify(effectiveDate)}
    static let markdown: String = {
        let data = Data(base64Encoded: "${markdownBase64}") ?? Data()
        return String(data: data, encoding: .utf8) ?? ""
    }()
}
`;

const outputs = [
  [harmonyOut, harmonyText],
  [windowsOut, windowsText],
  [androidOut, androidText],
  [macOut, macText],
];

const checkOnly = process.argv.includes('--check');
let failed = false;
for (const [target, content] of outputs) {
  if (checkOnly) {
    let existing = '';
    try {
      existing = readFileSync(target, 'utf8');
    } catch (error) {
      existing = '';
    }
    if (existing !== content) {
      console.error('隐私政策生成文件已过期：' + target + '（请运行 node docs/build-privacy-resources.mjs）');
      failed = true;
    }
  } else {
    writeFileSync(target, content, 'utf8');
    console.log('privacy resource written to ' + target);
  }
}

if (checkOnly) {
  const page = checkPrivacyPage(join(root, 'docs', 'privacy', 'index.html'), markdown);
  if (!page.ok) {
    console.error('隐私政策网页已过期：' + page.target);
    if (page.detail.length > 0) {
      console.error(page.detail);
    }
    console.error('请运行 node docs/build-privacy-page.mjs 重新生成。');
    failed = true;
  }
}

if (failed) {
  process.exit(1);
}
