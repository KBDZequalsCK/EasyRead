/**
 * JSON tree used for the Jianguoyun/ZenReader snapshot format.
 *
 * The Mac and the phone validate a snapshot by re-serializing it with
 * Foundation (remove top-level createdAt, sort keys, compact form, escape
 * every "/" as "\/", %.17g numbers) and hashing those bytes. A plain
 * JSON.parse/stringify round-trip changes number and slash shapes, so this
 * module implements the same serializer exactly.
 */
export enum JsonKind {
  OBJECT = 0,
  ARRAY = 1,
  STRING = 2,
  NUMBER = 3,
  BOOL = 4,
  NULL = 5
}

export class JsonNode {
  kind: JsonKind = JsonKind.NULL;
  objectValue: Map<string, JsonNode> = new Map<string, JsonNode>();
  arrayValue: JsonNode[] = [];
  stringValue: string = '';
  numberValue: number = 0;
  /**
   * The number exactly as it appeared in the parsed document. Some runtimes
   * turn a decimal string into a double that is one ulp off, so the text is
   * kept to render the canonical form from the digits that were written.
   */
  numberText: string = '';
  boolValue: boolean = false;

  static object(): JsonNode {
    const node = new JsonNode();
    node.kind = JsonKind.OBJECT;
    return node;
  }

  static array(): JsonNode {
    const node = new JsonNode();
    node.kind = JsonKind.ARRAY;
    return node;
  }

  static string(value: string): JsonNode {
    const node = new JsonNode();
    node.kind = JsonKind.STRING;
    node.stringValue = value;
    return node;
  }

  static number(value: number): JsonNode {
    const node = new JsonNode();
    node.kind = JsonKind.NUMBER;
    node.numberValue = value;
    return node;
  }

  static bool(value: boolean): JsonNode {
    const node = new JsonNode();
    node.kind = JsonKind.BOOL;
    node.boolValue = value;
    return node;
  }

  static nullValue(): JsonNode {
    return new JsonNode();
  }

  get(key: string): JsonNode | null {
    if (this.kind !== JsonKind.OBJECT) {
      return null;
    }
    const value = this.objectValue.get(key);
    return value !== undefined ? value : null;
  }

  set(key: string, value: JsonNode): void {
    if (this.kind !== JsonKind.OBJECT) {
      this.kind = JsonKind.OBJECT;
    }
    this.objectValue.set(key, value);
  }

  remove(key: string): void {
    if (this.kind === JsonKind.OBJECT) {
      this.objectValue.delete(key);
    }
  }

  get length(): number {
    if (this.kind === JsonKind.ARRAY) {
      return this.arrayValue.length;
    }
    if (this.kind === JsonKind.OBJECT) {
      return this.objectValue.size;
    }
    return 0;
  }

  asString(defaultValue: string = ''): string {
    return this.kind === JsonKind.STRING ? this.stringValue : defaultValue;
  }

  asNumber(defaultValue: number = 0): number {
    if (this.kind === JsonKind.NUMBER) {
      return this.numberValue;
    }
    if (this.kind === JsonKind.STRING) {
      const parsed = Number(this.stringValue.trim());
      return isNaN(parsed) ? defaultValue : parsed;
    }
    return defaultValue;
  }

  asInt(defaultValue: number = 0): number {
    const value = this.asNumber(defaultValue);
    return Math.trunc(value);
  }

  asBool(defaultValue: boolean = false): boolean {
    if (this.kind === JsonKind.BOOL) {
      return this.boolValue;
    }
    if (this.kind === JsonKind.NUMBER) {
      return this.numberValue !== 0;
    }
    return defaultValue;
  }

  isNull(): boolean {
    return this.kind === JsonKind.NULL;
  }

  copy(): JsonNode {
    const node = new JsonNode();
    node.kind = this.kind;
    node.stringValue = this.stringValue;
    node.numberValue = this.numberValue;
    node.numberText = this.numberText;
    node.boolValue = this.boolValue;
    if (this.kind === JsonKind.ARRAY) {
      for (let i = 0; i < this.arrayValue.length; i++) {
        node.arrayValue.push(this.arrayValue[i].copy());
      }
    } else if (this.kind === JsonKind.OBJECT) {
      this.objectValue.forEach((value: JsonNode, key: string): void => {
        node.objectValue.set(key, value.copy());
      });
    }
    return node;
  }
}

export class JsonCodec {
  static parse(text: string): JsonNode {
    const parser = new JsonParser(text);
    const node = parser.parseValue();
    parser.finish();
    return node;
  }

  static stringify(node: JsonNode, sorted: boolean, pretty: boolean, escapeSlash: boolean): string {
    const builder: string[] = [];
    JsonWriter.write(node, builder, 0, sorted, pretty, escapeSlash);
    return builder.join('');
  }

  /** The canonical payload Foundation hashes for manifest dataSha256. */
  static canonical(node: JsonNode): string {
    return JsonCodec.stringify(node, true, false, true);
  }

  static utf8(value: string): Uint8Array {
    return new Utf8Encoder().encode(value);
  }
}

class JsonParser {
  private static readonly MAX_DEPTH: number = 512;

  private text: string;
  private index: number = 0;

  constructor(text: string) {
    this.text = text;
  }

  skipWhitespace(): void {
    while (this.index < this.text.length) {
      const ch = this.text.charCodeAt(this.index);
      if (ch === 0x20 || ch === 0x09 || ch === 0x0A || ch === 0x0D) {
        this.index += 1;
      } else {
        break;
      }
    }
  }

  finish(): void {
    this.skipWhitespace();
    if (this.index < this.text.length) {
      throw this.error('unexpected trailing characters');
    }
  }

  parseValue(depth: number = 0): JsonNode {
    if (depth > JsonParser.MAX_DEPTH) {
      throw this.error('maximum nesting depth exceeded');
    }
    this.skipWhitespace();
    if (this.index >= this.text.length) {
      throw this.error('unexpected end of input');
    }
    const ch = this.text.charAt(this.index);
    if (ch === '{') {
      return this.parseObject(depth);
    }
    if (ch === '[') {
      return this.parseArray(depth);
    }
    if (ch === '"') {
      return JsonNode.string(this.parseString());
    }
    if (ch === 't' && this.text.startsWith('true', this.index)) {
      this.index += 4;
      return JsonNode.bool(true);
    }
    if (ch === 'f' && this.text.startsWith('false', this.index)) {
      this.index += 5;
      return JsonNode.bool(false);
    }
    if (ch === 'n' && this.text.startsWith('null', this.index)) {
      this.index += 4;
      return JsonNode.nullValue();
    }
    const code = this.text.charCodeAt(this.index);
    if (ch === '-' || (code >= 48 && code <= 57)) {
      return this.parseNumber();
    }
    throw this.error('unexpected character ' + ch);
  }

  private parseObject(depth: number): JsonNode {
    const node = JsonNode.object();
    this.index += 1;
    this.skipWhitespace();
    if (this.index < this.text.length && this.text.charAt(this.index) === '}') {
      this.index += 1;
      return node;
    }
    while (true) {
      this.skipWhitespace();
      if (this.index >= this.text.length) {
        throw this.error('unterminated object');
      }
      if (this.text.charAt(this.index) !== '"') {
        throw this.error('expected string key in object');
      }
      const key = this.parseString();
      this.skipWhitespace();
      if (this.index >= this.text.length || this.text.charAt(this.index) !== ':') {
        throw this.error('expected : after object key');
      }
      this.index += 1;
      const value = this.parseValue(depth + 1);
      node.objectValue.set(key, value);
      this.skipWhitespace();
      if (this.index >= this.text.length) {
        throw this.error('unterminated object');
      }
      const ch = this.text.charAt(this.index);
      if (ch === ',') {
        this.index += 1;
        continue;
      }
      if (ch === '}') {
        this.index += 1;
        return node;
      }
      throw this.error('expected , or } in object');
    }
  }

  private parseArray(depth: number): JsonNode {
    const node = JsonNode.array();
    this.index += 1;
    this.skipWhitespace();
    if (this.index < this.text.length && this.text.charAt(this.index) === ']') {
      this.index += 1;
      return node;
    }
    while (true) {
      this.skipWhitespace();
      if (this.index >= this.text.length) {
        throw this.error('unterminated array');
      }
      node.arrayValue.push(this.parseValue(depth + 1));
      this.skipWhitespace();
      if (this.index >= this.text.length) {
        throw this.error('unterminated array');
      }
      const ch = this.text.charAt(this.index);
      if (ch === ',') {
        this.index += 1;
        continue;
      }
      if (ch === ']') {
        this.index += 1;
        return node;
      }
      throw this.error('expected , or ] in array');
    }
  }

  private parseString(): string {
    const start = this.index;
    this.index += 1;
    const parts: string[] = [];
    let segmentStart = this.index;
    while (this.index < this.text.length) {
      const code = this.text.charCodeAt(this.index);
      if (code === 0x22) {
        parts.push(this.text.substring(segmentStart, this.index));
        this.index += 1;
        return parts.join('');
      }
      if (code === 0x5C) {
        parts.push(this.text.substring(segmentStart, this.index));
        this.index += 1;
        if (this.index >= this.text.length) {
          throw this.error('unterminated escape sequence');
        }
        const escape = this.text.charAt(this.index);
        this.index += 1;
        if (escape === '"' || escape === '\\' || escape === '/') {
          parts.push(escape);
        } else if (escape === 'b') {
          parts.push('\b');
        } else if (escape === 'f') {
          parts.push('\f');
        } else if (escape === 'n') {
          parts.push('\n');
        } else if (escape === 'r') {
          parts.push('\r');
        } else if (escape === 't') {
          parts.push('\t');
        } else if (escape === 'u') {
          if (this.index + 4 > this.text.length) {
            throw this.error('incomplete \\u escape');
          }
          let value = 0;
          for (let i = 0; i < 4; i++) {
            const digit = JsonParser.hexDigit(this.text.charCodeAt(this.index + i));
            if (digit < 0) {
              throw this.errorAt('invalid hex digit in \\u escape', this.index + i);
            }
            value = (value << 4) | digit;
          }
          this.index += 4;
          parts.push(String.fromCharCode(value));
        } else {
          throw this.error('invalid escape sequence');
        }
        segmentStart = this.index;
        continue;
      }
      if (code < 0x20) {
        throw this.error('unescaped control character in string');
      }
      this.index += 1;
    }
    throw this.errorAt('unterminated string', start);
  }

  private parseNumber(): JsonNode {
    const start = this.index;
    const length = this.text.length;
    if (this.text.charCodeAt(this.index) === 0x2D) {
      this.index += 1;
    }
    if (this.index >= length) {
      throw this.error('incomplete number');
    }
    let code = this.text.charCodeAt(this.index);
    if (code === 0x30) {
      this.index += 1;
      if (this.index < length) {
        const next = this.text.charCodeAt(this.index);
        if (next >= 48 && next <= 57) {
          throw this.error('leading zero in number');
        }
      }
    } else if (code >= 49 && code <= 57) {
      this.index += 1;
      while (this.index < length) {
        code = this.text.charCodeAt(this.index);
        if (code < 48 || code > 57) {
          break;
        }
        this.index += 1;
      }
    } else {
      throw this.error('invalid number');
    }

    if (this.index < length && this.text.charCodeAt(this.index) === 0x2E) {
      this.index += 1;
      if (this.index >= length || !JsonParser.isDigit(this.text.charCodeAt(this.index))) {
        throw this.error('expected digit after decimal point');
      }
      while (this.index < length && JsonParser.isDigit(this.text.charCodeAt(this.index))) {
        this.index += 1;
      }
    }

    if (this.index < length) {
      const marker = this.text.charCodeAt(this.index);
      if (marker === 0x65 || marker === 0x45) {
        this.index += 1;
        if (this.index < length) {
          const sign = this.text.charCodeAt(this.index);
          if (sign === 0x2B || sign === 0x2D) {
            this.index += 1;
          }
        }
        if (this.index >= length || !JsonParser.isDigit(this.text.charCodeAt(this.index))) {
          throw this.error('expected digit in exponent');
        }
        while (this.index < length && JsonParser.isDigit(this.text.charCodeAt(this.index))) {
          this.index += 1;
        }
      }
    }

    const literal = this.text.substring(start, this.index);
    const value = Number(literal);
    if (!Number.isFinite(value)) {
      throw this.errorAt('number is not finite', start);
    }
    const node = JsonNode.number(value);
    node.numberText = literal;
    return node;
  }

  private error(message: string): Error {
    return this.errorAt(message, this.index);
  }

  private errorAt(message: string, offset: number): Error {
    return new Error('JSON parse error at offset ' + offset + ': ' + message);
  }

  private static isDigit(code: number): boolean {
    return code >= 48 && code <= 57;
  }

  private static hexDigit(code: number): number {
    if (code >= 48 && code <= 57) {
      return code - 48;
    }
    if (code >= 65 && code <= 70) {
      return code - 65 + 10;
    }
    if (code >= 97 && code <= 102) {
      return code - 97 + 10;
    }
    return -1;
  }
}

class JsonWriter {
  static write(node: JsonNode, builder: string[], depth: number, sorted: boolean,
    pretty: boolean, escapeSlash: boolean): void {
    if (node.kind === JsonKind.OBJECT) {
      const keys: string[] = [];
      node.objectValue.forEach((value: JsonNode, key: string): void => {
        keys.push(key);
      });
      if (sorted) {
        keys.sort();
      }
      if (keys.length === 0) {
        if (pretty) {
          builder.push('{\n\n' + JsonWriter.indent(depth) + '}');
        } else {
          builder.push('{}');
        }
        return;
      }
      builder.push('{');
      for (let i = 0; i < keys.length; i++) {
        if (i > 0) {
          builder.push(',');
        }
        if (pretty) {
          builder.push('\n' + JsonWriter.indent(depth + 1));
        }
        builder.push(JsonWriter.quote(keys[i], escapeSlash));
        builder.push(pretty ? ' : ' : ':');
        const value = node.objectValue.get(keys[i]);
        if (value !== undefined) {
          JsonWriter.write(value, builder, depth + 1, sorted, pretty, escapeSlash);
        } else {
          builder.push('null');
        }
      }
      if (pretty) {
        builder.push('\n' + JsonWriter.indent(depth));
      }
      builder.push('}');
      return;
    }
    if (node.kind === JsonKind.ARRAY) {
      if (node.arrayValue.length === 0) {
        if (pretty) {
          builder.push('[\n\n' + JsonWriter.indent(depth) + ']');
        } else {
          builder.push('[]');
        }
        return;
      }
      builder.push('[');
      for (let i = 0; i < node.arrayValue.length; i++) {
        if (i > 0) {
          builder.push(',');
        }
        if (pretty) {
          builder.push('\n' + JsonWriter.indent(depth + 1));
        }
        JsonWriter.write(node.arrayValue[i], builder, depth + 1, sorted, pretty, escapeSlash);
      }
      if (pretty) {
        builder.push('\n' + JsonWriter.indent(depth));
      }
      builder.push(']');
      return;
    }
    if (node.kind === JsonKind.STRING) {
      builder.push(JsonWriter.quote(node.stringValue, escapeSlash));
      return;
    }
    if (node.kind === JsonKind.NUMBER) {
      builder.push(JsonWriter.numberOf(node));
      return;
    }
    if (node.kind === JsonKind.BOOL) {
      builder.push(node.boolValue ? 'true' : 'false');
      return;
    }
    builder.push('null');
  }

  private static indent(depth: number): string {
    let result = '';
    for (let i = 0; i < depth; i++) {
      result += '  ';
    }
    return result;
  }

  static quote(value: string, escapeSlash: boolean): string {
    let result = '"';
    for (let i = 0; i < value.length; i++) {
      const ch = value.charAt(i);
      const code = value.charCodeAt(i);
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

  /** C printf("%.17g") formatting, which Foundation uses for doubles. */
  /**
   * Renders a number node. The digits that were parsed win: a runtime whose
   * decimal string conversion is one ulp off would otherwise change the last
   * digit and hash the document differently from every other client. The
   * parsed value is only used when no neighbouring double reproduces the
   * text, which happens for numbers that were not written in the canonical
   * form in the first place.
   */
  static numberOf(node: JsonNode): string {
    const text = node.numberText;
    if (text.length === 0) {
      return JsonWriter.number(node.numberValue);
    }
    const direct = JsonWriter.number(node.numberValue);
    if (direct === text) {
      return direct;
    }
    for (let step = 1; step <= 4; step++) {
      const up = JsonWriter.neighbour(node.numberValue, step);
      if (JsonWriter.number(up) === text) {
        return text;
      }
      const down = JsonWriter.neighbour(node.numberValue, -step);
      if (JsonWriter.number(down) === text) {
        return text;
      }
    }
    return direct;
  }

  /**
   * The double `steps` ulp away from `value`: a positive step moves away from
   * zero, a negative step moves towards it. The raw bit pattern of a double
   * is sign and magnitude, so stepping the low word up always grows the
   * magnitude and stepping it down always shrinks it.
   */
  private static neighbour(value: number, steps: number): number {
    const buffer = new ArrayBuffer(8);
    const view = new DataView(buffer);
    view.setFloat64(0, value);
    let high = view.getUint32(0);
    let low = view.getUint32(4);
    const magnitude = steps > 0 ? steps : -steps;
    for (let i = 0; i < magnitude; i++) {
      if (steps > 0) {
        if (low === 0xFFFFFFFF) {
          low = 0;
          high += 1;
        } else {
          low += 1;
        }
      } else {
        if (low === 0) {
          low = 0xFFFFFFFF;
          high -= 1;
        } else {
          low -= 1;
        }
      }
    }
    view.setUint32(0, high);
    view.setUint32(4, low);
    return view.getFloat64(0);
  }

  static number(value: number): string {
    if (value === 0) {
      // Negative zero is normalized to positive zero. Foundation drops the
      // sign when it parses "-0", so keeping it here would make the same
      // document hash differently on the two platforms.
      return '0';
    }
    if (value < 0) {
      return '-' + JsonWriter.number(-value);
    }
    if (!isFinite(value)) {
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
      let digits = mantissa.replace('.', '');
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
}

/**
 * Encodes a string as UTF-8 the way every platform serializer does.
 *
 * A lone surrogate cannot be represented in UTF-8, so it becomes U+FFFD
 * (the WHATWG replacement) instead of the illegal `ED A0 80` byte sequence.
 * Without this the same snapshot hashed to different bytes on macOS, where
 * Foundation re-serializes the string with a replacement character.
 */
class Utf8Encoder {
  encode(value: string): Uint8Array {
    const bytes: number[] = [];
    for (let i = 0; i < value.length; i++) {
      let code = value.charCodeAt(i);
      if (code >= 0xD800 && code <= 0xDBFF) {
        const low = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
        if (low >= 0xDC00 && low <= 0xDFFF) {
          code = 0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00);
          i += 1;
        } else {
          code = 0xFFFD;
        }
      } else if (code >= 0xDC00 && code <= 0xDFFF) {
        code = 0xFFFD;
      }
      if (code < 0x80) {
        bytes.push(code);
      } else if (code < 0x800) {
        bytes.push(0xC0 | (code >> 6), 0x80 | (code & 0x3F));
      } else if (code < 0x10000) {
        bytes.push(0xE0 | (code >> 12), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F));
      } else {
        bytes.push(0xF0 | (code >> 18), 0x80 | ((code >> 12) & 0x3F),
          0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F));
      }
    }
    return new Uint8Array(bytes);
  }
}
