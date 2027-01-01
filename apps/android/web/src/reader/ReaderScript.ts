/**
 * JavaScript injected into every HTML book page.
 *
 * The reader program itself lives in the shared core so the HarmonyOS and the
 * Android reader run the same code. Only the platform switches differ: this
 * app renders the whole book at once, turns the page on a tap and slides
 * between pages.
 */
import { buildReaderScript, ReaderScriptOptions } from 'easyread_core';

const ANDROID_READER_SCRIPT_OPTIONS: ReaderScriptOptions = {
  bridgeObject: 'easyread',
  pagerObject: 'easyreadPager',
  // The chapter windowing of the shared reader script is off on Android: it
  // changes how the reader lays out and turns the pages, and the Android
  // reader has its own gestures, the "tap turns the page" behaviour and the
  // two page mode. Turning it on would need the reader of this app to be
  // rebuilt around the window API, so only the parse cache was added here.
  windowing: false,
  liveConfig: false,
  tapTurnsPage: true,
  animatePageTurn: true,
  reserveChromeInset: false
};

export const READER_SCRIPT: string = buildReaderScript(ANDROID_READER_SCRIPT_OPTIONS);
