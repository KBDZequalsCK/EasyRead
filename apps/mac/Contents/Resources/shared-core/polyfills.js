// polyfills.js — the minimum JavaScriptCore needs to run packages/core.
//
// Loaded into the JSContext BEFORE core.js.
//
// The shared kernel has zero platform imports: no TextEncoder, no crypto, no
// fetch, no URL, no atob/btoa. What it does need is a timer, because
// WebDavClient.ts retries with a backoff and ZenSyncEngine.ts backs off after
// a publish conflict. JavaScriptCore has no timer API, so this file installs
// a small timer queue that the Swift host drains with __easyReadPumpTimers().
//
// Everything below the "not required by the kernel today" marker exists
// because the host layer needs it (UTF-8 conversion, base64 for binary
// payloads that travel over the Swift bridge). Each block is independent and
// can be dropped one by one.

(function () {
  'use strict';

  var global = globalThis;

  // ---------------------------------------------------------------------
  // Timers: a queue the Swift host drains.
  // ---------------------------------------------------------------------
  var timers = [];
  var timerSeq = 1;

  global.setTimeout = function (callback, delayMs) {
    var id = timerSeq++;
    timers.push({ id: id, fn: callback, due: Date.now() + (delayMs > 0 ? delayMs : 0) });
    return id;
  };

  global.clearTimeout = function (id) {
    for (var i = 0; i < timers.length; i++) {
      if (timers[i].id === id) {
        timers.splice(i, 1);
        return;
      }
    }
  };

  global.setInterval = function (callback, delayMs) {
    var period = delayMs > 0 ? delayMs : 1;
    var id = global.setTimeout(function tick() {
      var index = -1;
      for (var i = 0; i < timers.length; i++) {
        if (timers[i].id === id) { index = i; break; }
      }
      if (index >= 0) { timers.splice(index, 1); }
      callback();
      global.setTimeout(tick, period);
    }, period);
    return id;
  };

  global.clearInterval = function (id) {
    global.clearTimeout(id);
  };

  /** Runs every timer whose deadline has passed. Returns how many ran. */
  global.__easyReadPumpTimers = function () {
    var now = Date.now();
    var ran = 0;
    for (;;) {
      var next = -1;
      for (var i = 0; i < timers.length; i++) {
        if (timers[i].due <= now) { next = i; break; }
      }
      if (next < 0) { break; }
      var timer = timers.splice(next, 1)[0];
      try {
        timer.fn();
      } catch (error) {
        if (global.__easyReadLog) { global.__easyReadLog('timer error: ' + error); }
      }
      ran += 1;
      if (ran > 1000) { break; }
    }
    return ran;
  };

  /** Milliseconds until the next timer is due, or -1 when nothing is pending. */
  global.__easyReadNextTimerDelay = function () {
    if (timers.length === 0) { return -1; }
    var soonest = Infinity;
    for (var i = 0; i < timers.length; i++) {
      if (timers[i].due < soonest) { soonest = timers[i].due; }
    }
    var delay = soonest - Date.now();
    return delay < 0 ? 0 : delay;
  };

  /** Number of timers the host has fired; used by the test report. */
  global.__easyReadTimersFired = 0;

  if (typeof global.queueMicrotask !== 'function') {
    global.queueMicrotask = function (callback) {
      Promise.resolve().then(callback);
    };
  }

  // ---------------------------------------------------------------------
  // console: route it to the native logger when the bridge is installed.
  // ---------------------------------------------------------------------
  var nativeBridge = global.__nativeBridge;
  if (typeof nativeBridge === 'function') {
    var originalConsole = global.console;
    var makeLogger = function (level, fallback) {
      return function () {
        var parts = [];
        for (var i = 0; i < arguments.length; i++) {
          var value = arguments[i];
          parts.push(typeof value === 'string' ? value : safeString(value));
        }
        var text = parts.join(' ');
        try {
          nativeBridge('log', JSON.stringify({ level: level, text: text }));
        } catch (error) {
          if (fallback) { fallback(text); }
        }
      };
    };
    global.console = {
      log: makeLogger('log', originalConsole && originalConsole.log),
      info: makeLogger('info', originalConsole && originalConsole.info),
      warn: makeLogger('warn', originalConsole && originalConsole.warn),
      error: makeLogger('error', originalConsole && originalConsole.error),
      debug: makeLogger('debug', originalConsole && originalConsole.debug)
    };
  }

  function safeString(value) {
    try {
      if (value === null) { return 'null'; }
      if (value === undefined) { return 'undefined'; }
      if (typeof value === 'object' && typeof value.stack === 'string') { return value.stack; }
      return String(value);
    } catch (error) {
      return '[unprintable]';
    }
  }

  // ---------------------------------------------------------------------
  // Base64 (JavaScriptCore has no atob/btoa).
  // ---------------------------------------------------------------------
  var B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

  // Lookup table: the value of every character code of the alphabet, -1 for
  // everything else. Decoding a whole book means decoding megabytes, and
  // `indexOf` per character turned that into a linear scan of the alphabet
  // for every single byte.
  var B64_VALUES = [];
  (function () {
    var i;
    for (i = 0; i < 256; i++) { B64_VALUES[i] = -1; }
    for (i = 0; i < B64_CHARS.length; i++) { B64_VALUES[B64_CHARS.charCodeAt(i)] = i; }
  })();

  // How many characters are turned into a string at once. JavaScriptCore
  // builds long strings faster in chunks than one character at a time, and
  // 8192 keeps the argument list of `String.fromCharCode` small.
  var CHUNK_SIZE = 0x2000;

  global.__easyReadB64Encode = function (bytes) {
    var out = '';
    var i = 0;
    for (; i + 2 < bytes.length; i += 3) {
      var b0 = bytes[i], b1 = bytes[i + 1], b2 = bytes[i + 2];
      out += B64_CHARS[b0 >> 2];
      out += B64_CHARS[((b0 & 3) << 4) | (b1 >> 4)];
      out += B64_CHARS[((b1 & 15) << 2) | (b2 >> 6)];
      out += B64_CHARS[b2 & 63];
    }
    var rest = bytes.length - i;
    if (rest === 1) {
      var c0 = bytes[i];
      out += B64_CHARS[c0 >> 2] + B64_CHARS[(c0 & 3) << 4] + '==';
    } else if (rest === 2) {
      var d0 = bytes[i], d1 = bytes[i + 1];
      out += B64_CHARS[d0 >> 2] + B64_CHARS[((d0 & 3) << 4) | (d1 >> 4)];
      out += B64_CHARS[((d1 & 15) << 2)] + '=';
    }
    return out;
  };

  global.__easyReadB64Decode = function (text) {
    var source = String(text);
    var length = source.length;
    // One pass collects the alphabet characters and their values. Everything
    // that is not part of the alphabet (padding, line breaks, spaces) is
    // dropped, exactly like the regular expression the old code used.
    var values = new Uint8Array(length);
    var count = 0;
    var i;
    for (i = 0; i < length; i++) {
      var code = source.charCodeAt(i);
      if (code > 255) { continue; }
      var value = B64_VALUES[code];
      if (value < 0) { continue; }
      values[count++] = value;
    }
    // The padding characters are dropped above, so the byte count has to be
    // derived from the remaining characters: 4 characters carry 3 bytes, the
    // trailing 2 or 3 characters carry 1 or 2 bytes.
    var groups = (count / 4) | 0;
    var rest = count % 4;
    var byteLength = groups * 3 + (rest === 2 ? 1 : (rest === 3 ? 2 : 0));
    var bytes = new Uint8Array(byteLength);
    var out = 0;
    var p = 0;
    for (; p + 3 < count; p += 4) {
      var c0 = values[p], c1 = values[p + 1], c2 = values[p + 2], c3 = values[p + 3];
      bytes[out++] = ((c0 << 2) | (c1 >> 4)) & 255;
      bytes[out++] = (((c1 & 15) << 4) | (c2 >> 2)) & 255;
      bytes[out++] = (((c2 & 3) << 6) | c3) & 255;
    }
    if (rest === 2) {
      var d0 = values[p], d1 = values[p + 1];
      bytes[out++] = ((d0 << 2) | (d1 >> 4)) & 255;
    } else if (rest === 3) {
      var e0 = values[p], e1 = values[p + 1], e2 = values[p + 2];
      bytes[out++] = ((e0 << 2) | (e1 >> 4)) & 255;
      bytes[out++] = (((e1 & 15) << 4) | (e2 >> 2)) & 255;
    }
    return bytes;
  };

  global.btoa = global.btoa || function (text) {
    var bytes = [];
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      if (code > 255) { throw new Error('btoa: string contains characters outside of Latin1'); }
      bytes.push(code);
    }
    return global.__easyReadB64Encode(new Uint8Array(bytes));
  };

  global.atob = global.atob || function (text) {
    var bytes = global.__easyReadB64Decode(text);
    var out = '';
    for (var start = 0; start < bytes.length; start += CHUNK_SIZE) {
      var end = Math.min(start + CHUNK_SIZE, bytes.length);
      var chunk = new Array(end - start);
      for (var i = start; i < end; i++) { chunk[i - start] = bytes[i]; }
      out += String.fromCharCode.apply(null, chunk);
    }
    return out;
  };

  // ---------------------------------------------------------------------
  // UTF-8 <-> string.
  // ---------------------------------------------------------------------
  global.__easyReadUtf8Encode = function (text) {
    var out = [];
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      if (code >= 0xD800 && code <= 0xDBFF && i + 1 < text.length) {
        var low = text.charCodeAt(i + 1);
        if (low >= 0xDC00 && low <= 0xDFFF) {
          code = 0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00);
          i += 1;
        }
      }
      if (code < 0x80) {
        out.push(code);
      } else if (code < 0x800) {
        out.push(0xC0 | (code >> 6), 0x80 | (code & 0x3F));
      } else if (code < 0x10000) {
        out.push(0xE0 | (code >> 12), 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F));
      } else {
        out.push(0xF0 | (code >> 18), 0x80 | ((code >> 12) & 0x3F),
                 0x80 | ((code >> 6) & 0x3F), 0x80 | (code & 0x3F));
      }
    }
    return new Uint8Array(out);
  };

  global.__easyReadUtf8Decode = function (bytes) {
    // A whole book goes through here, so the string is built in chunks
    // instead of one `String.fromCharCode` call per character.
    var parts = [];
    var chunk = [];
    var i = 0;
    while (i < bytes.length) {
      var b = bytes[i++];
      var code;
      if (b < 0x80) {
        code = b;
      } else if (b >= 0xC0 && b < 0xE0) {
        code = ((b & 0x1F) << 6) | (bytes[i++] & 0x3F);
      } else if (b >= 0xE0 && b < 0xF0) {
        code = ((b & 0x0F) << 12) | ((bytes[i++] & 0x3F) << 6) | (bytes[i++] & 0x3F);
      } else {
        code = ((b & 0x07) << 18) | ((bytes[i++] & 0x3F) << 12) |
               ((bytes[i++] & 0x3F) << 6) | (bytes[i++] & 0x3F);
      }
      if (code > 0xFFFF) {
        code -= 0x10000;
        chunk.push(0xD800 + (code >> 10), 0xDC00 + (code & 0x3FF));
      } else {
        chunk.push(code);
      }
      if (chunk.length >= CHUNK_SIZE) {
        parts.push(String.fromCharCode.apply(null, chunk));
        chunk = [];
      }
    }
    if (chunk.length > 0) { parts.push(String.fromCharCode.apply(null, chunk)); }
    return parts.join('');
  };

  if (typeof global.TextEncoder !== 'function') {
    global.TextEncoder = function () {
      this.encode = function (text) { return global.__easyReadUtf8Encode(String(text)); };
    };
  }
  if (typeof global.TextDecoder !== 'function') {
    global.TextDecoder = function () {
      this.decode = function (bytes) {
        if (!bytes) { return ''; }
        return global.__easyReadUtf8Decode(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
      };
    };
  }
})();
