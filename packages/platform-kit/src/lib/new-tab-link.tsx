import { linkClasses } from "#lib/lesson-classes";

/** A link that a member typed. Anyone can write any address, so it gets nothing from this site: no window to steer, and no word for search engines. */
export const NewTabLink = ({ href, label }: { href: string; label: string }) => (
  <a href={href} target="_blank" rel="noopener noreferrer nofollow ugc" className={linkClasses}>
    {label}
    <span className="sr-only"> (opens in a new tab)</span>
  </a>
);
