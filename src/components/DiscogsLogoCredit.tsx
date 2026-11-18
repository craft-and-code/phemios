/** Attribution required next to each visible temporary Discogs mark. */
export function DiscogsLogoCredit(props: { source: string }) {
  return (
    <small class="discogs-logo-credit">
      <a href={props.source} target="_blank" rel="noreferrer">
        Data provided by Discogs.
      </a>
    </small>
  );
}
