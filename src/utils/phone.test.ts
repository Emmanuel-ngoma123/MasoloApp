import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPhoneSearchVariants,
  computeInitials,
  extractSearchPhoneDigits,
  formatPhoneDisplay,
  maskPhoneNumber,
  normalizeToE164,
  validateOptionalEmail,
  validateUsername,
} from './phone.ts';

describe('phone & identity validation utilities', () => {
  it('normalizes French national numbers with leading zero to E.164', () => {
    const res = normalizeToE164('FR', '06 12 34 56 78');
    assert.equal(res.valid, true);
    assert.equal(res.e164, '+33612345678');
    assert.equal(res.formatted, '+33 6 12 34 56 78');
  });

  it('normalizes DRC (+243) and Congo (+242) numbers cleanly', () => {
    const cd = normalizeToE164('CD', '081 234 56 78');
    assert.equal(cd.valid, true);
    assert.equal(cd.e164, '+243812345678');
    assert.equal(cd.formatted, '+243 81 234 56 78');

    const cg = normalizeToE164('CG', '06 612 34 56');
    assert.equal(cg.valid, true);
    assert.equal(cg.e164, '+242066123456');
  });

  it('normalizes numbers already prefixed with country code', () => {
    const res = normalizeToE164('FR', '+33 6 42 18 90 14');
    assert.equal(res.valid, true);
    assert.equal(res.e164, '+33642189014');
  });

  it('extracts search phone digit variants with and without leading zero', () => {
    const candidates = extractSearchPhoneDigits('081 234 56 78');
    assert.ok(candidates.includes('0812345678'));
    assert.ok(candidates.includes('812345678'));
    assert.deepEqual(extractSearchPhoneDigits('123'), []);
  });

  it('builds E.164 lookup candidates across national, international, and cross-country inputs', () => {
    const drcNational = buildPhoneSearchVariants('CD', '081 234 56 78');
    assert.ok(drcNational.e164Candidates.includes('+243812345678'));

    const drcIntlFromFrDropdown = buildPhoneSearchVariants('FR', '+243 081 234 56 78');
    assert.ok(drcIntlFromFrDropdown.e164Candidates.includes('+243812345678'));

    const drcNoPlus = buildPhoneSearchVariants('FR', '243812345678');
    assert.ok(drcNoPlus.e164Candidates.includes('+243812345678'));
  });

  it('rejects too-short or repetitive dummy numbers', () => {
    assert.equal(normalizeToE164('FR', '06123').valid, false);
    assert.equal(normalizeToE164('FR', '0666666666').valid, false);
  });

  it('masks phone numbers according to privacy rules', () => {
    const masked = maskPhoneNumber('+33612345678');
    assert.ok(masked.startsWith('+33'));
    assert.ok(masked.endsWith('78'));
    assert.ok(masked.includes('••'));
  });

  it('formats E.164 numbers cleanly', () => {
    assert.equal(formatPhoneDisplay('+33612345678'), '+33 6 12 34 56 78');
    assert.equal(formatPhoneDisplay('+243812345678'), '+243 81 234 56 78');
  });

  it('validates usernames and rejects invalid or reserved ones', () => {
    const ok = validateUsername('@Camille_92');
    assert.equal(ok.valid, true);
    assert.equal(ok.normalized, 'camille_92');

    assert.equal(validateUsername('ab').valid, false);
    assert.equal(validateUsername('bad user!').valid, false);
    assert.equal(validateUsername('admin').valid, false);
  });

  it('validates optional emails', () => {
    assert.equal(validateOptionalEmail('').valid, true);
    assert.equal(validateOptionalEmail('claire@relais.fr').valid, true);
    assert.equal(validateOptionalEmail('not-an-email').valid, false);
  });

  it('computes initials cleanly', () => {
    assert.equal(computeInitials('Claire Vasseur'), 'CV');
    assert.equal(computeInitials('Lucas'), 'LU');
  });
});

