import { cfFetchJson, type AppUser } from './cloudflareClient';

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
  createdAt: number | null;
  updatedAt: number | null;
}

export interface ChatMessage {
  messageId: string;
  threadId: string;
  senderUid: string;
  senderName: string;
  senderRole: SenderRole;
  text: string;
  createdAt: number | null;
}

export async function fetchChatThreads(): Promise<ChatThread[]> {
  const res = await cfFetchJson<{ threads: ChatThread[] }>('/api/chat/threads');
  return res.threads;
}

export async function fetchThreadMessages(threadId: string): Promise<ChatMessage[]> {
  const res = await cfFetchJson<{ messages: ChatMessage[] }>(
    `/api/chat/threads/${encodeURIComponent(threadId)}/messages`
  );
  return res.messages;
}

export async function sendVisitorMessage(params: {
  user?: AppUser;
  existingOpenThreadId: string | null;
  text: string;
}): Promise<string> {
  const res = await cfFetchJson<{ threadId: string }>('/api/chat/threads/message', {
    method: 'POST',
    body: {
      existingOpenThreadId: params.existingOpenThreadId,
      text: params.text.trim().slice(0, CHAT_LIMITS.maxMessageLength),
    },
  });
  return res.threadId;
}

export async function markVisitorThreadRead(
  threadId: string,
  currentUnread: number,
  status: ThreadStatus
): Promise<void> {
  if (currentUnread <= 0 || status === 'resolved') return;
  await cfFetchJson(`/api/chat/threads/${encodeURIComponent(threadId)}/read`, {
    method: 'POST',
  });
}

export async function sendAdminReply(params: {
  adminUser?: AppUser;
  threadId: string;
  text: string;
}): Promise<void> {
  await cfFetchJson(
    `/api/chat/admin/threads/${encodeURIComponent(params.threadId)}/reply`,
    {
      method: 'POST',
      body: {
        text: params.text.trim().slice(0, CHAT_LIMITS.maxMessageLength),
      },
    }
  );
}

export async function markAdminThreadRead(
  threadId: string,
  currentUnread: number
): Promise<void> {
  if (currentUnread <= 0) return;
  await cfFetchJson(
    `/api/chat/admin/threads/${encodeURIComponent(threadId)}/read`,
    {
      method: 'POST',
    }
  );
}

export async function updateAdminThreadStatus(
  threadId: string,
  status: ThreadStatus
): Promise<void> {
  await cfFetchJson(
    `/api/chat/admin/threads/${encodeURIComponent(threadId)}/status`,
    {
      method: 'PATCH',
      body: { status },
    }
  );
}
