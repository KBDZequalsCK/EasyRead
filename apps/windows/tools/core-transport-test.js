'use strict';

/**
 * The Windows WebDAV transport against a local fake server.
 *
 * Three things are checked here, because each of them decides what bytes
 * the four clients end up with:
 *
 * - the snapshot entry is the only authority for a book's object: the
 *   manifest index never redirects a download to another object, or this
 *   client would store different bytes than the other three;
 * - a request that never gets an answer and a transfer that stalls are
 *   told apart, and a request the user stopped is told apart from both;
 * - a cancel really aborts the request that is in flight.
 *
 * Run only this suite with: node tools/core-transport-test.js
 */

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const { CoreWebDavTransport, ABORT_CANCELLED, ABORT_TIMEOUT } = require('../electron/core-transport');

const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);

/** A fake server that answers with whatever the test needs. */
function startServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port, base: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

function closeServer(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

async function testSnapshotEntryWins() {
  const requested = [];
  const manifest = JSON.stringify({
    books: [
      { objectID: 'oid-1', remotePath: `objects/books/${SHA_B}.epub`, sha256: SHA_B, size: 4 },
    ],
  });
  const snapshot = JSON.stringify({
    files: [
      {
        objectID: 'oid-1',
        fileSize: 4,
        extraJSON: { webdav: { path: `objects/books/${SHA_A}.epub` } },
      },
    ],
  });
  const { server, base } = await startServer((req, res) => {
    requested.push(req.url);
    if (req.url.endsWith('/manifest.json')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(manifest);
      return;
    }
    if (req.url.endsWith('/readerzen.json')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(snapshot);
      return;
    }
    res.writeHead(200, { 'content-type': 'application/octet-stream' });
    res.end('BOOK');
  });
  try {
    const transport = new CoreWebDavTransport({ server: base });
    await transport.send({ method: 'GET', url: `${base}/EasyRead/manifest.json` });
    await transport.send({ method: 'GET', url: `${base}/EasyRead/snapshots/20260101-000000/readerzen.json` });
    const response = await transport.send({
      method: 'GET',
      url: `${base}/EasyRead/objects/books/${SHA_A}.epub`,
    });
    assert.strictEqual(response.status, 200);
    assert.ok(
      requested.some((url) => url.includes(SHA_A)),
      'the object named by the snapshot entry is downloaded'
    );
    assert.ok(
      !requested.some((url) => url.includes(SHA_B)),
      'the manifest index never redirects the download to another object'
    );
  } finally {
    await closeServer(server);
  }
}

async function testConnectTimeout() {
  const { server, base } = await startServer(() => {
    // Never answer: the connection is open but the server says nothing.
  });
  try {
    const transport = new CoreWebDavTransport({ server: base, requestTimeout: 250 });
    await assert.rejects(
      () => transport.send({ method: 'GET', url: `${base}/EasyRead/manifest.json` }),
      (error) => {
        assert.strictEqual(error.message, '连接或读取服务器超时，请检查网络');
        assert.strictEqual(transport.abortReason, ABORT_TIMEOUT);
        return true;
      },
      'a request that never gets an answer times out'
    );
  } finally {
    server.closeAllConnections();
    await closeServer(server);
  }
}

async function testUploadTimeout() {
  const { server, base } = await startServer(() => {
    // Never answer.
  });
  try {
    const transport = new CoreWebDavTransport({ server: base, requestTimeout: 250 });
    await assert.rejects(
      () => transport.send({ method: 'PUT', url: `${base}/EasyRead/objects/books/x.epub`, bodyText: 'x' }),
      (error) => {
        assert.strictEqual(error.message, '上传超时，请检查网络后重试');
        return true;
      },
      'an upload that never gets an answer times out'
    );
  } finally {
    server.closeAllConnections();
    await closeServer(server);
  }
}

async function testIdleTimeout() {
  const { server, base } = await startServer((req, res) => {
    // The headers arrive, the body never does: the transfer stalls.
    res.writeHead(200, { 'content-type': 'application/json', 'content-length': '64' });
    res.write('{"');
    // No end.
  });
  try {
    const transport = new CoreWebDavTransport({ server: base, requestTimeout: 5000, idleTimeout: 250 });
    await assert.rejects(
      () => transport.send({ method: 'GET', url: `${base}/EasyRead/manifest.json` }),
      (error) => {
        assert.strictEqual(error.message, '读取服务器响应超时');
        return true;
      },
      'a transfer that stalls is an idle timeout, not a connect timeout'
    );
  } finally {
    server.closeAllConnections();
    await closeServer(server);
  }
}

async function testCancelAborts() {
  const { server, base } = await startServer(() => {
    // Never answer.
  });
  try {
    const transport = new CoreWebDavTransport({ server: base, requestTimeout: 10000 });
    const pending = transport.send({ method: 'GET', url: `${base}/EasyRead/manifest.json` });
    setTimeout(() => transport.cancel(), 60);
    await assert.rejects(
      () => pending,
      (error) => {
        assert.strictEqual(error.message, '同步已取消');
        assert.strictEqual(transport.abortReason, ABORT_CANCELLED);
        return true;
      },
      'a cancelled run says so instead of claiming a timeout'
    );
  } finally {
    server.closeAllConnections();
    await closeServer(server);
  }
}

async function testSlowUploadIsNotCutOff() {
  // A body the server does not read right away: the client has to wait for
  // the socket, so the transfer takes longer than the answer timeout. The
  // transfer is bounded by the idle clock, not by the total time.
  const { server, base } = await startServer((req, res) => {
    setTimeout(() => {
      req.resume();
      req.on('end', () => {
        res.writeHead(201);
        res.end('');
      });
    }, 700);
  });
  const file = path.join(os.tmpdir(), `easyread-upload-${process.pid}.bin`);
  try {
    fs.writeFileSync(file, Buffer.alloc(24 * 1024 * 1024, 0x61));
    const transport = new CoreWebDavTransport({
      server: base,
      requestTimeout: 250,
      idleTimeout: 5000,
    });
    const response = await transport.send({
      method: 'PUT',
      url: `${base}/EasyRead/objects/books/slow.bin`,
      bodyPath: file,
    });
    assert.strictEqual(response.status, 201, 'a slow but steady upload is not cut off');
  } finally {
    server.closeAllConnections();
    await closeServer(server);
    fs.rmSync(file, { force: true });
  }
}

async function main() {
  await testSnapshotEntryWins();
  await testConnectTimeout();
  await testUploadTimeout();
  await testIdleTimeout();
  await testCancelAborts();
  await testSlowUploadIsNotCutOff();
  console.log('✓ core transport OK (snapshot authority, timeouts, cancel)');
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});
