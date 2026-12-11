import { createEffect, createMemo, createSignal, on, onCleanup, Show } from "solid-js";
import { ChoiceSelect } from "../../packages/ui/ChoiceSelect";
import { IconButton } from "../../packages/ui/IconButton";
import { CoverPreviewView } from "../components/CoverPreviewView";
import { Feedback } from "../components/Feedback";
import { Icon } from "../components/Icon";
import { PageLoader } from "../components/PageLoader";
import { t } from "../i18n";
import { imageDescription } from "../library/detail-format";
import { createDiagnosticRead } from "../library/diagnostic-read";
import type { createTagEditor } from "./controller";
import { tagPictureRole, type TagPicture } from "./pictures";

export function TagPictures(props: {
  editor: ReturnType<typeof createTagEditor>;
  pictures: NonNullable<ReturnType<typeof createTagEditor>["pictures"]>;
}) {
  const front = 3;
  const [pickedRole, setPickedRole] = createSignal(front);
  const [pickedId, setPickedId] = createSignal<string>();
  const [enlarged, setEnlarged] = createSignal(false);
  const [frame, setFrame] = createSignal<{ url: string; picture: TagPicture }>();
  const [dimensions, setDimensions] = createSignal<{ width: number; height: number }>();
  const [failed, setFailed] = createSignal(false);
  const selection = createMemo(() => {
    const owner = props.editor.identity();
    const references = props.editor
      .selected()
      .filter((reference) => reference.startsWith("track:"));
    return references.length && owner.owner ? { owner, references } : false;
  });
  const inventory = createDiagnosticRead(selection, ({ references }, { current }) =>
    props.pictures.inventory(references, current),
  );
  const categories = createMemo(() => {
    const groups = new Map<number, TagPicture[]>();
    for (const picture of inventory.current()?.items ?? []) {
      const group = groups.get(picture.role);
      if (group) group.push(picture);
      else groups.set(picture.role, [picture]);
    }
    return groups;
  });
  const types = createMemo(() =>
    [...categories().keys()].sort((a, b) => (a === front ? -1 : a) - (b === front ? -1 : b)),
  );
  const role = () => (categories().has(pickedRole()) ? pickedRole() : (types()[0] ?? front));
  const entries = () => categories().get(role()) ?? [];
  const index = () =>
    Math.max(
      0,
      entries().findIndex((item) => item.id === pickedId()),
    );
  const active = createMemo(() => entries()[index()]);
  const preview = createDiagnosticRead(
    () => active() || false,
    (picture, { current }) => props.pictures.preview(picture, current),
  );
  createEffect(
    on(preview.current, (image) => {
      setEnlarged(false);
      setFrame(undefined);
      setFailed(false);
      setDimensions(undefined);
      if (!image) return;
      const url = URL.createObjectURL(image.blob);
      setFrame({ url, picture: image.picture });
      onCleanup(() => URL.revokeObjectURL(url));
    }),
  );
  const currentFrame = createMemo(() => {
    const image = frame();
    return image?.picture === active() ? image : undefined;
  });
  const description = () => {
    const picture = active(),
      size = currentFrame() ? dimensions() : undefined;
    return picture ? imageDescription(size?.width ?? 0, size?.height ?? 0, picture) : "";
  };
  function step(delta: number) {
    const rows = entries();
    setPickedId(rows[(index() + delta + rows.length) % rows.length]?.id);
  }
  const problem = () => inventory.error() || preview.error();
  return (
    <section class="tag-pictures" aria-label={t("Images intégrées")}>
      <h2>{t("Images intégrées")}</h2>
      <Show when={inventory.loading()}>
        <PageLoader inline label={t("Chargement des images intégrées…")} />
      </Show>
      <Show when={problem()}>
        <Feedback persistent error message={problem()} />
        <button type="button" class="quiet" onClick={() => void inventory.refetch()}>
          {t("Réessayer")}
        </button>
      </Show>
      <Show when={!problem() && !inventory.loading() && !types().length}>
        <p class="muted">
          {selection()
            ? t("Aucune image intégrée disponible.")
            : t("Sélectionnez des pistes pour voir leurs images intégrées.")}
        </p>
      </Show>
      <Show when={types().length}>
        <ChoiceSelect
          label={t("Type d’image")}
          value={role()}
          options={types().map((type) => ({ value: String(type), label: tagPictureRole(type) }))}
          onChange={(value) => {
            setPickedRole(Number(value));
            setPickedId(undefined);
          }}
        />
        <div class="tag-picture-frame">
          <Show when={preview.loading()}>
            <PageLoader inline label={t("Chargement de l’image…")} />
          </Show>
          <Show when={!failed() && currentFrame()} keyed>
            {(image) => (
              <button
                type="button"
                aria-label={t("Agrandir l’image")}
                onClick={(event) => {
                  event.currentTarget.focus();
                  setEnlarged(true);
                }}
              >
                <img
                  src={image.url}
                  alt=""
                  onLoad={({ currentTarget }) => {
                    if (currentFrame() !== image) return;
                    setDimensions({
                      width: currentTarget.naturalWidth,
                      height: currentTarget.naturalHeight,
                    });
                  }}
                  onError={() => {
                    if (currentFrame() === image) setFailed(true);
                  }}
                />
              </button>
            )}
          </Show>
          <Show when={failed()}>
            <p class="muted">{t("Cette image ne peut pas être affichée.")}</p>
          </Show>
        </div>
        <div class="tag-picture-caption">
          <Show when={entries().length > 1}>
            <IconButton
              size="compact"
              label={t("Image précédente")}
              icon={<Icon name="back" />}
              onClick={() => step(-1)}
            />
            <span>
              {index() + 1}/{entries().length}
            </span>
            <IconButton
              size="compact"
              label={t("Image suivante")}
              icon={<Icon name="forward" />}
              onClick={() => step(1)}
            />
          </Show>
          <span>{description()}</span>
        </div>
        <Show when={active()}>
          {(picture) => (
            <p class="muted">
              {picture().count === 1
                ? t("Dans 1 piste sélectionnée")
                : t("Dans {0} pistes sélectionnées", picture().count)}
            </p>
          )}
        </Show>
      </Show>
      <Show when={inventory.current()?.partial}>
        <p class="muted">
          {t("Certaines images intégrées sont indisponibles ou trop volumineuses.")}
        </p>
      </Show>
      <Show when={enlarged() && currentFrame()} keyed>
        {(image) => (
          <CoverPreviewView
            title={tagPictureRole(image.picture.role)}
            image={image.url}
            imageFacts={image.picture}
            fallback={null}
            onClose={() => setEnlarged(false)}
          />
        )}
      </Show>
    </section>
  );
}
