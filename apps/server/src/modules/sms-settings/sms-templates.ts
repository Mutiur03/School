/**
 * Built-in Bangla attendance templates, used when a school picks Bangla and has not written its
 * own. Same placeholders as the English defaults in constants/smsTemplates.ts, so both sets
 * pass the same required-placeholder check.
 */
export const DEFAULT_SMS_TEMPLATES_BN = {
  present_template_bn:
    'সম্মানিত অভিভাবক,\nআপনার সন্তান {student_name} (আইডি: {login_id}) আজ ({date}) বিদ্যালয়ে উপস্থিত।\n{school_name}',
  absent_template_bn:
    'সম্মানিত অভিভাবক,\nআপনার সন্তান {student_name} (আইডি: {login_id}) আজ ({date}) বিদ্যালয়ে অনুপস্থিত।\n{school_name}',
  run_awayed_template_bn:
    'সম্মানিত অভিভাবক,\nআপনার সন্তান {student_name} (আইডি: {login_id}) আজ ({date}) ছুটি ছাড়া বিদ্যালয় ছেড়েছে। এখনই খোঁজ নিন।\n{school_name}',
} as const;

export const SMS_LANGUAGES = ['en', 'bn'] as const;
export type SmsLanguage = (typeof SMS_LANGUAGES)[number];

type TemplateSettings = {
  language?: string | null;
  present_template: string;
  absent_template: string;
  run_awayed_template: string;
  present_template_bn?: string | null;
  absent_template_bn?: string | null;
  run_awayed_template_bn?: string | null;
};

/** Bangla templates with the built-in default filling any the school left empty. */
export const bnTemplates = (s: TemplateSettings) => ({
  present_template_bn: s.present_template_bn || DEFAULT_SMS_TEMPLATES_BN.present_template_bn,
  absent_template_bn: s.absent_template_bn || DEFAULT_SMS_TEMPLATES_BN.absent_template_bn,
  run_awayed_template_bn:
    s.run_awayed_template_bn || DEFAULT_SMS_TEMPLATES_BN.run_awayed_template_bn,
});

/** The template for one attendance status in the school's chosen language. */
export const pickAttendanceTemplate = (s: TemplateSettings, status: string): string => {
  if (s.language === 'bn') {
    const bn = bnTemplates(s);
    if (status === 'absent') return bn.absent_template_bn;
    if (status === 'run-awayed') return bn.run_awayed_template_bn;
    return bn.present_template_bn;
  }
  if (status === 'absent') return s.absent_template;
  if (status === 'run-awayed') return s.run_awayed_template;
  return s.present_template;
};
