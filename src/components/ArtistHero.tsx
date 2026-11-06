import { createSignal, Show, type JSX } from "solid-js";
import { bannerColour } from "../library/banner-colour";
/** Keep the whole resident banner visible, including lettering near its edges. */
export function ArtistHero(props: { banner?: string | undefined; children: JSX.Element }) {
  const [sample, setSample] = createSignal<{
    url: string;
    colour: ReturnType<typeof bannerColour>;
  }>();
  const tint = () => {
    const held = sample();
    return held?.url === props.banner ? held?.colour : undefined;
  };
  return (
    <header
      class="artist-hero"
      classList={{
        "has-banner": !!props.banner,
        "has-banner-tint": !!tint(),
        "has-light-banner": tint()?.foreground === "#000",
      }}
      style={{
        "--artist-banner-colour": tint()?.background,
        "--artist-banner-ink": tint()?.foreground,
      }}
    >
      <Show when={props.banner} keyed>
        {(url) => (
          <img
            class="artist-banner"
            src={url}
            alt=""
            aria-hidden="true"
            onLoad={(event) => {
              if (url === props.banner)
                setSample({ url, colour: bannerColour(event.currentTarget) });
            }}
          />
        )}
      </Show>
      {props.children}
    </header>
  );
}
