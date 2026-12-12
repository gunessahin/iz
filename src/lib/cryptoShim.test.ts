import nodeCrypto from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createCipheriv, createDecipheriv, createHash, createHmac } from './cryptoShim'

describe('cryptoShim', () => {
  it('SHA-512 özeti Node crypto ile aynıdır', () => {
    const input = Buffer.from('örnek parola')
    const expected = nodeCrypto.createHash('sha512').update(input).digest('hex')
    expect(createHash('SHA512').update(input).digest('hex')).toBe(expected)
  })

  it('HMAC-SHA512 Node crypto ile aynıdır', () => {
    const key = Buffer.from('anahtar')
    const data = Buffer.from('veri')
    const expected = nodeCrypto.createHmac('sha512', key).update(data).digest('hex')
    expect(createHmac('SHA512', key).update(data).digest('hex')).toBe(expected)
  })

  it('AES-128-CBC şifreli veriyi çözer', () => {
    const key = Buffer.alloc(16, 7)
    const iv = Buffer.alloc(16, 3)
    const plain = Buffer.from('0123456789abcdef0123456789abcdef')
    const cipher = nodeCrypto.createCipheriv('aes-128-cbc', key, iv)
    cipher.setAutoPadding(false)
    const encrypted = Buffer.concat([cipher.update(plain), cipher.final()])

    const decipher = createDecipheriv('aes-128-cbc', key, iv)
    decipher.setAutoPadding(false)
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()])
    expect(Buffer.from(decrypted).toString()).toBe(plain.toString())
  })

  it('AES-128-ECB şifreli veriyi çözer', () => {
    const key = Buffer.alloc(16, 5)
    const plain = Buffer.from('0123456789abcdef0123456789abcdef')
    const cipher = nodeCrypto.createCipheriv('aes-128-ecb', key, Buffer.alloc(0))
    cipher.setAutoPadding(false)
    const encrypted = Buffer.concat([cipher.update(plain), cipher.final()])
    const decipher = createDecipheriv('aes-128-ecb', key, Buffer.alloc(0))
    decipher.setAutoPadding(false)
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()])
    expect(Buffer.from(decrypted).toString()).toBe(plain.toString())
  })

  it('AES-256-CBC şifrelemesi Node crypto ile çözülür', () => {
    const key = Buffer.alloc(32, 9)
    const iv = Buffer.alloc(16, 4)
    const plain = Buffer.from('abcdef0123456789abcdef0123456789')
    const cipher = createCipheriv('aes-256-cbc', key, iv)
    cipher.setAutoPadding(false)
    const encrypted = Buffer.concat([cipher.update(plain), cipher.final()])

    const decipher = nodeCrypto.createDecipheriv('aes-256-cbc', key, iv)
    decipher.setAutoPadding(false)
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()])
    expect(Buffer.from(decrypted).toString()).toBe(plain.toString())
  })
})
