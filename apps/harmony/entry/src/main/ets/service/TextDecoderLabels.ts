/**
 * Maps encoding labels from core TextCodec.externalDecoder to label strings
 * documented for HarmonyOS util.TextDecoder in @ohos.util.d.ts.
 *
 * The documented list uses `shift_jis` (underscore), `windows-874`,
 * `windows-1250`..`windows-1258`, `gbk`/`gb18030`/`gb2312` and the `iso-8859-*`
 * subset below. Returns '' for labels outside that documented set so the
 * caller can signal failure to core instead of passing an unsupported label
 * to util.TextDecoder.
 */
function buildHarmonyEncodingLabels(): Map<string, string> {
  const map = new Map<string, string>();
  const canonical: string[] = [
    'utf-8', 'utf-16le', 'utf-16be',
    'gbk', 'gb18030', 'big5', 'shift_jis', 'euc-jp', 'iso-2022-jp', 'euc-kr',
    'ibm866', 'koi8-r', 'koi8-u', 'macintosh', 'x-mac-cyrillic',
    'windows-874',
    'iso-8859-1', 'iso-8859-2', 'iso-8859-3', 'iso-8859-4', 'iso-8859-5',
    'iso-8859-6', 'iso-8859-7', 'iso-8859-8', 'iso-8859-8-i', 'iso-8859-10',
    'iso-8859-13', 'iso-8859-14', 'iso-8859-15'
  ];
  for (let i = 0; i < canonical.length; i++) {
    map.set(canonical[i], canonical[i]);
  }
  for (let codePage = 1250; codePage <= 1258; codePage++) {
    const label = 'windows-' + codePage;
    map.set(label, label);
  }
  map.set('shift-jis', 'shift_jis');
  map.set('sjis', 'shift_jis');
  map.set('gb2312', 'gbk');
  map.set('utf8', 'utf-8');
  return map;
}

const HARMONY_ENCODING_LABELS: Map<string, string> = buildHarmonyEncodingLabels();

export function normalizeHarmonyEncodingLabel(encoding: string): string {
  const key = encoding.trim().toLowerCase();
  if (key.length === 0) {
    return '';
  }
  const mapped = HARMONY_ENCODING_LABELS.get(key);
  return mapped !== undefined ? mapped : '';
}
