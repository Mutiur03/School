/** My profile: the wording and checks of the photo, signature and password. No React here. */
import type { PickedFile } from '@/lib/api/uploads';
import { TEACHER_FILE_LIMITS, type TeacherFileKind } from '@/lib/api/teacher-self';

const MB = 1024 * 1024;

/** "3.4": one decimal, rounded up so a file just over the limit never reads as the limit. */
const megabytes = (bytes: number) => (Math.ceil((bytes / MB) * 10) / 10).toString();

/** Why this file can't be used, or null when it can. */
export function fileProblem(
  kind: TeacherFileKind,
  file: Pick<PickedFile, 'type' | 'size'>,
): string | null {
  const what = kind === 'image' ? 'photo' : 'signature';
  const { maxBytes } = TEACHER_FILE_LIMITS[kind];
  if (!file.type.startsWith('image/')) return `That isn’t an image. Pick a ${what} as an image.`;
  if (file.size > maxBytes)
    return `That ${what} is ${megabytes(file.size)} MB. Pick one under ${maxBytes / MB} MB.`;
  return null;
}

export const passwordChanged = (devices: number | undefined) =>
  devices === 1
    ? 'Password changed.'
    : 'Password changed. Other devices are still signed in.';
