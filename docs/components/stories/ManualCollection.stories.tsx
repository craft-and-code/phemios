import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { ManualCollectionView } from "../../../src/components/ManualCollectionView";
import { QueueAddView } from "../../../src/components/QueueAddView";
import type { CollectionMember } from "../../../src/library/collection-content";
import type { QueueCategory } from "../../../src/library/queue-search";
const initial: CollectionMember[] = [
  { reference: "track:one", title: "Northern Lights", detail: "First Album", available: true },
  {
    reference: "track:missing",
    title: null,
    detail: "/library/unavailable.flac",
    available: false,
  },
];
const meta = {
  title: "Collections/ManualContent",
  component: ManualCollectionView,
  args: {
    name: "Evening",
    members: initial,
    total: 2,
    offset: 0,
    busy: false,
    loading: false,
    error: "",
    onRemove: () => {},
    onOffset: () => {},
    onRefresh: () => {},
    onClose: () => {},
    children: null,
  },
  render: (args) => {
    const [members, setMembers] = createSignal([...args.members]),
      [category, setCategory] = createSignal<QueueCategory>("tracks"),
      [query, setQuery] = createSignal(""),
      [added, setAdded] = createSignal("");
    return (
      <div style={{ width: "960px", "max-width": "100%" }}>
        <ManualCollectionView
          {...args}
          members={members()}
          total={members().length}
          onRemove={(row) => setMembers(members().filter((r) => r.reference !== row.reference))}
        >
          <QueueAddView
            title="Ajouter au contenu"
            footer="Choix manuel de la collection"
            category={category()}
            query={query()}
            rows={[
              {
                key: "new",
                reference: "track:new",
                title: "Another Morning",
                detail: "First Album",
                source: "server",
              },
            ]}
            loading={false}
            pending=""
            added={added()}
            error=""
            more={false}
            offset={0}
            origins={false}
            image={() => undefined}
            disabled={() => ""}
            actionLabel={(row) => `Ajouter ${row.title} à la collection`}
            onQuery={setQuery}
            onCategory={setCategory}
            onOffset={() => {}}
            onRefresh={() => {}}
            onCancel={() => {}}
            onAdd={(row) => {
              if (row.reference && !members().some((r) => r.reference === row.reference))
                setMembers([
                  ...members(),
                  {
                    reference: row.reference,
                    title: row.title,
                    detail: row.detail,
                    available: true,
                  },
                ]);
              setAdded(row.key);
            }}
          />
        </ManualCollectionView>
      </div>
    );
  },
} satisfies Meta<typeof ManualCollectionView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const AddAndRemove: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await expect(c.getByText("Piste indisponible")).toBeVisible();
    await expect(c.queryByRole("button", { name: "Artistes" })).toBeNull();
    await userEvent.click(
      c.getByRole("button", { name: "Ajouter Another Morning à la collection" }),
    );
    await expect(
      c.getByRole("button", { name: "Retirer Another Morning de la collection" }),
    ).toBeVisible();
    await userEvent.click(
      c.getByRole("button", { name: "Retirer /library/unavailable.flac de la collection" }),
    );
    await expect(c.queryByText("Piste indisponible")).toBeNull();
  },
};
export const Empty: Story = { args: { members: [], total: 0 } };
export const Narrow: Story = {
  args: { members: initial },
  globals: { viewport: { value: "mobile1", isRotated: false } },
};

export const AllSelectionKinds: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const name of ["Artistes", "Albums", "Pistes", "Collections", "M3U", "Tous"]) {
      const button = canvas.getByRole("button", { name: new RegExp(`^${name}$`) });
      await userEvent.click(button);
      await expect(button).toHaveAttribute("aria-pressed", "true");
    }
  },
};
