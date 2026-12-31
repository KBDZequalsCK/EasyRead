import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PRIVACY_POLICY_MARKDOWN, PRIVACY_POLICY_VERSION, PRIVACY_POLICY_EFFECTIVE_DATE } from '../web/src/services/PrivacyPolicyData.generated';
import { renderPrivacyPolicyHtml } from '../web/src/services/PrivacyPolicyFormat';

const repoRoot = process.env.EASYREAD_REPO_ROOT || join(import.meta.dirname, '..', '..', '..');

test('Android privacy policy comes verbatim from docs/privacy-policy.md', () => {
  const source = readFileSync(join(repoRoot, 'docs/privacy-policy.md'), 'utf8');
  assert.equal(PRIVACY_POLICY_MARKDOWN, source);
  assert.ok(source.includes(PRIVACY_POLICY_VERSION));
  assert.ok(source.includes(PRIVACY_POLICY_EFFECTIVE_DATE));
  const html = renderPrivacyPolicyHtml();
  assert.ok(html.includes('1. 我们处理哪些信息'));
  assert.ok(html.includes(PRIVACY_POLICY_VERSION));
  assert.ok(!/<script\b/i.test(html));
});

test('renderPrivacyPolicyHtml escapes raw HTML in text instead of injecting tags', () => {
  const html = renderPrivacyPolicyHtml('# 标题\n\n正文 <script>alert(1)</script> **加粗**\n\n- 项目一');
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(!/<script\b/i.test(html));
  assert.ok(html.includes('<strong>加粗</strong>'));
  assert.ok(html.includes('<li>项目一</li>'));
});

test('Android shelf exposes and binds the privacy policy entry', () => {
  const indexHtml = readFileSync(join(repoRoot, 'apps/android/web/index.html'), 'utf8');
  const mainTs = readFileSync(join(repoRoot, 'apps/android/web/src/main.ts'), 'utf8');
  assert.ok(indexHtml.includes('id="btn-privacy"'));
  assert.ok(mainTs.includes("el<HTMLButtonElement>('btn-privacy')"));
  assert.ok(mainTs.includes('renderPrivacyPolicyHtml('));
});
