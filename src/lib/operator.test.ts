import { describe, expect, it } from 'vitest'
import { formatMsisdn, normalizeMsisdn, operatorOf } from './operator'

describe('operatorOf', () => {
  it('numara bloğuna göre operatörü bulur', () => {
    expect(operatorOf('05321234567')).toBe('Turkcell')
    expect(operatorOf('05421234567')).toBe('Vodafone')
    expect(operatorOf('05051234567')).toBe('Türk Telekom')
    expect(operatorOf('05551234567')).toBe('Türk Telekom')
    expect(operatorOf('05611234567')).toBe('Turkcell')
  })

  it('ülke kodlu ve öneksiz numarayı tanır', () => {
    expect(operatorOf('905321234567')).toBe('Turkcell')
    expect(operatorOf('5321234567')).toBe('Turkcell')
    expect(operatorOf('5000002001')).toBe('Türk Telekom')
  })

  it('bilinmeyen numarada Bilinmiyor döner', () => {
    expect(operatorOf('02121234567')).toBe('Bilinmiyor')
    expect(operatorOf('')).toBe('Bilinmiyor')
  })
})

describe('formatMsisdn', () => {
  it('numarayı 4-3-2-2 düzeninde yazar', () => {
    expect(formatMsisdn('05321234567')).toBe('0532 123 45 67')
    expect(formatMsisdn('905321234567')).toBe('0532 123 45 67')
  })

  it('tanınmayan biçimi olduğu gibi bırakır', () => {
    expect(formatMsisdn('12345')).toBe('12345')
    expect(normalizeMsisdn('12345')).toBe('12345')
  })
})
