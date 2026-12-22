/**
 * Rules for a teacher's new password. The server
 * itself only enforces 8+ characters (TeacherService.changePassword); the extra rules are the
 * web page's client-side policy, kept here so both clients ask for the same thing.
 */
export interface PasswordRule {
  label: string;
  met: boolean;
}

export function passwordRules(pw: string): PasswordRule[] {
  return [
    { label: 'At least 8 characters', met: pw.length >= 8 },
    { label: 'One capital letter', met: /[A-Z]/.test(pw) },
    { label: 'One number', met: /[0-9]/.test(pw) },
    { label: 'One symbol, like # or !', met: /[^A-Za-z0-9]/.test(pw) },
  ];
}

export interface PasswordForm {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

/** The web page's submit checks, in its order; null when the form can be sent. */
export function passwordFormError(f: PasswordForm): string | null {
  if (!f.currentPassword) return 'Enter your current password';
  if (passwordRules(f.newPassword).some((r) => !r.met))
    return 'Password does not meet all security requirements';
  if (f.newPassword !== f.confirmPassword) return 'New passwords do not match';
  return null;
}
