export interface SecretStoreBackend {
  readSecret(): string | null;
  writeSecret(secret: string): void;
  removeSecret(): void;
}

export class VaultLoadOutcome {
  password: string = '';
  base64ForFile: string = '';
  rewriteFile: boolean = false;
}

export class VaultStoreOutcome {
  base64ForFile: string = '';
}

/**
 * Keeps WebDAV passwords in system Asset Store when available, migrating the
 * legacy Base64 field once. When Asset Store fails, memory and Base64 file
 * fallback stay consistent with each other.
 */
export class SyncPasswordVault {
  private backend: SecretStoreBackend;
  private memoryPassword: string = '';
  private assetAvailable: boolean = true;
  private ignoreAssetSecret: boolean = false;

  constructor(backend: SecretStoreBackend) {
    this.backend = backend;
  }

  load(legacyBase64: string, decode: (value: string) => string,
    encode: (value: string) => string): VaultLoadOutcome {
    let assetSecret: string | null = null;
    let readOk = false;
    try {
      assetSecret = this.backend.readSecret();
      readOk = true;
    } catch (error) {
      readOk = false;
    }
    this.assetAvailable = readOk && !this.ignoreAssetSecret;

    let password = '';
    let legacyDecoded = '';
    let rewrite = false;
    if (this.assetAvailable) {
      if (assetSecret !== null && assetSecret.length > 0) {
        password = assetSecret;
        this.memoryPassword = assetSecret;
        // A healthy Asset Store entry makes any leftover file copy redundant.
        rewrite = legacyBase64.length > 0;
      } else {
        if (legacyBase64.length > 0) {
          legacyDecoded = decode(legacyBase64);
          password = legacyDecoded;
        }
        if (password.length > 0) {
          try {
            this.backend.writeSecret(password);
            this.memoryPassword = password;
            this.ignoreAssetSecret = false;
            rewrite = true;
          } catch (error) {
            this.assetAvailable = false;
            this.memoryPassword = password;
            rewrite = false;
          }
        } else if (legacyBase64.length > 0) {
          // Undecodable legacy copy can be cleaned once Asset Store is healthy.
          rewrite = true;
        }
      }
    }

    if (!this.assetAvailable) {
      if (legacyBase64.length > 0 && password.length === 0) {
        legacyDecoded = decode(legacyBase64);
        password = legacyDecoded;
      }
      if (password.length === 0) {
        password = this.memoryPassword;
      }
      this.memoryPassword = password;
    }

    const outcome = new VaultLoadOutcome();
    outcome.password = password;
    outcome.base64ForFile = this.assetAvailable || password.length === 0 ? '' : encode(password);
    if (!this.assetAvailable && legacyBase64.length > 0 && password === legacyDecoded) {
      outcome.base64ForFile = legacyBase64;
    }
    outcome.rewriteFile = rewrite || (!this.assetAvailable && legacyBase64.length === 0 && password.length > 0);
    return outcome;
  }

  store(password: string, encode: (value: string) => string): VaultStoreOutcome {
    const outcome = new VaultStoreOutcome();
    this.memoryPassword = password;
    if (password.length === 0) {
      try {
        this.backend.removeSecret();
        this.assetAvailable = true;
        this.ignoreAssetSecret = false;
      } catch (error) {
        this.assetAvailable = false;
        this.ignoreAssetSecret = true;
      }
      outcome.base64ForFile = '';
      return outcome;
    }

    try {
      this.backend.writeSecret(password);
      this.assetAvailable = true;
      this.ignoreAssetSecret = false;
      outcome.base64ForFile = '';
    } catch (error) {
      this.assetAvailable = false;
      outcome.base64ForFile = encode(password);
    }
    return outcome;
  }

  clear(): void {
    this.memoryPassword = '';
    this.store('', (value: string): string => value);
  }

  usesAssetStore(): boolean {
    return this.assetAvailable && !this.ignoreAssetSecret;
  }
}
