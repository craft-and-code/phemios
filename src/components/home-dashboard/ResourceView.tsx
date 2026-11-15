import { Show, type Accessor, type JSX } from "solid-js";
import { Icon } from "../Icon";
import { t } from "../../i18n";
import type { HomeResource } from "./types";
/** Keep ready-to-ready updates reactive without remounting the resource subtree; unavailable values stay explicit. */
export function ResourceView<T>(props: {
  resource: HomeResource<T>;
  children: (value: Accessor<T>) => JSX.Element;
  compactLoading?: boolean;
  unavailableIcon?: string;
}) {
  return (
    <>
      <Show
        when={
          props.resource.status === "ready" && props.resource.value !== undefined
            ? props.resource
            : undefined
        }
        fallback={
          <div
            class="home-resource-state"
            role="status"
            classList={{ "home-resource-error": props.resource.status === "error" }}
          >
            <Show
              when={props.resource.status === "loading"}
              fallback={
                <Icon
                  name={
                    props.resource.status === "error"
                      ? "missing"
                      : (props.unavailableIcon ?? "history")
                  }
                />
              }
            >
              <span class="spinner" aria-hidden="true" />
            </Show>
            <p
              classList={{ "sr-only": props.compactLoading && props.resource.status === "loading" }}
            >
              {props.resource.message ||
                (props.resource.status === "loading"
                  ? t("Chargement de ce widget…")
                  : t("Données indisponibles pour le moment."))}
            </p>
          </div>
        }
      >
        {(resource) => props.children(() => resource().value!)}
      </Show>
      <Show when={props.resource.incomplete}>
        <p class="home-history-note">
          <Icon name="history" />
          {props.resource.incomplete}
        </p>
      </Show>
    </>
  );
}
