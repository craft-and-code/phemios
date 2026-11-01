import { expect, waitFor, within } from "storybook/test";
import { railPointer } from "./rail-pointer";

/** Real text geometry qualifies visible bounds across dense years, reversal and live resizing. */
export async function adaptiveRailLabels(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const rail = canvasElement.querySelector<HTMLElement>(".range-rail")!;
  const gesture = railPointer(rail);
  const width = rail.style.width;
  const labels = () =>
    [...rail.querySelectorAll(".rail-active-tick[data-visible=true]")].map(
      (node) => node.textContent,
    );
  const at = (year: number) => gesture.left + ((year - 1900) / 120) * gesture.width;
  try {
    gesture.press(
      canvas.getByRole("button", { name: "2000 : 8 albums" }),
      at(2000),
      gesture.y - 25,
    );
    gesture.move(at(2002), gesture.y - 25);
    // Three selected bars can still leave too little space for two four-digit dates.
    await waitFor(() => expect(labels()).toEqual(["2002"]));
    gesture.move(at(2010), gesture.y - 25);
    await waitFor(() => expect(labels()).toEqual(["2000", "2010"]));
    gesture.move(at(1998), gesture.y - 25);
    await waitFor(() => expect(labels()).toEqual(["1998"]));
    gesture.move(at(1990), gesture.y - 25);
    await waitFor(() => expect(labels()).toEqual(["1990", "2000"]));
    gesture.move(at(2010), gesture.y - 25);
    await waitFor(() => expect(labels()).toEqual(["2000", "2010"]));
    rail.style.width = "180px";
    await waitFor(() => expect(labels()).toEqual(["2010"]));
    rail.style.width = width;
    await waitFor(() => expect(labels()).toEqual(["2000", "2010"]));
    gesture.up(at(2015), gesture.y - 25);
    expect(labels()).toEqual([]);
    expect(canvas.getByRole("slider", { name: "Années : fin" })).toHaveValue("2015");
  } finally {
    rail.style.width = width;
    gesture.restore();
  }
}
