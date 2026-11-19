import { createSignal, createResource, Show, onCleanup } from "solid-js";
import { ConfirmationDialog } from "./ConfirmationDialog";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";
import { renderShareCard, shareCardText, type ShareCard } from "../library/share-card";
import { t } from "../i18n";
function ShareDialog(props: {
  card: ShareCard;
  onClose: () => void;
  onCopy?: ((text: string) => Promise<void>) | undefined;
  onDownload?: ((blob: Blob) => Promise<string | void>) | undefined;
  onOpen?: ((url: string) => Promise<void>) | undefined;
  onHost?: ((blob: Blob, signal: AbortSignal) => Promise<string>) | undefined;
  hostingError?: string | undefined;
}) {
  let preview: string | undefined,
    alive = true;
  const [failure, setFailure] = createSignal(""),
    [notice, setNotice] = createSignal(""),
    [saving, setSaving] = createSignal(false),
    [uploading, setUploading] = createSignal(false),
    [hosted, setHosted] = createSignal("");
  const upload = new AbortController();
  const [image] = createResource(async () => {
    try {
      const blob = await renderShareCard(props.card);
      if (!alive) return;
      preview = URL.createObjectURL(blob);
      return { blob, url: preview };
    } catch (error) {
      if (alive) setFailure(String(error));
      return undefined;
    }
  });
  onCleanup(() => {
    alive = false;
    upload.abort();
    if (preview) URL.revokeObjectURL(preview);
  });
  const download = async () => {
    const current = image();
    if (!current || saving()) return;
    setSaving(true);
    setFailure("");
    setNotice("");
    try {
      if (props.onDownload) {
        const path = await props.onDownload(current.blob);
        setNotice(path ? t("Image enregistrée : {0}", path) : t("Image téléchargée."));
      } else {
        const link = document.createElement("a");
        link.href = current.url;
        link.download = "phemios-en-ecoute.png";
        document.body.append(link);
        link.click();
        link.remove();
      }
    } catch (error) {
      setFailure(String(error));
    } finally {
      if (alive) setSaving(false);
    }
  };
  async function host() {
    if (!props.onHost || !image() || uploading() || hosted()) return;
    setUploading(true);
    setFailure("");
    try {
      const url = await props.onHost(image()!.blob, upload.signal);
      if (alive) {
        setHosted(url);
        setNotice(t("Image hébergée. Son lien peut maintenant être partagé."));
      }
    } catch (error) {
      if (alive) setFailure(String(error));
    } finally {
      if (alive) setUploading(false);
    }
  }
  const social = async (network: "X" | "Facebook" | "TikTok") => {
    setFailure("");
    try {
      const text = [shareCardText(props.card), hosted()].filter(Boolean).join("\n");
      if (network !== "X")
        await (props.onCopy ?? ((text) => navigator.clipboard.writeText(text)))(text);
      const url =
        network === "X"
          ? "https://x.com/intent/tweet?text=" + encodeURIComponent(text)
          : network === "Facebook"
            ? hosted()
              ? "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(hosted())
              : "https://www.facebook.com/"
            : "https://www.tiktok.com/";
      if (props.onOpen) await props.onOpen(url);
      else window.open(url, "_blank", "noopener,noreferrer");
      setNotice(
        network === "X"
          ? t("Le message est préparé. Joignez la carte téléchargée dans le réseau social.")
          : t("Texte copié. Collez-le et joignez la carte téléchargée dans le réseau social."),
      );
    } catch (error) {
      setFailure(String(error));
    }
  };
  return (
    <ConfirmationDialog
      class="share-listening-dialog"
      title={t("Partager l’écoute")}
      description={t(
        "Téléchargez cette carte pour la joindre à une publication, ou utilisez le partage du système lorsqu’il est disponible.",
      )}
      confirmLabel={t("Fermer")}
      onConfirm={props.onClose}
      onCancel={props.onClose}
    >
      <Show when={image()}>
        {(value) => (
          <img class="share-card-preview" src={value().url} alt={shareCardText(props.card)} />
        )}
      </Show>
      <Show when={image.loading}>
        <p role="status">{t("Préparation de l’image…")}</p>
      </Show>
      <div class="settings-actions">
        <ActionButton
          type="button"
          icon="download"
          disabled={!image()}
          busy={saving()}
          onClick={() => void download()}
        >
          {t("Télécharger l’image")}
        </ActionButton>
        <ActionButton
          type="button"
          icon="copy"
          onClick={() =>
            void (props.onCopy ?? ((text: string) => navigator.clipboard.writeText(text)))(
              shareCardText(props.card),
            ).catch((error) => setFailure(String(error)))
          }
        >
          {t("Copier le texte")}
        </ActionButton>
        <Show
          when={
            typeof ClipboardItem === "function" && typeof navigator.clipboard?.write === "function"
          }
        >
          <ActionButton
            type="button"
            icon="copy"
            disabled={!image()}
            onClick={async () => {
              const card = image();
              if (!card) return;
              setFailure("");
              setNotice("");
              try {
                await navigator.clipboard.write([new ClipboardItem({ "image/png": card.blob })]);
                setNotice(t("Image copiée. Collez-la dans votre publication."));
              } catch {
                setFailure(
                  t("Le presse-papiers a refusé l’image. Téléchargez-la pour la joindre."),
                );
              }
            }}
          >
            {t("Copier l’image")}
          </ActionButton>
        </Show>
        <Show when={typeof navigator.share === "function" && image()}>
          <ActionButton
            type="button"
            icon="share"
            onClick={() => {
              const file = new File([image()!.blob], "phemios-en-ecoute.png", {
                type: "image/png",
              });
              if (!navigator.canShare?.({ files: [file] })) {
                setFailure(t("Le partage de fichiers est indisponible. Téléchargez l’image."));
                return;
              }
              void navigator
                .share({ title: props.card.title, text: shareCardText(props.card), files: [file] })
                .catch((error) => {
                  if (error?.name !== "AbortError") setFailure(String(error));
                });
            }}
          >
            {t("Partager")}
          </ActionButton>
        </Show>
      </div>
      <Show when={props.onHost}>
        <div class="settings-actions">
          <ActionButton
            type="button"
            icon="upload"
            disabled={!image() || !!hosted()}
            busy={uploading()}
            onClick={() => void host()}
          >
            {t("Héberger l’image avec Cloudinary")}
          </ActionButton>
          <Show when={hosted()}>
            <ActionButton
              type="button"
              icon="copy"
              onClick={() =>
                void (props.onCopy ?? ((text) => navigator.clipboard.writeText(text)))(
                  hosted(),
                ).catch((error) => setFailure(String(error)))
              }
            >
              {t("Copier le lien de l’image")}
            </ActionButton>
          </Show>
        </div>
      </Show>
      <Show when={!props.onHost && !props.hostingError}>
        <p class="muted share-social-help">
          {t(
            "Pour partager un lien vers l’image, configurez Cloudinary dans Préférences → Réseaux sociaux.",
          )}
        </p>
      </Show>
      <Feedback persistent error message={props.hostingError ?? ""} />
      <div class="share-social-actions" aria-label={t("Réseaux sociaux")}>
        <ActionButton type="button" icon="external" onClick={() => void social("X")}>
          X
        </ActionButton>
        <ActionButton type="button" icon="external" onClick={() => void social("Facebook")}>
          Facebook
        </ActionButton>
        <ActionButton type="button" icon="external" onClick={() => void social("TikTok")}>
          TikTok
        </ActionButton>
      </div>
      <p class="muted share-social-help">
        {t(
          "Votre navigateur utilise sa propre connexion. Phémios ne conserve aucun mot de passe et ne publie rien automatiquement.",
        )}
      </p>
      <Feedback persistent message={notice()} />
      <Feedback persistent error message={failure() || String(image.error ?? "")} />
    </ConfirmationDialog>
  );
}
/** Explicit local-card preparation works without an Aède public URL or hosting account. */
export function ShareNowPlayingView(
  props: ShareCard & {
    onCopy?: ((text: string) => Promise<void>) | undefined;
    onDownload?: ((blob: Blob) => Promise<string | void>) | undefined;
    onOpen?: ((url: string) => Promise<void>) | undefined;
    onHost?: ((blob: Blob, signal: AbortSignal) => Promise<string>) | undefined;
    hostingError?: string | undefined;
  },
) {
  const [selected, setSelected] = createSignal<ShareCard>();
  return (
    <>
      <ActionButton
        type="button"
        icon="share"
        onClick={() =>
          setSelected({
            title: props.title,
            artist: props.artist,
            album: props.album,
            image: props.image,
          })
        }
      >
        {t("Partager")}
      </ActionButton>
      <Show when={selected()}>
        {(card) => (
          <ShareDialog
            card={card()}
            onCopy={props.onCopy}
            onDownload={props.onDownload}
            onOpen={props.onOpen}
            onHost={props.onHost}
            hostingError={props.hostingError}
            onClose={() => setSelected(undefined)}
          />
        )}
      </Show>
    </>
  );
}
