import { Buffer } from 'buffer'
import CryptoJS from 'crypto-js'

/**
 * Tarayıcıda Node `crypto` API'sinin yalnızca officecrypto-tool'un kullandığı
 * bölümünü crypto-js ile karşılar. Vite `crypto` alias'ı bu modüle yönlenir.
 */

type Input = Buffer | Uint8Array | string

function toWordArray(input: Input): CryptoJS.lib.WordArray {
  if (typeof input === 'string') return CryptoJS.enc.Utf8.parse(input)
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  const words: number[] = []
  for (let i = 0; i < bytes.length; i++) words[i >>> 2] = (words[i >>> 2] || 0) | (bytes[i] << (24 - (i % 4) * 8))
  return CryptoJS.lib.WordArray.create(words, bytes.length)
}

function toBuffer(wordArray: CryptoJS.lib.WordArray): Buffer {
  const bytes = new Uint8Array(wordArray.sigBytes)
  for (let i = 0; i < wordArray.sigBytes; i++) {
    bytes[i] = (wordArray.words[i >>> 2] >>> (24 - (i % 4) * 8)) & 0xff
  }
  return Buffer.from(bytes)
}

const HASHES: Record<string, typeof CryptoJS.algo.SHA256> = {
  md5: CryptoJS.algo.MD5 as unknown as typeof CryptoJS.algo.SHA256,
  sha1: CryptoJS.algo.SHA1 as unknown as typeof CryptoJS.algo.SHA256,
  sha256: CryptoJS.algo.SHA256,
  sha512: CryptoJS.algo.SHA512 as unknown as typeof CryptoJS.algo.SHA256
}

function hasher(algorithm: string) {
  const algo = HASHES[algorithm.toLowerCase()]
  if (!algo) throw new Error(`Desteklenmeyen özet algoritması: ${algorithm}`)
  return algo.create()
}

export function createHash(algorithm: string) {
  const hash = hasher(algorithm)
  return {
    update(data: Input) {
      hash.update(toWordArray(data))
      return this
    },
    digest(encoding?: string) {
      const result = hash.finalize()
      return encoding === 'hex' ? result.toString(CryptoJS.enc.Hex) : toBuffer(result)
    }
  }
}

export function createHmac(algorithm: string, key: Input) {
  const algo = HASHES[algorithm.toLowerCase()]
  if (!algo) throw new Error(`Desteklenmeyen HMAC algoritması: ${algorithm}`)
  const hmac = CryptoJS.algo.HMAC.create(algo, toWordArray(key))
  return {
    update(data: Input) {
      hmac.update(toWordArray(data))
      return this
    },
    digest(encoding?: string) {
      const result = hmac.finalize()
      return encoding === 'hex' ? result.toString(CryptoJS.enc.Hex) : toBuffer(result)
    }
  }
}

function runCipher(encrypt: boolean, algorithm: string, key: Input, iv: Input, data: Buffer): Buffer {
  const name = algorithm.toLowerCase()
  const keyWordArray = toWordArray(key)
  if (name === 'rc4') {
    if (encrypt) {
      const result = CryptoJS.RC4.encrypt(toWordArray(data), keyWordArray)
      return toBuffer(result.ciphertext)
    }
    const result = CryptoJS.RC4.decrypt(
      { ciphertext: toWordArray(data) } as unknown as CryptoJS.lib.CipherParams,
      keyWordArray
    )
    return toBuffer(result)
  }
  const match = name.match(/^aes-(\d+)-(cbc|ecb)$/)
  if (!match) throw new Error(`Desteklenmeyen şifreleme algoritması: ${algorithm}`)
  const config: CryptoJS.lib.CipherParams | Record<string, unknown> = {
    mode: match[2] === 'ecb' ? CryptoJS.mode.ECB : CryptoJS.mode.CBC,
    padding: CryptoJS.pad.NoPadding
  }
  if (match[2] === 'cbc') {
    ;(config as Record<string, unknown>).iv = toWordArray(iv || new Uint8Array(16))
  }
  if (encrypt) {
    const result = CryptoJS.AES.encrypt(toWordArray(data), keyWordArray, config)
    return toBuffer(result.ciphertext)
  }
  const result = CryptoJS.AES.decrypt(
    { ciphertext: toWordArray(data) } as unknown as CryptoJS.lib.CipherParams,
    keyWordArray,
    config
  )
  return toBuffer(result)
}

function streamingCipher(encrypt: boolean, algorithm: string, key: Input, iv: Input) {
  const chunks: Buffer[] = []
  return {
    setAutoPadding(_autoPadding?: boolean) {
      return this
    },
    update(data: Input) {
      chunks.push(toBuffer(toWordArray(data)))
      return Buffer.alloc(0)
    },
    final() {
      return runCipher(encrypt, algorithm, key, iv, Buffer.concat(chunks))
    }
  }
}

export function createDecipheriv(algorithm: string, key: Input, iv: Input) {
  return streamingCipher(false, algorithm, key, iv)
}

export function createCipheriv(algorithm: string, key: Input, iv: Input) {
  return streamingCipher(true, algorithm, key, iv)
}

export function randomBytes(size: number): Buffer {
  const bytes = new Uint8Array(size)
  globalThis.crypto.getRandomValues(bytes)
  return Buffer.from(bytes)
}

export function getHashes(): string[] {
  return Object.keys(HASHES)
}
