import { createContext, use } from 'react';

/** False while the entry curtain still covers the app; the opening photo waits for it to settle into place. */
export const EntryRevealed = createContext(true);

export const useEntryRevealed = () => use(EntryRevealed);
