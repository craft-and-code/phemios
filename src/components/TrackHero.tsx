import { Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { DetailTitle } from "./DetailTitle";

/** Track and recording facts share their geometry; optional navigation stays below the hero. */
export function TrackHero(props: {
  title: string;
  cover?: JSX.Element;
  actions?: JSX.Element;
  eyebrow?: string;
  children: JSX.Element;
}) {
  return (
    <>
      <div class="album-hero track-hero">
        {props.cover}
        <div class="detail-hero-text">
          <p class="eyebrow">{props.eyebrow ?? t("PISTE")}</p>
          <DetailTitle title={props.title} />
          {props.children}
        </div>
      </div>
      <Show when={props.actions}>
        {(actions) => <div class="track-navigation-actions">{actions()}</div>}
      </Show>
    </>
  );
}
