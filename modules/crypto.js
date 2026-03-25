/**
 * EduTrack Pro — Crypto Module
 * AES-256-GCM encryption/decryption using Web Crypto API
 * Used in content scripts for client-side crypto operations
 */

const EduTrackCrypto = (() => {
  'use strict';

  const LOG_PREFIX = '[EduTrack Crypto]';

  /**
   * Derive an AES-256-GCM key from a passphrase using PBKDF2
   */
  async function deriveKey(passphrase, salt) {
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(passphrase),
      'PBKDF2',
      false,
      ['deriveKey']
    );

    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: salt,
        iterations: 100000,
        hash: 'SHA-256'
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  /**
   * Encrypt plaintext string
   * @returns {{ salt: number[], iv: number[], data: number[] }}
   */
  async function encrypt(plaintext, passphrase) {
    try {
      const enc = new TextEncoder();
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const key = await deriveKey(passphrase, salt);

      const ciphertext = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        key,
        enc.encode(plaintext)
      );

      return {
        salt: Array.from(salt),
        iv: Array.from(iv),
        data: Array.from(new Uint8Array(ciphertext))
      };
    } catch (err) {
      console.error(`${LOG_PREFIX} Encryption error:`, err);
      throw new Error('Encryption failed');
    }
  }

  /**
   * Decrypt encrypted object back to plaintext
   * @param {{ salt: number[], iv: number[], data: number[] }} encrypted
   * @returns {string}
   */
  async function decrypt(encrypted, passphrase) {
    try {
      const salt = new Uint8Array(encrypted.salt);
      const iv = new Uint8Array(encrypted.iv);
      const data = new Uint8Array(encrypted.data);
      const key = await deriveKey(passphrase, salt);

      const decrypted = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv },
        key,
        data
      );

      return new TextDecoder().decode(decrypted);
    } catch (err) {
      console.error(`${LOG_PREFIX} Decryption error:`, err);
      throw new Error('Decryption failed — wrong passphrase or corrupted data');
    }
  }

  /**
   * Generate a simple hash for deduplication IDs
   * @param {string} input
   * @returns {string} hex hash
   */
  async function hash(input) {
    const enc = new TextEncoder();
    const buffer = await crypto.subtle.digest('SHA-256', enc.encode(input));
    return Array.from(new Uint8Array(buffer))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('')
      .substring(0, 16); // First 16 hex chars for compact IDs
  }

  return { encrypt, decrypt, hash };
})();
