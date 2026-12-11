import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { PipeTransform } from '@nestjs/common';
import { class6Program } from './class-6.program.js';
import { class8Program } from './class-8.program.js';
import { class9Program } from './class-9.program.js';
import { juniorScholarshipProgram } from './junior-scholarship.program.js';
import { REGISTRATION_PROGRAMS, type RegistrationProgram } from './registration-program.js';

/** Add a program here (plus its strategy file) and every route, schema and PDF picks it up. */
export const ALL_REGISTRATION_PROGRAMS: RegistrationProgram[] = [
  class6Program,
  class8Program,
  class9Program,
  juniorScholarshipProgram,
];

@Injectable()
export class RegistrationProgramRegistry {
  private readonly byKey: Map<string, RegistrationProgram>;

  constructor(@Inject(REGISTRATION_PROGRAMS) programs: RegistrationProgram[]) {
    this.byKey = new Map(programs.map((p) => [p.key, p]));
  }

  keys() {
    return [...this.byKey.keys()];
  }

  /** Unknown program → 404 (the path itself does not exist). */
  get(key: string): RegistrationProgram {
    const program = this.byKey.get(key);
    if (!program) throw new NotFoundException(`Unknown registration program "${key}"`);
    return program;
  }
}

/** `@Param('program', ProgramPipe)` resolves the path segment to its strategy. */
@Injectable()
export class ProgramPipe implements PipeTransform<string, RegistrationProgram> {
  constructor(private readonly registry: RegistrationProgramRegistry) {}

  transform(value: string) {
    return this.registry.get(value);
  }
}
