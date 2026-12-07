import { csvCell, decodeCsv, detectDelimiter, toCsv } from './csv.util';

describe('csv', () => {
  it('quotes commas, quotes and newlines', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('x\ny')).toBe('"x\ny"');
  });
  it('defuses formulas', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('@cmd')).toBe("'@cmd");
  });
  it('writes null as empty', () => expect(csvCell(null)).toBe(''));
  it('joins rows with CRLF', () => expect(toCsv(['a', 'b'], [[1, 2]])).toBe('a,b\r\n1,2\r\n'));
});

describe('csv for Turkish spreadsheets', () => {
  it('quotes the chosen separator', () => expect(csvCell('a;b', ';')).toBe('"a;b"'));
  it('does not quote a comma when the separator is a semicolon', () => expect(csvCell('a,b', ';')).toBe('a,b'));
  it('joins with semicolons and adds the mark', () => expect(toCsv(['a', 'b'], [[1, 2]], { delimiter: ';', bom: true })).toBe('﻿a;b\r\n1;2\r\n'));
  it('detects the separator from the header', () => {
    expect(detectDelimiter('product_key;name;price\r\nx;y;1')).toBe(';');
    expect(detectDelimiter('product_key,name,price')).toBe(',');
    expect(detectDelimiter('﻿product_key\tname')).toBe('\t');
    expect(detectDelimiter('single')).toBe(',');
  });
  it('reads UTF-8 and falls back to Windows-1254', () => {
    expect(decodeCsv(Buffer.from('Şişe', 'utf8'))).toBe('Şişe');
    // "Şişe" in Windows-1254: Ş=0xDE, i, ş=0xFE, e
    expect(decodeCsv(Buffer.from([0xde, 0x69, 0xfe, 0x65]))).toBe('Şişe');
  });
});
