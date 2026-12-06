import { createComputed, createContext, createSignal, useContext, type JSX } from "solid-js";
import { createNotifications, type Notifications } from "../library/notifications";

const Context = createContext<
  Notifications & {
    title: () => string;
    setTitle: (value: string) => void;
  }
>();
/** Lives outside navigation, but retires private messages synchronously on account/source replacement. */
export function NotificationProvider(props: {
  owner: string | undefined;
  generation?: object | undefined;
  children: JSX.Element;
  storage?: Pick<Storage, "getItem" | "setItem">;
}) {
  const center = createNotifications(
    props.storage ?? {
      getItem: (key) => localStorage.getItem(key),
      setItem: (key, value) => localStorage.setItem(key, value),
    },
  );
  const [title, setTitle] = createSignal("Phémios");
  createComputed(() => {
    void props.generation;
    center.activate(props.owner);
  });
  return (
    <Context.Provider value={{ ...center, title, setTitle }}>{props.children}</Context.Provider>
  );
}
/** Optional for props-only component previews and independently rendered television documents. */
export const useNotifications = () => useContext(Context);
