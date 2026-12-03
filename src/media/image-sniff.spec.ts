import { sniffImage, uploadBytesProblem } from './image-sniff';

const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(8)]);
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(12)]);
const gif = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(10)]);
const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBP'), Buffer.alloc(4)]);

describe('sniffImage', () => {
  it('recognises the picture types we accept', () => {
    expect(sniffImage(png)).toBe('image/png');
    expect(sniffImage(jpeg)).toBe('image/jpeg');
    expect(sniffImage(gif)).toBe('image/gif');
    expect(sniffImage(webp)).toBe('image/webp');
  });

  it('turns away everything else', () => {
    expect(sniffImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
    expect(sniffImage(Buffer.from('<!DOCTYPE html><script>alert(1)</script>'))).toBeNull();
    expect(sniffImage(Buffer.from('%PDF-1.7'))).toBeNull();
    expect(sniffImage(Buffer.from([0x4d, 0x5a, 0x90, 0x00]))).toBeNull(); // a Windows program
    expect(sniffImage(Buffer.from('PK\u0003\u0004'))).toBeNull(); // a zip
    expect(sniffImage(Buffer.alloc(0))).toBeNull();
  });

  it('is not fooled by the magic bytes appearing later in the file', () => {
    expect(sniffImage(Buffer.concat([Buffer.from('<html>'), png]))).toBeNull();
  });
});

describe('uploadBytesProblem', () => {
  it('passes a picture that matches what was declared', () => {
    expect(uploadBytesProblem('image/png', png)).toBeNull();
    expect(uploadBytesProblem('image/jpeg', jpeg)).toBeNull();
    expect(uploadBytesProblem('image/jpg', jpeg)).toBeNull();
  });

  it('catches a file that is not a picture at all', () => {
    expect(uploadBytesProblem('image/png', Buffer.from('<svg onload=alert(1)>'))).toContain('not a JPEG, PNG, GIF or WebP');
  });

  it('catches a picture uploaded under the wrong type', () => {
    expect(uploadBytesProblem('image/png', gif)).toContain('is a GIF, not a PNG');
  });
});
