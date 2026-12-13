// SPDX-License-Identifier: AGPL-3.0-only
/** The checks forms make before sending (ADR 0084). */
export default {
  enterEmail: 'Enter your email.',
  validEmail: 'Enter a valid email.',
  passwordMin: 'Use at least {{count}} characters.',
  passwordLong: 'Password is too long.',
  enterName: 'Enter a name.',
  nameLong: 'Name is too long.',
  nameInvalid: 'Name has invalid characters.',
  capacity: 'Use a number from 2 to {{max}}.',
  writeMessage: 'Write a message first.',
  messageLong: 'Messages can be at most {{max}} characters.',
  usernameRules:
    '3-32 characters: letters, digits, _ and . (not at the start or end, not two dots in a row).',
  usernameLength: 'Use 3 to 32 characters.',
  usernameChars: 'Use only letters, digits, _ and .',
  usernameDots: 'No dot at the start or end, and not two in a row.',
}
