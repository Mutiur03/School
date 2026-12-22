import { BadRequestException } from '@nestjs/common';

const IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/heic',
  'image/heif',
]);
const DOCUMENT_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  // A file the phone could not name a type for: browsers download it, never render it.
  'application/octet-stream',
]);

/**
 * Types that may be stored. Uploaded files are served from the school's own CDN host, so anything a
 * browser would run there (HTML, SVG, XML, scripts) is refused.
 */
export function assertUploadType(contentType: string) {
  const type = contentType.trim().toLowerCase();
  if (!IMAGE_TYPES.has(type) && !DOCUMENT_TYPES.has(type)) {
    throw new BadRequestException('This file type is not allowed');
  }
}

/** For photo, signature and gallery uploads. */
export function assertImageType(contentType: string) {
  if (!IMAGE_TYPES.has(contentType.trim().toLowerCase())) {
    throw new BadRequestException('Only image files are allowed');
  }
}
