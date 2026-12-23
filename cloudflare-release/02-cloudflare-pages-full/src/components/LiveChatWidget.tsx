import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  LogOut,
  MessageSquare,
  Plus,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  CHAT_LIMITS,
  fetchChatThreads,
  fetchThreadMessages,
  markVisitorThreadRead,
  sendVisitorMessage,
  type ChatMessage,
  type ChatThread,
} from '../lib/chatService';

function formatMessageTime(ts: number | null): string {
  if (!ts) return 'Sending';
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

const STARTER_TOPICS = [
  'I need help opening a multi-currency account',
  'Question about USD / EUR / GBP transfers',
  'Assistance with online banking access',
];

export function LiveChatWidget() {
  const { authReady, user, signIn, signOut } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [forceNewThread, setForceNewThread] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const uid = user?.uid ?? null;

  useEffect(() => {
    let active = true;
    if (!authReady || !uid) {
      setThreads([]);
      setMessages([]);
      return;
    }

    const loadThreads = () => {
      fetchChatThreads()
        .then((items) => {
          if (!active) return;
          items.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
          setThreads(items);
        })
        .catch(() => {});
    };

    loadThreads();
    const timer = window.setInterval(loadThreads, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [authReady, uid]);

  const activeThread = useMemo(() => {
    if (forceNewThread || threads.length === 0) return null;
    const openThread = threads.find((t) => t.status === 'open');
    return openThread ?? threads[0];
  }, [forceNewThread, threads]);

  const activeThreadId = activeThread?.threadId ?? null;

  useEffect(() => {
    let active = true;
    if (!authReady || !uid || !activeThreadId) {
      setMessages([]);
      return;
    }

    const loadMessages = () => {
      fetchThreadMessages(activeThreadId)
        .then((items) => {
          if (active) setMessages(items);
        })
        .catch(() => {});
    };

    loadMessages();
    const timer = window.setInterval(loadMessages, 4000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [authReady, uid, activeThreadId]);

  useEffect(() => {
    if (!isOpen || !activeThread) return;
    if (activeThread.status === 'open' && activeThread.unreadForVisitor > 0) {
      void markVisitorThreadRead(
        activeThread.threadId,
        activeThread.unreadForVisitor,
        activeThread.status
      );
    }
  }, [isOpen, activeThread]);

  useEffect(() => {
    if (!isOpen) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [isOpen, messages.length]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const totalUnread = useMemo(
    () =>
      threads.reduce(
        (acc, t) => acc + (t.status === 'open' ? t.unreadForVisitor : 0),
        0
      ),
    [threads]
  );

  async function handleSignIn(e?: FormEvent) {
    e?.preventDefault();
    setErrorBanner(null);
    setAuthLoading(true);
    try {
      await signIn(authEmail.trim().toLowerCase(), authPassword);
      setAuthPassword('');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleSend(textToSend?: string) {
    if (!user || sending) return;
    const content = (textToSend ?? draft).trim();
    if (!content) return;

    setErrorBanner(null);
    setSending(true);
    try {
      const existingOpenThreadId =
        activeThread && activeThread.status === 'open'
          ? activeThread.threadId
          : null;

      await sendVisitorMessage({
        user,
        existingOpenThreadId,
        text: content,
      });

      if (!textToSend) {
        setDraft('');
      }
      setForceNewThread(false);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Unable to send your message.'
      );
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void handleSend();
  }

  function handleTextareaKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  }

  const isThreadResolved = activeThread?.status === 'resolved';

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-3">
      {isOpen && (
        <section
          aria-label="Live support chat"
          className="w-[calc(100vw-2.5rem)] sm:w-[390px] h-[520px] max-h-[calc(100vh-6.5rem)] bg-white border border-[#E2E7ED] rounded-lg shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="bg-[#102B50] px-5 py-4 flex items-start justify-between gap-3 shrink-0">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#C5A46D]">
                Client Assistance
              </p>
              <h2 className="text-base font-semibold text-white mt-0.5">
                Live Support Desk
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Messages go directly to an administrator
              </p>
            </div>

            <div className="flex items-center gap-1">
              {user && (
                <button
                  type="button"
                  onClick={() => {
                    setForceNewThread(false);
                    void signOut();
                  }}
                  title="Sign out of chat"
                  aria-label="Sign out of chat"
                  className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <LogOut className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close live chat"
                className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Body */}
          {!authReady ? (
            <div className="flex-1 flex items-center justify-center p-6 text-sm text-[#667085]">
              Connecting to support service...
            </div>
          ) : !user ? (
            <div className="flex-1 flex flex-col justify-between p-6 bg-[#F4F6F8]/50">
              <div className="space-y-4">
                <div className="w-10 h-10 rounded-md bg-[#102B50]/10 text-[#102B50] flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                </div>
                <h3 className="text-base font-semibold text-[#102B50]">
                  Start a live conversation
                </h3>
                <p className="text-sm text-[#667085] leading-relaxed">
                  Sign in with your Cytitrustfund email and password to message our support administrator directly.
                </p>

                {errorBanner && (
                  <p className="text-xs text-[#DC2626] bg-[#DC2626]/10 border border-[#DC2626]/20 rounded-md px-3 py-2">
                    {errorBanner}
                  </p>
                )}
              </div>

              <form onSubmit={handleSignIn} className="space-y-2.5 pt-4 border-t border-[#E2E7ED]">
                <input
                  type="email"
                  required
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="Email address"
                  className="w-full h-10 px-3 rounded-md border border-[#D0D7DE] bg-white text-sm focus:outline-none focus:border-[#2457A7]"
                />
                <input
                  type="password"
                  required
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="Password"
                  className="w-full h-10 px-3 rounded-md border border-[#D0D7DE] bg-white text-sm focus:outline-none focus:border-[#2457A7]"
                />
                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7] disabled:opacity-60 transition-colors"
                >
                  {authLoading ? 'Signing in...' : 'Sign In to Chat'}
                </button>
                <p className="text-[11px] text-[#667085] text-center">
                  Your conversation stays linked to your verified session.
                </p>
              </form>
            </div>
          ) : (
            <>
              {/* Signed-in identity strip */}
              <div className="px-4 py-2.5 bg-[#F4F6F8] border-b border-[#E2E7ED] flex items-center justify-between gap-2 text-xs text-[#667085] shrink-0">
                <span className="truncate">
                  Signed in as{' '}
                  <strong className="font-semibold text-[#102B50]">
                    {user.displayName || user.email}
                  </strong>
                </span>
                {activeThread && (
                  <button
                    type="button"
                    onClick={() => setForceNewThread(true)}
                    className="inline-flex items-center gap-1 text-[#2457A7] hover:text-[#102B50] font-semibold whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>New chat</span>
                  </button>
                )}
              </div>

              {/* Message Feed */}
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-white">
                {messages.length === 0 ? (
                  <div className="space-y-4 py-2">
                    <div className="bg-[#F4F6F8] border border-[#E2E7ED] rounded-lg p-4 space-y-1.5">
                      <p className="text-xs font-semibold text-[#102B50]">
                        Cytitrustfund Support Desk
                      </p>
                      <p className="text-sm text-[#202A35] leading-relaxed">
                        Send a message below and it will drop directly into the administrator queue. Replies appear here in real time.
                      </p>
                    </div>

                    <div className="space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#667085]">
                        Quick topics
                      </p>
                      <div className="flex flex-col gap-2">
                        {STARTER_TOPICS.map((topic) => (
                          <button
                            key={topic}
                            type="button"
                            disabled={sending}
                            onClick={() => void handleSend(topic)}
                            className="text-left text-xs text-[#102B50] bg-white border border-[#E2E7ED] rounded-md px-3 py-2 hover:bg-[#F4F6F8] hover:border-[#2457A7]/40 transition-colors"
                          >
                            {topic}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isVisitor = msg.senderRole === 'visitor';
                    return (
                      <div
                        key={msg.messageId}
                        className={`flex flex-col ${
                          isVisitor ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div className="flex items-center gap-2 mb-1 text-[11px] text-[#667085]">
                          <span className="font-medium text-[#202A35]">
                            {isVisitor ? 'You' : `${msg.senderName} · Admin`}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatMessageTime(msg.createdAt)}
                          </span>
                        </div>
                        <div
                          className={`max-w-[85%] rounded-lg px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                            isVisitor
                              ? 'bg-[#102B50] text-white'
                              : 'bg-[#F4F6F8] text-[#202A35] border border-[#E2E7ED]'
                          }`}
                        >
                          {msg.text}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {errorBanner && (
                <div className="px-4 py-2 bg-[#DC2626]/10 border-t border-[#DC2626]/20 text-xs text-[#DC2626]">
                  {errorBanner}
                </div>
              )}

              {/* Footer Composer or Resolved Notice */}
              {isThreadResolved ? (
                <div className="p-4 border-t border-[#E2E7ED] bg-[#F4F6F8] space-y-2.5 shrink-0">
                  <p className="text-xs text-[#667085]">
                    This inquiry was marked as resolved by an administrator.
                  </p>
                  <button
                    type="button"
                    onClick={() => setForceNewThread(true)}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#102B50] rounded-md hover:bg-[#2457A7] transition-colors"
                  >
                    Start New Conversation
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={handleSubmit}
                  className="p-3 border-t border-[#E2E7ED] bg-white shrink-0"
                >
                  <div className="flex items-end gap-2">
                    <textarea
                      rows={2}
                      value={draft}
                      maxLength={CHAT_LIMITS.maxMessageLength}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={handleTextareaKeyDown}
                      placeholder="Write a message to support..."
                      aria-label="Message to support administrator"
                      className="flex-1 resize-none rounded-md border border-[#E2E7ED] px-3 py-2 text-sm text-[#202A35] placeholder:text-[#667085] focus:outline-none focus:border-[#2457A7]"
                    />
                    <button
                      type="submit"
                      disabled={sending || !draft.trim()}
                      aria-label="Send message"
                      className="h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-md bg-[#102B50] text-white hover:bg-[#2457A7] disabled:opacity-40 transition-colors"
                    >
                      <Send className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </section>
      )}

      {/* Floating Toggle Button */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-label={isOpen ? 'Minimize live support chat' : 'Open live support chat'}
        className="h-12 px-5 rounded-full bg-[#102B50] text-white shadow-lg border border-[#C5A46D]/50 hover:bg-[#2457A7] transition-colors inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2457A7]"
      >
        <MessageSquare className="w-4 h-4 text-[#C5A46D]" aria-hidden="true" />
        <span className="text-sm font-semibold">Live Chat</span>
        {totalUnread > 0 && (
          <span className="min-w-5 h-5 px-1.5 rounded-full bg-[#C5A46D] text-[#102B50] text-xs font-bold font-mono tabular-nums inline-flex items-center justify-center">
            {totalUnread}
          </span>
        )}
      </button>
    </div>
  );
}
