import credits from '../photo-credits.json';
import { PageTitle } from '../components/ui.tsx';

/** The licences ask for the photographer, the source and the licence to be named, and for changes to be mentioned. */
export default function Credits() {
  return (
    <>
      <PageTitle title="Photo credits" />
      <p>
        These photos come from Wikimedia Commons under open licences. They were cropped and made smaller; cropped versions of CC BY-SA photos are
        shared under the same licence. They show the dish, not the fictional restaurants here.
      </p>
      <ul className="credits">
        {credits.map((c) => (
          <li key={c.file}>
            <img src={`/photos/${c.file}`} alt="" loading="lazy" width="72" height="54" />
            <span>
              <a href={c.source}>{c.title}</a>
              <small>
                {c.author},{' '}
                {c.licenceUrl ? (
                  <a href={c.licenceUrl} rel="license">
                    {c.licence}
                  </a>
                ) : (
                  c.licence
                )}
              </small>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
