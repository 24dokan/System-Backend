import { isValidCode, judgeNames, mergeGallery, nextCode, normalizeCode, parsePictureName } from './product-code.rules';

describe('product codes', () => {
  it('are compared without regard to case or edge spaces', () => {
    expect(normalizeCode('  tshirt-1 ')).toBe('TSHIRT-1');
  });
  it('accept letters, digits and hyphens', () => {
    for (const c of ['P0001', 'tshirt-1', 'AB', 'A1-B2-C3', '123']) expect(isValidCode(c)).toBe(true);
  });
  it('refuse what would break a file name or is too short or long', () => {
    for (const c of ['', 'A', 'has space', 'under_score', '-start', 'dot.dot', 'é1', 'X'.repeat(31)]) expect(isValidCode(c)).toBe(false);
  });
  it('numbers new ones from the highest P number', () => {
    expect(nextCode([])).toBe('P0001');
    expect(nextCode(['P0001', 'P0007', 'TSHIRT-1'])).toBe('P0008');
    expect(nextCode(['P9999'])).toBe('P10000');
    expect(nextCode(['SHIRT-9'])).toBe('P0001');
  });
});

describe('parsePictureName', () => {
  it('reads imageName_productCode_position', () => {
    expect(parsePictureName('front-view_P0001_1.jpg')).toEqual({ ok: true, imageName: 'front-view', code: 'P0001', position: 1 });
  });
  it('is not bothered by capitals, folders or the extension', () => {
    expect(parsePictureName('C:\\pics\\Shirt_tshirt-1_3.PNG')).toEqual({ ok: true, imageName: 'Shirt', code: 'TSHIRT-1', position: 3 });
    expect(parsePictureName('summer/look_p0002_10.webp')).toEqual({ ok: true, imageName: 'look', code: 'P0002', position: 10 });
  });
  it('lets the image name hold underscores, because the code and position are taken from the end', () => {
    expect(parsePictureName('blue_shirt_front_P0001_2.jpg')).toEqual({ ok: true, imageName: 'blue_shirt_front', code: 'P0001', position: 2 });
  });
  it('explains a name with too few parts', () => {
    const r = parsePictureName('P0001_1.jpg');
    expect(r.ok).toBe(false);
    expect((r as any).problem).toContain('imageName_productCode_position');
  });
  it('refuses positions that are not 1 to 10', () => {
    for (const n of ['a_P0001_0.jpg', 'a_P0001_11.jpg', 'a_P0001_x.jpg', 'a_P0001_1 (1).jpg', 'a_P0001_001.jpg']) expect(parsePictureName(n).ok).toBe(false);
  });
  it('refuses a code that cannot be one, and an empty image name', () => {
    expect(parsePictureName('a_bad code_1.jpg').ok).toBe(false);
    expect(parsePictureName('_P0001_1.jpg').ok).toBe(false);
    expect(parsePictureName('  _P0001_1.jpg').ok).toBe(false);
  });
  it('refuses files that are not pictures', () => {
    for (const n of ['a_P0001_1.pdf', 'a_P0001_1', 'a_P0001_1.jpg.exe', 'a_P0001_1.svg']) expect(parsePictureName(n).ok).toBe(false);
  });
});

describe('judgeNames', () => {
  const f = (...names: string[]) => names.map((filename, i) => ({ key: String(i), filename }));
  it('passes good names and explains bad ones', () => {
    const v = judgeNames(f('a_P1_1.jpg', 'oops.jpg'));
    expect(v[0].problem).toBeUndefined();
    expect(v[0].code).toBe('P1');
    expect(v[1].problem).toBeTruthy();
  });
  it('refuses both files that claim one position of one product', () => {
    const v = judgeNames(f('front_P0001_1.jpg', 'back_p0001_1.png', 'side_P0001_2.jpg'));
    expect(v[0].problem).toContain('2 files are numbered 1');
    expect(v[1].problem).toContain('2 files are numbered 1');
    expect(v[2].problem).toBeUndefined();
  });
  it('lets different products use the same position', () => {
    const v = judgeNames(f('a_P0001_1.jpg', 'a_P0002_1.jpg'));
    expect(v.every((x) => !x.problem)).toBe(true);
  });
});

describe('mergeGallery', () => {
  const pics = (...p: [number, string][]) => p.map(([position, mediaId]) => ({ position, mediaId }));
  it('fills an empty gallery in number order', () => {
    expect(mergeGallery([], pics([2, 'b'], [1, 'a'], [3, 'c']))!.gallery).toEqual(['a', 'b', 'c']);
  });
  it('replaces the picture in a slot and says which one it replaced', () => {
    const r = mergeGallery(['x', 'y', 'z'], pics([2, 'new']))!;
    expect(r.gallery).toEqual(['x', 'new', 'z']);
    expect(r.replaced).toEqual(['y']);
  });
  it('adds pictures beyond the end after the existing ones', () => {
    expect(mergeGallery(['x'], pics([3, 'c'], [2, 'b']))!.gallery).toEqual(['x', 'b', 'c']);
  });
  it('closes the gaps: a lone number 5 on an empty gallery becomes the cover', () => {
    expect(mergeGallery([], pics([5, 'e']))!.gallery).toEqual(['e']);
  });
  it('leaves the other slots alone', () => {
    expect(mergeGallery(['x', 'y'], pics([1, 'n']))!.gallery).toEqual(['n', 'y']);
  });
  it('refuses to go past the limit', () => {
    const nine = Array.from({ length: 9 }, (_, i) => `m${i}`);
    expect(mergeGallery(nine, pics([10, 'a']))!.gallery).toHaveLength(10);
    expect(mergeGallery(nine, pics([10, 'a'], [11, 'b']))).toBeNull();
  });
  it('lets a gallery that was already long be changed in place', () => {
    const twelve = Array.from({ length: 12 }, (_, i) => `m${i}`);
    expect(mergeGallery(twelve, pics([1, 'n']))!.gallery).toHaveLength(12);
    expect(mergeGallery(twelve, pics([13, 'n']))).toBeNull();
  });
});
