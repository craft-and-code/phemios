import { Show, type JSX } from "solid-js";
/** Keep the whole resident banner visible, including lettering near its edges. */
export function ArtistHero(props: { banner?: string | undefined; children: JSX.Element }) {
  return (
    <header class="artist-hero" classList={{ "has-banner": !!props.banner }}>
      <Show when={props.banner}>
        {(url) => <img class="artist-banner" src={url()} alt="" aria-hidden="true" />}
      </Show>
      {props.children}
    </header>
  );
}
