/**
 * JavaScript injected into every HTML book page.
 *
 * The reader program itself lives in the shared core so the HarmonyOS and the
 * Android reader run the same code. Only the platform switches differ: this
 * app delivers the book in chapter sized windows, pushes a live
 * configuration through the ArkUI bridge and lets a tap toggle the chrome.
 */
import { buildReaderScript, ReaderScriptOptions } from 'easyread_core';

const HARMONY_READER_SCRIPT_OPTIONS: ReaderScriptOptions = {
  bridgeObject: 'easyread',
  pagerObject: 'easyreadPager',
  windowing: true,
  liveConfig: true,
  tapTurnsPage: false,
  animatePageTurn: false,
  reserveChromeInset: true
};

export const READER_SCRIPT: string = buildReaderScript(HARMONY_READER_SCRIPT_OPTIONS);
