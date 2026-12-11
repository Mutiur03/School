// @nestjs/throttler is CommonJS and requires ESM @nestjs/common. Jest's ESM loader only allows that
// once common has finished evaluating, so evaluate it (and @nestjs/core) before any spec's import graph links.
await import('@nestjs/common');
await import('@nestjs/core');
export {};
