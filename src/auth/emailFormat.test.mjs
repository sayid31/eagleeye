import assert from 'node:assert/strict';
import test from 'node:test';
import { emailFieldError, isValidEmail, validateEmail } from './emailFormat.mjs';

test('accepts ordinary, plus-addressed, uppercase, padded and IDN emails', () => {
  for (const email of ['name@example.com', 'a.b+tag@sub.example.co.id', 'NAME@Example.COM', '  name@example.com ', 'üser@bücher.example']) {
    assert.equal(isValidEmail(email), true, email);
  }
});

test('rejects missing @, missing domain, spaces, dots and non-strings', () => {
  const bad = ['sayid3gmail.com', 'name@', '@example.com', 'name@example', 'name@example.', 'name@.example.com', 'na me@example.com',
    'name@exa mple.com', 'name@@example.com', 'a@b@example.com', '.name@example.com', 'na..me@example.com', 'name@example.c',
    'name@-example.com', `${'a'.repeat(65)}@example.com`, '', '   '];
  for (const email of bad) assert.equal(isValidEmail(email), false, email);
  assert.equal(isValidEmail(null), false);
  assert.equal(isValidEmail(42), false);
});

test('validateEmail separates empty from malformed', () => {
  assert.equal(validateEmail(''), 'required');
  assert.equal(validateEmail('sayid3gmail.com'), 'invalid');
  assert.equal(validateEmail('a@b.test'), null);
});

test('emailFieldError waits for blur or submit, then follows the value', () => {
  const messages = { required: 'REQ', invalid: 'BAD' };
  assert.equal(emailFieldError('sayid3gmail.com', {}, messages), null);
  assert.equal(emailFieldError('sayid3gmail.com', { touched: true }, messages), 'BAD');
  assert.equal(emailFieldError('sayid3@gmail.com', { touched: true }, messages), null);
  assert.equal(emailFieldError('', { touched: true }, messages), null);
  assert.equal(emailFieldError('', { submitted: true }, messages), 'REQ');
  assert.equal(emailFieldError('x', { submitted: true }, messages), 'BAD');
});
