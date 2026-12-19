// Lets any screen open a task's or business's canvas board without passing props everywhere.
import { createContext, useContext } from 'react';
export const BoardOpener = createContext({ task() {}, business() {}, id() {} });
export const useBoardOpener = () => useContext(BoardOpener);
