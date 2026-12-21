import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  increment,
  serverTimestamp,
  type Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

export const CHAT_LIMITS = {
  maxNameLength: 120,
  maxEmailLength: 254,
  maxMessageLength: 2000,
  idPattern: /^[a-zA-Z0-9_-]+$/,
} as const;

export type ThreadStatus = 'open' | 'resolved';
export type SenderRole = 'visitor' | 'admin';

export interface ChatThread {
  threadId: string;
  visitorUid: string;
  visitorName: string;
  visitorEmail: string;
  status: ThreadStatus;
  lastMessageText: string;
  lastSenderRole: SenderRole;
  unreadForAdmin: number;
  unreadForVisitor: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface ChatMessage {
  messageId: string;
  threadId: string;
  senderUid: string;
  senderName: string;
  senderRole: SenderRole;
  text: string;
  createdAt: Timestamp | null;
}

function clampString(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

function assertValidId(id: string, label: string) {
  if (!id || id.length > 128 || !CHAT_LIMITS.idPattern.test(id)) {
    throw new Error(`Invalid ${label} identifier.`);
  }
}

export async function sendVisitorMessage(params: {
  user: User;
  existingOpenThreadId: string | null;
  text: string;
}): Promise<string> {
  const { user, existingOpenThreadId, text } = params;
  const cleanText = clampString(text, CHAT_LIMITS.maxMessageLength);
  if (!cleanText) {
    throw new Error('Message cannot be empty.');
  }
  if (!user.email || !user.emailVerified) {
    throw new Error('A verified Google account is required to send messages.');
  }

  assertValidId(user.uid, 'visitor');

  const visitorEmail = clampString(user.email, CHAT_LIMITS.maxEmailLength);
  const visitorName = clampString(
    user.displayName || visitorEmail.split('@')[0] || 'Client',
    CHAT_LIMITS.maxNameLength
  );

  const batch = writeBatch(db);
  const threadsCol = collection(db, 'chat_threads');

  if (!existingOpenThreadId) {
    const threadRef = doc(threadsCol);
    const threadId = threadRef.id;
    const msgRef = doc(collection(db, 'chat_threads', threadId, 'messages'));

    batch.set(threadRef, {
      threadId,
      visitorUid: user.uid,
      visitorName,
      visitorEmail,
      status: 'open',
      lastMessageText: cleanText,
      lastSenderRole: 'visitor',
      unreadForAdmin: 1,
      unreadForVisitor: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(msgRef, {
      messageId: msgRef.id,
      threadId,
      senderUid: user.uid,
      senderName: visitorName,
      senderRole: 'visitor',
      text: cleanText,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      return threadId;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `chat_threads/${threadId}`);
    }
  } else {
    assertValidId(existingOpenThreadId, 'thread');
    const threadRef = doc(db, 'chat_threads', existingOpenThreadId);
    const msgRef = doc(
      collection(db, 'chat_threads', existingOpenThreadId, 'messages')
    );

    batch.update(threadRef, {
      lastMessageText: cleanText,
      lastSenderRole: 'visitor',
      unreadForAdmin: increment(1),
      unreadForVisitor: 0,
      updatedAt: serverTimestamp(),
    });

    batch.set(msgRef, {
      messageId: msgRef.id,
      threadId: existingOpenThreadId,
      senderUid: user.uid,
      senderName: visitorName,
      senderRole: 'visitor',
      text: cleanText,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      return existingOpenThreadId;
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `chat_threads/${existingOpenThreadId}/messages/${msgRef.id}`
      );
    }
  }
}

export async function markVisitorThreadRead(
  threadId: string,
  currentUnread: number,
  status: ThreadStatus
): Promise<void> {
  if (currentUnread <= 0 || status === 'resolved') return;
  assertValidId(threadId, 'thread');

  const path = `chat_threads/${threadId}`;
  try {
    await updateDoc(doc(db, 'chat_threads', threadId), {
      unreadForVisitor: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function sendAdminReply(params: {
  adminUser: User;
  threadId: string;
  text: string;
}): Promise<void> {
  const { adminUser, threadId, text } = params;
  const cleanText = clampString(text, CHAT_LIMITS.maxMessageLength);
  if (!cleanText) {
    throw new Error('Reply cannot be empty.');
  }

  assertValidId(threadId, 'thread');
  assertValidId(adminUser.uid, 'admin');

  const adminName = clampString(
    adminUser.displayName || 'Cytitrustfund Support Admin',
    CHAT_LIMITS.maxNameLength
  );

  const batch = writeBatch(db);
  const threadRef = doc(db, 'chat_threads', threadId);
  const msgRef = doc(collection(db, 'chat_threads', threadId, 'messages'));

  batch.update(threadRef, {
    status: 'open',
    lastMessageText: cleanText,
    lastSenderRole: 'admin',
    unreadForAdmin: 0,
    unreadForVisitor: increment(1),
    updatedAt: serverTimestamp(),
  });

  batch.set(msgRef, {
    messageId: msgRef.id,
    threadId,
    senderUid: adminUser.uid,
    senderName: adminName,
    senderRole: 'admin',
    text: cleanText,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `chat_threads/${threadId}/messages/${msgRef.id}`
    );
  }
}

export async function markAdminThreadRead(
  threadId: string,
  currentUnread: number
): Promise<void> {
  if (currentUnread <= 0) return;
  assertValidId(threadId, 'thread');

  const path = `chat_threads/${threadId}`;
  try {
    await updateDoc(doc(db, 'chat_threads', threadId), {
      unreadForAdmin: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateAdminThreadStatus(
  threadId: string,
  status: ThreadStatus
): Promise<void> {
  assertValidId(threadId, 'thread');

  const path = `chat_threads/${threadId}`;
  try {
    await updateDoc(doc(db, 'chat_threads', threadId), {
      status,
      unreadForAdmin: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
