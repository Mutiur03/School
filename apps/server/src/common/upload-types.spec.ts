import { assertImageType, assertUploadType } from './upload-types.js';

describe('upload types', () => {
  it.each(['image/jpeg', 'IMAGE/PNG', 'application/pdf', 'application/octet-stream'])(
    '%s may be stored',
    (type) => expect(() => assertUploadType(type)).not.toThrow(),
  );

  it.each(['text/html', 'image/svg+xml', 'text/xml', 'application/javascript', 'x', ''])(
    '%s is refused',
    (type) => expect(() => assertUploadType(type)).toThrow('This file type is not allowed'),
  );

  it('photo routes take images only', () => {
    expect(() => assertImageType('image/webp')).not.toThrow();
    for (const type of ['application/pdf', 'image/svg+xml', 'text/html']) {
      expect(() => assertImageType(type)).toThrow('Only image files are allowed');
    }
  });
});
