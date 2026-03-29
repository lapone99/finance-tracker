import { createInitialState, STORAGE_KEY } from "./defaults.js";

function canUseLocalStorage() {
  try {
    return typeof window !== "undefined" && "localStorage" in window;
  } catch {
    return false;
  }
}

export function loadState() {
  if (!canUseLocalStorage()) {
    return createInitialState();
  }

  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (!saved) {
    return createInitialState();
  }

  try {
    return JSON.parse(saved);
  } catch {
    return createInitialState();
  }
}

export function saveState(state) {
  if (!canUseLocalStorage()) {
    return;
  }

  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function createStore(onChange) {
  let state = loadState();

  return {
    getState() {
      return state;
    },
    setState(nextState) {
      state = nextState;
      saveState(state);
      onChange(state);
    },
    update(updater) {
      const draft = structuredClone(state);
      updater(draft);
      this.setState(draft);
    },
    reset() {
      this.setState(createInitialState());
    }
  };
}
