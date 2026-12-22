function encodeBase64(bytes) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function decodeBase64(value) {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0))
}

async function getEncryptionKey(secret) {
  if (typeof secret !== 'string' || secret.length < 32) {
    throw new Error('TENANT_SECRETS_KEY must contain at least 32 characters.')
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

export async function encryptTenantSecret(secret, encryptionKey) {
  if (!secret) return null
  const key = await getEncryptionKey(encryptionKey)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(secret),
  )
  return `${encodeBase64(iv)}.${encodeBase64(new Uint8Array(ciphertext))}`
}

export async function decryptTenantSecret(encrypted, encryptionKey) {
  if (!encrypted) return ''
  const key = await getEncryptionKey(encryptionKey)
  const [encodedIv, encodedCiphertext] = String(encrypted).split('.')
  if (!encodedIv || !encodedCiphertext) throw new Error('Stored tenant credential has an invalid format.')
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: decodeBase64(encodedIv) },
    key,
    decodeBase64(encodedCiphertext),
  )
  return new TextDecoder().decode(plaintext)
}
