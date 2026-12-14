// ONE runtime instance: the entry bundle publishes these on globalThis,
// and route chunks import the same functions. A second bundled copy
// would mean a second Cell class and a second currentEffect.
const __r = (n) => (...args) => globalThis[n](...args);
