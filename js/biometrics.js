/* Biometrics (Apple Watch via Apple Health): resting heart rate, daily active energy, workout summaries.
 * Informational only — nothing in workout generation may read it. Stub created by the lead; Agent 4 owns it.
 * See docs/ENHANCEMENT_CONTRACT.md. */
(function () {
  const WT = (globalThis.WT = globalThis.WT || {});
  WT.bio = WT.bio || {};
  /** → null (no data) or { rhr, activity } summaries. */
  WT.bio.context = function () {
    return null;
  };
})();
