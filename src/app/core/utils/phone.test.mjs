import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PHONE_COUNTRY_CODE_LABEL,
  formatPhoneForDisplay,
  isValidLocalPhone,
  parsePhoneInput,
  stripPhoneSeparators,
  toApiPhone,
  toLocalInputValue,
} from './phone.ts';

const STORED = '+8615301593392';
const LOCAL = '15301593392';

test('stripPhoneSeparators removes spaces, dashes, dots and parentheses', () => {
  assert.equal(stripPhoneSeparators('+86 153 0159 3392'), '8615301593392');
  assert.equal(stripPhoneSeparators('(153) 0159-3392'), '15301593392');
  assert.equal(stripPhoneSeparators('153.0159.3392'), '15301593392');
  assert.equal(stripPhoneSeparators(null), '');
});

test('parsePhoneInput accepts the 11-digit local form', () => {
  const result = parsePhoneInput(LOCAL);
  assert.equal(result.ok, true);
  assert.equal(result.localDigits, LOCAL);
});

test('parsePhoneInput accepts the 13-digit international form with and without +', () => {
  for (const input of [STORED, '8615301593392', '+86 153 0159 3392']) {
    const result = parsePhoneInput(input);
    assert.equal(result.ok, true, input);
    assert.equal(result.localDigits, LOCAL, input);
  }
});

test('parsePhoneInput rejects wrong digit counts', () => {
  for (const input of ['+86153015933', '+86153015933924', '1530159339', '153015933921']) {
    assert.equal(parsePhoneInput(input).ok, false, input);
  }
});

test('parsePhoneInput rejects an 11-digit value that starts with the country code', () => {
  const result = parsePhoneInput('86153015933');
  assert.equal(result.ok, false);
  assert.match(result.message, /shortened/);
});

test('parsePhoneInput rejects the 00 international prefix', () => {
  const result = parsePhoneInput('008615301593392');
  assert.equal(result.ok, false);
  assert.match(result.message, /00/);
});

test('parsePhoneInput rejects input with no digits', () => {
  assert.equal(parsePhoneInput('abc').ok, false);
  assert.equal(parsePhoneInput('   ').ok, false);
});

test('parsePhoneInput rejects a 13-digit number from another country code', () => {
  const result = parsePhoneInput('+1555123456789');
  assert.equal(result.ok, false);
  assert.match(result.message, /\+86/);
});

test('toApiPhone always returns +86 plus the 11 local digits', () => {
  assert.equal(toApiPhone(LOCAL), STORED);
  assert.equal(toApiPhone(STORED), STORED);
  assert.equal(toApiPhone('+86 153 0159 3392'), STORED);
  assert.equal(toApiPhone('abc'), null);
  assert.equal(toApiPhone(''), null);
});

test('isValidLocalPhone mirrors parsePhoneInput', () => {
  assert.equal(isValidLocalPhone(LOCAL), true);
  assert.equal(isValidLocalPhone('123'), false);
});

test('formatPhoneForDisplay groups the local part for reading', () => {
  assert.equal(formatPhoneForDisplay(STORED), `${PHONE_COUNTRY_CODE_LABEL} 153 0159 3392`);
  assert.equal(formatPhoneForDisplay(null), '');
});

test('formatPhoneForDisplay leaves an unparseable stored value untouched', () => {
  assert.equal(formatPhoneForDisplay('12345'), '12345');
});

test('toLocalInputValue pre-fills the edit field with 11 digits', () => {
  assert.equal(toLocalInputValue(STORED), LOCAL);
  assert.equal(toLocalInputValue(null), '');
  assert.equal(toLocalInputValue('garbage'), '');
});
