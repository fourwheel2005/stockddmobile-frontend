import { describe, expect, it } from 'vitest';
import { loginUrlFor, safeReturnPath } from '../returnPath';

describe('safeReturnPath', () => {
  it('keeps in-app paths with their query', () => {
    expect(safeReturnPath('/pos')).toBe('/pos');
    expect(safeReturnPath('/deposits?status=READY')).toBe('/deposits?status=READY');
  });

  it('refuses outside or looping targets', () => {
    expect(safeReturnPath(null)).toBeNull();
    expect(safeReturnPath('')).toBeNull();
    expect(safeReturnPath('https://evil.example')).toBeNull();
    expect(safeReturnPath('//evil.example')).toBeNull();
    expect(safeReturnPath('/\\evil.example')).toBeNull();
    expect(safeReturnPath('/login')).toBeNull();
    expect(safeReturnPath('/login?next=%2Fpos')).toBeNull();
  });
});

describe('loginUrlFor', () => {
  it('remembers the current page', () => {
    expect(loginUrlFor('/pos', '?deposit=1')).toBe('/login?next=%2Fpos%3Fdeposit%3D1');
    expect(loginUrlFor('/login')).toBe('/login');
  });
});
