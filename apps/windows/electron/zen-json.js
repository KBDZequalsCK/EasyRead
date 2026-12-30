'use strict';

/**
 * Canonical JSON serialization, byte-for-byte compatible with Apple
 * Foundation's JSONSerialization.
 *
 * The manifest checksum describes the snapshot body after it has been
 * re-serialized this way, NOT the uploaded file bytes. Foundation and
 * JSON.stringify disagree on two things that matter here:
 *
 * - numbers: Foundation uses C's printf("%.17g"), JSON.stringify uses the
 *   shortest round-trip form. 0.1 becomes 0.10000000000000001 under
 *   %.17g and stays 0.1 under JSON.stringify, so the two produce different
 *   SHA-256 digests and the phone rejects the snapshot.
 * - slashes: Foundation escapes every "/" as "\/".
 *
 * See packages/spec/PROTOCOL.md section 3.
 */

/** C printf("%.17g"), which is what Foundation uses for doubles. */
function formatNumber(value) {
  if (value === 0) {
    // Negative zero is normalized to positive zero. Foundation drops the sign
    // when it parses "-0", so keeping it here would make the same document
    // hash differently on the two platforms.
    return '0';
  }
  if (value < 0) {
    return '-' + formatNumber(-value);
  }
  if (!Number.isFinite(value)) {
    return 'null';
  }

  const exponential = value.toExponential(16);
  const eIndex = exponential.indexOf('e');
  let mantissa = exponential.substring(0, eIndex);
  const exponent = parseInt(exponential.substring(eIndex + 1), 10);
  if (mantissa.indexOf('.') >= 0) {
    while (mantissa.endsWith('0')) {
      mantissa = mantissa.substring(0, mantissa.length - 1);
    }
    if (mantissa.endsWith('.')) {
      mantissa = mantissa.substring(0, mantissa.length - 1);
    }
  }

  if (exponent < -4 || exponent >= 17) {
    const digits = mantissa.replace('.', '');
    let text = digits.charAt(0);
    if (digits.length > 1) {
      text += '.' + digits.substring(1);
    }
    const sign = exponent >= 0 ? '+' : '-';
    let exponentText = Math.abs(exponent).toString();
    while (exponentText.length < 2) {
      exponentText = '0' + exponentText;
    }
    return text + 'e' + sign + exponentText;
  }

  const digits = mantissa.replace('.', '');
  if (exponent >= 0) {
    const integerLength = exponent + 1;
    if (digits.length <= integerLength) {
      let result = digits;
      while (result.length < integerLength) {
        result += '0';
      }
      return result;
    }
    return digits.substring(0, integerLength) + '.' + digits.substring(integerLength);
  }
  let result = '0.';
  for (let i = 0; i < -exponent - 1; i++) {
    result += '0';
  }
  return result + digits;
}

function quoteString(value, escapeSlash) {
  let result = '"';
  for (const ch of value) {
    const code = ch.codePointAt(0);
    if (ch === '"') {
      result += '\\"';
    } else if (ch === '\\') {
      result += '\\\\';
    } else if (ch === '/') {
      result += escapeSlash ? '\\/' : '/';
    } else if (ch === '\b') {
      result += '\\b';
    } else if (ch === '\f') {
      result += '\\f';
    } else if (ch === '\n') {
      result += '\\n';
    } else if (ch === '\r') {
      result += '\\r';
    } else if (ch === '\t') {
      result += '\\t';
    } else if (code < 0x20) {
      const hex = code.toString(16);
      result += '\\u' + ('0000' + hex).substring(hex.length);
    } else {
      result += ch;
    }
  }
  return result + '"';
}

function write(value, builder, escapeSlash) {
  if (Array.isArray(value)) {
    builder.push('[');
    for (let i = 0; i < value.length; i++) {
      if (i > 0) builder.push(',');
      write(value[i], builder, escapeSlash);
    }
    builder.push(']');
    return;
  }
  if (value !== null && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    builder.push('{');
    for (let i = 0; i < keys.length; i++) {
      if (i > 0) builder.push(',');
      builder.push(quoteString(keys[i], escapeSlash));
      builder.push(':');
      write(value[keys[i]], builder, escapeSlash);
    }
    builder.push('}');
    return;
  }
  if (value === null) {
    builder.push('null');
    return;
  }
  if (typeof value === 'boolean') {
    builder.push(value ? 'true' : 'false');
    return;
  }
  if (typeof value === 'number') {
    builder.push(formatNumber(value));
    return;
  }
  builder.push(quoteString(String(value), escapeSlash));
}

/**
 * The canonical form Foundation hashes for the manifest checksum: sorted
 * keys, compact, escaped slashes, %.17g numbers.
 */
function canonicalize(value) {
  const builder = [];
  write(value, builder, true);
  return builder.join('');
}

/** Sorted keys, used for the manifest file, which ZenReader writes pretty-printed. */
function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = sortKeys(value[key]);
    return out;
  }
  return value;
}

module.exports = {
  canonicalize,
  formatNumber,
  quoteString,
  sortKeys,
};
