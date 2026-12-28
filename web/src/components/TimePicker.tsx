import type { Holiday } from '@pof/shared';
import { motion } from 'motion/react';
import { useId, useState } from 'react';
import { useSlots } from '../api/hooks.ts';
import { dayOf, partOf, PARTS, people, timeOf, type DayPart } from '../lib/format.ts';
import { Loading, Marker, Problem } from './ui.tsx';

interface Props {
  legend: string;
  slug: string;
  dates: string[];
  holidays: Holiday[];
  /** The first day with a free time, so late in the evening the picker opens on tomorrow. */
  firstDate: string;
  party: number;
  value: string;
  onChange: (iso: string) => void;
}

export function TimePicker({ legend, slug, dates, holidays, firstDate, party, value, onChange }: Props) {
  const id = useId();
  const [chosenDate, setDate] = useState(firstDate);
  const [chosenPart, setPart] = useState<DayPart | null>(value ? partOf(value) : null);
  const date = dates.includes(chosenDate) ? chosenDate : (dates[0] ?? '');
  const holiday = holidays.find((h) => h.date === date);
  const { data: slots, error, isPending, refetch } = useSlots(slug, date, party);
  const parts = PARTS.filter((part) => slots?.some((slot) => partOf(slot.startsAt) === part));
  const firstFree = slots?.find((slot) => !slot.full);
  const part = chosenPart && parts.includes(chosenPart) ? chosenPart : firstFree ? partOf(firstFree.startsAt) : parts[0];

  return (
    <fieldset className="times">
      <legend>{legend}</legend>
      <div className="days" tabIndex={-1}>
        {dates.map((d) => (
          <label key={d}>
            <input
              type="radio"
              name={`${id}-day`}
              checked={d === date}
              onChange={() => {
                setDate(d);
                setPart(null);
                onChange('');
              }}
            />
            <span>{dayOf(d)}</span>
            {d === date && <Marker id={`${id}-day`} />}
          </label>
        ))}
      </div>
      {isPending ? (
        <Loading what="times" />
      ) : !slots ? (
        <Problem error={error} retry={() => void refetch()} />
      ) : holiday ? (
        <p className="notice">Closed for a holiday{holiday.reason && `: ${holiday.reason}`}. Choose another day.</p>
      ) : slots.length === 0 ? (
        <p className="notice">{dayOf(date) === 'Today' ? 'No more arrivals today.' : 'Closed that day.'} Choose another day.</p>
      ) : (
        <>
          {parts.length > 1 && (
            <div className="parts">
              {parts.map((p) => (
                <label key={p}>
                  <input type="radio" name={`${id}-part`} checked={p === part} onChange={() => setPart(p)} />
                  <span>{p}</span>
                  {p === part && <Marker id={`${id}-part`} />}
                </label>
              ))}
            </div>
          )}
          {!firstFree && <p className="notice">No table left for {people(party)} that day. Try another day.</p>}
          <motion.div className="slots" key={`${date}-${part}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
            {slots
              .filter((slot) => partOf(slot.startsAt) === part)
              .map((slot) => (
                <label key={slot.startsAt}>
                  <input
                    type="radio"
                    name={`${id}-slot`}
                    value={slot.startsAt}
                    checked={value === slot.startsAt}
                    disabled={slot.full}
                    onChange={() => onChange(slot.startsAt)}
                  />
                  <span>
                    {timeOf(slot.startsAt)}
                    {slot.full && <span className="sr"> full</span>}
                  </span>
                </label>
              ))}
          </motion.div>
        </>
      )}
    </fieldset>
  );
}
