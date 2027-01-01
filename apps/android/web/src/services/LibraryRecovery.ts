/**
 * The shelf recovery rules live in the shared core so the HarmonyOS and the
 * Android app cannot drift apart. This module only forwards them.
 */
import {
  LibraryRecoveryCandidate,
  LibraryRecoveryPlan,
  backupLibraryFileName,
  brokenLibraryFileName,
  chooseLibraryRecovery,
  chooseLibraryRecoveryCandidate,
  corruptLibraryFileName,
  isValidLibraryJson,
  renameBackupLibraryFileName,
  shouldPreserveCorruptInBak
} from 'easyread_core';

export {
  LibraryRecoveryCandidate,
  LibraryRecoveryPlan,
  backupLibraryFileName,
  brokenLibraryFileName,
  chooseLibraryRecovery,
  chooseLibraryRecoveryCandidate,
  corruptLibraryFileName,
  isValidLibraryJson,
  renameBackupLibraryFileName,
  shouldPreserveCorruptInBak
};
