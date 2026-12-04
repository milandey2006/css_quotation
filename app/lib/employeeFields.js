// Fields the employee form must never set directly: the phone app's login secrets
// (set only by pairing) and database-managed values.
export const PROTECTED_EMPLOYEE_FIELDS = [
  'id', 'createdAt', 'isPaired', 'deviceToken', 'deviceTokenCreatedAt', 'pairingCode', 'pairingCodeExpiresAt',
];

export function withoutProtectedFields(body) {
  const clean = { ...(body || {}) };
  for (const key of PROTECTED_EMPLOYEE_FIELDS) delete clean[key];
  return clean;
}
