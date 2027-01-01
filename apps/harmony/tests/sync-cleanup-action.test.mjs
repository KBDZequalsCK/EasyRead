/**
 * The manual "clean leftover cloud files" action on HarmonyOS.
 *
 * The rule itself lives in packages/core (ZenSyncEngine.cleanupOrphanBlobs);
 * this suite checks that the HarmonyOS client exposes it, keeps the button
 * disabled while a sync runs, and paints it with the theme tokens instead of
 * hardcoded colors.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = process.env.EASYREAD_REPO_ROOT || resolve(here, '../../..');
const etsDir = join(repoRoot, 'apps/harmony/entry/src/main/ets');

const indexSource = readFileSync(join(etsDir, 'pages/Index.ets'), 'utf8');
const serviceSource = readFileSync(join(etsDir, 'service/ZenSyncService.ets'), 'utf8');

/** The block of ArkTS that renders the cleanup button. */
function cleanupButtonBlock() {
  const start = indexSource.indexOf("Button('清理残留文件')");
  assert.ok(start >= 0, 'the sync panel has a 清理残留文件 button');
  const end = indexSource.indexOf('.onClick((): void => {', start);
  assert.ok(end > start, 'the cleanup button has an onClick handler');
  const close = indexSource.indexOf('})', end);
  return indexSource.slice(start, close + 2);
}

test('the sync service exposes the shared orphan cleanup', () => {
  assert.ok(serviceSource.includes('async cleanupOrphans(): Promise<number>'),
    'ZenSyncService has cleanupOrphans()');
  assert.ok(serviceSource.includes('engine.cleanupOrphanBlobs()'),
    'cleanupOrphans() calls the shared core engine');
  assert.ok(serviceSource.includes('正在同步中，请稍后再试'),
    'the service refuses to run while a sync is in flight');
});

test('the sync panel shows the cleanup button with a hint and busy guard', () => {
  const block = cleanupButtonBlock();
  assert.ok(block.includes('Theme.surface(this.themeName)'), 'the button uses the theme surface color');
  assert.ok(block.includes('Theme.fg(this.themeName)'), 'the button uses the theme foreground color');
  assert.ok(block.includes('.enabled(!this.syncBusy && !this.cleaningOrphans)'),
    'the button is disabled while a sync or another cleanup runs');
  assert.ok(block.includes('this.cleanupOrphans()'), 'the button calls the cleanup action');
  assert.ok(indexSource.includes('Text(\'清理已删除的无主文件，以及满 7 天无引用残留\')'),
    'the panel explains what the cleanup deletes');
  assert.ok(indexSource.includes("'已清理 ' + removed + ' 个残留文件'"),
    'the panel reports how many files were removed');
  assert.ok(indexSource.includes("'没有需要清理的残留文件'"),
    'the panel reports when there was nothing to remove');
  assert.ok(indexSource.includes("'清理失败：' + this.errorText(error)"),
    'the panel reports a failed cleanup');
});

test('the cleanup button uses theme tokens instead of hardcoded colors', () => {
  const block = cleanupButtonBlock();
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(block), false, 'no hardcoded hex color in the cleanup button');
  assert.equal(/rgb\(/.test(block), false, 'no hardcoded rgb color in the cleanup button');
});
