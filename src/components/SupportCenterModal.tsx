import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query, Timestamp } from 'firebase/firestore';
import { useAura } from '../context/AuraContext';
import { sendSupportMessage } from '../lib/auraService';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { SupportCategory, SupportMessage, SupportTicket } from '../types/aura';
import { AuthCard } from './AuthCard';

interface SupportCenterModalProps {
  onClose: () => void;
  initialOrderId?: string;
  initialCategory?: SupportCategory;
  initialSubject?: string;
}

const CATEGORIES: SupportCategory[] = [
  'Order Issue',
  'Shipping & Delivery',
  'Returns & Exchanges',
  'Product Question',
  'Account & Billing',
];

export function SupportCenterModal({
  onClose,
  initialOrderId,
  initialCategory,
  initialSubject,
}: SupportCenterModalProps) {
  const {
    user,
    profile,
    orders,
    supportTickets,
    submitSupportTicket,
    setTicketStatus,
    showToast,
  } = useAura();

  const [view, setView] = useState<'list' | 'new' | 'thread'>(
    initialOrderId || initialSubject ? 'new' : 'list'
  );
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [replyBody, setReplyBody] = useState('');
  const [sending, setSending] = useState(false);

  const [category, setCategory] = useState<SupportCategory>(
    initialCategory ?? (initialOrderId ? 'Order Issue' : 'Shipping & Delivery')
  );
  const [orderId, setOrderId] = useState(initialOrderId || '');
  const [subject, setSubject] = useState(initialSubject || '');
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (!user || !selectedTicket) return;
    const msgPath = `supportTickets/${selectedTicket.id}/messages`;
    const unsub = onSnapshot(
      query(collection(db, 'supportTickets', selectedTicket.id, 'messages'), orderBy('createdAt', 'asc'), limit(50)),
      (snap) => {
        setMessages(
          snap.docs.map((d) => {
            const data = d.data();
            const created = data.createdAt;
            const ms = created instanceof Timestamp ? created.toMillis() : Date.now();
            return {
              id: d.id,
              ticketId: String(data.ticketId || selectedTicket.id),
              senderId: String(data.senderId || ''),
              senderName: String(data.senderName || ''),
              senderRole: (data.senderRole as 'customer' | 'support') || 'customer',
              body: String(data.body || ''),
              createdAtMs: ms,
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, msgPath)
    );
    return unsub;
  }, [selectedTicket, user]);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !description.trim()) {
      showToast('Please enter a subject and message');
      return;
    }
    setSending(true);
    try {
      const createdId = await submitSupportTicket({
        category,
        subject: subject.trim(),
        description: description.trim(),
        orderId: orderId || undefined,
      });
      setSubject('');
      setDescription('');
      if (createdId) {
        setView('list');
      }
    } finally {
      setSending(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedTicket || !replyBody.trim()) return;
    setSending(true);
    try {
      await sendSupportMessage({
        ticketId: selectedTicket.id,
        user,
        senderName: profile?.displayName || user.displayName || 'Customer',
        senderRole: 'customer',
        body: replyBody.trim(),
      });
      setReplyBody('');
    } finally {
      setSending(false);
    }
  };

  const activeTicket =
    supportTickets.find((t) => t.id === selectedTicket?.id) ?? selectedTicket;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="support-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-gutter-lg"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-xl bg-surface border border-line p-gutter-xl flex flex-col gap-gutter-lg max-h-[88vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            {view !== 'list' && user && (
              <button
                type="button"
                aria-label="Back to tickets"
                onClick={() => setView('list')}
                className="w-8 h-8 rounded-full bg-surface-2 text-ink flex items-center justify-center hover:bg-line cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  arrow_back
                </span>
              </button>
            )}
            <h3 id="support-modal-title" className="font-headline text-headline-md text-ink">
              Aura Customer Support
            </h3>
          </div>
          <button
            type="button"
            aria-label="Close support"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-surface-2 text-ink flex items-center justify-center hover:bg-line cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        {!user ? (
          <AuthCard
            compact
            title="Sign in for order & account support"
            subtitle="Customer support tickets are securely linked to your Aura account so our concierge team can assist you."
          />
        ) : view === 'list' ? (
          <>
            <div className="flex items-center justify-between gap-gutter-sm">
              <p className="text-body-sm text-ink-2">
                {supportTickets.length} {supportTickets.length === 1 ? 'request' : 'requests'} on file
              </p>
              <button
                type="button"
                onClick={() => setView('new')}
                className="rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md hover:opacity-90 cursor-pointer"
              >
                New Support Request
              </button>
            </div>

            {supportTickets.length === 0 ? (
              <div className="rounded-lg border border-line bg-surface-2 p-gutter-xl text-center flex flex-col gap-gutter-xs">
                <p className="font-title text-title-md text-ink">No support requests yet</p>
                <p className="text-body-sm text-ink-2">
                  Need help with sizing, shipping, or an order? Open a ticket anytime.
                </p>
              </div>
            ) : (
              <ul className="flex flex-col gap-gutter-sm">
                {supportTickets.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTicket(t);
                        setView('thread');
                      }}
                      className="w-full text-left rounded-lg border border-line bg-surface p-gutter-md hover:border-primary transition-colors flex items-center justify-between gap-gutter-md cursor-pointer"
                    >
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="font-title text-title-md text-ink truncate">
                          {t.subject}
                        </span>
                        <span className="text-body-sm text-ink-2 truncate">
                          {t.id} · {t.category}
                          {t.orderId ? ` · ${t.orderId}` : ''}
                        </span>
                      </div>
                      <span
                        className={`rounded-full px-gutter-md py-0.5 font-label text-label-sm shrink-0 ${
                          t.status === 'resolved'
                            ? 'bg-surface-2 text-ink-2'
                            : 'bg-primary-soft text-primary'
                        }`}
                      >
                        {t.status.replace('_', ' ')}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : view === 'new' ? (
          <form onSubmit={handleCreateTicket} className="flex flex-col gap-gutter-md">
            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-ink">Category</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as SupportCategory)}
                className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            {orders.length > 0 && (
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-md text-ink">Related Order (Optional)</span>
                <select
                  value={orderId}
                  onChange={(e) => setOrderId(e.target.value)}
                  className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                >
                  <option value="">None</option>
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.id} — {o.itemsSummary}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-ink">Subject</span>
              <input
                type="text"
                maxLength={140}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Brief summary of how we can help"
                className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                required
              />
            </label>

            <label className="flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-ink">Details</span>
              <textarea
                rows={4}
                maxLength={1200}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Share order details, sizing questions, or delivery notes..."
                className="rounded-md bg-surface-2 border border-line px-gutter-md py-gutter-sm text-body-md text-ink"
                required
              />
            </label>

            <div className="flex items-center justify-end gap-gutter-sm">
              <button
                type="button"
                onClick={() => setView('list')}
                className="rounded-full bg-surface text-ink border border-line px-gutter-lg py-gutter-sm font-label text-label-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sending}
                className="rounded-full bg-primary text-on-primary px-gutter-xl py-gutter-sm font-label text-label-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {sending ? 'Submitting...' : 'Submit Ticket'}
              </button>
            </div>
          </form>
        ) : activeTicket ? (
          <div className="flex flex-col gap-gutter-md">
            <div className="rounded-lg border border-line bg-surface-2 p-gutter-md flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="font-label text-label-md text-primary">
                  {activeTicket.id} · {activeTicket.category}
                </span>
                <span className="font-label text-label-sm text-ink-2">
                  Status: {activeTicket.status.replace('_', ' ')}
                </span>
              </div>
              <h4 className="font-title text-title-md text-ink">{activeTicket.subject}</h4>
              <p className="text-body-sm text-ink-2">{activeTicket.description}</p>
            </div>

            <div className="flex flex-col gap-gutter-sm max-h-60 overflow-y-auto">
              {messages.length === 0 ? (
                <p className="text-body-sm text-ink-2">
                  No replies yet. Add an update below if needed.
                </p>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-lg p-gutter-md border ${
                      m.senderRole === 'support'
                        ? 'bg-primary-soft border-primary/20'
                        : 'bg-surface border-line'
                    }`}
                  >
                    <div className="flex items-center justify-between text-body-sm text-ink-2 mb-1">
                      <span className="font-label text-ink">
                        {m.senderName} {m.senderRole === 'support' ? '· Aura Support' : ''}
                      </span>
                      <span>{new Date(m.createdAtMs).toLocaleDateString()}</span>
                    </div>
                    <p className="text-body-md text-ink">{m.body}</p>
                  </div>
                ))
              )}
            </div>

            {activeTicket.status !== 'resolved' && (
              <form onSubmit={handleSendReply} className="flex flex-col gap-gutter-sm">
                <div className="flex gap-gutter-sm">
                  <input
                    type="text"
                    maxLength={1000}
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder="Write a reply..."
                    className="flex-1 rounded-full bg-surface-2 border border-line px-gutter-lg py-gutter-sm text-body-md text-ink"
                  />
                  <button
                    type="submit"
                    disabled={sending || !replyBody.trim()}
                    className="rounded-full bg-primary text-on-primary px-gutter-lg py-gutter-sm font-label text-label-md hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    Send
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setTicketStatus(activeTicket.id, 'resolved')}
                  className="self-start font-label text-label-md text-ink-2 hover:text-ink underline cursor-pointer"
                >
                  Mark ticket as resolved
                </button>
              </form>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
