import AsyncStorage from '@react-native-async-storage/async-storage';

// Use a static key for simplicity and to avoid SecureStore errors
const ENCRYPTION_KEY = 'dcwd-leak-repair-static-secure-key-2024';

// Simple XOR Cipher implementation to avoid external dependencies like crypto-js
const xorCipher = (text, key) => {
  let result = '';
  for (let i = 0; i < text.length; i++) {
    const charCode = text.charCodeAt(i) ^ key.charCodeAt(i % key.length);
    result += String.fromCharCode(charCode);
  }
  return result;
};

// Helper to convert string to Hex (to make XOR output safe for storage)
const stringToHex = (str) => {
  let hex = '';
  for (let i = 0; i < str.length; i++) {
    hex += str.charCodeAt(i).toString(16).padStart(2, '0');
  }
  return hex;
};

// Helper to convert Hex to string
const hexToString = (hex) => {
  // Validate hex input to prevent processing garbage/legacy data
  if (!hex || hex.length % 2 !== 0 || /[^0-9a-fA-F]/.test(hex)) {
    throw new Error('Invalid hex string');
  }
  let str = '';
  for (let i = 0; i < hex.length; i += 2) {
    str += String.fromCharCode(parseInt(hex.substr(i, 2), 16));
  }
  return str;
};

async function encryptString(value) {
  if (!value) return '';
  try {
    // 1. XOR Encrypt
    const xored = xorCipher(value, ENCRYPTION_KEY);
    // 2. Convert to Hex for safe storage
    return stringToHex(xored);
  } catch (error) {
    console.error('SecureDataService: Encryption failed', error);
    throw error;
  }
}

async function decryptString(value) {
  if (!value) return '';
  // 1. Convert from Hex
  const xored = hexToString(value);
  // 2. XOR Decrypt (XOR is symmetric)
  const decrypted = xorCipher(xored, ENCRYPTION_KEY);

  if (!decrypted) throw new Error('Decryption resulted in empty string');
  return decrypted;
}

function decryptStringSync(value) {
  if (!value) return '';
  try {
    const xored = hexToString(value);
    return xorCipher(xored, ENCRYPTION_KEY);
  } catch (e) {
    return '';
  }
}

async function setEncryptedItem(storageKey, value) {
  try {
    // Always stringify to ensure consistency. 
    // Even strings like "token" become "\"token\"" which JSON.parse handles correctly.
    const payload = JSON.stringify(value);
    const encrypted = await encryptString(payload);
    await AsyncStorage.setItem(storageKey, encrypted);
  } catch (error) {
    console.error(`SecureDataService: Failed to set item ${storageKey}`, error);
  }
}

async function getDecryptedItem(storageKey) {
  try {
    const stored = await AsyncStorage.getItem(storageKey);
    if (!stored) return null;

    try {
      const decrypted = await decryptString(stored);
      // Try to parse, but handle legacy raw strings that weren't stringified
      try {
        return JSON.parse(decrypted);
      } catch (e) {
        return decrypted;
      }
    } catch (decryptError) {
      // Decryption failed. Try plaintext recovery.
      try {
        const parsed = JSON.parse(stored);
        await setEncryptedItem(storageKey, parsed);
        return parsed;
      } catch (parseError) {
        // Not valid JSON. If it's a raw string (legacy token), migrate it.
        if (typeof stored === 'string' && stored.length > 0) {
          await setEncryptedItem(storageKey, stored);
          return stored;
        }

        // Data is likely corrupted or garbage
        console.warn(`SecureDataService: Could not recover data for ${storageKey}. Clearing.`);
        await AsyncStorage.removeItem(storageKey);
        return null;
      }
    }
  } catch (error) {
    console.error(`SecureDataService: Error retrieving ${storageKey}`, error);
    return null;
  }
}

async function removeItem(storageKey) {
  await AsyncStorage.removeItem(storageKey);
}

export default {
  setEncryptedItem,
  getDecryptedItem,
  removeItem,
  encryptString,
  decryptString,
  decryptStringSync,
};
