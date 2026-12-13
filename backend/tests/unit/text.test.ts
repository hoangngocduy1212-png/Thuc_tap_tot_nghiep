import { describe, expect, it } from 'vitest';
import { normalizeVietnameseText } from '../../src/utils/text';

describe('normalizeVietnameseText', () => {
  it('removes Vietnamese accents and maps đ to d', () => {
    expect(normalizeVietnameseText('Đường Hòa Bình, Thủ Đức')).toBe('duong hoa binh, thu duc');
  });

  it('collapses and trims whitespace', () => {
    expect(normalizeVietnameseText('  Thủ   Đức  ')).toBe('thu duc');
  });
});