import { DEFAULT_SMS_TEMPLATES } from '../../constants/smsTemplates.js';
import { DEFAULT_SMS_TEMPLATES_BN, bnTemplates, pickAttendanceTemplate } from './sms-templates.js';

const en = {
  present_template: 'P {student_name}',
  absent_template: 'A {student_name}',
  run_awayed_template: 'R {student_name}',
};

describe('pickAttendanceTemplate', () => {
  it('uses the English templates by default', () => {
    expect(pickAttendanceTemplate(en, 'present')).toBe('P {student_name}');
    expect(pickAttendanceTemplate(en, 'absent')).toBe('A {student_name}');
    expect(pickAttendanceTemplate(en, 'run-awayed')).toBe('R {student_name}');
    expect(pickAttendanceTemplate({ ...en, language: 'en' }, 'absent')).toBe('A {student_name}');
  });

  it('uses the school Bangla template, or the built-in one when it is empty', () => {
    const s = { ...en, language: 'bn', absent_template_bn: 'অ {student_name}' };
    expect(pickAttendanceTemplate(s, 'absent')).toBe('অ {student_name}');
    expect(pickAttendanceTemplate(s, 'present')).toBe(DEFAULT_SMS_TEMPLATES_BN.present_template_bn);
    expect(pickAttendanceTemplate({ ...s, run_awayed_template_bn: '' }, 'run-awayed')).toBe(
      DEFAULT_SMS_TEMPLATES_BN.run_awayed_template_bn,
    );
  });

  it('every built-in Bangla template keeps the required placeholder', () => {
    for (const t of Object.values(bnTemplates(en))) expect(t).toContain('{student_name}');
  });

  it('the Bangla defaults use the same placeholders as the English ones', () => {
    // The required-placeholder check applies to every template at once, so the two sets must
    // agree or a school could not save its settings.
    const tokens = (t: string) => [...new Set(t.match(/{[a-z_]+}/g) ?? [])].sort();
    const enTokens = tokens(Object.values(DEFAULT_SMS_TEMPLATES).join(' '));
    for (const t of Object.values(DEFAULT_SMS_TEMPLATES_BN)) expect(tokens(t)).toEqual(enTokens);
  });
});
