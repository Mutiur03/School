/** Settings page: profile rows, classes line and the linked pages' one-line statuses. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type {
  AdmissionSettings,
  PublicSchoolInfo,
  SchoolCode,
  SmsSettings,
  Subscription,
} from '@/lib/api';
import {
  admissionStatus,
  billingStatus,
  classesSummary,
  codesStatus,
  contactRows,
  phoneSchoolLine,
  profileRows,
  schoolLine,
  smsStatus,
} from './model';

const info: PublicSchoolInfo = {
  id: 1,
  name: 'Lalbagh Pilot High School',
  shortName: 'LBPHS',
  nameBn: null,
  logo: null,
  headerLogo: null,
  subdomain: 'lbphs',
  customDomain: 'lbphs.gov.bd',
  district: 'Dhaka',
  upazila: 'Lalbagh',
  eiin: '108642',
  board: 'Dhaka',
  ownership: 'Government',
  gender: 'Combined',
  establishedIn: 1962,
  phone: '01712-345678',
  email: '',
};

describe('settings model', () => {
  it('lists only the profile fields the school has', () => {
    assert.deepEqual(profileRows(info), [
      { label: 'EIIN', value: '108642' },
      { label: 'Board', value: 'Dhaka' },
      { label: 'Type', value: 'Government · Combined' },
      { label: 'Established', value: '1962' },
    ]);
    assert.deepEqual(
      contactRows(info).map((r) => r.kind),
      ['phone', 'website'],
    );
    assert.equal(schoolLine(info), 'LBPHS · Lalbagh, Dhaka');
    assert.equal(phoneSchoolLine(info), 'EIIN 108642 · Lalbagh, Dhaka');
  });

  it('sums up classes and sections', () => {
    const classes = [
      { class: 10, sections: ['A', 'B'] },
      { class: -2, sections: [] },
      { class: 6, sections: ['A'] },
    ];
    assert.equal(classesSummary(classes), 'Play to Class 10 · 3 classes · 3 sections');
    assert.equal(classesSummary(classes, true), 'Play to Class 10 · 3 sections');
    assert.equal(classesSummary([{ class: 6 }]), 'Class 6 · 1 class');
    assert.equal(classesSummary([]), 'No classes set yet');
  });

  it('describes admission', () => {
    const s = {
      values: { admission_year: '2027', admission_open: true, class_list: 'Six, Nine' },
      notice: null,
      year: 2027,
      open: true,
    } as unknown as AdmissionSettings;
    assert.deepEqual(admissionStatus(s, false), {
      line: 'Open for 2027 · Class 6 to Class 9',
      short: 'Open for 2027',
      pill: { label: 'Open', tone: 'green' },
    });
    assert.equal(admissionStatus({ ...s, open: false }, false).pill?.label, 'Closed');
    assert.equal(admissionStatus(null, false).line, 'Not set up yet');
    assert.equal(admissionStatus(undefined, true).line, 'Loading…');
  });

  it('describes SMS', () => {
    const on = { is_active: true, send_to_absent: true } as SmsSettings;
    assert.deepEqual(
      smsStatus(on, { estimatedSms: 1240, message: null, selfHosted: false }, false),
      {
        line: 'On for attendance · 1,240 SMS left',
        short: 'On · 1,240 SMS left',
        pill: { label: 'On', tone: 'green' },
      },
    );
    assert.equal(smsStatus({ ...on, is_active: false }, undefined, false).line, 'Off');
  });

  it('describes the subscription and codes', () => {
    const sub: Subscription = {
      status: 'active',
      plan_name: 'Yearly plan',
      access_state: 'active',
      access_ends_at: '2027-06-30T00:00:00.000Z',
    } as Subscription;
    const b = billingStatus(sub, false);
    assert.equal(b.line, 'Yearly plan · paid until 30 Jun 2027');
    assert.equal(b.short, 'Paid until 30 Jun 2027');
    assert.deepEqual(b.pill, { label: 'Active', tone: 'green' });
    const codes = [
      { status: 'active' },
      { status: 'revoked' },
      { status: 'active' },
    ] as SchoolCode[];
    assert.equal(codesStatus(codes, false).line, '2 active codes for the mobile app');
    assert.equal(codesStatus([], false).short, 'No active codes');
  });
});
