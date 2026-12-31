import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectEpubCover, coverExtensionForEntry } from '../entry/src/main/ets/service/EpubCover.ts';
import { htmlVisibleTextLength, normalizedHtmlText } from '../entry/src/main/ets/service/WindowTextRules.ts';
import { HtmlText } from 'easyread_core';

const CONTAINER = '<?xml version="1.0"?><container><rootfiles>' +
  '<rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>' +
  '</rootfiles></container>';

function makeZipStub(opfXml, chapters = {}) {
  const readNames = [];
  return {
    readNames,
    readText(name) {
      readNames.push(name);
      if (name === 'META-INF/container.xml') return CONTAINER;
      if (name === 'OEBPS/content.opf') return opfXml;
      if (Object.prototype.hasOwnProperty.call(chapters, name)) return chapters[name];
      return null;
    },
  };
}

test('EPUB cover locator reads only container + OPF and finds cover-image outside spine loop', () => {
  const opf = `<?xml version="1.0"?>
  <package><metadata><dc:title>  我的书 </dc:title><dc:creator>作者甲</dc:creator></metadata>
  <manifest>
    <item id="ch1" href="Text/ch1.xhtml" media-type="application/xhtml+xml"/>
    <item id="art" href="Images/cover%20art.png" media-type="image/png" properties="cover-image"/>
  </manifest>
  <spine><itemref idref="ch1"/></spine></package>`;
  const zip = makeZipStub(opf, { 'OEBPS/Text/ch1.xhtml': '<html><body>secret chapter</body></html>' });
  const info = inspectEpubCover(zip);
  assert.equal(info.entryPath, 'OEBPS/Images/cover art.png');
  assert.equal(info.title, '我的书');
  assert.equal(info.author, '作者甲');
  assert.deepEqual(zip.readNames, ['META-INF/container.xml', 'OEBPS/content.opf']);
});

test('EPUB cover locator supports legacy meta name=cover and image id fallbacks', () => {
  const metaOpf = `<package><metadata><title>T</title><meta name="Cover" content="coverId"/></metadata>
    <manifest><item id="coverId" href="cover.jpg" media-type="image/jpeg"/></manifest></package>`;
  const metaInfo = inspectEpubCover(makeZipStub(metaOpf));
  assert.equal(metaInfo.entryPath, 'OEBPS/cover.jpg');

  const fallbackOpf = `<package><metadata><title>T2</title></metadata>
    <manifest><item id="my-cover" href="images/my-cover.webp" media-type="image/webp"/></manifest></package>`;
  assert.equal(inspectEpubCover(makeZipStub(fallbackOpf)).entryPath, 'OEBPS/images/my-cover.webp');

  const missing = inspectEpubCover({ readText: () => null });
  assert.equal(missing.entryPath, '');
  assert.equal(coverExtensionForEntry('A/cover.jpeg'), 'jpeg');
});

test('window locator normalization uses core entity decoding while length rule stays exact', () => {
  const html = '<p>R&amp;D&nbsp; 继续<br/>下一行</p><style>.x{}</style>';
  const expectedNorm = HtmlText.stripTags(html).replace(/[\s\u3000\u00a0\u200b\ufeff]+/g, '');
  assert.equal(normalizedHtmlText(html), expectedNorm);
  assert.ok(normalizedHtmlText('<p>R&amp;D 继续</p>').includes('R&D'));

  // Tags skipped, entity token counted once, spaces preserved as before.
  assert.equal(htmlVisibleTextLength('<p>A &amp; B<br/>C</p>', 0, 20), 6);
  assert.equal(htmlVisibleTextLength('<p>abcd</p>', 4, 6), 2);
});
