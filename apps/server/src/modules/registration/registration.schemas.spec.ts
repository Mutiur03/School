import { ZodBodyPipe } from '../../common/zod-body.pipe.js';
import {
  registrationLookupSchema,
  registrationNoticeUploadSchema,
  registrationPhotoUploadSchema,
} from '@school/shared-schemas';
import { class6FormBody } from './registration.fixture.js';
import { ALL_REGISTRATION_PROGRAMS } from './programs/registration-program.registry.js';

// The route layer validates with the shared zod schemas through ZodBodyPipe (invalid → 400).
const pipe = (schema: any) => new ZodBodyPipe(schema);

describe('registration request schemas', () => {
  it('lookup trims, uppercases the section and checks every field', () => {
    expect(
      pipe(registrationLookupSchema).transform({
        year: 2026,
        section: ' a ',
        roll: 5,
        phone: '01711111111',
      }),
    ).toEqual({ year: '2026', section: 'A', roll: '5', phone: '01711111111' });
    expect(() =>
      pipe(registrationLookupSchema).transform({ year: 26, section: 'A', roll: 5, phone: '123' }),
    ).toThrow(expect.objectContaining({ status: 400, message: 'Validation failed' }));
  });

  it('photo upload accepts JPG only', () => {
    const ok = { filename: 'a.jpg', filetype: 'image/jpeg', filesize: 10, roll: '5' };
    expect(pipe(registrationPhotoUploadSchema).transform(ok)).toMatchObject(ok);
    expect(() =>
      pipe(registrationPhotoUploadSchema).transform({
        ...ok,
        filename: 'a.png',
        filetype: 'image/png',
      }),
    ).toThrow(expect.objectContaining({ status: 400 }));
    for (const filesize of [undefined, 0, 2 * 1024 * 1024 + 1]) {
      expect(() => pipe(registrationPhotoUploadSchema).transform({ ...ok, filesize })).toThrow(
        expect.objectContaining({ status: 400 }),
      );
    }
  });

  it('notice upload needs filename and filetype', () => {
    expect(() => pipe(registrationNoticeUploadSchema).transform({ filename: 'a.pdf' })).toThrow(
      expect.objectContaining({ status: 400 }),
    );
  });
});

describe.each(ALL_REGISTRATION_PROGRAMS.map((p) => [p.key, p] as const))(
  'program %s settings schema',
  (_k, p) => {
    it('accepts its own year key and strips unknown ones', () => {
      const out = pipe(p.schemas.settings).transform({
        [p.settings.bodyYearKeys[0]!]: '2026',
        reg_open: 'true',
        school_id: 99,
      });
      expect(out).toMatchObject({ [p.settings.bodyYearKeys[0]!]: '2026', reg_open: 'true' });
      expect(out).not.toHaveProperty('school_id');
    });

    it('rejects a bad classmates_source', () => {
      expect(() => pipe(p.schemas.settings).transform({ classmates_source: 'x' })).toThrow(
        expect.objectContaining({ status: 400 }),
      );
    });

    it('rejects an empty form body', () => {
      expect(() => pipe(p.schemas.form).transform({})).toThrow(
        expect.objectContaining({ status: 400 }),
      );
    });
  },
);

it('the shared class 6 fixture is a valid form; a bad roll is rejected', () => {
  const class6 = ALL_REGISTRATION_PROGRAMS.find((p) => p.key === 'class-6')!;
  expect(pipe(class6.schemas.form).transform(class6FormBody())).toMatchObject({ roll: '1' });
  expect(() => pipe(class6.schemas.form).transform(class6FormBody({ roll: 'x' }))).toThrow(
    expect.objectContaining({ status: 400 }),
  );
});
