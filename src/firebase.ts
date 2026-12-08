import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { ConnectedSession, UserProfile } from './utils/chatLogic';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function onFirebaseAuthChange(callback: (user: FirebaseUser | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGooglePopup(): Promise<FirebaseUser> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function signOutFirebase(): Promise<void> {
  if (auth.currentUser) {
    await signOut(auth);
  }
}

function sanitizePublicUsername(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24);
  return cleaned.length >= 3 ? cleaned : undefined;
}

export async function syncUserToFirestore(profile: UserProfile): Promise<void> {
  const current = auth.currentUser;
  if (!current || !current.emailVerified) {
    return;
  }

  const uid = current.uid;
  const publicPath = `users/${uid}/public/profile`;
  const privatePath = `users/${uid}/private/account`;

  const displayName = (profile.name || current.displayName || 'Utilisateur Masolo').trim().slice(0, 80) || 'Utilisateur';
  const initials = (profile.initials || displayName.slice(0, 2).toUpperCase()).slice(0, 4) || 'MA';
  const accentColor = /^#[0-9a-fA-F]{3,8}$/.test(profile.accentColor || '') ? profile.accentColor : '#087F69';
  const privacyProfile =
    profile.privacyProfile === 'contacts' || profile.privacyProfile === 'nobody'
      ? profile.privacyProfile
      : 'everyone';
  const username = sanitizePublicUsername(profile.username);
  const bio = profile.about ? profile.about.slice(0, 180) : undefined;
  const avatarUrl =
    profile.avatarUrl && !profile.avatarUrl.startsWith('data:') && profile.avatarUrl.length <= 512
      ? profile.avatarUrl
      : undefined;

  try {
    const publicRef = doc(db, 'users', uid, 'public', 'profile');
    const existingPublic = await getDoc(publicRef);
    const publicPayload: Record<string, unknown> = {
      displayName,
      initials,
      accentColor,
      privacyProfile,
      updatedAt: serverTimestamp(),
      ...(username ? { username } : {}),
      ...(bio !== undefined ? { bio } : {}),
      ...(avatarUrl ? { avatarUrl } : {}),
    };

    if (!existingPublic.exists()) {
      await setDoc(publicRef, {
        uid,
        ...publicPayload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(publicRef, publicPayload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, publicPath);
  }

  try {
    const privateRef = doc(db, 'users', uid, 'private', 'account');
    const existingPrivate = await getDoc(privateRef);
    const countryCode = (profile.countryCode || 'CD').slice(0, 4);
    const maxDevices = Math.min(10, Math.max(1, Number(profile.maxLinkedDevices ?? 5)));
    const privateMutable: Record<string, unknown> = {
      emailVerified: Boolean(profile.emailVerified || current.emailVerified),
      countryCode: countryCode.length >= 2 ? countryCode : 'CD',
      maxLinkedDevices: maxDevices,
      twoFactorEnabled: Boolean(profile.twoFactorEnabled),
      updatedAt: serverTimestamp(),
      ...(profile.email ? { email: profile.email.slice(0, 160) } : current.email ? { email: current.email.slice(0, 160) } : {}),
      ...(profile.phone && !profile.phone.startsWith('email:')
        ? { phoneE164: profile.phone.slice(0, 24) }
        : {}),
    };

    if (!existingPrivate.exists()) {
      const safeMasoloId = (profile.id || uid).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || uid;
      await setDoc(privateRef, {
        uid,
        masoloUserId: safeMasoloId.length >= 4 ? safeMasoloId : `usr_${safeMasoloId}`,
        ...privateMutable,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(privateRef, privateMutable);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, privatePath);
  }
}

export async function syncDeviceToFirestore(
  session: ConnectedSession,
  status: 'active' | 'revoked' = 'active'
): Promise<void> {
  const current = auth.currentUser;
  if (!current || !current.emailVerified) {
    return;
  }

  const uid = current.uid;
  const safeDeviceId = session.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  if (!safeDeviceId) return;
  const path = `users/${uid}/devices/${safeDeviceId}`;

  try {
    const deviceRef = doc(db, 'users', uid, 'devices', safeDeviceId);
    const existingSnap = await getDoc(deviceRef);
    if (!existingSnap.exists()) {
      const deviceType =
        session.deviceType === 'mobile' || session.deviceType === 'desktop' ? session.deviceType : 'web';
      await setDoc(deviceRef, {
        uid,
        deviceId: safeDeviceId,
        deviceName: (session.deviceName || 'Navigateur Masolo').slice(0, 80),
        ...(session.deviceLabel ? { deviceLabel: session.deviceLabel.slice(0, 64) } : {}),
        deviceType,
        ...(session.osName ? { osName: session.osName.slice(0, 40) } : {}),
        ...(session.browserName ? { browserName: session.browserName.slice(0, 40) } : {}),
        isPrimary: Boolean(session.isPrimary),
        status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (existingSnap.data()?.status !== 'revoked') {
      if (status === 'revoked') {
        await updateDoc(deviceRef, {
          status: 'revoked',
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(deviceRef, {
          deviceName: (session.deviceName || 'Navigateur Masolo').slice(0, 80),
          ...(session.deviceLabel !== undefined ? { deviceLabel: session.deviceLabel.slice(0, 64) } : {}),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
