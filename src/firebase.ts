import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
  type User,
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
import type { TelegramAccountInfo, UserSettings } from './types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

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
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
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

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(auth, provider);
}

export async function signOutUser() {
  return signOut(auth);
}

function sanitizeUsername(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_]/g, '_').replace(/^_+|_+$/g, '');
  return (cleaned || 'mygram_user').slice(0, 64);
}

function sanitizeDisplayName(raw: string): string {
  const cleaned = raw.trim();
  return (cleaned || 'mygram User').slice(0, 80);
}

export async function syncUserProfileOnLogin(
  user: User,
  defaults: UserSettings
): Promise<Partial<UserSettings>> {
  const userPath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/info`;

  let existingProfile: Record<string, unknown> | null = null;
  try {
    const snap = await getDoc(doc(db, 'users', user.uid));
    if (snap.exists()) {
      existingProfile = snap.data();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const displayName = sanitizeDisplayName(
    (typeof existingProfile?.displayName === 'string' && existingProfile.displayName) ||
      user.displayName ||
      defaults.displayName
  );
  const username = sanitizeUsername(
    (typeof existingProfile?.username === 'string' && existingProfile.username) ||
      (user.email ? user.email.split('@')[0] : defaults.username)
  );
  const bio = String(existingProfile?.bio ?? defaults.bio).slice(0, 240);
  const language =
    existingProfile?.language === 'en' || existingProfile?.language === 'bn'
      ? existingProfile.language
      : defaults.language;

  if (!existingProfile) {
    try {
      await setDoc(doc(db, 'users', user.uid), {
        uid: user.uid,
        displayName,
        username,
        bio,
        language,
        amoledBlack: defaults.amoledBlack,
        prismaHighlighting: defaults.prismaHighlighting,
        rustMtprotoEngine: defaults.rustMtprotoEngine,
        compactMode: defaults.compactMode,
        telegramLinked: false,
        telegramDcId: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }

    try {
      await setDoc(doc(db, 'users', user.uid, 'private', 'info'), {
        uid: user.uid,
        email: (user.email ?? '').slice(0, 160),
        phoneMasked: '',
        telegramUserId: '',
        telegramUsername: '',
        authProvider: 'google',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, privatePath);
    }
  }

  return {
    displayName,
    username,
    bio,
    language,
    amoledBlack:
      typeof existingProfile?.amoledBlack === 'boolean'
        ? existingProfile.amoledBlack
        : defaults.amoledBlack,
    prismaHighlighting:
      typeof existingProfile?.prismaHighlighting === 'boolean'
        ? existingProfile.prismaHighlighting
        : defaults.prismaHighlighting,
    rustMtprotoEngine:
      typeof existingProfile?.rustMtprotoEngine === 'boolean'
        ? existingProfile.rustMtprotoEngine
        : defaults.rustMtprotoEngine,
    compactMode:
      typeof existingProfile?.compactMode === 'boolean'
        ? existingProfile.compactMode
        : defaults.compactMode,
  };
}

export async function saveUserPreferencesToFirestore(
  user: User,
  settings: UserSettings
): Promise<void> {
  const userPath = `users/${user.uid}`;
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      displayName: sanitizeDisplayName(settings.displayName),
      username: sanitizeUsername(settings.username),
      bio: settings.bio.slice(0, 240),
      language: settings.language,
      amoledBlack: settings.amoledBlack,
      prismaHighlighting: settings.prismaHighlighting,
      rustMtprotoEngine: settings.rustMtprotoEngine,
      compactMode: settings.compactMode,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function recordTelegramConnectionInFirestore(
  user: User,
  account: TelegramAccountInfo
): Promise<void> {
  const userPath = `users/${user.uid}`;
  const privatePath = `users/${user.uid}/private/info`;
  const sessionPath = `users/${user.uid}/telegramSessions/primary`;
  const safeDc = Math.max(0, Math.min(10, Math.trunc(account.dcId || 2)));

  try {
    await updateDoc(doc(db, 'users', user.uid), {
      telegramLinked: true,
      telegramDcId: safeDc,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }

  try {
    await updateDoc(doc(db, 'users', user.uid, 'private', 'info'), {
      email: (user.email ?? '').slice(0, 160),
      phoneMasked: (account.phoneMasked ?? '').slice(0, 32),
      telegramUserId: account.id.slice(0, 64),
      telegramUsername: (account.username ?? '').slice(0, 64),
      authProvider: 'google+telegram',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, privatePath);
  }

  let hasSessionDoc = false;
  try {
    const snap = await getDoc(doc(db, 'users', user.uid, 'telegramSessions', 'primary'));
    hasSessionDoc = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, sessionPath);
  }

  try {
    if (!hasSessionDoc) {
      await setDoc(doc(db, 'users', user.uid, 'telegramSessions', 'primary'), {
        uid: user.uid,
        sessionId: 'primary',
        serverEndpoint: account.serverEndpoint.slice(0, 120) || '149.154.167.50:443',
        dcId: safeDc,
        authMethod: account.authMethod,
        status: 'connected',
        connectedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', user.uid, 'telegramSessions', 'primary'), {
        serverEndpoint: account.serverEndpoint.slice(0, 120) || '149.154.167.50:443',
        dcId: safeDc,
        authMethod: account.authMethod,
        status: 'connected',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, hasSessionDoc ? OperationType.UPDATE : OperationType.CREATE, sessionPath);
  }
}

export async function recordTelegramDisconnectInFirestore(user: User): Promise<void> {
  const userPath = `users/${user.uid}`;
  const sessionPath = `users/${user.uid}/telegramSessions/primary`;

  try {
    await updateDoc(doc(db, 'users', user.uid), {
      telegramLinked: false,
      telegramDcId: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }

  try {
    const snap = await getDoc(doc(db, 'users', user.uid, 'telegramSessions', 'primary'));
    if (snap.exists()) {
      await updateDoc(doc(db, 'users', user.uid, 'telegramSessions', 'primary'), {
        status: 'disconnected',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, sessionPath);
  }
}
