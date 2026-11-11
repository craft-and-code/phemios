import { EqualizerKnobs } from "./EqualizerKnobs";
import type { EqualizerAudio } from "./equalizer-view";
import { onMount } from "solid-js";
import { CheckboxRow } from "./CheckboxRow";
import { ChoiceSelect } from "./ChoiceSelect";
import { watchEqualizerValues } from "./equalizer-lifecycle";
import { createSignal, onCleanup, Show } from "solid-js";
import { Button } from "./Button";
import { EqualizerController, type EqControls, type EqView } from "./equalizer-editor";
import { RoomCorrection } from "./RoomCorrection";
import { SourceChannels } from "./SourceChannels";
import { EffectsEditor } from "./EffectsEditor";
import { AutoEqCatalogue } from "./AutoEqCatalogue";
import { AutoEqImport } from "./AutoEqImport";
import { EqualizerCurve } from "./EqualizerCurve";
import { EqualizerBands } from "./EqualizerBands";
import "./EqualizerEditor.css";
export interface EqualizerEditorProps {
  scope: unknown;
  /** Existing consumed-band telemetry for the decorative EQ backdrop. */
  audio?: EqualizerAudio | undefined;
  disabled?: boolean;
  initiallyOpen?: boolean;
  /** Album hosts expose EQ/gain while keeping device/headphone controls in their own profile. */
  albumOnly?: boolean;
  read: () => Promise<string>;
  inspect: (text: string, rate: number) => Promise<string>;
  commit: (text: string, baseline?: string, rate?: number) => void | Promise<void>;
  /** Manual EQ controls apply after validation; imports/advanced drafts retain Apply. */
  live?: boolean;
  label?: (key: string) => string;
  operate?: ((text: string, request: string) => Promise<string>) | undefined;
}
/** Shared editor; hosts can opt manual EQ into validated live application. */
export function EqualizerEditor(props: EqualizerEditorProps) {
  const model: EqualizerController = new EqualizerController(
    {
      scope: () => props.scope,
      disabled: () => Boolean(props.disabled),
      read: () => props.read(),
      inspect: (text, rate) => props.inspect(text, rate),
      commit: (text, baseline, rate) =>
        props.commit(text, props.live && !state().view?.rebase_edits ? undefined : baseline, rate),
      live: () => Boolean(props.live && state().view?.rebase_edits),
      operate: (text, request) =>
        props.operate
          ? props.operate(text, request)
          : Promise.reject(Error("Profile editing requires the current Aède core.")),
    },
    (next) => setState(next),
  );
  const [opened, setOpened] = createSignal(Boolean(props.initiallyOpen));
  const [state, setState] = createSignal(model.state),
    [channel, setChannel] = createSignal(0),
    [roomBusy, setRoomBusy] = createSignal(false),
    [knobs, setKnobs] = createSignal(false);
  const label = (text: string) => props.label?.(text) ?? text;
  const disabled = () => Boolean(props.disabled || state().busy || state().gesturing || roomBusy());
  const controlsDisabled = () =>
    Boolean(props.disabled || roomBusy() || (state().busy && !state().inspecting));
  const formsDisabled = () => controlsDisabled() || state().gesturing;
  watchEqualizerValues([() => props.scope, () => Boolean(props.disabled)], () => {
    model.retire();
    setChannel(0);
    if (opened() && !props.disabled) void model.load();
  });
  onCleanup(() => model.retire());
  onMount(() => {
    if (opened() && !props.disabled) void model.load();
  });
  const edit = (change: (controls: EqControls, view: EqView) => void) => void model.edit(change);
  const settings = () =>
    channel() === 1 ? state().view!.equalizer.right! : state().view!.equalizer;
  return (
    <details
      class="equalizer-editor"
      open={opened()}
      onToggle={(event) => {
        const open = event.currentTarget.open;
        setOpened(open);
        if (open && !state().view && !state().busy && !props.disabled) void model.load();
      }}
    >
      <summary>{label("Equalization")}</summary>
      <div class="equalizer-toolbar">
        <Button type="button" disabled={disabled()} onClick={() => void model.load()}>
          {label("Load current profile")}
        </Button>
        <label>
          {label("Display rate")}{" "}
          <ChoiceSelect
            value={state().rate}
            disabled={disabled()}
            onChange={(e: string) => void model.rate(Number(e))}
            label={[label("Display rate"), " "].join("")}
            options={[
              ...[
                8000, 16000, 22050, 32000, 44100, 48000, 88200, 96000, 176400, 192000, 352800,
                384000,
              ].map((rate) => ({ value: String(rate), label: [rate, " Hz"].join("") })),
            ]}
          />
        </label>
        <Show when={state().view?.band_actions && props.operate}>
          <Button
            disabled={formsDisabled()}
            onClick={() => void model.operation({ action: "equalizer_reset" })}
          >
            {label("Reset equalizer")}
          </Button>
        </Show>
        <Button
          type="button"
          disabled={disabled() || !state().dirty || Boolean(state().error)}
          onClick={() => void model.apply()}
        >
          {label("Apply to playback")}
        </Button>
      </div>
      <p>
        {label(
          props.live
            ? state().view && !state().view?.rebase_edits
              ? "Live EQ requires an updated native client. Apply remains available."
              : "Manual EQ changes apply live after validation. Imports and pending advanced settings still need Apply."
            : "Compatible filters, bass, treble and preamp use a short transition. Normalization, protection and output changes require playback to reopen.",
        )}
      </p>
      <Show when={state().error}>
        <p role="alert">{state().error}</p>
      </Show>
      <Show when={state().view}>
        {(view) => (
          <>
            <div class="equalizer-toolbar">
              <CheckboxRow
                checked={view().equalizer.enabled}
                disabled={formsDisabled()}
                onChange={(e) => {
                  const enabled = e.currentTarget.checked;
                  edit((root) => {
                    root.enabled = enabled;
                  });
                }}
              >
                {" "}
                {label("Enabled")}
              </CheckboxRow>
              <CheckboxRow
                checked={view().equalizer.channels_linked}
                disabled={formsDisabled()}
                onChange={(e) => {
                  const linked = e.currentTarget.checked;
                  setChannel(0);
                  edit((root) => {
                    if (!linked && !root.right)
                      root.right = {
                        ...structuredClone(root),
                        enabled: true,
                        channels_linked: true,
                        right: null,
                      };
                    root.channels_linked = linked;
                  });
                }}
              >
                {" "}
                {label("Linked channels")}
              </CheckboxRow>
              <ChoiceSelect
                value={channel()}
                disabled={formsDisabled()}
                onChange={(e: string) => setChannel(Number(e))}
                label={label("Channel")}
                options={[
                  {
                    value: String("0"),
                    label: [
                      label(view().equalizer.channels_linked ? "Both channels" : "Left channel"),
                    ].join(""),
                  },
                  {
                    value: String("1"),
                    label: [label("Right channel")].join(""),
                    disabled: view().equalizer.channels_linked,
                  },
                ]}
              />
              <label>
                {label("Mode")}{" "}
                <ChoiceSelect
                  value={settings().mode}
                  disabled={formsDisabled()}
                  onChange={(e: string) => {
                    const mode = e,
                      selectedChannel = channel();
                    edit((root) => {
                      (selectedChannel === 1 ? root.right! : root).mode = mode;
                    });
                  }}
                  label={[label("Mode"), " "].join("")}
                  options={[
                    ...(view().modes ?? []).map((mode) => ({
                      value: String(mode),
                      label: [
                        mode === "parametric"
                          ? label("Parametric")
                          : `${label("Graphic")} ${mode.replace("graphic_", "")}`,
                      ].join(""),
                    })),
                  ]}
                />
              </label>
              <Show when={settings().mode === "parametric"}>
                <label>
                  {label("Bands")}{" "}
                  <input
                    type="number"
                    min={view().limits.band_count[0]}
                    max={view().limits.band_count[1]}
                    step="1"
                    value={settings().band_count}
                    disabled={formsDisabled()}
                    onChange={(e) => {
                      const count = Number(e.currentTarget.value),
                        selectedChannel = channel();
                      edit((root, meta) => {
                        const target = selectedChannel === 1 ? root.right! : root;
                        target.band_count = count;
                        if (Number.isInteger(count) && count <= meta.limits.band_count[1])
                          while (target.bands.length < count)
                            target.bands.push(structuredClone(meta.default_band));
                      });
                    }}
                  />
                </label>
              </Show>
            </div>
            <Show when={props.albumOnly && props.operate && view().limits.preamp_db}>
              <label>
                {label("Preamp (dB)")}{" "}
                <input
                  type="number"
                  step="0.1"
                  min={view().limits.preamp_db?.[0]}
                  max={view().limits.preamp_db?.[1]}
                  value={view().preamp_db ?? 0}
                  disabled={formsDisabled()}
                  onChange={(event) =>
                    void model.operation({
                      action: "album_preamp",
                      sample_rate: state().rate,
                      preamp: event.currentTarget.valueAsNumber,
                    })
                  }
                />
              </label>
            </Show>
            <Show when={!props.albumOnly && props.operate && view().effects}>
              {(effects) => (
                <EffectsEditor
                  view={effects()}
                  disabled={formsDisabled()}
                  label={label}
                  operate={(request) => void model.operation(request)}
                />
              )}
            </Show>
            <EqualizerCurve
              audio={props.audio}
              view={view()}
              channel={channel()}
              label={label}
              controls={{
                disabled: controlsDisabled() || !props.operate || view().editor_version !== 1,
                begin: () => model.beginGesture(),
                point: (id, request) => void model.point(id, request),
                end: (id, cancel) => model.endGesture(id, cancel),
                key: (request) => void model.operation(request),
              }}
            />
            <Show when={props.operate && view().editor_version === 1}>
              <p>
                {label(
                  "Drag points to change frequency and gain. Arrow keys adjust them; Shift is finer, Alt+Up/Down adjusts Q. Escape cancels a drag.",
                )}
              </p>
              <Show when={!props.albumOnly && view().autoeq_catalogue?.version === 1}>
                <AutoEqCatalogue
                  view={view()}
                  channel={channel()}
                  disabled={disabled()}
                  label={label}
                  query={(request) => model.query(request)}
                  download={(request) => void model.operation(request)}
                />
              </Show>
              <Show when={!props.albumOnly}>
                <AutoEqImport
                  view={view()}
                  channel={channel()}
                  disabled={disabled()}
                  label={label}
                  import={(request) => void model.operation(request)}
                />
              </Show>
            </Show>
            <Show when={!props.albumOnly && view().room && props.operate && state().document}>
              <RoomCorrection
                document={state().document!}
                controls={view().room!}
                rate={state().rate}
                disabled={Boolean(props.disabled || state().busy || state().gesturing)}
                label={label}
                service={(request) => props.operate!(state().document!, JSON.stringify(request))}
                operation={(request) => void model.operation(request)}
                busy={setRoomBusy}
              />
            </Show>
            <Show when={!props.albumOnly && view().source_channels}>
              <SourceChannels
                view={view().source_channels!}
                equalizer={view()}
                disabled={formsDisabled()}
                label={label}
                operation={(request) => void model.operation(request)}
              />
            </Show>
            <div class="equalizer-toolbar">
              <Button type="button" aria-pressed={knobs()} onClick={() => setKnobs(!knobs())}>
                {label("Rotary controls")}
              </Button>
            </div>
            <Show
              when={knobs()}
              fallback={
                <EqualizerBands
                  view={view()}
                  channel={channel()}
                  disabled={formsDisabled()}
                  label={label}
                  edit={edit}
                  remove={
                    view().band_actions && props.operate
                      ? (band) =>
                          void model.operation({
                            action: "equalizer_remove",
                            channel: channel(),
                            band,
                          })
                      : undefined
                  }
                />
              }
            >
              <EqualizerKnobs
                view={view()}
                channel={channel()}
                disabled={formsDisabled()}
                label={label}
                edit={edit}
                remove={
                  view().band_actions && props.operate
                    ? (band) =>
                        void model.operation({
                          action: "equalizer_remove",
                          channel: channel(),
                          band,
                        })
                    : undefined
                }
              />
            </Show>
            <p>
              {label(
                "Modes retain their settings. The actual output clock is checked again at playback.",
              )}
            </p>
            <Show when={state().dirty}>
              <p role="status">{label("Unapplied changes")}</p>
            </Show>
          </>
        )}
      </Show>
    </details>
  );
}
