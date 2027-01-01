'use strict';

/**
 * The runtime around a sync run.
 *
 * Three things are checked here:
 *
 * - only the books the cloud knows about get a text model. A model holds the
 *   whole text of a book, and a book that never leaves the device has no
 *   position to publish;
 * - the models are released when the run ends, successful or not;
 * - a cancel really stops the run: the request that is in flight is
 *   aborted and the run says it was cancelled.
 *
 * Run only this suite with: node tools/sync-runtime-test.js
 */

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

process.env.APPDATA = fs.mkdtempSync(path.join(os.tmpdir(), 'easyread-sync-runtime-'));

const { library, webdav } = require('../electron/store');
const webdavSync = require('../electron/webdav');
const textModel = require('../electron/text-model');
const { WindowsSyncHost } = require('../electron/core-sync-host');

const PASSWORD = 'app-password';

function configure(base) {
  webdav.data.settings.server = base;
  webdav.data.settings.username = 'reader@example.com';
  webdav.data.settings.password = 'raw:' + Buffer.from(PASSWORD).toString('base64');
  webdav.data.settings.enabled = true;
  webdav.data.settings.remoteLayout = 'easyread';
}

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer(() => {
      // Never answer: the run has to be stopped by the user.
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, base: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

async function testOnlyTheCloudShelfGetsAModel() {
  const work = process.env.APPDATA;
  const textPath = path.join(work, 'model-book.txt');
  fs.writeFileSync(textPath, '第一章\n这一章的正文，足够长，好让文本模型真的建立起来。\n', 'utf8');
  const localPath = path.join(work, 'local-only.chm');
  fs.writeFileSync(localPath, 'not a book the cloud knows', 'utf8');

  const host = new WindowsSyncHost({ settings: webdav.data.settings, password: PASSWORD });
  library.data.books.push(
    { id: 'bk-text', path: textPath, format: 'TXT', title: 'text', source: 'folder' },
    { id: 'bk-local', path: localPath, format: 'CHM', title: 'local only', source: 'folder' }
  );
  try {
    await host.prepareModels();
    assert.strictEqual(host.models.size, 1, 'only the book the cloud syncs has a model');
    assert.ok(host.models.has(textPath), 'the synced book has a model');
    assert.ok(!host.models.has(localPath), 'a book the cloud never sees has no model');
  } finally {
    library.data.books.length = 0;
    host.clearModels();
  }
}

async function testModelsAreReleasedAndCancelWorks() {
  const { server, base } = await startServer();
  try {
    configure(base);
    // A model that is built before the run has to be gone afterwards.
    const work = process.env.APPDATA;
    const textPath = path.join(work, 'released-book.txt');
    fs.writeFileSync(textPath, '第一章\n这一章的正文，足够长，好让文本模型真的建立起来。\n', 'utf8');
    await textModel.textModelFor({ path: textPath, format: 'TXT' });
    assert.ok(textModel._test.cacheSize() > 0, 'the model is cached before the run');

    const run = webdavSync.sync('auto');
    // Wait until the run is on the wire, then stop it.
    let host = null;
    for (let attempt = 0; attempt < 50 && !host; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      const active = webdavSync._test.activeRun();
      if (active) host = active.host;
    }
    assert.ok(host, 'the run reached the network');

    const cancelled = webdavSync.cancel();
    assert.strictEqual(cancelled.ok, true, 'the cancel is accepted');

    const result = await run;
    assert.strictEqual(result.ok, false, 'a cancelled run does not report success');
    assert.ok(
      /取消/.test(String(result.error || '')),
      `the run says it was cancelled (${result.error})`
    );
    assert.strictEqual(host.models.size, 0, 'the text models are released when the run ends');
    assert.strictEqual(textModel._test.cacheSize(), 0, 'the model cache is released when the run ends');
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

async function main() {
  await testOnlyTheCloudShelfGetsAModel();
  await testModelsAreReleasedAndCancelWorks();
  console.log('✓ sync runtime OK (models, cancel)');
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});
