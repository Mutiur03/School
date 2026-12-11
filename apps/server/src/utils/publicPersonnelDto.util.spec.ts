
import { toPublicStaffProfile, toPublicTeacherProfile } from './publicPersonnelDto.util.js';

describe('public personnel DTO', () => {
  it('exposes email and phone but not address or secrets for teachers', () => {
    const row = {
      id: 1,
      name: 'Ada',
      designation: 'Math',
      email: 'ada@school.test',
      phone: '555-0100',
      address: '123 Secret St',
      password: 'hash',
      image: '1/teachers/a.jpg',
      available: true,
    };
    const pub = toPublicTeacherProfile(row);
    expect(pub.email).toBe('ada@school.test');
    expect(pub.phone).toBe('555-0100');
    expect(pub.name).toBe('Ada');
    expect('address' in pub).toBe(false);
    expect('password' in pub).toBe(false);
  });

  it('exposes email and phone but not address for staff', () => {
    const row = {
      id: 2,
      name: 'Bob',
      designation: 'Clerk',
      email: 'bob@school.test',
      phone: '555-0200',
      address: '456 Hidden Rd',
      image: null,
    };
    const pub = toPublicStaffProfile(row);
    expect(pub.email).toBe('bob@school.test');
    expect(pub.phone).toBe('555-0200');
    expect('address' in pub).toBe(false);
  });
});
