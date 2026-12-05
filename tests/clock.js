/* Deterministic clock for node test suites.
 *
 * Several fixtures say "N days ago at 17:00" and the engine measures recovery in hours, so a suite run at
 * 06:00 and one run at 21:00 were testing different situations ("3 days later" was really 61 or 76 hours).
 * freezeAt(h, m) pins "now" — Date.now(), new Date() and Date() — to today's date at h:m local time, so every
 * fixture means the same thing whenever and wherever the suite runs. The date stays today's, so data built
 * from the real calendar still lines up. Code that time-travels by reassigning Date.now keeps working.
 *
 *   require('./clock').freezeAt(20, 0);          // before loading the app scripts
 *   FORGE_TEST_TIME=06:30 node tests/x.test.js   // run the same suite at another time of day
 */
const RealDate = Date;

function freezeAt(h, m) {
  const env = process.env.FORGE_TEST_TIME;
  if (env && /^\d{1,2}:\d{2}$/.test(env)) [h, m] = env.split(':').map(Number);
  const t = new RealDate();
  t.setHours(h, m || 0, 0, 0);
  let fixed = t.getTime();
  class FrozenDate extends RealDate {
    constructor(...args) {
      if (args.length) super(...args);
      else super(FrozenDate.now());
    }
    static now() {
      return fixed;
    }
  }
  // Date() called as a function returns a string of "now"
  const D = new Proxy(FrozenDate, { apply: () => new RealDate(FrozenDate.now()).toString() });
  globalThis.Date = D;
  return { at: () => new RealDate(fixed), set: (ms) => (fixed = ms) };
}

module.exports = { freezeAt, RealDate };
