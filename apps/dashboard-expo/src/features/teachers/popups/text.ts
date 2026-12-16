/** Plain words for the teacher form (mockup "Teacher form and pop-ups"). */
import type { TakenEmail } from '@/lib/api';
import type { TeacherFormValues } from '../form';

/** The schema's message for a field, in the words the mockup uses. */
export function fieldError(name: keyof TeacherFormValues, message: string): string {
  const empty = / is required$/.test(message);
  switch (name) {
    case 'name':
      return empty ? 'Write the teacher’s full name.' : message;
    case 'designation':
      return empty ? 'Pick a designation, or write one under Other.' : message;
    case 'phone':
      return empty
        ? 'Write a phone number, like 01712345678.'
        : 'Use 11 digits starting with 01, like 01712345678.';
    case 'email':
      if (empty) return 'Write an email. The teacher signs in with it.';
      return /^Enter a valid/.test(message) ? 'Write a full email, like name@gmail.com.' : message;
    case 'address':
      return empty ? 'Write the address: village, upazila, district.' : message;
  }
}

/** "Fix 2 fields to add the teacher. They’re marked in red." */
export function formBanner(count: number, adding: boolean): string | null {
  if (!count) return null;
  const what = count === 1 ? 'one field' : `${count} fields`;
  return `Fix ${what} to ${adding ? 'add the teacher' : 'save the changes'}. ${count === 1 ? 'It’s' : 'They’re'} marked in red.`;
}

/** The email is someone else's sign-in. */
export function takenEmailText(t: TakenEmail): string {
  if (!t.name) return EMAIL_IN_USE;
  return t.removed
    ? `This email still belongs to ${t.name}, a removed teacher. Each teacher needs their own.`
    : `${t.name} already signs in with this email. Each teacher needs their own.`;
}

/** What a 409 from the server means here. */
export const EMAIL_IN_USE =
  'This email is already used by another account. Each teacher needs their own.';
