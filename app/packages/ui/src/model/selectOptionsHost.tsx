import { createContext, useContext, type ReactElement, type ReactNode, useState } from 'react';

/**
 * Where the Part-mode Select options (Auto, Body, Vertex, Edge, Face, X-ray, Multi) are shown:
 * inside the click+hold menu on the right-rail Select button, never as a bar that stays on screen.
 * The open menu publishes a slot element here; the options render into it through a portal.
 */
export type SelectOptionsHost = {
  /** Container inside the open Select hold menu that receives the options. */
  readonly slot: HTMLElement;
  /** Closes the Select hold menu (a mode pick dismisses it right away). */
  readonly close: () => void;
};

export type PublishSelectOptionsHost = (host: SelectOptionsHost | null) => void;

/** `undefined`: no provider (render the options inline); `null`: menu closed; else menu open. */
const HostContext = createContext<SelectOptionsHost | null | undefined>(undefined);
const PublishContext = createContext<PublishSelectOptionsHost | null>(null);

/** Hosts the Select options for one screen; the Select hold menu and the options meet here. */
export function SelectOptionsHostProvider(props: { readonly children: ReactNode }): ReactElement {
  const [host, setHost] = useState<SelectOptionsHost | null>(null);
  return (
    <PublishContext.Provider value={setHost}>
      <HostContext.Provider value={host}>{props.children}</HostContext.Provider>
    </PublishContext.Provider>
  );
}

/** The open Select menu host, `null` while it is closed, `undefined` without a provider. */
export function useSelectOptionsHost(): SelectOptionsHost | null | undefined {
  return useContext(HostContext);
}

/** Lets the Select hold menu publish its slot; `null` without a provider. */
export function useSelectOptionsPublisher(): PublishSelectOptionsHost | null {
  return useContext(PublishContext);
}
