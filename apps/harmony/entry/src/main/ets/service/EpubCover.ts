import { baseName, dirName, HtmlText, resolvePath, stripExtension, XmlLite, ZipArchive } from 'easyread_core';

export class EpubCoverInfo {
  entryPath: string = '';
  title: string = '';
  author: string = '';
}

interface EpubCoverItem {
  id: string;
  href: string;
  path: string;
  mediaType: string;
  properties: string;
}

class EpubCoverItemImpl implements EpubCoverItem {
  id: string = '';
  href: string = '';
  path: string = '';
  mediaType: string = '';
  properties: string = '';
}

function imageExtension(path: string, mediaType: string): string {
  if (mediaType.indexOf('png') >= 0) {
    return 'png';
  }
  if (mediaType.indexOf('webp') >= 0) {
    return 'webp';
  }
  if (mediaType.indexOf('gif') >= 0) {
    return 'gif';
  }
  const dot = path.lastIndexOf('.');
  return dot >= 0 ? path.substring(dot + 1).toLowerCase() : 'jpg';
}

/**
 * Reads only container.xml and OPF metadata/manifest to locate the cover entry.
 * Chapter XHTML is never opened or rendered.
 */
export function inspectEpubCover(zip: ZipArchive): EpubCoverInfo {
  const info = new EpubCoverInfo();
  const container = zip.readText('META-INF/container.xml');
  if (container === null) {
    return info;
  }
  const rootFiles = XmlLite.tags(container, 'rootfile');
  let opfPath = '';
  for (let i = 0; i < rootFiles.length; i++) {
    const path = XmlLite.attr(rootFiles[i], 'full-path');
    const mediaType = XmlLite.attr(rootFiles[i], 'media-type');
    if (path.length > 0 && (mediaType.length === 0 || mediaType.indexOf('oebps-package') >= 0)) {
      opfPath = path;
      break;
    }
  }
  if (opfPath.length === 0 && rootFiles.length > 0) {
    opfPath = XmlLite.attr(rootFiles[0], 'full-path');
  }
  if (opfPath.length === 0) {
    return info;
  }
  const opf = zip.readText(opfPath);
  if (opf === null) {
    return info;
  }
  const opfDir = dirName(opfPath);
  info.title = HtmlText.collapseWhitespace(XmlLite.decode(XmlLite.firstInner(opf, 'title')));
  if (info.title.length === 0) {
    info.title = stripExtension(baseName(opfPath));
  }
  info.author = HtmlText.collapseWhitespace(XmlLite.decode(XmlLite.firstInner(opf, 'creator')));

  const items = XmlLite.tags(opf, 'item');
  const byId: Map<string, EpubCoverItem> = new Map<string, EpubCoverItem>();
  let propertyCover = '';
  for (let i = 0; i < items.length; i++) {
    const item = new EpubCoverItemImpl();
    item.id = XmlLite.attr(items[i], 'id');
    item.href = XmlLite.attr(items[i], 'href');
    item.mediaType = XmlLite.attr(items[i], 'media-type');
    item.properties = XmlLite.attr(items[i], 'properties');
    item.path = resolvePath(opfDir, item.href);
    if (item.id.length > 0) {
      byId.set(item.id, item);
    }
    const tokens = item.properties.split(/\s+/);
    if (propertyCover.length === 0 && tokens.indexOf('cover-image') >= 0 && item.path.length > 0) {
      propertyCover = item.path;
    }
  }

  let coverItemPath = propertyCover;
  if (coverItemPath.length === 0) {
    const metas = XmlLite.tags(opf, 'meta');
    for (let i = 0; i < metas.length; i++) {
      if (XmlLite.attr(metas[i], 'name').toLowerCase() !== 'cover') {
        continue;
      }
      const coverId = XmlLite.attr(metas[i], 'content');
      const found = byId.get(coverId);
      if (found !== undefined && found.path.length > 0) {
        coverItemPath = found.path;
      }
      break;
    }
  }
  if (coverItemPath.length === 0) {
    for (let i = 0; i < items.length; i++) {
      const item = byId.get(XmlLite.attr(items[i], 'id'));
      if (item === undefined) {
        continue;
      }
      const hint = (item.id + ' ' + item.href).toLowerCase();
      const isImage = item.mediaType.indexOf('image/') === 0 ||
        /\.(jpe?g|png|webp|gif)$/i.test(item.path);
      if (isImage && hint.indexOf('cover') >= 0) {
        coverItemPath = item.path;
        break;
      }
    }
  }
  if (coverItemPath.length > 0) {
    info.entryPath = coverItemPath;
  }
  return info;
}

export function coverExtensionForEntry(path: string): string {
  return imageExtension(path, '');
}
