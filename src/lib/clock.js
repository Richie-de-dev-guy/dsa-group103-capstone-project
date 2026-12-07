export function createClock(initialOrOptions = {}) {
  let nowFunction;

  if (typeof initialOrOptions === "function") {
    nowFunction = initialOrOptions;
  } else if (initialOrOptions && typeof initialOrOptions.now === "function") {
    nowFunction = initialOrOptions.now;
  } else {
    const initial = typeof initialOrOptions === "number"
      ? initialOrOptions
      : typeof initialOrOptions?.now === "number"
        ? initialOrOptions.now
        : initialOrOptions?.initialNow ?? Date.now();
    let current = initial;
    nowFunction = () => current;
  }

  return {
    now() {
      return nowFunction();
    },
  };
}

export const clock = createClock();
export default clock;
