import { safeStorage } from 'electron'
import type { SecretCipher } from './token-store'

/**
 * Electron safeStorage adapter: DPAPI on Windows, Keychain on macOS, and the
 * system keyring on Linux. This is the only place the app touches safeStorage.
 */
export const electronSafeStorageCipher: SecretCipher = {
  isAvailable: () => {
    try {
      return safeStorage.isEncryptionAvailable()
    } catch {
      return false
    }
  },
  encrypt: (plainText) => safeStorage.encryptString(plainText),
  decrypt: (encrypted) => safeStorage.decryptString(encrypted)
}
