import { Show, type JSX } from "solid-js";
import { PageLoader } from "./PageLoader";
import { Feedback } from "./Feedback";
import { t } from "../i18n";
import { RelationsEntry } from "./RelationsEntry";
/** Preserve label identity and attributed biography above albums, without an action toolbar. */
export function LabelAlbumsView(props: {
  loading: boolean;
  error: string;
  ready: boolean;
  incomplete: boolean;
  header?: JSX.Element;
  biography?: JSX.Element;
  reference?: string;
  technical?: JSX.Element;
  children: JSX.Element;
}) {
  return (
    <article class="label-page">
      <Show when={props.loading}>
        <PageLoader />
      </Show>
      <Feedback error persistent message={props.error} />
      <Show when={props.ready}>
        {props.header}
        <div class="page">
          {props.biography}
          <Show when={props.reference}>
            {(reference) => (
              <div class="label-overview-actions">
                <RelationsEntry reference={reference()} buttonStyle />
              </div>
            )}
          </Show>
          <h2>{t("Albums")}</h2>
          {props.children}
          <Show when={props.incomplete}>
            <p class="notice">
              {t(
                "Certains albums de ce label sont absents du cache. Synchronisez la bibliothèque.",
              )}
            </p>
          </Show>
          {props.technical}
        </div>
      </Show>
    </article>
  );
}
