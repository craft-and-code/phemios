import { createSignal, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { createArtworkReview, type ArtworkFamily } from "../../../src/library/artwork-review";
import { ArtworkCandidatePreview } from "../../../src/components/ArtworkCandidatePreview";
import {
  ArtistArtworkReport,
  artworkSearchLabel,
  type ArtworkPage,
} from "../../../src/components/ArtistArtworkReport";
import { MissingLabelLogosView } from "../../../src/components/MissingLabelLogosView";
import { ActionButton } from "../../../src/components/ActionButton";
import photo from "../fixtures/label-logo-grayscale-alpha.png";
const meta = {
  title: "Diagnostic/ArtworkReview",
  args: { family: "portrait", label: false },
  render: (args) => {
    const held = {},
      [saved, setSaved] = createSignal(false);
    const row = {
      name: args.label ? "Example Records" : "Example Artist",
      reference: args.label ? "label:example" : "artist:example",
      missing: [args.family as ArtworkFamily],
      searchable: true,
    };
    const review = createArtworkReview(
      () => held,
      async (_scope, body) => {
        if (body.accept !== undefined) return body.accept ? { provider: "manual" } : null;
        const bytes = Array.from(new Uint8Array(await (await fetch(photo)).arrayBuffer()));
        return {
          candidate: "a".repeat(64),
          preview: { bytes, mime: "image/png", ttl_seconds: 600 },
          origin: { provider: "manual" },
        };
      },
      async () => setSaved(true),
    );
    const candidate = (r: { reference: string }) => (
      <Show when={review.candidate()?.reference === r.reference && review.candidate()}>
        {(image) => (
          <ArtworkCandidatePreview
            candidate={image()}
            busy={!!review.active()}
            onReview={(accept) => void review.review(accept)}
          />
        )}
      </Show>
    );
    const page = (): ArtworkPage => ({
      kind: args.family as ArtworkFamily,
      offset: 0,
      limit: 50,
      artist_count: 1,
      missing_artists: saved() ? 0 : 1,
      missing: { logo: 0, banner: 0, background: 0, portrait: 0, [args.family]: saved() ? 0 : 1 },
      items: saved() ? [] : [row],
    });
    return (
      <section class="page doctor-page doctor-report">
        <Show
          when={args.label}
          fallback={
            <ArtistArtworkReport
              kind={args.family as ArtworkFamily}
              page={page()}
              loading={false}
              unavailable={false}
              error={review.error()}
              logoStatus={review.message()}
              refresh={undefined}
              labels={undefined}
              onKind={() => {}}
              onPage={() => {}}
              artworkPreview={candidate}
              artworkAction={(r) => (
                <ActionButton
                  icon="search"
                  disabled={!!review.active() || !!review.candidate()}
                  onClick={() => void review.search(r, args.family as ArtworkFamily)}
                >
                  {artworkSearchLabel(args.family as ArtworkFamily)}
                </ActionButton>
              )}
            />
          }
        >
          <MissingLabelLogosView
            page={{
              offset: 0,
              limit: 50,
              total: saved() ? 0 : 1,
              items: saved() ? [] : [row],
              max_import_bytes: 1048576,
              import_supported: true,
            }}
            loading={false}
            writable
            active={review.active() || (review.candidate() ? "review" : undefined)}
            error={review.error()}
            message={review.message()}
            onSearch={(r) => void review.search(r, "logo")}
            onImport={() => {}}
            onPage={() => {}}
            candidate={candidate}
          />
        </Show>
      </section>
    );
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const reviewFlow: NonNullable<Story["play"]> = async ({ canvasElement }) => {
  const c = within(canvasElement),
    search = () => c.getByRole("button", { name: /^Rechercher (une|un)/ });
  await userEvent.click(search());
  const image = await c.findByRole("img", { name: /Image proposée/ });
  await waitFor(() => expect((image as HTMLImageElement).naturalWidth).toBeGreaterThan(0));
  const link = c.getByRole("link", { name: /^Example (Artist|Records)$/ }),
    figure = image.closest("figure")!;
  expect(
    image.getBoundingClientRect().top - link.getBoundingClientRect().bottom,
  ).toBeGreaterThanOrEqual(8);
  expect(figure.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
  const keep = c.getByRole("button", { name: /Conserver l’image de/ }),
    reject = c.getByRole("button", { name: /Écarter l’image de/ });
  expect(
    Math.abs(keep.getBoundingClientRect().top - reject.getBoundingClientRect().top),
  ).toBeLessThanOrEqual(1);
  await userEvent.click(reject);
  await waitFor(() => expect(c.queryByRole("img", { name: /Image proposée/ })).toBeNull());
  expect(link).toBeVisible();
  await userEvent.click(search());
  await c.findByRole("img", { name: /Image proposée/ });
  await userEvent.click(c.getByRole("button", { name: /Conserver l’image de/ }));
  await waitFor(() =>
    expect(c.queryByRole("link", { name: /^Example (Artist|Records)$/ })).toBeNull(),
  );
  expect(c.getByText(/Image enregistrée pour/)).toBeVisible();
  canvasElement.dataset.artworkReviewChecked = "passed";
};
export const Portrait: Story = { play: reviewFlow };
export const Background: Story = { args: { family: "background" }, play: reviewFlow };
export const Banner: Story = { args: { family: "banner" }, play: reviewFlow };
export const ArtistLogo: Story = { args: { family: "logo" }, play: reviewFlow };
export const LabelLogo: Story = { args: { family: "logo", label: true }, play: reviewFlow };

export const AwaitingReview: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: "Rechercher une photo" }));
    await c.findByRole("img", { name: "Image proposée pour Example Artist" });
    canvasElement.dataset.artworkPreviewReady = "true";
  },
};
