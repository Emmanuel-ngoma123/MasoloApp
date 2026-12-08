import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

interface MockAuth {
  uid: string;
  email?: string;
  emailVerified?: boolean;
  isAdminDoc?: boolean;
}

interface SecurityRuleInput {
  auth: MockAuth | null;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  incoming?: Record<string, unknown>;
  existing?: Record<string, unknown>;
  requestTimeToken?: string;
}

const REQUEST_TIME = '__SERVER_REQUEST_TIME__';

function isValidId(id: string): boolean {
  return typeof id === 'string' && id.length > 0 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

function isVerifiedUser(auth: MockAuth | null): auth is MockAuth {
  return Boolean(auth && auth.uid && auth.emailVerified === true);
}

function isAdmin(auth: MockAuth | null): boolean {
  if (!isVerifiedUser(auth)) return false;
  return Boolean(
    auth.isAdminDoc || auth.email?.toLowerCase() === 'tangoemmanuel09@gmail.com'
  );
}

function hasExactAllowedKeys(
  data: Record<string, unknown>,
  required: string[],
  allowed: string[]
): boolean {
  const keys = Object.keys(data);
  return (
    required.every((k) => keys.includes(k)) &&
    keys.every((k) => allowed.includes(k))
  );
}

function affectedKeys(
  incoming: Record<string, unknown>,
  existing: Record<string, unknown>
): string[] {
  const keys = new Set([...Object.keys(incoming), ...Object.keys(existing)]);
  return [...keys].filter((k) => incoming[k] !== existing[k]);
}

function simulateFirestoreRules(input: SecurityRuleInput): 'ALLOW' | 'PERMISSION_DENIED' {
  const { auth, path, operation, incoming = {}, existing = {}, requestTimeToken } = input;
  const parts = path.split('/').filter(Boolean);

  // /users/{userId}/public/profile
  if (parts.length === 4 && parts[0] === 'users' && parts[2] === 'public' && parts[3] === 'profile') {
    const userId = parts[1];
    if (!isValidId(userId)) return 'PERMISSION_DENIED';

    if (operation === 'get') {
      if (!auth) return 'PERMISSION_DENIED';
      if (auth.uid === userId || isAdmin(auth)) return 'ALLOW';
      return existing.privacyProfile !== 'nobody' ? 'ALLOW' : 'PERMISSION_DENIED';
    }
    if (operation === 'list') return 'PERMISSION_DENIED';
    if (!isVerifiedUser(auth)) return 'PERMISSION_DENIED';
    if (auth.uid !== userId && !isAdmin(auth)) return 'PERMISSION_DENIED';

    const validProfile =
      incoming.uid === userId &&
      typeof incoming.displayName === 'string' &&
      incoming.displayName.length >= 1 &&
      incoming.displayName.length <= 80 &&
      typeof incoming.initials === 'string' &&
      incoming.initials.length >= 1 &&
      incoming.initials.length <= 4 &&
      typeof incoming.accentColor === 'string' &&
      /^#[0-9a-fA-F]{3,8}$/.test(incoming.accentColor) &&
      (incoming.bio === undefined || (typeof incoming.bio === 'string' && incoming.bio.length <= 180)) &&
      (incoming.privacyProfile === 'everyone' ||
        incoming.privacyProfile === 'contacts' ||
        incoming.privacyProfile === 'nobody');

    if (!validProfile) return 'PERMISSION_DENIED';

    if (operation === 'create') {
      const okKeys = hasExactAllowedKeys(
        incoming,
        ['uid', 'displayName', 'initials', 'accentColor', 'privacyProfile', 'createdAt', 'updatedAt'],
        ['uid', 'displayName', 'username', 'initials', 'accentColor', 'bio', 'avatarUrl', 'privacyProfile', 'createdAt', 'updatedAt']
      );
      if (!okKeys || requestTimeToken !== REQUEST_TIME) return 'PERMISSION_DENIED';
      return 'ALLOW';
    }

    if (operation === 'update') {
      if (incoming.uid !== existing.uid || incoming.createdAt !== existing.createdAt) {
        return 'PERMISSION_DENIED';
      }
      if (requestTimeToken !== REQUEST_TIME) return 'PERMISSION_DENIED';
      const diff = affectedKeys(incoming, existing);
      const allowedUpdate = ['displayName', 'username', 'initials', 'accentColor', 'bio', 'avatarUrl', 'privacyProfile', 'updatedAt'];
      return diff.every((k) => allowedUpdate.includes(k)) ? 'ALLOW' : 'PERMISSION_DENIED';
    }
    return 'PERMISSION_DENIED';
  }

  // /users/{userId}/private/account
  if (parts.length === 4 && parts[0] === 'users' && parts[2] === 'private' && parts[3] === 'account') {
    const userId = parts[1];
    if (!isValidId(userId) || !isVerifiedUser(auth)) return 'PERMISSION_DENIED';
    if (auth.uid !== userId && !isAdmin(auth)) return 'PERMISSION_DENIED';

    if (operation === 'get') return 'ALLOW';
    if (operation === 'list') return 'PERMISSION_DENIED';

    const validPrivate =
      incoming.uid === userId &&
      typeof incoming.masoloUserId === 'string' &&
      isValidId(incoming.masoloUserId) &&
      typeof incoming.emailVerified === 'boolean' &&
      typeof incoming.countryCode === 'string' &&
      incoming.countryCode.length >= 2 &&
      incoming.countryCode.length <= 4 &&
      typeof incoming.maxLinkedDevices === 'number' &&
      incoming.maxLinkedDevices >= 1 &&
      incoming.maxLinkedDevices <= 10;

    if (!validPrivate) return 'PERMISSION_DENIED';

    if (operation === 'create') {
      const okKeys = hasExactAllowedKeys(
        incoming,
        ['uid', 'masoloUserId', 'emailVerified', 'countryCode', 'maxLinkedDevices', 'twoFactorEnabled', 'createdAt', 'updatedAt'],
        ['uid', 'masoloUserId', 'email', 'emailVerified', 'phoneE164', 'countryCode', 'maxLinkedDevices', 'twoFactorEnabled', 'createdAt', 'updatedAt']
      );
      return okKeys && requestTimeToken === REQUEST_TIME ? 'ALLOW' : 'PERMISSION_DENIED';
    }

    if (operation === 'update') {
      if (incoming.uid !== existing.uid || incoming.createdAt !== existing.createdAt) {
        return 'PERMISSION_DENIED';
      }
      if (requestTimeToken !== REQUEST_TIME) return 'PERMISSION_DENIED';
      const diff = affectedKeys(incoming, existing);
      const allowedUpdate = ['email', 'emailVerified', 'phoneE164', 'countryCode', 'maxLinkedDevices', 'twoFactorEnabled', 'updatedAt'];
      return diff.every((k) => allowedUpdate.includes(k)) ? 'ALLOW' : 'PERMISSION_DENIED';
    }
    return 'PERMISSION_DENIED';
  }

  // /users/{userId}/devices/{deviceId}
  if (parts.length === 4 && parts[0] === 'users' && parts[2] === 'devices') {
    const [, userId, , deviceId] = parts;
    if (!isValidId(userId) || !isValidId(deviceId) || !isVerifiedUser(auth)) return 'PERMISSION_DENIED';
    if (auth.uid !== userId && !isAdmin(auth)) return 'PERMISSION_DENIED';

    if (operation === 'get') return 'ALLOW';
    if (operation === 'create') {
      const okKeys = hasExactAllowedKeys(
        incoming,
        ['uid', 'deviceId', 'deviceName', 'deviceType', 'isPrimary', 'status', 'createdAt', 'updatedAt'],
        ['uid', 'deviceId', 'deviceName', 'deviceLabel', 'deviceType', 'osName', 'browserName', 'isPrimary', 'status', 'createdAt', 'updatedAt']
      );
      return okKeys && incoming.uid === userId && incoming.deviceId === deviceId && requestTimeToken === REQUEST_TIME
        ? 'ALLOW'
        : 'PERMISSION_DENIED';
    }
    if (operation === 'update') {
      if (existing.status === 'revoked' && !isAdmin(auth)) return 'PERMISSION_DENIED';
      if (incoming.uid !== existing.uid || incoming.deviceId !== existing.deviceId || incoming.createdAt !== existing.createdAt) {
        return 'PERMISSION_DENIED';
      }
      return requestTimeToken === REQUEST_TIME ? 'ALLOW' : 'PERMISSION_DENIED';
    }
    return 'PERMISSION_DENIED';
  }

  // /users/{userId}/securityEvents/{eventId}
  if (parts.length === 4 && parts[0] === 'users' && parts[2] === 'securityEvents') {
    const [, userId, , eventId] = parts;
    if (!isValidId(userId) || !isValidId(eventId) || !isVerifiedUser(auth)) return 'PERMISSION_DENIED';
    if (auth.uid !== userId && !isAdmin(auth)) return 'PERMISSION_DENIED';
    if (operation === 'get') return 'ALLOW';
    if (operation === 'create') {
      return incoming.uid === userId && requestTimeToken === REQUEST_TIME ? 'ALLOW' : 'PERMISSION_DENIED';
    }
    return isAdmin(auth) ? 'ALLOW' : 'PERMISSION_DENIED';
  }

  // /admins/{adminId}
  if (parts.length === 2 && parts[0] === 'admins') {
    return isAdmin(auth) && operation === 'get' ? 'ALLOW' : 'PERMISSION_DENIED';
  }

  return 'PERMISSION_DENIED';
}

describe('Firestore Dirty Dozen security rule invariants', () => {
  it('blocks all 12 Dirty Dozen malicious payloads with PERMISSION_DENIED', () => {
    const basePublic = {
      uid: 'u1',
      displayName: 'Alice',
      initials: 'AL',
      accentColor: '#087F69',
      privacyProfile: 'everyone',
      createdAt: REQUEST_TIME,
      updatedAt: REQUEST_TIME,
    };

    // 1. Unauthenticated write
    assert.equal(
      simulateFirestoreRules({
        auth: null,
        path: '/users/u1/private/account',
        operation: 'create',
        incoming: { uid: 'u1' },
      }),
      'PERMISSION_DENIED'
    );

    // 2. Unverified email bypass
    assert.equal(
      simulateFirestoreRules({
        auth: { uid: 'u1', email: 'a@b.com', emailVerified: false },
        path: '/users/u1/public/profile',
        operation: 'create',
        incoming: basePublic,
        requestTimeToken: REQUEST_TIME,
      }),
      'PERMISSION_DENIED'
    );

    // 3. Cross-tenant PII read
    assert.equal(
      simulateFirestoreRules({
        auth: { uid: 'attacker', email: 'x@y.com', emailVerified: true },
        path: '/users/victim/private/account',
        operation: 'get',
      }),
      'PERMISSION_DENIED'
    );

    // 4. UID spoofing
    assert.equal(
      simulateFirestoreRules({
        auth: { uid: 'u1', email: 'u1@y.com', emailVerified: true },
        path: '/users/u1/private/account',
        operation: 'create',
        incoming: {
          uid: 'victim',
          masoloUserId: 'usr_123',
          emailVerified: true,
          countryCode: 'FR',
          maxLinkedDevices: 5,
          twoFactorEnabled: false,
          createdAt: REQUEST_TIME,
          updatedAt: REQUEST_TIME,
        },
        requestTimeToken: REQUEST_TIME,
      }),
      'PERMISSION_DENIED'
    );

    // 5. Shadow field / privilege escalation
    assert.equal(
      simulateFirestoreRules({
        auth: { uid: 'u1', email: 'u1@y.com', emailVerified: true },
        path: '/users/u1/public/profile',
        operation: 'create',
        incoming: { ...basePublic, isAdmin: true },
        requestTimeToken: REQUEST_TIME,
      }),
      'PERMISSION_DENIED'
    );

    // 6. Admin email spoof with emailVerified=false
    assert.equal(
      simulateFirestoreRules({
        auth: { uid: 'spoof', email: 'tangoemmanuel09@gmail.com', emailVerified: false },
        path: '/admins/a1',
        operation: 'get',
      }),
      'PERMISSION_DENIED'
    );

    // 7. ID poisoning
    assert.equal(
      simulateFirestoreRules({
        auth: { uid: 'u1', email: 'u1@y.com', emailVerified: true },
        path: '/users/u1/devices/bad$id!!',
        operation: 'create',
        incoming: { uid: 'u1', deviceId: 'bad$id!!' },
        requestTimeToken: REQUEST_TIME,
      }),
      'PERMISSION_DENIED'
    );

    // 8. Denial of Wallet oversized string
    assert.equal(
      simulateFirestoreRules({
        auth: { uid: 'u1', email: 'u1@y.com', emailVerified: true },
        path: '/users/u1/public/profile',
        operation: 'create',
        incoming: { ...basePublic, bio: 'x'.repeat(250) },
        requestTimeToken: REQUEST_TIME,
      }),
      'PERMISSION_DENIED'
    );

    // 9. Client timestamp tampering
    assert.equal(
      simulateFirestoreRules({
        auth: { uid: 'u1', email: 'u1@y.com', emailVerified: true },
        path: '/users/u1/devices/dev1',
        operation: 'create',
        incoming: {
          uid: 'u1',
          deviceId: 'dev1',
          deviceName: 'Chrome',
          deviceType: 'web',
          isPrimary: true,
          status: 'active',
          createdAt: '2020-01-01',
          updatedAt: '2020-01-01',
        },
        requestTimeToken: 'CLIENT_FAKE_TIME',
      }),
      'PERMISSION_DENIED'
    );

    // 10. Immutable field mutation
    assert.equal(
      simulateFirestoreRules({
        auth: { uid: 'u1', email: 'u1@y.com', emailVerified: true },
        path: '/users/u1/private/account',
        operation: 'update',
        existing: {
          uid: 'u1',
          masoloUserId: 'usr_1',
          emailVerified: true,
          countryCode: 'FR',
          maxLinkedDevices: 5,
          twoFactorEnabled: false,
          createdAt: 'T0',
          updatedAt: 'T0',
        },
        incoming: {
          uid: 'u1',
          masoloUserId: 'usr_1',
          emailVerified: true,
          countryCode: 'FR',
          maxLinkedDevices: 5,
          twoFactorEnabled: false,
          createdAt: 'T1',
          updatedAt: REQUEST_TIME,
        },
        requestTimeToken: REQUEST_TIME,
      }),
      'PERMISSION_DENIED'
    );

    // 11. Terminal state revival
    assert.equal(
      simulateFirestoreRules({
        auth: { uid: 'u1', email: 'u1@y.com', emailVerified: true },
        path: '/users/u1/devices/dev1',
        operation: 'update',
        existing: {
          uid: 'u1',
          deviceId: 'dev1',
          deviceName: 'Chrome',
          deviceType: 'web',
          isPrimary: false,
          status: 'revoked',
          createdAt: 'T0',
          updatedAt: 'T0',
        },
        incoming: {
          uid: 'u1',
          deviceId: 'dev1',
          deviceName: 'Chrome',
          deviceType: 'web',
          isPrimary: false,
          status: 'active',
          createdAt: 'T0',
          updatedAt: REQUEST_TIME,
        },
        requestTimeToken: REQUEST_TIME,
      }),
      'PERMISSION_DENIED'
    );

    // 12. Audit log tampering by non-admin
    assert.equal(
      simulateFirestoreRules({
        auth: { uid: 'u1', email: 'u1@y.com', emailVerified: true },
        path: '/users/u1/securityEvents/ev1',
        operation: 'delete',
      }),
      'PERMISSION_DENIED'
    );
  });

  it('allows valid verified owner operations', () => {
    assert.equal(
      simulateFirestoreRules({
        auth: { uid: 'u1', email: 'u1@y.com', emailVerified: true },
        path: '/users/u1/public/profile',
        operation: 'create',
        incoming: {
          uid: 'u1',
          displayName: 'Alice',
          initials: 'AL',
          accentColor: '#087F69',
          privacyProfile: 'everyone',
          createdAt: REQUEST_TIME,
          updatedAt: REQUEST_TIME,
        },
        requestTimeToken: REQUEST_TIME,
      }),
      'ALLOW'
    );
  });
});
