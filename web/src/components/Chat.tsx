import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useMarkRead, useMessages, useSendMessage } from '../api/hooks.ts';
import { dayAndTime, phoneText } from '../lib/format.ts';
import { Icon, Loading, Problem, SPRING } from './ui.tsx';

interface Props {
  bookingId: string;
  /** Set when the restaurant is the one typing. */
  rid?: string;
  /** Who is on the other side. */
  other: string;
  phone: string;
  open: boolean;
  unread: number;
  quick: string[];
}

/** The conversation inside one booking. Both sides use the same component. */
export function Chat({ bookingId, rid, other, phone, open, unread, quick }: Props) {
  const { data: messages, error, isPending, refetch } = useMessages(bookingId, rid);
  const send = useSendMessage(bookingId, rid);
  const { mutate: markRead } = useMarkRead(bookingId, rid);
  const [text, setText] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const count = messages?.length ?? 0;
  const mine = rid ? 'restaurant' : 'guest';

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [count]);
  useEffect(() => {
    if (unread > 0 && count > 0) markRead(undefined);
  }, [unread, count, markRead]);

  const submit = (value: string) => {
    if (value.trim() && !send.isPending) send.mutate(value.trim(), { onSuccess: () => setText('') });
  };
  return (
    <div className="chat" data-chat={bookingId}>
      <div className="chat-list" ref={list} tabIndex={0} role="log" aria-label={`Messages with ${other}`}>
        {isPending ? (
          <Loading what="messages" />
        ) : !messages ? (
          <Problem error={error} retry={() => void refetch()} />
        ) : count === 0 ? (
          <p className="chat-none">No messages yet. Ask {other} anything about this visit.</p>
        ) : (
          <AnimatePresence initial={false}>
            {messages.map((m) => (
              <motion.div
                key={m.id}
                className={`bubble ${m.from === 'system' ? 'bubble-system' : m.from === mine ? 'bubble-mine' : 'bubble-theirs'}`}
                initial={{ opacity: 0, y: 14, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={SPRING}
              >
                <p>{m.text}</p>
                <small>
                  {m.from !== 'system' && <span className="sr">{m.from === mine ? 'You' : m.author}, </span>}
                  {dayAndTime(m.at)}
                </small>
              </motion.div>
            ))}
          </AnimatePresence>
        )}
      </div>
      {send.error && <Problem error={send.error} />}
      {open ? (
        <>
          <div className="quick">
            {quick.map((q) => (
              <button type="button" key={q} onClick={() => submit(q)} disabled={send.isPending}>
                {q}
              </button>
            ))}
          </div>
          <form
            className="chat-form"
            onSubmit={(e) => {
              e.preventDefault();
              submit(text);
            }}
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={500}
              aria-label={`Message to ${other}`}
              placeholder="Write a message"
              autoComplete="off"
            />
            <button className="button" disabled={send.isPending || !text.trim()} aria-label="Send">
              <Icon name="send" />
            </button>
          </form>
        </>
      ) : (
        <p className="muted">This conversation has closed.</p>
      )}
      <a className="call" href={`tel:${phone}`}>
        <Icon name="phone" /> Call {phoneText(phone)}
      </a>
    </div>
  );
}
