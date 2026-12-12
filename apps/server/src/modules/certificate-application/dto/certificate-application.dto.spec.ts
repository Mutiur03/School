import { certificateApplicationSchema } from '@school/shared-schemas';
import { ZodBodyPipe } from '../../../common/zod-body.pipe.js';

const pipe = new ZodBodyPipe(certificateApplicationSchema);

const valid = {
  exam: 'SSC',
  passing_year: 2020,
  roll: '123456',
  registration_no: '1234567890',
  student_name_bn: 'আতাউর রহমান',
  father_name_bn: 'মকবুল হোসেন',
  mother_name_bn: 'রাবেয়া খাতুন',
  applicant_relation: 'father',
  address_district: 'Joypurhat',
  address_upazila: 'Panchbibi',
  address_post_office_bn: 'পাঁচবিবি',
  address_village_road_bn: 'পাটাবুকা',
  mobile: '01721747498',
  applicant_id_type: 'birth_reg',
  applicant_id_no: '19901234567890123',
  documents: ['transcript', 'certificate'],
};

describe('certificate application body', () => {
  it('accepts a parent application', () => {
    expect(pipe.transform(valid)).toEqual(valid);
  });

  it('brother / grandparent: needs a Bangla name of their own', () => {
    const brother = { ...valid, applicant_relation: 'brother', applicant_name_bn: 'জামাল' };
    expect(pipe.transform(brother)).toEqual(brother);
    expect(() => pipe.transform({ ...valid, applicant_relation: 'nani' })).toThrow(
      expect.objectContaining({ status: 400 }),
    );
  });

  it('self: student applies without a separate name', () => {
    const self = { ...valid, applicant_relation: 'self' };
    expect(pipe.transform({ ...self, applicant_name_bn: 'জামাল' })).toEqual(self);
  });

  it('father: drops a stale applicant name', () => {
    expect(pipe.transform({ ...valid, applicant_name_bn: 'জামাল' })).not.toHaveProperty(
      'applicant_name_bn',
    );
  });

  it('NID may be 10, 13 or 17 digits', () => {
    for (const n of ['1234567890', '1234567890123', '12345678901234567']) {
      expect(
        pipe.transform({ ...valid, applicant_id_type: 'nid', applicant_id_no: n }),
      ).toMatchObject({
        applicant_id_no: n,
      });
    }
  });

  it.each([
    [{}],
    [{ ...valid, applicant_id_no: '1234567890' }],
    [{ ...valid, applicant_id_type: 'nid', applicant_id_no: '123456789012' }],
    [{ ...valid, applicant_id_type: 'passport' }],
    [{ ...valid, applicant_id_type: undefined }],
    [{ ...valid, exam: '6' }],
    [{ ...valid, roll: undefined }],
    [{ ...valid, roll: '12' }],
    [{ ...valid, registration_no: '12' }],
    [{ ...valid, applicant_relation: 'uncle' }],
    [{ ...valid, documents: [] }],
    [{ ...valid, documents: ['x'] }],
    [{ ...valid, documents: ['mark_sheet'] }],
    [{ ...valid, documents: ['certificate', 'certificate'] }],
    [{ ...valid, student_name_bn: 'Rahim' }],
    [{ ...valid, address_village_road_bn: 'Patabuka' }],
    [{ ...valid, mobile: '12345' }],
  ])('rejects %j → 400', (body) => {
    expect(() => pipe.transform(body)).toThrow(expect.objectContaining({ status: 400 }));
  });
});
