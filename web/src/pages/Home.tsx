import type { RestaurantSummary } from '@pof/shared';
import { useDeferredValue } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useKitchens } from '../api/hooks.ts';
import { Empty, Loading, Pager, PageTitle, Problem } from '../components/ui.tsx';
import { dayOf, istDate, timeOf } from '../lib/format.ts';

function Row({ kitchen }: { kitchen: RestaurantSummary }) {
  const next = kitchen.nextPickupAt;
  return (
    <li>
      <Link to={`/k/${kitchen.slug}`} className="board-row">
        <span className={`board-time ${next ? '' : 'board-time-none'}`}>
          {next ? (
            <>
              <strong>{timeOf(next)}</strong>
              <span>{dayOf(istDate(new Date(next)))}</span>
            </>
          ) : (
            <span>{kitchen.acceptingOrders ? 'No times free' : 'Orders paused'}</span>
          )}
        </span>
        <span className="board-name">
          <strong>{kitchen.name}</strong>
          <span>{kitchen.description}</span>
        </span>
        <span className="board-where">
          <span>{kitchen.cuisine}</span>
          <span>{kitchen.area}</span>
        </span>
      </Link>
    </li>
  );
}

export default function Home() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const cuisine = params.get('cuisine') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const { data, error, isPending, refetch } = useKitchens(useDeferredValue(q), cuisine, page);
  const update = (changes: Record<string, string>) =>
    setParams(
      (old) => {
        const next = new URLSearchParams(old);
        next.delete('page');
        for (const [key, value] of Object.entries(changes))
          if (value) next.set(key, value);
          else next.delete(key);
        return next;
      },
      { replace: true },
    );

  return (
    <>
      <div className="intro">
        <PageTitle title="Order now, collect on time">Order now, collect on time.</PageTitle>
        <p>Choose a kitchen and a quarter-hour. Your food is ready when you walk in.</p>
      </div>
      <search className="filters">
        <label className="sr" htmlFor="q">
          Search kitchens, cuisines or areas
        </label>
        <input id="q" type="search" placeholder="Kitchen, cuisine or area" value={q} maxLength={60} onChange={(e) => update({ q: e.target.value })} />
        <label className="sr" htmlFor="cuisine">
          Cuisine
        </label>
        <select id="cuisine" value={cuisine} onChange={(e) => update({ cuisine: e.target.value })}>
          <option value="">All cuisines</option>
          {data?.meta.cuisines.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </search>
      {isPending ? (
        <Loading what="kitchens" />
      ) : !data ? (
        <Problem error={error} retry={() => void refetch()} />
      ) : (
        <>
          <div className="board-head" aria-hidden="true">
            <span>Next pickup</span>
            <span>Kitchen</span>
            <span>Cuisine and area</span>
          </div>
          <p className="sr" role="status">
            {data.meta.total} kitchens
          </p>
          {data.data.length ? (
            <ul className="board">
              {data.data.map((k) => (
                <Row key={k.id} kitchen={k} />
              ))}
            </ul>
          ) : (
            <Empty title="No kitchen matches that.">
              <button type="button" className="button button-quiet" onClick={() => update({ q: '', cuisine: '' })}>
                Show every kitchen
              </button>
            </Empty>
          )}
          <Pager meta={data.meta} onPage={(next) => update({ page: String(next) })} />
        </>
      )}
    </>
  );
}
