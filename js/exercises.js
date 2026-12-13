/* Exercise database — stored locally, no network required.
 *
 * Video links: we never hard-code YouTube video IDs (they can't be verified offline and
 * break over time). Each exercise opens a targeted YouTube search for its tutorial; you can
 * paste a specific video URL on any exercise (Library → exercise → Edit) and it will embed.
 *
 * Row format:
 * X(id, name, primary, secondary, equipment, category, pattern, difficulty, intensities,
 *   repRange, restSec, loadType, tags, extra)
 *   category:    c = compound, i = isolation, k = cardio/conditioning
 *   intensities: letters of special classes — h = heavy, r = regular, b = burnout. Every exercise is also
 *                eligible for "standard" (the exercise's own recommended sets/reps, no designation).
 *   loadType:    db, cable, machine, bb, mb, kb, bw (bodyweight), bwl (bodyweight, loadable),
 *                time (timed hold), cardio (time + distance)
 */
(function () {
  const WT = (globalThis.WT = globalThis.WT || {});
  const list = [];
  function X(id, name, primary, secondary, equipment, category, pattern, difficulty, intensities, reps, rest, load, tags, extra) {
    const [lo, hi] = String(reps).split('-').map(Number);
    // Eligible intensity classes. "standard" (no special designation) is open to every exercise;
    // "regular" (8–12 hypertrophy) to all loadable strength work; heavy/burnout only where listed.
    const L = new Set(intensities.split(''));
    const intens = [];
    if (load !== 'cardio') {
      if (L.has('h')) intens.push('heavy');
      if (L.has('r') || L.has('h')) intens.push('regular');
      if (L.has('b')) intens.push('burnout');
    }
    intens.push('standard');
    const ex = Object.assign(
      {
        id,
        name,
        primary,
        secondary: secondary ? secondary.split(' ') : [],
        equipment: equipment.split(' '),
        category: { c: 'compound', i: 'isolation', k: 'cardio' }[category],
        pattern,
        difficulty: ['', 'beginner', 'intermediate', 'advanced'][difficulty],
        intensities: intens,
        intensity: 'standard',
        repMin: lo,
        repMax: hi || lo,
        rest,
        load,
        tags: tags ? tags.split(' ') : [],
        sets: load === 'cardio' ? 1 : category === 'c' && intens.includes('heavy') ? 4 : 3,
        builtin: true,
      },
      extra || {}
    );
    list.push(ex);
  }

  /* ───────────── CHEST ───────────── */
  X('db-bench-press', 'Dumbbell Bench Press', 'chest', 'front-delts triceps', 'db bench', 'c', 'h-push', 1, 'hr', '6-10', 120, 'db', 'staple');
  X('db-incline-press', 'Incline Dumbbell Press', 'chest', 'front-delts triceps', 'db bench', 'c', 'incline-push', 1, 'hr', '8-10', 120, 'db', 'upper-chest');
  X('db-decline-press', 'Decline Dumbbell Press', 'chest', 'triceps front-delts', 'db bench', 'c', 'decline-push', 2, 'hr', '8-10', 120, 'db', 'lower-chest', { cue: 'Set the bench to a slight decline (or elevate hips in a bridge) to bias the lower pecs.' });
  X('db-floor-press', 'Dumbbell Floor Press', 'chest', 'triceps front-delts', 'db', 'c', 'h-push', 1, 'hr', '6-10', 120, 'db', '');
  X('db-hip-bridge-press', 'Glute-Bridge Dumbbell Press', 'chest', 'triceps glutes', 'db', 'c', 'decline-push', 2, 'r', '8-12', 90, 'db', 'lower-chest', { cue: 'Lie on the floor, drive hips up into a bridge and press — the decline angle hits the lower chest without a decline bench.' });
  X('db-fly', 'Dumbbell Fly', 'chest', 'front-delts', 'db bench', 'i', 'fly', 1, 'rb', '10-15', 75, 'db', '');
  X('db-incline-fly', 'Incline Dumbbell Fly', 'chest', 'front-delts', 'db bench', 'i', 'fly', 2, 'rb', '10-15', 75, 'db', 'upper-chest');
  X('db-decline-fly', 'Decline Dumbbell Fly', 'chest', 'front-delts', 'db bench', 'i', 'fly', 2, 'rb', '10-15', 75, 'db', 'lower-chest');
  X('db-squeeze-press', 'Dumbbell Squeeze Press', 'chest', 'triceps front-delts', 'db bench', 'c', 'h-push', 1, 'rb', '10-12', 75, 'db', '');
  X('db-pullover', 'Dumbbell Pullover', 'chest', 'lats triceps', 'db bench', 'i', 'pullover', 2, 'r', '10-12', 75, 'db', '');
  X('cable-fly', 'Cable Chest Fly', 'chest', 'front-delts', 'cable', 'i', 'fly', 1, 'rb', '12-15', 60, 'cable', '');
  X('cable-fly-high-low', 'High-to-Low Cable Fly', 'chest', 'front-delts', 'cable', 'i', 'fly', 1, 'rb', '12-15', 60, 'cable', 'lower-chest', { cue: 'Pulleys high, sweep down and together toward your hips — the best cable angle for lower chest.' });
  X('cable-fly-low-high', 'Low-to-High Cable Fly', 'chest', 'front-delts', 'cable', 'i', 'fly', 1, 'rb', '12-15', 60, 'cable', 'upper-chest');
  X('cable-chest-press', 'Standing Cable Chest Press', 'chest', 'triceps front-delts abs', 'cable', 'c', 'h-push', 1, 'r', '10-12', 75, 'cable', '');
  X('cable-decline-press', 'Single-Arm Decline Cable Press', 'chest', 'triceps abs', 'cable', 'c', 'decline-push', 2, 'rb', '10-12', 60, 'cable', 'lower-chest');
  X('cable-crossover-bench', 'Lying Cable Fly', 'chest', 'front-delts', 'cable bench', 'i', 'fly', 2, 'rb', '12-15', 60, 'cable', '');
  X('pushup', 'Push-Up', 'chest', 'triceps front-delts abs', 'bw', 'c', 'h-push', 1, 'rb', '10-20', 60, 'bwl', 'staple', { harder: 'archer-pushup' });
  X('incline-pushup', 'Incline Push-Up (Hands Elevated)', 'chest', 'triceps front-delts', 'bw bench', 'c', 'decline-push', 1, 'rb', '12-20', 60, 'bw', 'lower-chest', { harder: 'pushup' });
  X('decline-pushup', 'Decline Push-Up (Feet Elevated)', 'chest', 'front-delts triceps', 'bw bench', 'c', 'incline-push', 2, 'rb', '8-15', 60, 'bwl', 'upper-chest', { harder: 'archer-pushup' });
  X('wide-pushup', 'Wide-Grip Push-Up', 'chest', 'front-delts', 'bw', 'c', 'h-push', 1, 'rb', '10-20', 60, 'bw', '');
  X('archer-pushup', 'Archer Push-Up', 'chest', 'triceps front-delts', 'bw', 'c', 'h-push', 3, 'r', '5-10', 75, 'bw', '');
  X('mb-pushup', 'Medicine Ball Push-Up', 'chest', 'triceps abs', 'mb bw', 'c', 'h-push', 2, 'rb', '8-15', 60, 'bw', '');
  X('chest-dip', 'Chest Dip', 'chest', 'triceps front-delts', 'dip', 'c', 'dip', 2, 'hrb', '6-12', 120, 'bwl', 'lower-chest', { cue: 'Lean forward ~30° and let elbows flare slightly to bias the lower chest.' });
  X('mb-chest-pass', 'Medicine Ball Chest Pass', 'chest', 'triceps front-delts', 'mb', 'c', 'plyo', 1, 'r', '8-12', 60, 'mb', 'power');
  X('bb-bench-press', 'Barbell Bench Press', 'chest', 'front-delts triceps', 'bb bench', 'c', 'h-push', 2, 'hr', '5-8', 150, 'bb', '');
  X('bb-incline-press', 'Incline Barbell Bench Press', 'chest', 'front-delts triceps', 'bb bench', 'c', 'incline-push', 2, 'hr', '6-10', 150, 'bb', 'upper-chest');
  X('bb-decline-press', 'Decline Barbell Bench Press', 'chest', 'triceps front-delts', 'bb bench', 'c', 'decline-push', 2, 'hr', '6-10', 150, 'bb', 'lower-chest', { cue: 'Decline bench with the legs hooked, head lower than the hips. Grip a little wider than the shoulders and lower the bar to the lower chest. Use a rack and a spotter: the bar is hard to dump safely at this angle.' });
  X('machine-chest-press', 'Machine Chest Press', 'chest', 'triceps front-delts', 'machine', 'c', 'h-push', 1, 'hrb', '8-12', 90, 'machine', '');
  X('pec-deck', 'Pec Deck', 'chest', 'front-delts', 'machine', 'i', 'fly', 1, 'rb', '12-15', 60, 'machine', '');
  X('reverse-grip-db-press', 'Reverse-Grip Dumbbell Bench Press', 'chest', 'front-delts triceps', 'db bench', 'c', 'incline-push', 2, 'r', '8-12', 90, 'db', 'upper-chest reverse-grip-press');

  /* ───────────── BACK ───────────── */
  X('pullup', 'Pull-Up', 'lats', 'biceps upper-back forearms', 'bar', 'c', 'v-pull', 2, 'hrb', '5-10', 120, 'bwl', 'staple', { cue: 'Full hang to chin over bar. Add load with a dumbbell between your feet once you own 3×10.' });
  X('chinup', 'Chin-Up', 'lats', 'biceps upper-back', 'bar', 'c', 'v-pull', 2, 'hrb', '5-10', 120, 'bwl', '');
  X('neutral-pullup', 'Neutral-Grip Pull-Up', 'lats', 'biceps upper-back forearms', 'bar', 'c', 'v-pull', 2, 'hrb', '5-10', 120, 'bwl', '');
  X('pullup-negative', 'Pull-Up Negatives (Slow Eccentric)', 'lats', 'biceps forearms', 'bar', 'c', 'v-pull', 1, 'r', '3-6', 90, 'bw', '', { cue: 'Jump or step to the top, lower yourself over 4–5 seconds. Builds strength toward more full pull-ups.', harder: 'pullup' });
  X('lat-pulldown', 'Lat Pulldown', 'lats', 'biceps upper-back', 'lat', 'c', 'v-pull', 1, 'hrb', '8-12', 90, 'cable', 'staple');
  X('close-grip-pulldown', 'Close-Grip Lat Pulldown', 'lats', 'biceps upper-back', 'lat', 'c', 'v-pull', 1, 'hrb', '8-12', 90, 'cable', '');
  X('wide-grip-pulldown', 'Wide-Grip Lat Pulldown', 'lats', 'upper-back biceps', 'lat', 'c', 'v-pull', 1, 'hr', '8-12', 90, 'cable', '');
  X('single-arm-pulldown', 'Single-Arm Lat Pulldown', 'lats', 'biceps', 'cable', 'c', 'v-pull', 2, 'rb', '10-12', 60, 'cable', '');
  X('straight-arm-pulldown', 'Straight-Arm Pulldown', 'lats', 'triceps abs', 'cable', 'i', 'pullover', 1, 'rb', '12-15', 60, 'cable', '');
  X('seated-cable-row', 'Seated Cable Row', 'upper-back', 'lats biceps rear-delts', 'row', 'c', 'h-pull', 1, 'hrb', '8-12', 90, 'cable', 'staple');
  X('wide-cable-row', 'Wide-Grip Seated Cable Row', 'upper-back', 'rear-delts lats', 'row', 'c', 'h-pull', 1, 'hr', '10-12', 90, 'cable', '');
  X('single-arm-cable-row', 'Single-Arm Cable Row', 'lats', 'upper-back biceps', 'cable', 'c', 'h-pull', 1, 'rb', '10-12', 60, 'cable', '');
  X('db-row', 'One-Arm Dumbbell Row', 'lats', 'upper-back biceps rear-delts', 'db bench', 'c', 'h-pull', 1, 'hr', '8-12', 90, 'db', 'staple');
  X('chest-supported-row', 'Chest-Supported Dumbbell Row', 'upper-back', 'rear-delts lats biceps', 'db bench', 'c', 'h-pull', 1, 'hrb', '8-12', 90, 'db', '', { cue: 'Lie face-down on an incline bench — zero lower-back load.' });
  X('db-bent-row', 'Bent-Over Dumbbell Row', 'upper-back', 'lats biceps lower-back', 'db', 'c', 'h-pull', 2, 'hr', '8-12', 90, 'db', 'spinal-load');
  X('kroc-row', 'Kroc Row (High-Rep Dumbbell Row)', 'lats', 'upper-back forearms biceps', 'db bench', 'c', 'h-pull', 2, 'b', '15-20', 90, 'db', '');
  X('renegade-row', 'Renegade Row', 'upper-back', 'abs lats obliques', 'db', 'c', 'h-pull', 3, 'r', '6-10', 75, 'db', '');
  X('inverted-row', 'Inverted Row', 'upper-back', 'lats biceps rear-delts', 'rings', 'c', 'h-pull', 1, 'rb', '8-15', 60, 'bw', '');
  X('db-shrug', 'Dumbbell Shrug', 'traps', 'forearms', 'db', 'i', 'shrug', 1, 'hrb', '10-15', 60, 'db', '');
  X('cable-shrug', 'Cable Shrug', 'traps', 'forearms', 'cable', 'i', 'shrug', 1, 'rb', '12-15', 60, 'cable', '');
  X('bb-shrug', 'Barbell Shrug', 'traps', 'forearms', 'bb', 'i', 'shrug', 1, 'hrb', '8-12', 75, 'bb', '');
  X('incline-db-shrug', 'Chest-Supported Dumbbell Shrug', 'traps', 'upper-back rear-delts', 'db bench', 'i', 'shrug', 1, 'rb', '10-15', 60, 'db', '', { cue: 'Face-down on an incline bench, the shrug pulls up and back — more mid traps and no leg drive.' });
  X('bb-row', 'Barbell Row', 'upper-back', 'lats biceps lower-back', 'bb', 'c', 'h-pull', 2, 'hr', '6-10', 120, 'bb', 'spinal-load');
  X('deadlift', 'Conventional Deadlift', 'hamstrings', 'glutes lower-back upper-back forearms', 'bb', 'c', 'hinge', 2, 'hr', '3-6', 180, 'bb', 'deadlift spinal-load');
  X('romanian-deadlift', 'Barbell Romanian Deadlift', 'hamstrings', 'glutes lower-back', 'bb', 'c', 'hinge', 2, 'hr', '6-10', 150, 'bb', 'rdl spinal-load');
  X('db-rdl', 'Dumbbell Romanian Deadlift', 'hamstrings', 'glutes lower-back', 'db', 'c', 'hinge', 1, 'hr', '8-12', 120, 'db', 'rdl spinal-load');
  X('single-leg-rdl', 'Single-Leg Dumbbell Romanian Deadlift', 'hamstrings', 'glutes lower-back', 'db', 'c', 'hinge', 2, 'r', '8-12', 75, 'db', 'rdl');
  X('back-extension', 'Back Extension', 'lower-back', 'glutes hamstrings', 'machine', 'i', 'hinge', 1, 'r', '12-15', 60, 'bwl', 'spinal-load');
  X('superman-hold', 'Superman Hold', 'lower-back', 'glutes', 'bw', 'i', 'anti-ext', 1, 'rb', '20-40', 45, 'time', '');
  X('bird-dog', 'Bird Dog', 'lower-back', 'abs glutes', 'bw', 'i', 'anti-rot', 1, 'r', '8-12', 45, 'bw', 'back-friendly');

  /* ───────────── SHOULDERS ───────────── */
  X('db-shoulder-press', 'Seated Dumbbell Shoulder Press', 'front-delts', 'side-delts triceps', 'db bench', 'c', 'v-push', 1, 'hr', '6-10', 120, 'db', 'staple');
  X('standing-db-press', 'Standing Dumbbell Press', 'front-delts', 'side-delts triceps abs', 'db', 'c', 'v-push', 2, 'hr', '6-10', 120, 'db', '');
  X('arnold-press', 'Arnold Press', 'front-delts', 'side-delts triceps', 'db bench', 'c', 'v-push', 2, 'r', '8-12', 90, 'db', '');
  X('single-arm-cable-press', 'Half-Kneeling Single-Arm Cable Press', 'front-delts', 'triceps abs obliques', 'cable', 'c', 'v-push', 2, 'r', '10-12', 60, 'cable', '');
  X('pike-pushup', 'Pike Push-Up', 'front-delts', 'triceps side-delts', 'bw', 'c', 'v-push', 2, 'rb', '8-12', 75, 'bw', '', { harder: 'handstand-pushup' });
  X('handstand-pushup', 'Wall Handstand Push-Up', 'front-delts', 'triceps side-delts', 'bw wall', 'c', 'v-push', 3, 'hr', '3-8', 120, 'bw', '');
  X('machine-shoulder-press', 'Machine Shoulder Press', 'front-delts', 'side-delts triceps', 'machine', 'c', 'v-push', 1, 'hrb', '8-12', 90, 'machine', '');
  X('db-lateral-raise', 'Dumbbell Lateral Raise', 'side-delts', 'traps', 'db', 'i', 'lateral', 1, 'rb', '12-15', 60, 'db', 'staple');
  X('cable-lateral-raise', 'Cable Lateral Raise', 'side-delts', 'traps', 'cable', 'i', 'lateral', 1, 'rb', '12-15', 60, 'cable', '');
  X('lean-away-lateral', 'Lean-Away Lateral Raise', 'side-delts', '', 'db', 'i', 'lateral', 2, 'rb', '10-15', 60, 'db', '');
  X('seated-lateral-raise', 'Seated Dumbbell Lateral Raise', 'side-delts', 'traps', 'db bench', 'i', 'lateral', 1, 'rb', '12-15', 60, 'db', '');
  X('db-upright-row', 'Dumbbell Upright Row', 'side-delts', 'traps front-delts', 'db', 'c', 'upright', 2, 'r', '10-12', 75, 'db', 'direct-traps');
  X('cable-upright-row', 'Cable Upright Row', 'side-delts', 'traps', 'cable', 'c', 'upright', 2, 'rb', '10-15', 60, 'cable', 'direct-traps');
  X('db-front-raise', 'Dumbbell Front Raise', 'front-delts', 'side-delts', 'db', 'i', 'front-raise', 1, 'rb', '10-15', 60, 'db', '');
  X('cable-front-raise', 'Cable Front Raise', 'front-delts', '', 'cable', 'i', 'front-raise', 1, 'rb', '12-15', 60, 'cable', '');
  X('mb-front-raise', 'Medicine Ball Front Raise', 'front-delts', 'side-delts', 'mb', 'i', 'front-raise', 1, 'b', '15-20', 45, 'mb', '');
  X('db-rear-delt-fly', 'Bent-Over Rear Delt Fly', 'rear-delts', 'upper-back', 'db', 'i', 'rear-fly', 1, 'rb', '12-15', 60, 'db', '');
  X('incline-rear-delt-fly', 'Chest-Supported Rear Delt Fly', 'rear-delts', 'upper-back', 'db bench', 'i', 'rear-fly', 1, 'rb', '12-15', 60, 'db', '');
  X('cable-reverse-fly', 'Cable Reverse Fly', 'rear-delts', 'upper-back', 'cable', 'i', 'rear-fly', 1, 'rb', '12-15', 60, 'cable', '');
  X('face-pull', 'Cable Face Pull', 'rear-delts', 'upper-back traps', 'cable', 'i', 'rear-fly', 1, 'rb', '12-15', 60, 'cable', 'shoulder-health');
  X('incline-y-raise', 'Incline Y-Raise', 'rear-delts', 'traps side-delts', 'db bench', 'i', 'rear-fly', 2, 'r', '10-15', 60, 'db', 'shoulder-health');

  /* ───────────── BICEPS ───────────── */
  X('db-curl', 'Dumbbell Biceps Curl', 'biceps', 'forearms', 'db', 'i', 'curl', 1, 'hrb', '8-12', 60, 'db', 'staple');
  X('alt-db-curl', 'Alternating Dumbbell Curl', 'biceps', 'forearms', 'db', 'i', 'curl', 1, 'rb', '8-12', 60, 'db', '');
  X('hammer-curl', 'Hammer Curl', 'biceps', 'forearms', 'db', 'i', 'hammer-curl', 1, 'hrb', '8-12', 60, 'db', 'arm-size', { cue: 'Neutral grip builds the brachialis — it pushes the biceps up and makes the whole arm look thicker.' });
  X('cross-body-hammer', 'Cross-Body Hammer Curl', 'biceps', 'forearms', 'db', 'i', 'hammer-curl', 1, 'rb', '8-12', 60, 'db', 'arm-size');
  X('cable-rope-hammer', 'Cable Rope Hammer Curl', 'biceps', 'forearms', 'cable', 'i', 'hammer-curl', 1, 'rb', '10-15', 60, 'cable', 'arm-size');
  X('incline-db-curl', 'Incline Dumbbell Curl', 'biceps', '', 'db bench', 'i', 'stretch-curl', 2, 'r', '8-12', 60, 'db', '');
  X('bayesian-curl', 'Bayesian Cable Curl', 'biceps', '', 'cable', 'i', 'stretch-curl', 2, 'rb', '10-12', 60, 'cable', '');
  X('concentration-curl', 'Concentration Curl', 'biceps', '', 'db bench', 'i', 'peak-curl', 1, 'rb', '10-12', 45, 'db', '');
  X('db-preacher-curl', 'Dumbbell Preacher Curl (Incline Bench)', 'biceps', '', 'db bench', 'i', 'peak-curl', 1, 'hr', '8-12', 60, 'db', '');
  X('spider-curl', 'Spider Curl', 'biceps', '', 'db bench', 'i', 'peak-curl', 2, 'rb', '10-12', 60, 'db', '');
  X('cable-curl', 'Cable Biceps Curl', 'biceps', 'forearms', 'cable', 'i', 'curl', 1, 'hrb', '10-12', 60, 'cable', '');
  X('high-cable-curl', 'High Cable Curl', 'biceps', '', 'cable', 'i', 'peak-curl', 2, 'rb', '12-15', 45, 'cable', '');
  X('zottman-curl', 'Zottman Curl', 'biceps', 'forearms', 'db', 'i', 'hammer-curl', 2, 'r', '8-12', 60, 'db', '');
  X('chinup-iso-hold', 'Chin-Up Top Hold', 'biceps', 'lats forearms', 'bar', 'i', 'curl', 2, 'b', '15-30', 60, 'time', '');
  X('bb-curl', 'Barbell Curl', 'biceps', 'forearms', 'bb', 'i', 'curl', 1, 'hr', '6-10', 75, 'bb', '');
  X('ez-bar-curl', 'EZ-Bar Curl', 'biceps', 'forearms', 'ez', 'i', 'curl', 1, 'hr', '8-12', 75, 'bb', 'ez-bar');

  /* ───────────── TRICEPS ───────────── */
  X('cable-pushdown', 'Cable Triceps Pushdown', 'triceps', '', 'cable', 'i', 'pushdown', 1, 'hrb', '10-12', 60, 'cable', 'staple');
  X('rope-pushdown', 'Rope Pushdown', 'triceps', '', 'cable', 'i', 'pushdown', 1, 'rb', '12-15', 60, 'cable', '');
  X('single-arm-pushdown', 'Single-Arm Cable Pushdown', 'triceps', '', 'cable', 'i', 'pushdown', 1, 'rb', '12-15', 45, 'cable', '');
  X('overhead-cable-ext', 'Overhead Cable Triceps Extension', 'triceps', '', 'cable', 'i', 'tri-overhead', 1, 'hrb', '10-12', 60, 'cable', 'arm-size', { cue: 'Overhead work trains the long head — the biggest part of the triceps.' });
  X('db-overhead-ext', 'Overhead Dumbbell Triceps Extension', 'triceps', '', 'db', 'i', 'tri-overhead', 1, 'hr', '8-12', 60, 'db', 'arm-size');
  X('db-skullcrusher', 'Dumbbell Skull Crusher', 'triceps', '', 'db bench', 'i', 'tri-ext', 2, 'hr', '8-12', 75, 'db', '');
  X('db-kickback', 'Dumbbell Kickback', 'triceps', '', 'db', 'i', 'tri-ext', 1, 'rb', '12-15', 45, 'db', '');
  X('cable-kickback', 'Cable Triceps Kickback', 'triceps', '', 'cable', 'i', 'tri-ext', 1, 'rb', '12-15', 45, 'cable', '');
  X('tate-press', 'Tate Press', 'triceps', 'chest', 'db bench', 'i', 'tri-ext', 2, 'r', '10-12', 60, 'db', '');
  X('close-grip-db-press', 'Close-Grip Dumbbell Press (Neutral Grip)', 'triceps', 'chest front-delts', 'db bench', 'c', 'tri-press', 1, 'hr', '6-10', 90, 'db', '', { cue: 'Palms facing each other, dumbbells touching, elbows tucked.' });
  X('diamond-pushup', 'Diamond Push-Up', 'triceps', 'chest front-delts', 'bw', 'c', 'tri-press', 2, 'rb', '8-15', 60, 'bwl', '');
  X('bench-dip', 'Bench Dip', 'triceps', 'front-delts chest', 'bw bench', 'c', 'tri-press', 1, 'rb', '12-20', 60, 'bwl', '');
  X('triceps-dip', 'Triceps Dip (Parallel Bars)', 'triceps', 'chest front-delts', 'dip', 'c', 'tri-press', 2, 'hrb', '6-12', 90, 'bwl', '');
  X('ez-skullcrusher', 'EZ-Bar Skull Crusher', 'triceps', '', 'ez bench', 'i', 'tri-ext', 2, 'hr', '8-12', 75, 'bb', 'ez-bar');
  X('cg-bench-press', 'Close-Grip Barbell Bench Press', 'triceps', 'chest front-delts', 'bb bench', 'c', 'tri-press', 2, 'hr', '5-8', 120, 'bb', '');

  /* ───────────── FOREARMS ───────────── */
  X('db-wrist-curl', 'Dumbbell Wrist Curl', 'forearms', '', 'db bench', 'i', 'wrist', 1, 'rb', '12-20', 45, 'db', '');
  X('reverse-wrist-curl', 'Reverse Wrist Curl', 'forearms', '', 'db bench', 'i', 'wrist', 1, 'rb', '12-20', 45, 'db', '');
  X('db-reverse-curl', 'Dumbbell Reverse Curl', 'forearms', 'biceps', 'db', 'i', 'wrist', 1, 'rb', '10-15', 45, 'db', '');
  X('farmers-carry', "Farmer's Carry", 'forearms', 'traps abs glutes', 'db', 'c', 'carry', 1, 'rh', '30-45', 75, 'db', 'direct-traps', { unit: 'sec' });
  X('dead-hang', 'Dead Hang', 'forearms', 'lats', 'bar', 'i', 'carry', 1, 'rb', '30-60', 60, 'time', 'pullup-carryover');

  /* ───────────── LEGS ───────────── */
  X('goblet-squat', 'Goblet Squat', 'quads', 'glutes adductors abs', 'db', 'c', 'squat', 1, 'hrb', '8-12', 120, 'db', 'staple');
  X('heel-elevated-goblet', 'Heels-Elevated Goblet Squat', 'quads', 'glutes', 'db', 'c', 'squat', 1, 'rb', '10-15', 90, 'db', '');
  X('db-front-squat', 'Dumbbell Front Squat', 'quads', 'glutes abs', 'db', 'c', 'squat', 2, 'hr', '6-10', 120, 'db', '');
  X('db-squat', 'Dumbbell Squat (Weights at Sides)', 'quads', 'glutes adductors', 'db', 'c', 'squat', 1, 'hr', '8-12', 120, 'db', '');
  X('db-sumo-squat', 'Dumbbell Sumo Squat', 'quads', 'adductors glutes', 'db', 'c', 'squat', 1, 'r', '10-12', 90, 'db', '');
  X('bulgarian-split-squat', 'Bulgarian Split Squat', 'quads', 'glutes adductors', 'db bench', 'c', 'lunge', 2, 'hr', '8-10', 90, 'db', 'staple');
  X('db-reverse-lunge', 'Dumbbell Reverse Lunge', 'quads', 'glutes hamstrings', 'db', 'c', 'lunge', 1, 'rb', '8-12', 75, 'db', '');
  X('db-walking-lunge', 'Dumbbell Walking Lunge', 'quads', 'glutes hamstrings', 'db', 'c', 'lunge', 1, 'rb', '10-14', 75, 'db', '');
  X('db-step-up', 'Dumbbell Step-Up', 'quads', 'glutes', 'db bench', 'c', 'lunge', 1, 'r', '8-12', 75, 'db', '');
  X('lateral-lunge', 'Dumbbell Lateral Lunge', 'adductors', 'quads glutes', 'db', 'c', 'lunge', 2, 'r', '8-12', 75, 'db', '');
  X('cossack-squat', 'Cossack Squat', 'adductors', 'quads glutes', 'bw', 'c', 'lunge', 3, 'r', '6-10', 60, 'bwl', '');
  X('sissy-squat', 'Sissy Squat', 'quads', 'abs', 'bw', 'i', 'knee-ext', 2, 'rb', '10-15', 60, 'bwl', '', { cue: 'Rise on your toes, drive knees forward and lean back in a straight line from knees to head. Hold a dumbbell to the chest to progress.' });
  X('wall-sit', 'Wall Sit', 'quads', 'glutes', 'bw wall', 'i', 'knee-ext', 1, 'b', '45-90', 45, 'time', '');
  X('jump-squat', 'Jump Squat', 'quads', 'glutes calves', 'bw', 'c', 'plyo', 1, 'rb', '10-15', 60, 'bw', 'conditioning');
  X('db-hip-thrust', 'Dumbbell Hip Thrust', 'glutes', 'hamstrings', 'db bench', 'c', 'hinge', 1, 'hr', '8-12', 90, 'db', 'back-friendly');
  X('glute-bridge', 'Glute Bridge', 'glutes', 'hamstrings', 'bw', 'i', 'hinge', 1, 'rb', '12-20', 45, 'bwl', 'back-friendly');
  X('single-leg-glute-bridge', 'Single-Leg Glute Bridge', 'glutes', 'hamstrings', 'bw', 'i', 'hinge', 1, 'rb', '10-15', 45, 'bw', 'back-friendly');
  X('cable-pull-through', 'Cable Pull-Through', 'glutes', 'hamstrings', 'cable', 'c', 'hinge', 1, 'r', '12-15', 60, 'cable', 'back-friendly', { cue: 'Rope between the legs, hinge at the hips and squeeze the glutes to stand. Light spinal load.' });
  X('db-leg-curl', 'Lying Dumbbell Leg Curl', 'hamstrings', 'calves', 'db bench', 'i', 'knee-flexion', 2, 'r', '10-12', 60, 'db', '');
  X('slider-leg-curl', 'Slider Hamstring Curl', 'hamstrings', 'glutes', 'bw towel', 'i', 'knee-flexion', 2, 'rb', '8-15', 60, 'bw', 'back-friendly', { cue: 'Heels on towels/sliders on a smooth floor, bridge up and curl heels toward your glutes.' });
  X('nordic-curl', 'Nordic Hamstring Curl', 'hamstrings', 'glutes', 'bw anchor', 'i', 'knee-flexion', 3, 'r', '3-6', 90, 'bw', '');
  X('db-calf-raise', 'Standing Dumbbell Calf Raise', 'calves', '', 'db', 'i', 'calf', 1, 'rb', '12-20', 45, 'db', '');
  X('single-leg-calf-raise', 'Single-Leg Calf Raise', 'calves', '', 'bw', 'i', 'calf', 1, 'rb', '10-20', 45, 'bwl', '');
  X('seated-db-calf-raise', 'Seated Dumbbell Calf Raise', 'calves', '', 'db bench', 'i', 'calf', 1, 'rb', '15-20', 45, 'db', '');
  X('copenhagen-plank', 'Copenhagen Plank', 'adductors', 'obliques', 'bench', 'i', 'lateral-flex', 3, 'r', '15-30', 45, 'time', '');
  X('cable-glute-kickback', 'Cable Glute Kickback', 'glutes', 'hamstrings', 'cable ankle', 'i', 'hinge', 1, 'rb', '12-15', 45, 'cable', 'leg-attachment');
  X('cable-leg-curl', 'Standing Cable Leg Curl', 'hamstrings', '', 'cable ankle', 'i', 'knee-flexion', 1, 'rb', '12-15', 45, 'cable', 'leg-attachment');
  X('cable-hip-adduction', 'Cable Hip Adduction', 'adductors', '', 'cable ankle', 'i', 'adduction', 1, 'r', '12-15', 45, 'cable', 'leg-attachment');
  X('bb-back-squat', 'Barbell Back Squat', 'quads', 'glutes adductors lower-back', 'bb', 'c', 'squat', 2, 'hr', '5-8', 180, 'bb', 'spinal-load');
  X('leg-press', 'Leg Press', 'quads', 'glutes adductors', 'machine', 'c', 'squat', 1, 'hrb', '8-12', 120, 'machine', '');
  X('leg-extension', 'Leg Extension', 'quads', '', 'machine', 'i', 'knee-ext', 1, 'rb', '12-15', 60, 'machine', '');
  X('machine-leg-curl', 'Lying Leg Curl (Machine)', 'hamstrings', '', 'machine', 'i', 'knee-flexion', 1, 'rb', '10-15', 60, 'machine', '');
  X('kb-swing', 'Kettlebell Swing', 'glutes', 'hamstrings lower-back cardio', 'kb', 'c', 'hinge', 2, 'rb', '15-20', 60, 'kb', 'conditioning');

  /* ───────────── CORE ───────────── */
  X('plank', 'Plank', 'abs', 'obliques', 'bw', 'i', 'anti-ext', 1, 'rb', '30-60', 45, 'time', '');
  X('side-plank', 'Side Plank', 'obliques', 'abs', 'bw', 'i', 'lateral-flex', 1, 'rb', '30-45', 45, 'time', 'love-handles');
  X('dead-bug', 'Dead Bug', 'abs', 'obliques', 'bw', 'i', 'anti-ext', 1, 'r', '8-12', 45, 'bw', 'back-friendly');
  X('hollow-hold', 'Hollow Body Hold', 'abs', 'obliques', 'bw', 'i', 'anti-ext', 2, 'rb', '20-40', 45, 'time', '');
  X('ab-wheel', 'Ab Wheel Rollout', 'abs', 'lats obliques', 'abwheel', 'i', 'anti-ext', 3, 'r', '6-12', 60, 'bw', '');
  X('hanging-knee-raise', 'Hanging Knee Raise', 'abs', 'obliques forearms', 'bar', 'i', 'leg-raise', 1, 'rb', '10-15', 60, 'bw', '', { harder: 'hanging-leg-raise' });
  X('hanging-leg-raise', 'Hanging Leg Raise', 'abs', 'obliques forearms', 'bar', 'i', 'leg-raise', 3, 'r', '8-12', 60, 'bw', '');
  X('lying-leg-raise', 'Lying Leg Raise', 'abs', '', 'bw', 'i', 'leg-raise', 1, 'rb', '10-15', 45, 'bw', '');
  X('reverse-crunch', 'Reverse Crunch', 'abs', 'obliques', 'bw', 'i', 'leg-raise', 1, 'rb', '12-20', 45, 'bw', '');
  X('cable-crunch', 'Kneeling Cable Crunch', 'abs', 'obliques', 'cable', 'i', 'flexion', 1, 'hrb', '10-15', 60, 'cable', '');
  X('crunch', 'Crunch', 'abs', '', 'bw', 'i', 'flexion', 1, 'b', '15-25', 30, 'bw', '');
  X('mb-v-up', 'Medicine Ball V-Up', 'abs', 'obliques', 'mb', 'i', 'flexion', 2, 'rb', '10-15', 45, 'mb', '');
  X('cable-woodchop', 'Cable Woodchopper', 'obliques', 'abs', 'cable', 'i', 'rotation', 1, 'r', '10-12', 45, 'cable', 'love-handles');
  X('pallof-press', 'Pallof Press', 'obliques', 'abs', 'cable', 'i', 'anti-rot', 1, 'r', '10-12', 45, 'cable', 'back-friendly');
  X('mb-russian-twist', 'Medicine Ball Russian Twist', 'obliques', 'abs', 'mb', 'i', 'rotation', 1, 'rb', '16-24', 45, 'mb', 'love-handles');
  X('mb-rotational-toss', 'Medicine Ball Rotational Wall Toss', 'obliques', 'abs', 'mb wall', 'i', 'rotation', 2, 'r', '8-12', 45, 'mb', 'power');
  X('bicycle-crunch', 'Bicycle Crunch', 'obliques', 'abs', 'bw', 'i', 'rotation', 1, 'b', '20-30', 30, 'bw', 'love-handles');
  X('heel-taps', 'Heel Taps', 'obliques', 'abs', 'bw', 'i', 'lateral-flex', 1, 'b', '20-30', 30, 'bw', '');
  X('db-side-bend', 'Dumbbell Side Bend', 'obliques', 'abs', 'db', 'i', 'lateral-flex', 1, 'r', '12-15', 45, 'db', '');
  X('suitcase-carry', 'Suitcase Carry', 'obliques', 'forearms traps', 'db', 'c', 'carry', 1, 'r', '30-45', 60, 'db', '', { unit: 'sec' });
  X('mountain-climber', 'Mountain Climber', 'abs', 'cardio front-delts', 'bw', 'k', 'conditioning', 1, 'b', '20-40', 30, 'bw', 'conditioning');
  X('mb-slam', 'Medicine Ball Slam', 'abs', 'lats front-delts cardio', 'mb', 'k', 'conditioning', 1, 'rb', '10-15', 45, 'mb', 'conditioning');

  /* ───────────── CARDIO / CONDITIONING ───────────── */
  X('outdoor-run', 'Outdoor Run', 'cardio', 'quads hamstrings calves', 'bw', 'k', 'run', 1, 'r', '20-40', 0, 'cardio', 'run', { cue: 'Easy conversational pace for steady runs; log time and distance.' });
  X('interval-run', 'Run Intervals', 'cardio', 'quads hamstrings calves', 'bw', 'k', 'run', 2, 'r', '20-30', 0, 'cardio', 'run', { cue: 'e.g. 5 min warm-up, 6–8 × (1 min hard / 2 min easy), 5 min cool-down.' });
  X('treadmill-run', 'Treadmill Run', 'cardio', 'quads calves', 'treadmill', 'k', 'run', 1, 'r', '20-40', 0, 'cardio', 'run');
  X('incline-walk', 'Incline Treadmill Walk', 'cardio', 'glutes calves', 'treadmill', 'k', 'steady', 1, 'r', '20-40', 0, 'cardio', '');
  X('rowing-machine', 'Rowing Machine', 'cardio', 'upper-back quads', 'rower', 'k', 'steady', 1, 'r', '15-30', 0, 'cardio', '');
  X('stationary-bike', 'Stationary Bike', 'cardio', 'quads', 'bike', 'k', 'steady', 1, 'r', '20-40', 0, 'cardio', '');
  X('jump-rope', 'Jump Rope', 'cardio', 'calves', 'rope', 'k', 'conditioning', 1, 'rb', '60-120', 45, 'time', 'conditioning');
  X('burpee', 'Burpee', 'cardio', 'chest quads front-delts', 'bw', 'k', 'conditioning', 2, 'rb', '10-15', 45, 'bw', 'conditioning');
  X('jumping-jacks', 'Jumping Jacks', 'cardio', 'calves side-delts', 'bw', 'k', 'conditioning', 1, 'rb', '45-60', 30, 'time', 'conditioning');
  X('high-knees', 'High Knees', 'cardio', 'quads abs', 'bw', 'k', 'conditioning', 1, 'rb', '30-45', 30, 'time', 'conditioning');
  X('skater-jumps', 'Skater Jumps', 'cardio', 'glutes quads', 'bw', 'k', 'conditioning', 2, 'rb', '16-24', 45, 'bw', 'conditioning');
  X('bear-crawl', 'Bear Crawl', 'cardio', 'abs front-delts quads', 'bw', 'k', 'conditioning', 1, 'r', '30-45', 45, 'time', 'conditioning');
  X('db-thruster', 'Dumbbell Thruster', 'quads', 'front-delts glutes triceps cardio', 'db', 'k', 'conditioning', 2, 'rb', '10-12', 60, 'db', 'conditioning');
  X('mb-wall-ball', 'Medicine Ball Wall Ball', 'quads', 'front-delts glutes cardio', 'mb wall', 'k', 'conditioning', 1, 'rb', '12-20', 45, 'mb', 'conditioning');
  X('db-snatch', 'Alternating Dumbbell Snatch', 'cardio', 'glutes front-delts upper-back', 'db', 'k', 'conditioning', 3, 'r', '10-16', 60, 'db', 'conditioning');
  X('squat-thrust', 'Squat Thrust', 'cardio', 'quads abs', 'bw', 'k', 'conditioning', 1, 'rb', '12-20', 45, 'bw', 'conditioning');

  /* ═════════════ ZERO-EQUIPMENT BODYWEIGHT LIBRARY ═════════════
   * Everything in this block needs only your body and the floor: no bar, rings, bands, bench, chair,
   * box, wall, towel or partner. (Exercises elsewhere that need a wall, towel or foot anchor list it as
   * equipment, so "Bodyweight only" never picks them.) Sources consulted: r/bodyweightfitness wiki
   * progressions (push-up, squat, pseudo-planche), GMB and Breaking Muscle (shrimp / pistol ladders),
   * ACE Fitness exercise library (prone Y-T-W series), and coaching write-ups of the Hindu / dive bomber,
   * sphinx and tiger-bend push-ups. Primary muscle = the muscle that limits the set; where the chest is
   * only a helper (pseudo-planche, sphinx, tiger bend) it is listed as secondary, not primary.
   *
   * extra.mods: modifications of the SAME exercise (leverage, range, tempo, hand position) — chosen per
   *             workout item and stored as item.variation. level < 0 easier, > 0 harder; 0 = as written.
   * extra.easier / extra.harder: a DIFFERENT exercise one step down / up the progression.
   */
  const M = (id, name, level, cue, o) => Object.assign({ id, name, level, cue }, o || {});
  const KNUCKLE = M('knuckles', 'On knuckles', 0, 'Make fists and press through the flat front of the knuckles so the wrists stay straight — the wrist-friendly way to push.', { wrist: true });
  const ECC = (n) => M('eccentric', 'Slow negatives', -1, `Lower over 4–5 seconds, then reset (knees down or step up) instead of pressing — builds strength toward full ${n}.`);
  const KNEE = M('knees', 'From the knees', -2, 'Knees on the floor, body in one line from knees to head. Same hand position and depth.');
  const HALF = M('partial', 'Reduced range', -1, 'Lower only halfway, under control. Add depth as you get stronger.');

  /* ── Chest (chest is the primary mover) ── */
  X('close-grip-pushup', 'Close-Grip Push-Up', 'chest', 'triceps front-delts abs', 'bw', 'c', 'h-push', 1, 'rb', '8-15', 60, 'bw', '', {
    cue: 'Hands just inside shoulder width, elbows tucked about 20–30° to the body. Chest to an inch off the floor, press back to straight arms. A narrow base raises pec and triceps demand versus the standard push-up.',
    easier: 'pushup', harder: 'diamond-pushup', mods: [KNEE, HALF, KNUCKLE] });
  X('staggered-pushup', 'Staggered-Hand Push-Up', 'chest', 'triceps front-delts abs', 'bw', 'c', 'h-push', 2, 'rb', '6-12', 60, 'bw', 'unilateral-bias', {
    cue: 'One hand a forearm-length ahead of the other. The rear arm takes more of the load. Do equal reps, then switch the hands. A floor-only step toward uneven and one-arm push-ups.',
    easier: 'pushup', harder: 'archer-pushup', mods: [KNEE, KNUCKLE] });
  X('typewriter-pushup', 'Typewriter Push-Up', 'chest', 'triceps front-delts abs', 'bw', 'c', 'h-push', 3, 'r', '4-8', 90, 'bw', 'unilateral-bias', {
    cue: 'Very wide hands. Lower to the bottom, then shift your chest across to one hand and back to the other while staying low, then press up. Loads each side of the chest in turn through a lateral shift.',
    easier: 'archer-pushup', harder: 'one-arm-pushup', mods: [M('one-way', 'One shift per rep', -1, 'Shift to one side only each rep and alternate sides, pressing up between shifts.')] });
  X('one-arm-pushup', 'One-Arm Push-Up', 'chest', 'triceps front-delts obliques abs', 'bw', 'c', 'h-push', 3, 'hr', '3-8', 120, 'bw', 'unilateral-bias', {
    cue: 'Feet wide, free hand behind your back, working hand under the chest. Rotate the torso slightly and lower until the chest is a fist from the floor. Keep hips square.',
    easier: 'archer-pushup', mods: [
      M('eccentric', 'Slow negatives', -2, 'Lower on one arm over 5 seconds, then press up on two. The classic bridge to the full one-arm push-up.'),
      M('knees', 'From the knees', -1, 'One-arm push-up from a wide kneeling base; same torso position.'),
      M('wide-stance', 'Extra-wide stance', -1, 'Feet as wide as you can — a wider base removes much of the anti-rotation demand.'),
      M('narrow-stance', 'Feet together', 1, 'Feet together for maximum anti-rotation challenge.') ] });
  X('hindu-pushup', 'Hindu Push-Up', 'chest', 'front-delts triceps lower-back abs', 'bw', 'c', 'swoop', 2, 'rb', '8-15', 60, 'bw', '', {
    cue: 'Start in a pike (hips high, hands and feet wide). Bend the elbows and swoop the chest down and forward close to the floor, through to an upward-dog arch. From there push the hips straight back up to the pike. A chest-and-shoulder press through an arc rather than a straight line.',
    easier: 'pushup', harder: 'dive-bomber-pushup', mods: [M('half', 'Half swoop', -1, 'Swoop down to the bottom only, then walk/push back to the pike without going all the way to the arch.')] });
  X('dive-bomber-pushup', 'Dive Bomber Push-Up', 'chest', 'front-delts triceps lower-back abs', 'bw', 'c', 'swoop', 3, 'r', '6-12', 75, 'bw', '', {
    cue: 'Like a Hindu push-up, but the return reverses the same path: from the arch, bend the elbows and swoop back under, close to the floor, to the pike. Twice the time under load per rep.',
    easier: 'hindu-pushup', mods: [] });
  X('explosive-pushup', 'Explosive Push-Up', 'chest', 'triceps front-delts', 'bw', 'c', 'plyo', 2, 'r', '5-10', 90, 'bw', 'power', {
    cue: 'Lower under control, then press as fast as you can so the hands leave the floor. Land softly with bent elbows and go straight into the next rep. Stop the set when the height drops.',
    easier: 'pushup', harder: 'clap-pushup', mods: [M('kneeling', 'From the knees', -1, 'Explosive push-ups from the knees — the same intent with less load.')] });
  X('clap-pushup', 'Clap Push-Up', 'chest', 'triceps front-delts abs', 'bw', 'c', 'plyo', 3, 'r', '3-8', 120, 'bw', 'power', {
    cue: 'An explosive push-up with enough height to clap once before landing. Land with soft elbows, hands under the shoulders. Quality over quantity — rest fully between sets.',
    easier: 'explosive-pushup', mods: [] });
  X('spiderman-pushup', 'Spiderman Push-Up', 'chest', 'triceps obliques abs front-delts', 'bw', 'c', 'h-push', 2, 'rb', '6-12', 60, 'bw', '', {
    cue: 'As you lower, bring one knee out to the side toward the same elbow. Press up as the leg returns. Alternate sides. Adds hip flexion and anti-rotation to the press.',
    easier: 'pushup', mods: [KNUCKLE] });
  X('t-pushup', 'T Push-Up (Push-Up with Rotation)', 'chest', 'obliques front-delts triceps', 'bw', 'c', 'h-push', 2, 'r', '6-12', 60, 'bw', '', {
    cue: 'Do a push-up; at the top rotate into a side plank with the top arm reaching to the ceiling (a "T"). Return and repeat to the other side.',
    easier: 'pushup', mods: [M('knees', 'From the knees', -1, 'Push-up from the knees, rotate to a kneeling side plank.')] });
  X('pushup-bottom-hold', 'Push-Up Bottom Hold', 'chest', 'triceps front-delts abs', 'bw', 'i', 'h-push', 1, 'rb', '15-40', 45, 'time', 'isometric', {
    cue: 'Lower to the bottom of a push-up — chest a fist from the floor, elbows about 45° — and hold there without resting on the floor. Keeps the chest under load at its longest working length, a different stimulus from repping push-ups. Good as a finisher after push-up sets.',
    easier: 'pushup', mods: [KNEE, KNUCKLE, M('high', 'Halfway hold', -1, 'Hold halfway down instead of at the bottom.')] });
  X('palm-press', 'Palm-Press Chest Squeeze', 'chest', 'front-delts', 'bw', 'i', 'fly', 1, 'rb', '20-40', 30, 'time', 'isometric low-load', {
    cue: 'Stand or kneel tall, palms together in front of the chest, elbows up and out. Press the palms into each other as hard as you can and hold. Self-resisted horizontal adduction — the movement a fly trains — with no equipment and no wrist load.',
    mods: [M('pulses', 'Moving squeeze', 0, 'Keep the press on and slowly move the hands forward and back a few inches.'), M('high', 'Hands high', 0, 'Press at eye level to bias the upper chest.'), M('low', 'Hands low', 0, 'Press at belly-button level, arms angled down, to bias the lower chest.')] });

  /* ── Pressing where the chest helps but another muscle leads ── */
  X('pseudo-planche-pushup', 'Pseudo-Planche Push-Up', 'front-delts', 'chest triceps abs', 'bw', 'c', 'h-push', 3, 'r', '5-10', 90, 'bw', 'chest-secondary', {
    cue: 'Hands by the lower ribs, fingers turned out or back, shoulders leaning forward past the hands. Keep the lean and the protracted shoulder blades for every rep. Front delts lead, chest and triceps assist.',
    easier: 'planche-lean', mods: [M('knees', 'From the knees', -2, 'Same lean and hand position from the knees.'), M('small-lean', 'Small lean', -1, 'Hands at the bottom of the ribs with only a slight forward lean.')] });
  X('planche-lean', 'Planche Lean', 'front-delts', 'chest abs', 'bw', 'i', 'v-push', 2, 'rb', '15-30', 60, 'time', 'chest-secondary isometric', {
    cue: 'Push-up position with fingers turned out. Shift the shoulders forward past the hands, arms locked and shoulder blades pushed apart; hold. Lean further to progress.',
    harder: 'pseudo-planche-pushup', mods: [M('knees', 'From the knees', -1, 'Lean from the knees.')] });

  /* ── Back (floor-based) ── */
  X('superman-raise', 'Superman Raise', 'lower-back', 'glutes upper-back', 'bw', 'i', 'back-ext', 1, 'rb', '10-15', 45, 'bw', 'back-friendly', {
    cue: 'Lie face down, arms overhead. Lift arms, chest and legs a few inches, pause 2 seconds, lower. Lead with the upper back; keep the neck long.',
    harder: 'swimmer', mods: [M('arms-only', 'Arms and chest only', -1, 'Leave the legs down — less lower-back load.')] });
  X('swimmer', 'Prone Swimmers', 'lower-back', 'glutes rear-delts upper-back', 'bw', 'i', 'back-ext', 1, 'rb', '20-30', 45, 'bw', '', {
    cue: 'Face down, arms overhead, lift chest and limbs slightly. Flutter opposite arm and leg up and down quickly without touching down. Count each arm.',
    easier: 'superman-raise' });
  X('reverse-snow-angel', 'Reverse Snow Angel', 'upper-back', 'rear-delts traps lower-back', 'bw', 'i', 'rear-fly', 1, 'rb', '10-15', 45, 'bw', 'shoulder-health', {
    cue: 'Face down, arms by your sides with palms down, chest lifted slightly. Keeping the hands off the floor, sweep the arms in a wide arc overhead, then back to the hips. Squeeze the shoulder blades throughout.' });
  X('prone-ytw', 'Prone Y-T-W Raise', 'rear-delts', 'traps upper-back', 'bw', 'i', 'rear-fly', 1, 'rb', '6-10', 45, 'bw', 'shoulder-health', {
    cue: 'Face down, forehead resting on the floor. Lift straight arms into a Y (overhead, thumbs up), lower; then a T (out to the sides); then a W (elbows bent, pull elbows to the ribs). One Y + T + W = 1 rep. Light, strict and slow.' });
  X('prone-floor-pulldown', 'Prone Floor Pulldown', 'lats', 'upper-back rear-delts', 'bw', 'i', 'pullover', 1, 'rb', '10-15', 45, 'bw', 'back-friendly low-load', {
    cue: 'Face down, arms overhead and hovering. Pull the elbows down to your ribs as if doing a pulldown, squeezing the lats and shoulder blades hard for 2 seconds, then reach back overhead without touching down. No pulling against an object — the load is the hold and the squeeze.' });
  X('back-widow', 'Back Widow', 'upper-back', 'rear-delts traps lats', 'bw', 'i', 'h-pull', 2, 'rb', '8-12', 45, 'bw', '', {
    cue: 'Lie on your back, knees bent, elbows bent at your sides on the floor. Drive the elbows down into the floor to lift the upper back off it, squeeze the shoulder blades together, pause, lower. A floor "row" using your own bodyweight.' });
  X('reverse-plank', 'Reverse Plank', 'lower-back', 'glutes hamstrings rear-delts triceps', 'bw', 'i', 'back-ext', 1, 'rb', '20-40', 45, 'time', '', {
    cue: 'Sit with legs straight, hands behind the hips, fingers toward the feet. Lift the hips until the body is a straight line from shoulders to heels; hold. Open the chest.',
    mods: [M('bent-knee', 'Bent-knee (tabletop)', -1, 'Feet flat, knees at 90°: a tabletop bridge.'), M('leg-lift', 'Alternating leg lift', 1, 'Lift one straight leg at a time while holding.')] });

  /* ── Shoulders ── */
  X('dolphin-pushup', 'Dolphin Push-Up', 'front-delts', 'upper-back abs triceps', 'bw', 'c', 'v-push', 1, 'rb', '8-15', 60, 'bw', '', {
    cue: 'Forearm plank, then walk the feet in until the hips are high (forearm pike). Shift the head forward past the hands, then push the hips back up and away. Shoulders flex overhead under load with no wrist strain.',
    harder: 'pike-pushup', mods: [M('knees', 'Knees bent', -1, 'Keep the knees bent and heels high.')] });
  X('pike-shoulder-tap', 'Pike Shoulder Tap', 'front-delts', 'abs triceps', 'bw', 'i', 'v-push', 2, 'rb', '10-20', 45, 'bw', '', {
    cue: 'Pike position, hips high, weight over the hands. Tap one hand to the opposite shoulder, replace, alternate. Supports most of your weight on one overhead-angled arm.',
    easier: 'shoulder-tap', harder: 'freestanding-handstand' });
  X('freestanding-handstand', 'Freestanding Handstand Hold', 'front-delts', 'side-delts triceps abs traps', 'bw', 'i', 'v-push', 3, 'r', '10-30', 90, 'time', 'skill', {
    cue: 'Kick up to a handstand in open space, arms locked, shoulders pushed tall, body in a straight line; balance with the fingers. Learn to cartwheel out first. Accumulate total time if holds are short.',
    easier: 'pike-pushup', harder: 'freestanding-hspu', mods: [M('crow', 'Crow / frog stand', -2, 'Knees on the backs of the upper arms, lean forward until the feet lift; builds balance on the hands.')] });
  X('freestanding-hspu', 'Freestanding Handstand Push-Up', 'front-delts', 'triceps side-delts traps abs', 'bw', 'c', 'v-push', 3, 'h', '1-5', 150, 'bw', 'skill', {
    cue: 'From a balanced freestanding handstand, lower the head toward the floor in a tripod path, then press back to locked arms while holding the balance. An elite skill — use partial range first.',
    easier: 'freestanding-handstand', mods: [M('partial', 'Partial range', -1, 'Lower only a few inches and press back up.'), M('eccentric', 'Slow negatives', -1, 'Lower under control to the head, come down, kick up again.')] });

  /* ── Arms ── */
  X('sphinx-pushup', 'Sphinx Push-Up', 'triceps', 'chest abs front-delts', 'bw', 'i', 'tri-ext', 2, 'rb', '8-15', 60, 'bw', 'chest-secondary', {
    cue: 'Forearm plank with hands a little ahead of the elbows. Press through the palms to straighten the arms, lifting the elbows off the floor, then lower back to the forearms. A bodyweight skull crusher.',
    easier: 'diamond-pushup', harder: 'tiger-bend-pushup', mods: [M('knees', 'From the knees', -1, 'Same movement from the knees.')] });
  X('tiger-bend-pushup', 'Tiger Bend Push-Up', 'triceps', 'chest front-delts abs', 'bw', 'c', 'tri-press', 3, 'r', '4-10', 90, 'bw', 'chest-secondary', {
    cue: 'From a high plank, lower into a push-up and continue down onto the forearms. Press back up to the hands and to the top without letting the hips pike or sag. Move smoothly — no crashing onto the forearms.',
    easier: 'sphinx-pushup', mods: [M('knees', 'From the knees', -1, 'Kneeling tiger bend to learn the hand-to-forearm transition.')] });
  X('floor-dip', 'Floor Dip (Crab Dip)', 'triceps', 'front-delts', 'bw', 'i', 'tri-press', 1, 'rb', '10-20', 45, 'bw', '', {
    cue: 'Sit with knees bent, hands on the floor behind you, fingers toward your hips. Lift the hips, then bend and straighten the elbows. The floor version of a bench dip — no bench or chair.',
    harder: 'diamond-pushup', mods: [M('straight-legs', 'Legs straight', 1, 'Straighten the legs to put more weight on the arms.')] });
  X('self-resisted-curl', 'Self-Resisted Biceps Curl', 'biceps', 'forearms', 'bw', 'i', 'curl', 1, 'r', '8-12', 45, 'bw', 'isometric low-load', {
    cue: 'Curl one arm while the other hand presses down on the wrist, resisting hard through the whole range (about 3 s up, 3 s down). Switch arms. Manual resistance — honest but light compared with weights; push close to failure.',
    mods: [M('iso', 'Isometric holds', 0, 'Hold the elbow at 90° and fight the other hand for 20–30 s per arm.')] });
  X('leg-resisted-curl', 'Leg-Resisted Biceps Curl', 'biceps', 'forearms', 'bw', 'i', 'curl', 1, 'r', '8-12', 45, 'bw', 'low-load', {
    cue: 'Sit on the floor, knee bent. Cup your hand under the same-side thigh just above the knee and curl the leg up toward you using the arm; let the leg relax so it is the load. Resist with the leg to make it harder. Lower slowly.' });

  /* ── Legs ── */
  X('air-squat', 'Bodyweight Squat', 'quads', 'glutes adductors', 'bw', 'c', 'squat', 1, 'rb', '15-25', 60, 'bw', 'staple', {
    cue: 'Feet shoulder-width, toes slightly out. Sit down and back until the hip crease is below the knee, knees tracking over the toes, chest up. Drive up through the whole foot.',
    harder: 'split-squat', mods: [
      M('partial', 'Partial range', -1, 'Squat only to a depth you control (a half squat). Add depth gradually — the assistance-free beginner progression.'),
      M('tempo', 'Tempo 3-1-1', 1, 'Three seconds down, one-second pause at the bottom, up in one second.'),
      M('pause', 'Bottom pause', 1, 'Hold the bottom position 3 seconds each rep.'),
      M('prisoner', 'Prisoner (hands behind head)', 0, 'Hands behind the head, elbows wide — trains upper-back posture.') ] });
  X('split-squat', 'Split Squat', 'quads', 'glutes adductors', 'bw', 'c', 'lunge', 1, 'rb', '8-15', 60, 'bw', '', {
    cue: 'Long staggered stance, back heel up. Lower straight down until the back knee nearly touches the floor, front shin roughly vertical. Do all reps on one side, then switch. The no-bench alternative to a Bulgarian split squat.',
    easier: 'air-squat', harder: 'shrimp-squat', mods: [M('partial', 'Reduced range', -1, 'Lower only halfway.'), M('one-and-half', '1½ reps', 1, 'Down, halfway up, back down, then all the way up = one rep. Mimics the Bulgarian split squat’s time in the deep range.'), M('front-foot-heavy', 'Front-foot bias', 1, 'Lean forward slightly and push mainly through the front foot; the back foot only balances.')] });
  X('reverse-lunge', 'Reverse Lunge', 'quads', 'glutes hamstrings', 'bw', 'c', 'lunge', 1, 'rb', '10-15', 60, 'bw', 'knee-friendly', {
    cue: 'Step one foot back, lower until both knees are at about 90°, then drive through the front foot to return. Easier on the knees than forward lunges.',
    harder: 'walking-lunge', mods: [M('partial', 'Reduced range', -1, 'Short step and shallow depth.'), M('deficit-free-pause', 'Paused', 1, 'Pause 2 s with the back knee just off the floor.')] });
  X('forward-lunge', 'Forward Lunge', 'quads', 'glutes hamstrings adductors', 'bw', 'c', 'lunge', 1, 'rb', '10-15', 60, 'bw', '', {
    cue: 'Step forward, lower until the back knee nearly touches, then push off the front foot back to standing. Decelerating the step makes it more quad- and knee-demanding than the reverse lunge.',
    easier: 'reverse-lunge', harder: 'walking-lunge' });
  X('walking-lunge', 'Walking Lunge', 'quads', 'glutes hamstrings adductors', 'bw', 'c', 'lunge', 1, 'rb', '16-24', 60, 'bw', '', {
    cue: 'Lunge forward and step straight through into the next lunge with the other leg. Keep the torso tall. Count each leg.',
    easier: 'reverse-lunge', harder: 'jump-lunge' });
  X('curtsy-lunge', 'Curtsy Lunge', 'glutes', 'quads adductors', 'bw', 'c', 'lunge', 1, 'rb', '10-15', 60, 'bw', '', {
    cue: 'Step one leg diagonally behind the other, as in a curtsy, and lower with the hips square. Biases the glute medius of the front leg.' });
  X('jump-lunge', 'Jump Lunge', 'quads', 'glutes calves hamstrings', 'bw', 'c', 'plyo', 2, 'rb', '12-20', 60, 'bw', 'conditioning', {
    cue: 'From a lunge, jump and switch legs in the air, landing softly in a lunge on the other side. Count each landing.',
    easier: 'walking-lunge', mods: [M('step-switch', 'Step switch (no jump)', -1, 'Same pattern, stepping instead of jumping — no impact.')] });
  X('shrimp-squat', 'Shrimp Squat', 'quads', 'glutes', 'bw', 'c', 'lunge', 3, 'r', '4-10', 90, 'bw', 'single-leg', {
    cue: 'Stand on one leg, bend the other knee so the foot is behind you. Squat down until the back knee touches the floor, then stand up. Lean forward for balance. A quad-dominant single-leg squat that needs less hip mobility than a pistol.',
    easier: 'split-squat', harder: 'pistol-squat', mods: [
      M('beginner', 'Beginner (knee and toes down)', -1, 'Let the back knee and toes touch together; arms forward as a counterweight.'),
      M('advanced', 'Hold the back foot', 1, 'Hold the back foot with the same-side hand; only the knee touches.') ] });
  X('pistol-squat', 'Pistol Squat', 'quads', 'glutes adductors abs', 'bw', 'c', 'lunge', 3, 'hr', '3-8', 120, 'bw', 'single-leg', {
    cue: 'Stand on one leg with the other straight in front. Squat all the way down on the standing leg, heel down, then stand without touching the free foot down. Arms forward as a counterweight.',
    easier: 'shrimp-squat', mods: [
      M('partial', 'Partial single-leg squat', -2, 'Single-leg squat to a depth you control, free leg forward. Go a little deeper each week.'),
      M('eccentric', 'Pistol negatives', -1, 'Lower on one leg over 5 seconds, sit down, then stand on two legs. Progress when 3–5 controlled 10-second negatives feel easy.'),
      M('rolling', 'Rolling pistol', -1, 'Lower, roll back onto the back, then roll forward to use momentum to stand on one leg.'),
      M('slow', 'Slow and paused', 1, 'Three seconds down, pause at the bottom.') ] });
  X('calf-raise', 'Calf Raise', 'calves', '', 'bw', 'i', 'calf', 1, 'rb', '15-25', 45, 'bw', '', {
    cue: 'Feet hip-width on the floor. Rise as high as possible onto the balls of the feet, pause 1 s, lower slowly until the heels touch.',
    harder: 'single-leg-calf-raise', mods: [M('pause', 'Top pause', 1, 'Hold 2 s at the top, 3 s down.'), M('bent-knee', 'Bent-knee', 0, 'Knees slightly bent to shift work toward the soleus.')] });
  X('frog-pump', 'Frog Pump', 'glutes', 'adductors', 'bw', 'i', 'hinge', 1, 'rb', '20-30', 45, 'bw', 'back-friendly', {
    cue: 'On your back, soles of the feet together and knees open wide, heels close to the hips. Thrust the hips up, squeezing the glutes hard, then lower. Short range, high reps.' });
  X('donkey-kick', 'Donkey Kick', 'glutes', 'hamstrings', 'bw', 'i', 'hinge', 1, 'rb', '12-20', 45, 'bw', 'back-friendly', {
    cue: 'On hands and knees. Keep one knee bent at 90° and drive that foot up toward the ceiling until the thigh is level with the back. Squeeze, lower, repeat; do all reps on one side.',
    mods: [M('forearms', 'On forearms', 0, 'Rest on the forearms instead of the hands — no wrist load.', { wrist: true })] });
  X('side-lying-abduction', 'Side-Lying Hip Abduction', 'glutes', '', 'bw', 'i', 'abduction', 1, 'rb', '15-20', 30, 'bw', 'back-friendly', {
    cue: 'Lie on your side, body straight. Lift the top leg, toes pointing slightly down and heel leading, to about 40°. Lower slowly. Trains the glute medius.' });
  X('side-lying-adduction', 'Side-Lying Hip Adduction', 'adductors', '', 'bw', 'i', 'adduction', 1, 'rb', '15-20', 30, 'bw', '', {
    cue: 'Lie on your side, bottom leg straight, top foot planted in front of the bottom knee. Lift the bottom leg a few inches, squeeze the inner thigh, lower slowly.' });
  X('bridge-walkout', 'Glute Bridge Walkout', 'hamstrings', 'glutes lower-back', 'bw', 'i', 'knee-flexion', 2, 'rb', '6-10', 60, 'bw', '', {
    cue: 'Hold a glute bridge. Walk the heels out in small steps until the legs are nearly straight, keeping the hips up, then walk them back. One out-and-back = 1 rep. Loads the hamstrings as knee flexors without equipment.',
    easier: 'glute-bridge', mods: [M('short', 'Short walkout', -1, 'Walk out only a few steps.')] });
  X('broad-jump', 'Broad Jump', 'quads', 'glutes hamstrings calves', 'bw', 'c', 'plyo', 2, 'r', '5-8', 75, 'bw', 'power', {
    cue: 'Swing the arms and jump forward as far as you can, landing softly on both feet with bent knees. Walk back and reset each rep.' });

  /* ── Core ── */
  X('v-up', 'V-Up', 'abs', 'obliques', 'bw', 'i', 'flexion', 2, 'rb', '10-15', 45, 'bw', '', {
    cue: 'Lie flat, arms overhead. Lift straight legs and torso together to touch the hands to the shins, balancing on the hips, then lower under control.',
    mods: [M('tuck', 'Tuck-ups', -1, 'Bend the knees and pull them to the chest as you sit up.'), M('single-leg', 'Alternating single-leg', -1, 'Reach to one raised leg at a time.')] });
  X('flutter-kick', 'Flutter Kicks', 'abs', 'obliques', 'bw', 'i', 'leg-raise', 1, 'rb', '20-40', 30, 'bw', '', {
    cue: 'On your back, lower back pressed into the floor, legs straight and a few inches up. Kick the legs up and down in small fast alternating movements. Count each leg.',
    harder: 'hollow-hold', mods: [M('high', 'Legs higher', -1, 'Keep the legs higher (45°) to reduce lower-back demand.')] });
  X('windshield-wiper', 'Lying Windshield Wiper', 'obliques', 'abs', 'bw', 'i', 'rotation', 2, 'r', '8-14', 45, 'bw', 'love-handles', {
    cue: 'On your back, arms out in a T, legs raised to vertical. Lower both legs to one side under control without the shoulders lifting, then to the other. Count each side.',
    mods: [M('bent-knee', 'Bent knees', -1, 'Knees bent at 90° to shorten the lever.')] });
  X('hollow-rock', 'Hollow Rock', 'abs', 'obliques', 'bw', 'i', 'anti-ext', 2, 'rb', '15-30', 45, 'bw', '', {
    cue: 'Hold a hollow body position and rock forward and back from shoulder blades to hips, keeping the shape rigid.',
    easier: 'hollow-hold' });
  X('bw-russian-twist', 'Russian Twist (Bodyweight)', 'obliques', 'abs', 'bw', 'i', 'rotation', 1, 'rb', '20-30', 30, 'bw', 'love-handles', {
    cue: 'Sit leaning back about 45°, feet up or down. Rotate the torso and touch the floor beside each hip with clasped hands. Rotate from the ribs, not just the arms.',
    mods: [M('feet-down', 'Feet down', -1, 'Heels stay on the floor.')] });
  X('side-plank-hip-dip', 'Side Plank Hip Dip', 'obliques', 'abs glutes', 'bw', 'i', 'lateral-flex', 1, 'rb', '10-15', 45, 'bw', 'love-handles', {
    cue: 'Forearm side plank. Lower the hip toward the floor, then lift it higher than the start. Do all reps on one side, then switch.',
    easier: 'side-plank', mods: [M('knees', 'From the knees', -1, 'Bottom knee down.')] });
  X('bear-plank', 'Bear Plank Hold', 'abs', 'front-delts quads', 'bw', 'i', 'anti-ext', 1, 'rb', '20-45', 45, 'time', '', {
    cue: 'On hands and toes, knees bent at 90° and hovering an inch off the floor, back flat. Hold and breathe.' });
  X('shoulder-tap', 'Plank Shoulder Tap', 'abs', 'obliques front-delts', 'bw', 'i', 'anti-rot', 1, 'rb', '16-30', 45, 'bw', '', {
    cue: 'High plank, feet a little wider than the hips. Tap one hand to the opposite shoulder without the hips swaying, replace and alternate. Mainly an anti-rotation core exercise; the shoulders work to stabilise.',
    harder: 'pike-shoulder-tap', mods: [M('knees', 'From the knees', -1, 'Kneeling plank taps.'), M('slow', 'Slow 3-second taps', 1, 'Hold each tap for 3 seconds.')] });
  X('floor-l-sit', 'Floor L-Sit', 'abs', 'triceps front-delts', 'bw', 'i', 'anti-ext', 3, 'r', '5-20', 90, 'time', '', {
    cue: 'Sit with legs straight, hands flat beside the hips. Press down to lift hips and legs off the floor, legs straight in an L. Hold.',
    mods: [M('tuck', 'Tuck sit', -2, 'Knees pulled to the chest, feet off the floor.'), M('one-leg', 'One leg extended', -1, 'One leg tucked, one straight.')] });
  X('situp', 'Sit-Up', 'abs', 'obliques', 'bw', 'i', 'flexion', 1, 'rb', '12-25', 45, 'bw', '', {
    cue: 'On your back, knees bent, feet flat. Curl up vertebra by vertebra to sitting, then lower slowly. Arms across the chest; don’t pull on the neck.',
    easier: 'crunch' });

  /* ── Conditioning ── */
  X('tuck-jump', 'Tuck Jump', 'cardio', 'quads glutes calves', 'bw', 'k', 'conditioning', 2, 'rb', '8-15', 45, 'bw', 'conditioning', {
    cue: 'Jump straight up and pull the knees toward the chest, then land softly and rebound.' });
  X('plank-jack', 'Plank Jack', 'cardio', 'abs front-delts', 'bw', 'k', 'conditioning', 1, 'rb', '20-40', 30, 'bw', 'conditioning', {
    cue: 'High plank; jump the feet wide and back together like a jumping jack, keeping the hips level.' });
  X('crab-walk', 'Crab Walk', 'cardio', 'triceps glutes front-delts', 'bw', 'k', 'conditioning', 1, 'r', '20-40', 45, 'time', 'conditioning', {
    cue: 'Sit, hands behind you, lift the hips. Walk forward and back on hands and feet, hips up.' });

  /* ── Instructions, modifications and progressions for the bodyweight exercises defined above ── */
  const PATCH = {
    pushup: { cue: 'Hands slightly wider than the shoulders, body in one straight line. Lower until the chest is a fist from the floor, elbows about 45° from the body, then press to straight arms.', mods: [M('wall', 'Wall push-up', -3, 'Hands on a wall at chest height, step back and press.', { needs: 'wall' }), KNEE, ECC('push-ups'), HALF, KNUCKLE, M('tempo', 'Tempo 3-1-1', 1, 'Three seconds down, one-second pause just above the floor, press up.'), M('paused', 'Bottom pause', 1, 'Pause 2 seconds with the chest just off the floor.')] },
    'wide-pushup': { cue: 'Hands about 1.5× shoulder width, fingers slightly out. Lower with control until the chest is near the floor; the wider base shifts work toward the chest and away from the triceps.', easier: 'pushup', mods: [KNEE, HALF, KNUCKLE] },
    'archer-pushup': { cue: 'Very wide hands. Lower toward one hand while the other arm straightens out to the side, then press back up. Alternate sides. A step toward the one-arm push-up.', easier: 'staggered-pushup', harder: 'one-arm-pushup', mods: [KNEE, M('assisted', 'Bent assisting arm', -1, 'Let the assisting arm bend a little and take more of the load.')] },
    'diamond-pushup': { cue: 'Thumbs and index fingers touching under the chest in a diamond, elbows close to the body. Lower to the hands and press up. Triceps-dominant.', easier: 'close-grip-pushup', harder: 'sphinx-pushup', mods: [KNEE, HALF] },
    'pike-pushup': { cue: 'Hips high, body in an upside-down V, hands shoulder-width. Bend the elbows to lower the top of the head toward a point just ahead of the hands, then press back. An overhead press with bodyweight.', easier: 'dolphin-pushup', harder: 'freestanding-handstand', mods: [M('bent-knee', 'Knees bent', -1, 'Bend the knees to get the hips over the hands more easily.'), M('eccentric', 'Slow negatives', -1, 'Lower over 4 seconds, then come down to the knees and reset.'), M('feet-in', 'Feet walked in', 1, 'Walk the feet closer to the hands so the torso is more vertical.')] },
    plank: { cue: 'Forearms under the shoulders, body in one straight line, ribs down and glutes squeezed. Breathe and hold.', harder: 'hollow-hold', mods: [M('knees', 'From the knees', -1, 'Knees down, same straight line from knees to head.'), M('high', 'High plank (on hands)', 0, 'On straight arms instead of forearms.')] },
    'side-plank': { cue: 'On one forearm, elbow under the shoulder, feet stacked. Lift the hips into a straight line and hold. Switch sides.', harder: 'side-plank-hip-dip', mods: [M('knees', 'From the knees', -1, 'Bottom knee down.'), M('leg-lift', 'Top leg raised', 1, 'Lift the top leg while holding.')] },
    'dead-bug': { cue: 'On your back, arms up, hips and knees at 90°. Lower the opposite arm and leg toward the floor while the lower back stays pressed down, return, alternate.', harder: 'hollow-hold' },
    'hollow-hold': { cue: 'On your back, press the lower back into the floor, lift shoulders and legs, arms overhead, and hold a shallow banana shape.', easier: 'dead-bug', harder: 'hollow-rock', mods: [M('tuck', 'Tuck hollow', -2, 'Knees bent toward the chest, arms by the sides.'), M('arms-down', 'Arms by sides', -1, 'Arms reaching toward the feet shortens the lever.')] },
    'lying-leg-raise': { cue: 'On your back, hands under the hips if needed. Raise straight legs to vertical, then lower slowly without the lower back arching off the floor.', easier: 'reverse-crunch', harder: 'v-up', mods: [M('bent-knee', 'Bent-knee', -1, 'Bend the knees to shorten the lever.')] },
    'reverse-crunch': { cue: 'On your back, knees bent at 90°. Curl the hips off the floor toward the ribs, then lower slowly.', harder: 'lying-leg-raise' },
    crunch: { cue: 'On your back, knees bent. Curl the shoulders off the floor toward the hips, pause, lower. Hands lightly at the temples.', harder: 'situp' },
    'bicycle-crunch': { cue: 'On your back, hands at the temples. Bring one elbow toward the opposite knee as the other leg extends, then switch in a pedalling motion. Count each side.' },
    'heel-taps': { cue: 'On your back, knees bent, shoulders slightly lifted. Reach side to side to tap each heel.' },
    'mountain-climber': { cue: 'High plank. Drive the knees toward the chest one at a time, quickly, keeping the hips level.', mods: [M('slow', 'Slow and controlled', -1, 'Step each knee in and back slowly.'), M('forearms', 'On forearms', 0, 'From a forearm plank — no wrist load.', { wrist: true })] },
    'superman-hold': { cue: 'Face down, arms overhead. Lift arms, chest and legs off the floor and hold, neck long.', easier: 'superman-raise' },
    'bird-dog': { cue: 'On hands and knees, extend the opposite arm and leg until level with the back, pause, return. Keep the hips square.', mods: [M('forearms', 'On forearms', 0, 'Support on the forearm instead of the hand.', { wrist: true })] },
    'glute-bridge': { cue: 'On your back, knees bent, feet flat. Drive through the heels to lift the hips until the body is straight from shoulders to knees, squeeze the glutes, lower.', harder: 'single-leg-glute-bridge', mods: [M('pause', 'Top pause', 1, 'Hold 3 seconds at the top.')] },
    'single-leg-glute-bridge': { cue: 'One foot planted, the other leg straight or knee pulled in. Bridge up through the planted heel, keeping the hips level.', easier: 'glute-bridge', harder: 'bridge-walkout' },
    'single-leg-calf-raise': { cue: 'Stand on one foot on the floor (hold something light for balance if you need it). Rise as high as possible, pause, lower slowly.', easier: 'calf-raise' },
    'jump-squat': { cue: 'Squat to parallel, then jump as high as you can. Land softly through the balls of the feet into the next squat.', easier: 'air-squat', mods: [M('squat-calf', 'Squat to calf raise', -2, 'No jump: stand up fast and rise onto the toes.'), M('small', 'Small hops', -1, 'Quarter-squat depth and low hops.')] },
    'sissy-squat': { mods: [M('partial', 'Partial range', -1, 'Lean back only as far as you control, then return.'), M('slow', 'Slow eccentric', 1, 'Four seconds down.')] },
    'cossack-squat': { cue: 'Very wide stance. Shift into one leg and squat deeply over it while the other leg stays straight with the toes up. Shift across to the other side.', mods: [M('partial', 'Partial depth', -1, 'Go only as deep as your hips allow.')] },
    burpee: { cue: 'Squat, hands down, jump the feet back to a plank, do a push-up, jump the feet in and jump up with arms overhead.', mods: [M('no-pushup', 'No push-up', -1, 'Skip the push-up.'), M('step', 'Step-back (no jump)', -2, 'Step the feet back and in, and stand instead of jumping.')] },
    'squat-thrust': { cue: 'Squat and put your hands down, jump the feet back to a plank, jump them in, stand.' },
    'high-knees': { cue: 'Run in place driving the knees to hip height, pumping the arms.' },
    'jumping-jacks': { cue: 'Jump the feet wide while the arms go overhead, then back together.' },
    'skater-jumps': { cue: 'Leap sideways from one foot to the other, landing softly and swinging the trailing leg behind. Count each landing.' },
    'bear-crawl': { cue: 'On hands and feet, knees an inch off the floor. Crawl forward and back moving opposite hand and foot together, back flat.' },
  };
  list.forEach((ex) => PATCH[ex.id] && Object.assign(ex, PATCH[ex.id]));

  /* ── How to do it: a short, beginner-readable description for every built-in exercise ──
   * Each says how to set up, how to move, whether the limbs work together, alternate, or one side at a
   * time, one or two form cues, and what counts as one rep where that could be unclear. Rep-count
   * convention: "one side at a time" exercises give the target per side; alternating exercises say
   * explicitly whether each side counts or left + right = one rep. `cue` stays as an optional extra tip;
   * custom exercises use their own Instructions (cue) as their description — see WT.exHow (core.js). */
  const HOW = {
    /* Chest */
    'db-bench-press': 'Lie flat on a bench, feet on the floor, a dumbbell in each hand at chest level with palms facing your feet. Press both dumbbells up together until the arms are straight over the chest, then lower slowly until they are level with the chest. Keep the shoulder blades squeezed back against the bench.',
    'db-incline-press': 'Set the bench to about 30°, sit back and hold a dumbbell in each hand at the upper chest, palms facing forward. Press both dumbbells up together over the collarbones, then lower slowly to the upper chest. Keep the elbows slightly in front of the body, not flared straight out.',
    'db-decline-press': 'Lie on a bench set to a slight decline (head lower than hips) with the legs secured, a dumbbell in each hand at the lower chest, palms facing your feet. Press both dumbbells up together over the lower chest, then lower slowly. Move slowly at this angle and have someone hand you the weights if you can.',
    'db-floor-press': 'Lie on your back on the floor, knees bent, a dumbbell in each hand with the upper arms resting on the floor and palms facing your feet. Press both dumbbells up together until the arms are straight, then lower until the upper arms lightly touch the floor. Pause briefly on the floor — don’t bounce.',
    'db-hip-bridge-press': 'Lie on the floor with knees bent, a dumbbell in each hand at chest level, then lift the hips into a glute bridge and hold it there. Press both dumbbells up together and lower them to the chest while keeping the hips up the whole set. The bridge creates the decline angle that targets the lower chest.',
    'db-fly': 'Lie flat on a bench holding the dumbbells straight above the chest, palms facing each other and elbows slightly bent. Open both arms together in a wide arc until the dumbbells are about level with the chest, then hug them back up along the same arc. Keep the elbow bend fixed — it is a hug, not a press.',
    'db-incline-fly': 'Set the bench to about 30° and hold the dumbbells above the upper chest, palms facing each other, elbows slightly bent. Open both arms together in a wide arc until you feel a stretch across the chest, then bring them back together over the chest. Keep the elbow bend the same throughout.',
    'db-decline-fly': 'Lie on a bench set to a slight decline with the legs secured, dumbbells held above the lower chest, palms facing each other and elbows slightly bent. Open both arms together in a wide arc to chest level, then sweep them back up and together. Lower slowly and stop at a comfortable stretch.',
    'db-squeeze-press': 'Lie flat on a bench and hold two dumbbells together over the chest, palms facing each other, pressing the dumbbells hard into each other. Keep squeezing them together as you lower both to the chest and press them back up. Never let the dumbbells separate during the set.',
    'db-pullover': 'Lie across or along a bench holding one dumbbell with both hands over the chest, hands cupping the top end, elbows slightly bent. Lower the dumbbell back behind your head in an arc until the arms are in line with the torso, then pull it back over the chest. Keep the hips down and the elbow bend fixed.',
    'cable-fly': 'Set both pulleys at chest height, hold a D-handle in each hand and step forward into a split stance with arms out wide and elbows slightly bent. Bring both handles together in front of the chest in a hugging arc, then let them return slowly until you feel a stretch. Keep the elbow bend fixed and the chest up.',
    'cable-fly-high-low': 'Set both pulleys above head height, hold a D-handle in each hand and step forward into a split stance, arms out wide and slightly bent. Sweep both handles down and together until they meet in front of your hips, then return slowly. Lean forward slightly and keep the elbow bend fixed.',
    'cable-fly-low-high': 'Set both pulleys at the lowest position, hold a D-handle in each hand and step forward, arms down by your sides with palms facing forward and elbows slightly bent. Sweep both handles up and together until they meet at upper-chest height, then lower slowly. Lead with the hands, not the shoulders — don’t shrug.',
    'cable-chest-press': 'Set both pulleys at chest height, face away from the machine with a D-handle in each hand at chest level, and stand in a split stance. Press both handles forward together until the arms are straight, then let them come back slowly to the chest. Brace your core so the cables don’t pull you backward.',
    'cable-decline-press': 'Set one pulley above head height, face away from it holding the handle at chest level in one hand, in a split stance. Press the handle forward and down toward the opposite hip until the arm is straight, then return slowly. Do all reps with one arm, then switch; the rep target is per arm.',
    'cable-crossover-bench': 'Place a flat bench between two low pulleys, lie on it holding a D-handle in each hand above the chest, palms facing each other, elbows slightly bent. Open both arms together in a wide arc to chest level, then bring the handles back together over the chest. The cables keep tension on the chest even at the top.',
    'pushup': 'Start in a high plank with hands slightly wider than the shoulders and the body in a straight line from head to heels. Bend both elbows (about 45° from the body) to lower the chest to a fist from the floor, then press back up to straight arms. Keep the hips from sagging or piking.',
    'incline-pushup': 'Place both hands on a bench edge slightly wider than the shoulders and walk the feet back into a straight-body plank. Lower the chest to the bench edge by bending both elbows, then press back up. The higher the surface, the easier the push-up.',
    'decline-pushup': 'Put both feet on a bench behind you and your hands on the floor slightly wider than the shoulders, body straight. Lower your chest toward the floor by bending both elbows, then press back up. Keep the hips in line — don’t let them sag or pike.',
    'wide-pushup': 'Start in a high plank with hands about 1.5× shoulder width apart, fingers turned slightly out, body straight. Lower the chest toward the floor by bending both elbows, then press back up to straight arms. Go only as low as the shoulders feel comfortable.',
    'archer-pushup': 'Start in a plank with the hands very wide. Lower toward one hand while the other arm straightens out to the side, then press back up to the centre; next rep, lower toward the other hand. Alternate sides each rep — each lowering counts as one rep.',
    'mb-pushup': 'Get into a push-up position with one hand on a medicine ball and the other on the floor, body straight. Lower the chest and press back up while keeping the ball steady. Do all reps with that hand on the ball, then switch hands; the rep target is per side.',
    'chest-dip': 'Grip the parallel bars, press up to straight arms and lean your torso forward about 30°, knees bent. Lower by bending the elbows until the upper arms are about level with the bars, then press back up. Keep the forward lean throughout — that is what makes it a chest dip.',
    'mb-chest-pass': 'Stand facing a solid wall or partner, feet shoulder-width, holding a medicine ball at the chest with both hands. Explosively push the ball straight out with both arms, catch it on the rebound with soft elbows, and bring it back to the chest. Each throw is one rep.',
    'bb-bench-press': 'Lie on a flat bench under a racked barbell, eyes under the bar, feet flat on the floor. Grip slightly wider than the shoulders, unrack, lower the bar under control to the mid-chest, then press it back up to straight arms. Keep the shoulder blades pinched together; use a spotter or safety arms for heavy sets.',
    'bb-incline-press': 'Lie on a 30–45° incline bench under a racked barbell. Grip slightly wider than the shoulders, unrack, lower the bar to the upper chest just below the collarbones, then press it straight back up. Keep the feet planted and the upper back tight; use a spotter or safeties.',
    'bb-decline-press': 'Lie on a decline bench with the legs hooked under the pads, head lower than the hips. Grip the bar a little wider than the shoulders, lower it to the lower chest and press it back up. Use a rack and a spotter: the bar is hard to dump safely at this angle.',
    'machine-chest-press': 'Adjust the seat so the handles line up with the middle of your chest, sit back with the shoulder blades against the pad and grip both handles. Press both handles forward together until the arms are straight, then return slowly without letting the weight stack touch down.',
    'pec-deck': 'Adjust the seat so the handles or pads are at chest height, sit with your back against the pad and hold both handles with elbows slightly bent. Bring both arms together in front of the chest in a hugging motion, squeeze, then open slowly to a comfortable stretch.',
    'reverse-grip-db-press': 'Lie flat on a bench holding the dumbbells at chest level with an underhand grip (palms facing your head) and elbows tucked close to the body. Press both dumbbells up together over the chest, then lower slowly. The reverse grip shifts work toward the upper chest; use lighter weights than your normal press.',

    /* Back */
    'pullup': 'Hang from a pull-up bar with an overhand grip (palms facing away) slightly wider than the shoulders, arms straight. Pull yourself up until your chin is over the bar, then lower all the way to straight arms. Start each rep by pulling the shoulders down; no swinging.',
    'chinup': 'Hang from a pull-up bar with an underhand grip (palms facing you) about shoulder-width, arms straight. Pull up until your chin clears the bar, then lower to a full hang. Keep the body still and drive the elbows down toward your ribs.',
    'neutral-pullup': 'Hang from parallel handles with palms facing each other, arms straight. Pull up until your chin is over the handles, then lower to a full hang. Keep the chest up and avoid kicking the legs.',
    'pullup-negative': 'Jump or step up so your chin is over the bar, gripping it overhand. Lower yourself as slowly as you can — about 4–5 seconds — until the arms are straight, then step back up for the next rep. Each slow lowering is one rep.',
    'lat-pulldown': 'Sit at the lat pulldown with thighs under the pads and grip the bar overhand slightly wider than the shoulders. Pull the bar down to your upper chest while leaning back slightly, then let it rise slowly until the arms are straight. Drive the elbows down to your sides; don’t yank with the lower back.',
    'close-grip-pulldown': 'Attach a close-grip (V or neutral) handle, sit with thighs under the pads and hold the handle with palms facing each other. Pull the handle down to your upper chest, elbows close to the body, then let it rise until the arms are straight. Keep the chest up and avoid swinging.',
    'wide-grip-pulldown': 'Sit at the lat pulldown and grip the long bar overhand with hands well outside shoulder width. Pull the bar down to the top of the chest, then let it rise slowly until the arms are straight. Keep the torso nearly upright and pull with the elbows, not the hands.',
    'single-arm-pulldown': 'Attach a D-handle to a high pulley, kneel or sit facing it and grab the handle with one hand, arm straight overhead. Pull the elbow down to your side until the handle reaches your shoulder, then let the arm extend back up slowly. Do all reps with one arm, then switch; the rep target is per arm.',
    'straight-arm-pulldown': 'Attach a straight bar or rope to a high pulley, step back, hinge forward slightly and hold it at head height with straight arms. Keeping the elbows almost locked, sweep the bar down in an arc to your thighs, then let it rise slowly back to head height. The arms stay straight the whole time.',
    'seated-cable-row': 'Sit at the cable row with feet on the platform, knees slightly bent, holding a close-grip handle with straight arms and a tall back. Pull the handle to your lower ribs, squeezing the shoulder blades together, then let the arms straighten slowly. Keep the torso still — don’t rock back and forth.',
    'wide-cable-row': 'Attach a long bar to the seated row, sit tall with feet on the platform and grip the bar overhand, wider than the shoulders. Pull the bar to your lower chest with the elbows flaring out about 45°, squeeze the shoulder blades together, then return slowly to straight arms. Keep the torso upright.',
    'single-arm-cable-row': 'Set a pulley at chest or waist height with a D-handle, stand or sit facing it in a staggered stance and hold the handle in one hand with a straight arm. Row the handle to your side, elbow close to the body, then extend slowly. Do all reps with one arm, then switch; the rep target is per arm.',
    'db-row': 'Put one knee and the same-side hand on a flat bench, back flat and parallel to the floor, and hold a dumbbell in the other hand with the arm hanging straight. Row the dumbbell up to your hip, elbow close to the body, then lower until the arm is straight. Do all reps on one side, then switch; the rep target is per arm.',
    'chest-supported-row': 'Set a bench to about 30° and lie face-down on it, chest on the pad, a dumbbell in each hand hanging straight down. Row both dumbbells up together until the elbows pass the torso, squeeze the shoulder blades, then lower slowly. Keep the chest on the pad — zero lower-back load.',
    'db-bent-row': 'Stand holding a dumbbell in each hand, bend the knees slightly and hinge forward at the hips until the torso is at about 45°, back flat and arms hanging straight. Row both dumbbells up together toward your hips, then lower until the arms are straight. Keep the back flat and the torso angle fixed.',
    'kroc-row': 'Brace one hand on a bench or rack, feet staggered, and hold a heavy dumbbell in the other hand. Row the dumbbell to your hip for high reps (15–20), allowing a little body movement near the end of the set, then lower to a full stretch. Do all reps on one side, then switch; the rep target is per arm.',
    'renegade-row': 'Get into a high plank with hands on two dumbbells (handles parallel), feet wider than hip-width. Row one dumbbell to your hip while bracing on the other, put it down, then row with the other arm. Alternate arms; one row with each arm = one rep. Keep the hips square to the floor.',
    'inverted-row': 'Set rings or a suspension trainer about waist height, hang underneath holding one handle in each hand, arms straight and the body straight from head to heels, heels on the floor. Pull with both arms until your chest reaches the hands, squeeze the shoulder blades, then lower to straight arms. Walk the feet forward to make it easier.',
    'db-shrug': 'Stand tall holding a dumbbell in each hand at your sides, palms facing in, arms straight. Shrug both shoulders straight up toward your ears, pause for a second, then lower slowly. Don’t roll the shoulders or bend the elbows.',
    'bb-shrug': 'Stand tall holding a barbell at your thighs with an overhand grip just outside the hips, arms straight. Shrug both shoulders straight up toward your ears, pause for a second, then lower slowly. Keep the arms straight and don’t roll the shoulders.',
    'incline-db-shrug': 'Set a bench to about 30–45° and lie face-down on it, a dumbbell in each hand hanging straight down. Shrug both shoulders up and back toward your ears, squeeze for a second, then lower slowly. Keep the arms straight — the elbows don’t bend.',
    'cable-shrug': 'Stand between two low pulleys with a D-handle in each hand (or face one low pulley holding a straight bar), arms straight. Shrug the shoulders straight up toward your ears, pause, then lower slowly. Keep the arms straight and the head still.',
    'bb-row': 'Stand with feet hip-width, hold a barbell with an overhand grip just outside the knees, then hinge forward until the torso is at about 45°, back flat. Pull the bar to your lower ribs, then lower until the arms are straight. Keep the torso angle fixed — no jerking the weight up.',
    'deadlift': 'Stand with feet hip-width, mid-foot under the bar, and grip the bar just outside the legs. Brace, push the floor away and stand up with the bar close to your legs until the hips and knees lock out, then lower it back to the floor along the same path. Keep the back flat from start to finish.',
    'romanian-deadlift': 'Stand holding a barbell at the hips with an overhand grip, knees slightly bent. Push the hips back and slide the bar down the front of your legs until you feel a strong hamstring stretch (about mid-shin), then drive the hips forward to stand. The back stays flat and the knees barely move.',
    'db-rdl': 'Stand holding a dumbbell in each hand in front of the thighs, knees slightly bent. Push the hips back and lower both dumbbells along the front of your legs until you feel a hamstring stretch, then squeeze the glutes to stand back up. Keep the back flat and the dumbbells close to the legs.',
    'single-leg-rdl': 'Stand on one leg holding a dumbbell in the opposite hand, standing knee slightly bent. Hinge forward at the hip as the free leg extends straight behind you, lowering the dumbbell toward the floor, then return to standing. Do all reps on one leg, then switch; the rep target is per leg. Keep the hips level.',
    'back-extension': 'Set the back-extension bench so the pad sits just below the hip bones and hook the ankles under the foot pads. Cross your arms on the chest, lower the torso forward until you feel a hamstring stretch, then raise it until the body is in a straight line — not past. Hold a weight plate to the chest to add load.',
    'superman-hold': 'Lie face down with arms stretched overhead and legs straight. Lift the arms, chest and legs off the floor at the same time and hold that position for the target time. Keep the neck long — look at the floor, not forward.',
    'bird-dog': 'Start on hands and knees, hands under the shoulders and knees under the hips. Extend the right arm forward and the left leg back until both are level with your back, pause, return, then do the left arm and right leg. One rep = both sides. Keep the hips square and the back flat.',

    /* Shoulders */
    'db-shoulder-press': 'Sit on a bench with an upright back, a dumbbell in each hand at shoulder height, palms facing forward. Press both dumbbells overhead together until the arms are straight, then lower them back to shoulder height. Keep the lower back against the pad and don’t clank the dumbbells at the top.',
    'standing-db-press': 'Stand with feet hip-width holding a dumbbell in each hand at shoulder height, palms facing forward. Press both dumbbells overhead together until the arms are straight, then lower to the shoulders. Squeeze the glutes and brace your abs so you don’t lean back.',
    'arnold-press': 'Sit upright holding the dumbbells in front of the shoulders with palms facing you, as at the top of a curl. Press both dumbbells overhead while rotating the palms to face forward, then reverse the rotation as you lower them back to the start. Both arms move together.',
    'single-arm-cable-press': 'Set a pulley at the lowest position, kneel on the knee nearest the machine with the other foot forward, and hold the handle at shoulder height in the hand nearest the cable. Press the handle up and slightly forward until the arm is straight, then lower slowly. Do all reps with one arm, then switch; the rep target is per arm.',
    'pike-pushup': 'Start in a push-up position, then walk the feet in and raise the hips high so the body forms an upside-down V, hands shoulder-width. Bend the elbows to lower the top of your head toward the floor just in front of the hands, then press back up. Keep the hips high throughout.',
    'handstand-pushup': 'Kick up into a handstand with your back to a wall, hands shoulder-width about a hand-length from the wall, arms straight. Lower the head under control until it lightly touches the floor (use a cushion), then press back up to straight arms. Keep the core tight so the back doesn’t arch.',
    'machine-shoulder-press': 'Adjust the seat so the handles start at shoulder height, sit with your back against the pad and grip both handles. Press both handles overhead until the arms are straight, then lower slowly to shoulder height. Don’t let the weight stack rest between reps.',
    'db-lateral-raise': 'Stand holding a dumbbell in each hand at your sides, palms facing in, elbows slightly bent. Raise both arms out to the sides together until they reach shoulder height, then lower slowly. Lead with the elbows and don’t shrug or swing.',
    'cable-lateral-raise': 'Set a pulley at the lowest position, stand side-on to the machine and hold the handle in the far hand so the cable crosses in front of your body. Raise the arm out to the side up to shoulder height, then lower slowly. Do all reps with one arm, then turn around and switch; the rep target is per arm.',
    'lean-away-lateral': 'Hold a sturdy post with one hand, feet close to it, and lean your body away so the arm holding the post is straight. Holding a dumbbell in the free hand, raise it out to the side to shoulder height, then lower slowly. Do all reps with one arm, then switch sides; the rep target is per arm.',
    'seated-lateral-raise': 'Sit tall on the end of a bench with a dumbbell in each hand at your sides, palms in, elbows slightly bent. Raise both arms out to the sides together to shoulder height, then lower slowly. Sitting removes leg drive, so use a lighter weight than standing.',
    'db-upright-row': 'Stand holding a dumbbell in each hand in front of your thighs, palms facing you. Pull both dumbbells straight up along the body until the elbows reach about shoulder height, elbows leading and higher than the hands, then lower slowly. Stop at shoulder height if the shoulders pinch.',
    'cable-upright-row': 'Attach a straight bar or rope to the lowest pulley, stand close and hold it in front of your thighs with an overhand grip. Pull it straight up toward your chest until the elbows reach about shoulder height, elbows above the hands, then lower slowly. Keep the bar close to your body.',
    'db-front-raise': 'Stand holding a dumbbell in each hand in front of your thighs, palms facing your legs. Raise both arms straight in front of you together to shoulder height, then lower slowly. Keep a slight bend in the elbows and don’t lean back to swing the weights.',
    'cable-front-raise': 'Stand facing away from a low pulley with the cable running between your legs, holding a straight bar or rope with both hands in front of your thighs. Raise it straight in front of you to shoulder height with the arms nearly straight, then lower slowly. Keep the torso still.',
    'mb-front-raise': 'Stand holding a medicine ball with both hands in front of your thighs, arms nearly straight. Raise the ball straight in front of you to shoulder height, then lower it slowly. Brace the core so your back doesn’t arch.',
    'db-rear-delt-fly': 'Stand holding a dumbbell in each hand, hinge forward at the hips until the torso is nearly parallel to the floor, arms hanging with palms facing each other. Raise both arms out to the sides together until they are level with the shoulders, elbows slightly bent, then lower slowly. Keep the torso still and don’t swing.',
    'incline-rear-delt-fly': 'Set a bench to about 30° and lie face-down on it, a light dumbbell in each hand hanging straight down, palms facing each other. Raise both arms out to the sides in a wide arc to shoulder level, elbows slightly bent, then lower slowly. The bench stops you from using momentum.',
    'cable-reverse-fly': 'Set two pulleys at shoulder height and cross the cables: hold the left handle in your right hand and the right handle in your left, arms straight out in front. Pull both arms out and back to the sides in a wide arc until they are in line with your shoulders, then return slowly. Keep the elbows slightly bent.',
    'face-pull': 'Attach a rope to a pulley at upper-chest to face height and hold both ends with palms facing in (thumbs pointing back toward you). Pull the rope toward your face, separating the ends so your hands finish beside your ears with elbows high, then return slowly. Squeeze the shoulder blades together at the end.',
    'incline-y-raise': 'Lie face-down on a bench set to about 30°, a light dumbbell in each hand hanging down, thumbs pointing up. Raise both arms forward and up into a Y shape until they are in line with your body, then lower slowly. Use light weights and keep the shoulders down away from the ears.',

    /* Biceps */
    'db-curl': 'Stand holding a dumbbell in each hand at your sides, palms facing forward. Curl both dumbbells up together toward the shoulders, then lower until the arms are fully straight. Keep the elbows pinned to your sides and don’t swing the body.',
    'alt-db-curl': 'Stand holding a dumbbell in each hand at your sides, palms facing forward. Curl one dumbbell up to the shoulder and lower it, then curl the other — the arms take turns. Count reps per arm (8 left + 8 right = a set of 8). Keep the resting arm straight and the elbows still.',
    'hammer-curl': 'Stand holding a dumbbell in each hand at your sides, palms facing each other (like holding hammers). Curl both dumbbells up together, keeping the palms facing in, then lower until the arms are straight. Keep the elbows tight to your sides.',
    'cross-body-hammer': 'Stand holding a dumbbell in each hand at your sides, palms facing in. Curl one dumbbell up and across the body toward the opposite shoulder, lower it, then do the other arm. Alternate arms and count reps per arm. Keep the palms facing in the whole time.',
    'cable-rope-hammer': 'Attach a rope to the lowest pulley, stand facing the machine and hold one end in each hand with palms facing each other. Curl the rope up toward your shoulders with both arms together, keeping the elbows at your sides, then lower slowly. Don’t lean back.',
    'incline-db-curl': 'Set a bench to about 45–60° and sit back against it, a dumbbell in each hand hanging straight down behind the line of your body, palms forward. Curl both dumbbells up together without letting the elbows move forward, then lower to a full stretch. Use lighter weights than a standing curl.',
    'bayesian-curl': 'Set a pulley at the lowest position, hold the handle in one hand and step forward facing away from the machine so the arm is pulled slightly behind your body. Curl the handle up toward the shoulder while keeping the upper arm still, then lower to a full stretch. Do all reps with one arm, then switch; the rep target is per arm.',
    'concentration-curl': 'Sit on the end of a bench, feet wide, and brace the back of one upper arm against the inside of the same-side thigh, dumbbell hanging down. Curl the dumbbell up toward the shoulder, squeeze, then lower until the arm is straight. Do all reps with one arm, then switch; the rep target is per arm.',
    'db-preacher-curl': 'Set a bench to a steep incline, stand or kneel behind it and drape the back of one upper arm over the top of the backrest, holding a dumbbell. Curl it up toward the shoulder, then lower until the arm is almost straight. Do all reps with one arm, then switch; the rep target is per arm. Don’t let the shoulder lift off the pad.',
    'spider-curl': 'Set a bench to about 45° and lie chest-down on it, arms hanging straight down toward the floor with a dumbbell in each hand, palms forward. Curl both dumbbells up together without moving the upper arms, squeeze at the top, then lower slowly.',
    'cable-curl': 'Attach a straight or EZ bar to the lowest pulley, stand facing the machine and hold the bar underhand at shoulder width, arms straight. Curl the bar up toward your chest with the elbows pinned to your sides, then lower slowly until the arms are straight.',
    'high-cable-curl': 'Set both pulleys at shoulder height or higher, stand in the middle and hold a D-handle in each hand with the arms straight out to the sides, palms up. Curl both handles toward your ears together, keeping the upper arms level, then extend slowly. Only the forearms move.',
    'zottman-curl': 'Stand with a dumbbell in each hand, palms facing forward. Curl both dumbbells up together, rotate the palms to face down at the top, lower slowly with the palms down, then rotate back to palms up at the bottom. Each up-and-down is one rep.',
    'chinup-iso-hold': 'Grip a pull-up bar underhand (palms facing you) at shoulder width, jump or pull up until your chin is over the bar, and hold that top position for the target time. Keep the elbows bent and tight to your sides and the shoulders down. Lower slowly when the time is up.',
    'bb-curl': 'Stand holding a barbell with an underhand grip at shoulder width, arms straight against the thighs. Curl the bar up toward your shoulders, keeping the elbows at your sides, then lower slowly until the arms are straight. Don’t lean back to lift it.',
    'ez-bar-curl': 'Stand holding an EZ bar on the angled inner grips, palms facing up and slightly in, arms straight. Curl the bar up toward your shoulders with the elbows fixed at your sides, then lower slowly to straight arms. The angled grip is easier on the wrists than a straight bar.',

    /* Triceps */
    'cable-pushdown': 'Attach a straight or angled bar to a high pulley, stand facing it and grip the bar overhand with the elbows bent at your sides. Push the bar down until the arms are straight, then let it rise until the forearms are about parallel to the floor. Keep the elbows pinned to your sides.',
    'rope-pushdown': 'Attach a rope to a high pulley and hold one end in each hand, palms facing each other, elbows at your sides. Push the rope down and spread the ends apart at the bottom until the arms are straight, then let it rise slowly. Only the forearms move.',
    'single-arm-pushdown': 'Attach a D-handle to a high pulley, stand facing it and hold the handle in one hand with the elbow bent at your side. Push the handle down until the arm is straight, then let it rise slowly. Do all reps with one arm, then switch; the rep target is per arm.',
    'overhead-cable-ext': 'Attach a rope to a pulley at about head height, face away from the machine holding the rope behind your head with both hands, step forward into a split stance and lean forward slightly. Extend both arms forward and up until they are straight, then bend the elbows to return. Keep the elbows pointing forward and close together.',
    'db-overhead-ext': 'Sit or stand holding one dumbbell with both hands cupped under the top end, arms straight overhead. Bend the elbows to lower the dumbbell behind your head, then straighten the arms back up. Keep the elbows pointing up and close to your head.',
    'db-skullcrusher': 'Lie flat on a bench with a dumbbell in each hand held straight above the chest, palms facing each other. Bend only the elbows to lower both dumbbells beside your head, then straighten the arms back up. Keep the upper arms still and pointing at the ceiling.',
    'db-kickback': 'Hinge forward with a flat back (or brace one hand and knee on a bench), a dumbbell in each hand, upper arms tight to your sides and parallel to the floor, elbows bent at 90°. Straighten both arms back until they are fully extended, then bend back to 90°. Only the forearms move. If you brace on a bench, do one arm at a time and the reps are per arm.',
    'cable-kickback': 'Attach a D-handle (or just the cable) to a low pulley, hinge forward facing the machine and hold it in one hand with the upper arm against your side, elbow bent. Straighten the arm back until it is fully extended, then return slowly. Do all reps with one arm, then switch; the rep target is per arm.',
    'tate-press': 'Lie flat on a bench holding the dumbbells straight above the chest, palms facing your feet. Bend the elbows outward so the dumbbells tip in and lower until their inner ends touch your chest, then press back up by straightening the arms. Both arms move together; keep the upper arms still.',
    'close-grip-db-press': 'Lie flat on a bench holding the dumbbells together above the chest, palms facing each other. Lower both dumbbells to your mid-chest with the elbows tucked close to the body, then press back up, keeping the dumbbells touching. The narrow, tucked position puts the triceps to work.',
    'diamond-pushup': 'Get into a plank and place the hands together under the chest so the thumbs and index fingers form a diamond. Lower the chest toward the hands with the elbows close to the body, then press back up. Drop to the knees if you can’t keep the body straight.',
    'bench-dip': 'Sit on the edge of a bench, hands gripping the edge beside the hips, then slide the hips off with the legs extended (or knees bent to make it easier). Bend the elbows straight back to lower the hips until the upper arms are about parallel to the floor, then press back up. Keep the hips close to the bench.',
    'triceps-dip': 'Grip parallel bars and press up to straight arms, body upright and legs under you. Bend the elbows to lower until the upper arms are about parallel to the floor, then press back up to straight arms. Keep the torso upright and the elbows pointing back — not flared out.',
    'ez-skullcrusher': 'Lie flat on a bench holding an EZ bar on the angled grips with the arms straight above the chest. Bend only the elbows to lower the bar toward your forehead, then straighten the arms back up. Keep the upper arms still and the elbows pointing at the ceiling.',
    'cg-bench-press': 'Lie on a flat bench under a racked barbell and grip it with hands about shoulder-width apart. Lower the bar to the lower chest with the elbows tucked close to the body, then press it back up to straight arms. Don’t grip too narrowly — it strains the wrists. Use a spotter or safeties.',

    /* Forearms */
    'db-wrist-curl': 'Sit on a bench with your forearms resting on your thighs, palms up, holding a dumbbell in each hand with the wrists just past the knees. Let the dumbbells roll down toward your fingertips, then curl the wrists up as high as possible. Both wrists move together; only the hands move.',
    'reverse-wrist-curl': 'Sit on a bench with your forearms on your thighs, palms facing down, a light dumbbell in each hand, wrists just past the knees. Lift the backs of the hands up as high as you can by bending the wrists, then lower slowly. Both wrists move together; keep the forearms on the thighs.',
    'db-reverse-curl': 'Stand holding a dumbbell in each hand at your sides with an overhand grip (palms facing back). Curl both dumbbells up toward the shoulders, keeping the palms facing down, then lower slowly. Keep the elbows tucked and the wrists straight.',
    'farmers-carry': 'Stand tall holding a heavy dumbbell in each hand at your sides. Walk forward with short, steady steps for the target time (turn around if you run out of space). Keep the shoulders back and level and don’t let the weights swing.',
    'dead-hang': 'Grab a pull-up bar with an overhand grip, shoulder-width apart, and hang with straight arms and your feet off the floor. Hold for the target time, breathing steadily. Keep a light tension in the shoulders rather than sagging completely.',

    /* Legs */
    'goblet-squat': 'Hold one dumbbell vertically against your chest with both hands cupping the top end, feet shoulder-width, toes slightly out. Squat down by bending the knees and hips until the thighs are at least parallel to the floor, then stand back up. Keep the chest up and the knees tracking over the toes.',
    'heel-elevated-goblet': 'Stand with both heels on a small plate or wedge, toes on the floor, holding a dumbbell against your chest with both hands. Squat straight down, letting the knees travel forward, as deep as you can with an upright torso, then stand. The raised heels shift the work toward the quads.',
    'db-front-squat': 'Hold a dumbbell in each hand resting on the front of the shoulders, elbows pointing forward, feet shoulder-width. Squat down until the thighs are at least parallel to the floor, then stand back up; both dumbbells stay on the shoulders the whole set. Keep the elbows up and the torso upright.',
    'db-squat': 'Stand with feet shoulder-width, holding a dumbbell in each hand at your sides with the arms straight. Sit down and back until the thighs are about parallel to the floor, then drive up through the whole foot. Both dumbbells just hang straight at your sides — keep the chest up.',
    'db-sumo-squat': 'Stand with feet wider than shoulder-width, toes turned out about 45°, holding one dumbbell vertically with both hands so it hangs between your legs. Squat straight down, pushing the knees out over the toes, then stand back up. Keep the torso upright.',
    'bulgarian-split-squat': 'Stand about two feet in front of a bench, facing away, and rest the top of your rear foot on it, holding a dumbbell in each hand at your sides (both just hang there). Lower straight down until the back knee nearly touches the floor, then drive up through the front heel. Do all reps on one leg, then switch; the rep target is per leg.',
    'db-reverse-lunge': 'Stand holding a dumbbell in each hand at your sides. Step one foot back and lower until both knees are bent about 90°, then push through the front foot to return to standing. Either alternate legs or do all reps on one leg first; the rep target is per leg either way.',
    'db-walking-lunge': 'Hold a dumbbell in each hand at your sides. Step forward into a lunge until the back knee nearly touches the floor, then push off and step straight through into the next lunge with the other leg. Legs alternate with every step; each step counts as one rep. Keep the torso tall.',
    'db-step-up': 'Stand facing a sturdy bench holding a dumbbell in each hand at your sides (both just hang there). Place one foot fully on the bench and drive through that heel to step up until the leg is straight, then step back down with the same leg leading. Do all reps on one leg, then switch; the rep target is per leg. Don’t push off the back foot.',
    'lateral-lunge': 'Stand with feet together holding a dumbbell in each hand (or one at the chest). Take a big step out to one side and sit the hips back over that bent knee while the other leg stays straight, then push back to standing. Alternate sides; one rep = one lunge to each side.',
    'cossack-squat': 'Stand with feet very wide, toes slightly out. Shift your weight to one side and squat deeply over that leg while the other leg stays straight with the toes pointing up, then shift across to the other side. One rep = one squat to each side.',
    'sissy-squat': 'Stand holding a support lightly with one hand, rise onto the balls of your feet. Push the knees forward and lean the body back in a straight line from knees to head, lowering as far as you control, then return. Both legs work together. Hold a dumbbell to the chest to progress.',
    'wall-sit': 'Stand with your back against a wall and slide down until the hips and knees are bent at 90°, thighs parallel to the floor, feet flat. Hold for the target time with your back flat on the wall. Don’t rest your hands on your thighs.',
    'jump-squat': 'Stand with feet shoulder-width. Squat to about parallel, then jump straight up as high as you can using both legs, landing softly through the balls of the feet and sinking straight into the next squat. Each jump is one rep.',
    'db-hip-thrust': 'Sit on the floor with your upper back against the side of a bench, knees bent, feet flat, and a dumbbell resting across your hips (hold it in place). Drive through the heels to lift the hips until the body is flat from shoulders to knees, squeeze the glutes, then lower. Keep the chin tucked.',
    'glute-bridge': 'Lie on your back with knees bent and feet flat, hip-width apart. Drive through both heels to lift the hips until the body is in a straight line from shoulders to knees, squeeze the glutes, then lower. Don’t arch the lower back at the top.',
    'single-leg-glute-bridge': 'Lie on your back with one foot planted and the other leg straight in the air (or knee pulled in). Bridge up through the planted heel until the hips are in line with the shoulders and knee, then lower. Do all reps on one leg, then switch; the rep target is per leg. Keep the hips level.',
    'cable-pull-through': 'Attach a rope to the lowest pulley, face away from the machine and hold the rope between your legs with both hands. Walk forward, then hinge at the hips so your hands go back between your legs, and squeeze the glutes to stand tall. The arms stay straight — the hips do the work.',
    'db-leg-curl': 'Lie face-down on a flat bench with the knees just past the end, and have a dumbbell placed between your feet (squeeze it with both feet). Curl the heels toward your glutes, then lower slowly until the legs are nearly straight. Both legs work together; use a light weight and keep the hips on the bench.',
    'slider-leg-curl': 'Lie on your back on a smooth floor with heels on towels or sliders, knees bent. Lift the hips into a bridge, slide both heels out until the legs are nearly straight, then curl them back toward your glutes while keeping the hips up. Both legs move together.',
    'nordic-curl': 'Kneel on a pad with your ankles anchored under a sturdy couch, bar or a partner’s hands, body upright. Slowly lean forward as far as you can control with the hips straight, catch yourself with your hands, then push off and pull back up with the hamstrings. Keep the body straight from knees to head.',
    'db-calf-raise': 'Stand holding a dumbbell in each hand, balls of the feet on a step or flat on the floor. Rise up onto your toes as high as possible, pause, then lower slowly until the heels drop below the step. Both legs work together; don’t bounce.',
    'single-leg-calf-raise': 'Stand on one foot on the floor or a step, holding something for balance if needed. Rise up onto the ball of the foot as high as possible, pause, then lower slowly. Do all reps on one leg, then switch; the rep target is per leg.',
    'seated-db-calf-raise': 'Sit on a bench with the balls of your feet on a plate or step and a dumbbell resting on each knee. Lift the heels as high as possible, pause, then lower slowly to a full stretch. Both legs work together.',
    'copenhagen-plank': 'Lie on your side next to a bench, prop up on your forearm and rest the top leg on the bench (the inside of the knee or ankle). Lift the hips so the body is straight, letting the bottom leg hang below the bench, and hold. Hold the target time on one side, then switch; the time target is per side.',
    'cable-glute-kickback': 'Attach an ankle strap to the lowest pulley and around one ankle, face the machine and hold it for support. Kick the strapped leg straight back with the knee nearly straight, squeeze the glute, then return slowly. Do all reps on one leg, then switch; the rep target is per leg.',
    'cable-leg-curl': 'Attach an ankle strap to the lowest pulley and around one ankle, face the machine and hold it for support. Keeping the thigh still, curl the heel up toward your glute, then lower slowly. Do all reps on one leg, then switch; the rep target is per leg.',
    'cable-hip-adduction': 'Attach an ankle strap to the lowest pulley and around the ankle nearest the machine, stand side-on and hold it for support. Sweep that leg across in front of the standing leg, then let it return slowly. Do all reps on one leg, then turn around and switch; the rep target is per leg.',
    'bb-back-squat': 'Set the bar in a rack at shoulder height, step under it so it rests on your upper back, unrack and stand with feet shoulder-width. Squat down until the hip crease is at or below the knee, then drive back up through the whole foot. Keep the chest up and use safety arms for heavy sets.',
    'leg-press': 'Sit in the leg press with your back flat on the pad and both feet shoulder-width on the platform. Release the safeties, lower the platform by bending the knees until they reach about 90°, then press back up without locking the knees. Keep the lower back on the pad.',
    'leg-extension': 'Sit in the leg-extension machine with the pad on the front of your ankles and the knees lined up with the machine’s pivot. Straighten both legs until they are fully extended, squeeze, then lower slowly. Hold the handles and keep your hips in the seat.',
    'machine-leg-curl': 'Lie face-down on the leg-curl machine with the pad just above your heels and the knees just off the edge of the bench. Curl both heels toward your glutes, then lower slowly to nearly straight. Keep the hips pressed into the pad.',
    'kb-swing': 'Stand with feet a little wider than the hips, kettlebell on the floor in front of you. Hike it back between your legs with both hands, then snap the hips forward to swing it up to chest height with straight arms, and let it fall back between the legs. It is a hip hinge, not a squat or an arm lift. Each swing is one rep.',

    /* Core */
    'plank': 'Rest on your forearms with elbows under the shoulders and legs straight behind you on the toes. Hold the body in one straight line from head to heels for the target time. Squeeze the glutes and keep the ribs down so the lower back doesn’t sag.',
    'side-plank': 'Lie on one side, prop up on the forearm with the elbow under the shoulder and feet stacked. Lift the hips so the body forms a straight line and hold for the target time. Hold on one side, then switch; the time target is per side.',
    'dead-bug': 'Lie on your back with arms reaching up to the ceiling and hips and knees bent at 90°. Slowly lower the right arm overhead and the left leg toward the floor, return, then do the left arm and right leg. One rep = both sides. Keep the lower back pressed into the floor.',
    'hollow-hold': 'Lie on your back, press the lower back into the floor, then lift the shoulders and legs off the floor with arms stretched overhead, forming a shallow banana shape. Hold for the target time. Bend the knees or bring the arms forward to make it easier.',
    'ab-wheel': 'Kneel on a mat holding the ab wheel with both hands under your shoulders. Roll the wheel forward slowly, letting the hips follow, until the body is nearly straight, then pull it back to the knees using your abs. Only go as far as you can without the lower back sagging.',
    'hanging-knee-raise': 'Hang from a pull-up bar with straight arms and legs together. Raise both knees toward your chest by curling the hips up, then lower slowly to the start. Avoid swinging — pause at the bottom of each rep.',
    'hanging-leg-raise': 'Hang from a pull-up bar with straight arms. Keeping both legs straight and together, raise them up to at least hip height, then lower slowly. Don’t swing; pause briefly at the bottom of each rep.',
    'lying-leg-raise': 'Lie on your back with legs straight and hands under your hips if needed. Raise both legs together to vertical, then lower slowly until they hover just above the floor. Keep the lower back pressed down throughout.',
    'reverse-crunch': 'Lie on your back with knees bent at 90° and lifted, arms at your sides. Curl your hips off the floor, bringing both knees toward your chest together, then lower slowly until the hips touch down. Move with the abs — don’t swing the legs.',
    'cable-crunch': 'Attach a rope to a high pulley, kneel facing the machine and hold the rope ends beside your head. Crunch down by rounding your spine and bringing your elbows toward your thighs, then return slowly. Keep the hips still — the movement comes from the abs, not the arms.',
    'crunch': 'Lie on your back with knees bent and feet flat, hands lightly at your temples. Curl your head and shoulders off the floor toward your hips, pause, then lower. Don’t pull on your neck.',
    'mb-v-up': 'Lie flat holding a medicine ball overhead with straight arms and legs. Lift the arms and legs at the same time, reaching the ball to your shins or feet so the body forms a V, then lower under control. Each V is one rep.',
    'cable-woodchop': 'Set a pulley high, stand side-on to the machine and hold the handle with both hands above the near shoulder, feet wide. Pull it down and across your body to the opposite hip, rotating the torso and pivoting the back foot, then return slowly. Do all reps on one side, then switch; the rep target is per side.',
    'pallof-press': 'Set a pulley at chest height, stand side-on to the machine and hold the handle with both hands at your chest, feet shoulder-width. Press the handle straight out in front until the arms are straight, hold for a second without letting the cable twist you, then bring it back. Do all reps on one side, then switch; the rep target is per side.',
    'mb-russian-twist': 'Sit on the floor with knees bent, lean back about 45° and hold a medicine ball at your chest. Rotate your torso to touch the ball beside one hip, then rotate to the other side. Each touch counts as one rep. Turn from the ribs, not just the arms.',
    'mb-rotational-toss': 'Stand side-on to a solid wall about an arm’s length or more away, holding a medicine ball at your far hip. Rotate your hips and torso toward the wall and throw the ball against it, catch the rebound, and reset. Do all reps facing one way, then switch sides; the rep target is per side.',
    'bicycle-crunch': 'Lie on your back with hands at your temples and legs raised. Bring one elbow toward the opposite knee as the other leg straightens, then switch sides in a pedalling motion. Each side counts as one rep. Rotate through the ribs and don’t yank the neck.',
    'heel-taps': 'Lie on your back with knees bent, feet flat, and shoulders slightly lifted off the floor. Reach one hand down the side to tap that heel, then reach to the other side. Each tap counts as one rep; keep the shoulders up throughout.',
    'db-side-bend': 'Stand tall holding a dumbbell in one hand at your side. Bend sideways toward the dumbbell, then use the opposite side of your waist to pull yourself back upright. Do all reps on one side, then switch hands; the rep target is per side. Don’t lean forward or back.',
    'suitcase-carry': 'Hold one heavy dumbbell in one hand at your side, like a suitcase. Walk tall for the target time without leaning toward the weight, then switch hands and repeat; the time target is per side. Keep the shoulders level.',
    'mountain-climber': 'Start in a high plank with hands under the shoulders. Drive one knee toward your chest, then quickly switch legs, alternating in a running motion. Each knee drive counts as one rep. Keep the hips low and level.',
    'mb-slam': 'Stand with feet shoulder-width, holding a medicine ball (use a non-bouncing slam ball) overhead with both hands. Slam it down hard into the floor in front of you, bending the hips and knees, then pick it up and return overhead. Each slam is one rep.',

    /* Cardio */
    'outdoor-run': 'Run outdoors at an easy, conversational pace for the planned time or distance. Land with your feet under your hips and keep the shoulders relaxed. Log your total time and distance.',
    'interval-run': 'Warm up for about 5 minutes, then alternate hard and easy running — for example 1 minute hard, 2 minutes easy, 6–8 times — and finish with an easy cool-down. Hard means you can only say a few words. Log total time and distance.',
    'treadmill-run': 'Set the treadmill to an easy-to-moderate running speed with a 0–1% incline. Run upright with relaxed arms, not holding the rails, for the planned time. Log time and distance from the console.',
    'incline-walk': 'Set the treadmill to a steep incline (about 8–12%) and a brisk walking speed. Walk tall without holding the handrails for the planned time. Log time and distance from the console.',
    'rowing-machine': 'Strap your feet in, grab the handle and sit tall with knees bent. Each stroke: push with the legs, then lean back slightly, then pull the handle to your lower ribs; return in reverse — arms, body, then knees. Row at a steady pace for the planned time and log time and distance.',
    'stationary-bike': 'Adjust the seat so the knee is slightly bent at the bottom of the pedal stroke. Pedal at a steady pace and resistance for the planned time, sitting tall. Log time and distance from the console.',
    'jump-rope': 'Hold a handle in each hand with the rope behind you, elbows close to your sides. Turn the rope with your wrists and hop over it with both feet together, staying light on the balls of your feet. Keep going for the target time.',
    'burpee': 'From standing, squat and place your hands on the floor, jump both feet back into a plank, do one push-up, jump the feet back in, then jump up with arms overhead. That full sequence is one rep.',
    'jumping-jacks': 'Stand with feet together and arms at your sides. Jump the feet out wide while swinging the arms overhead, then jump back to the start. Keep a steady rhythm for the target time.',
    'high-knees': 'Run in place, driving each knee up to about hip height while pumping your arms. Stay on the balls of your feet and keep a quick rhythm for the target time.',
    'skater-jumps': 'Stand on one leg, then leap sideways to land softly on the other foot, swinging the trailing leg behind you. Leap back to the first side. Each landing counts as one rep.',
    'bear-crawl': 'Start on hands and toes with knees bent at 90° and hovering an inch off the floor, back flat. Crawl forward by moving the opposite hand and foot together, then crawl backward. Keep going for the target time with the knees low.',
    'db-thruster': 'Hold a dumbbell in each hand at your shoulders, feet shoulder-width. Squat down to about parallel, then drive up and, in one motion, press both dumbbells overhead to straight arms. Lower the weights to the shoulders as you drop into the next squat. Squat plus press = one rep.',
    'mb-wall-ball': 'Stand about an arm’s length from a wall holding a medicine ball at your chest with both hands. Squat down, then drive up and throw the ball to a target high on the wall, catch it as it comes down and sink straight into the next squat. Each throw is one rep.',
    'db-snatch': 'Stand with feet hip-width and a dumbbell on the floor between your feet. Hinge down, grab it with one hand and in one fast motion drive the hips forward to pull it straight overhead to a locked arm, then lower it. Switch hands each rep; each lift counts as one rep.',
    'squat-thrust': 'From standing, squat and place your hands on the floor, jump both feet back into a plank, jump them back in, then stand up. No push-up and no jump at the top — that sequence is one rep.',

    /* Bodyweight library */
    'close-grip-pushup': 'Start in a high plank with the hands just inside shoulder width and the body straight. Bend both elbows to lower the chest to an inch off the floor, elbows tucked close to your sides (about 20–30°), then press back up to straight arms.',
    'staggered-pushup': 'Get into a push-up position with one hand about a forearm-length ahead of the other. Do push-ups keeping the hands in that staggered position, then switch which hand is forward and do the same number. The rep target is per hand position.',
    'typewriter-pushup': 'Start in a plank with the hands very wide. Lower to the bottom, shift your chest across toward one hand and then the other while staying low, then press back up. One rep = lower, shift to both sides, press up. Keep the hips level as you slide.',
    'one-arm-pushup': 'Get into a plank with the feet wide, the working hand under your chest and the free hand behind your back. Lower until the chest is a fist from the floor and press back up, keeping the hips square. Do all reps on one arm, then switch; the rep target is per arm.',
    'hindu-pushup': 'Start in a pike with hips high and hands and feet wide. Bend the elbows and swoop the chest down and forward close to the floor, continuing up into an arched “upward dog” with straight arms, then push the hips straight back up to the pike. Each swoop-and-return is one rep.',
    'dive-bomber-pushup': 'Start in a pike with hips high and hands and feet wide. Swoop the chest down and forward close to the floor into an arched “upward dog”, then reverse the same path — swoop back under, close to the floor — to the pike. One full forward-and-back path is one rep.',
    'explosive-pushup': 'Start in a high plank. Lower under control, then push as hard and fast as you can so both hands leave the floor, land softly with bent elbows and go straight into the next rep. Stop the set when you lose height.',
    'clap-pushup': 'Start in a high plank. Lower under control, then push explosively so both hands leave the floor, clap once, and land with soft elbows and the hands back under your shoulders. Rest fully between sets — quality over quantity.',
    'spiderman-pushup': 'Start in a high plank. As you lower into a push-up, bring one knee out to the side toward the same elbow; return the leg as you press up. Switch legs on the next push-up. Each push-up counts as one rep.',
    't-pushup': 'Do one push-up, then at the top rotate the whole body into a side plank with the top arm reaching to the ceiling, forming a T. Return to the plank, do the next push-up and rotate to the other side. Each push-up with its rotation is one rep.',
    'pushup-bottom-hold': 'Lower to the bottom of a push-up — chest a fist from the floor, elbows about 45° — and hold that position without resting on the floor. Keep the body straight from head to heels for the target time.',
    'palm-press': 'Stand or kneel tall with your palms pressed together in front of your chest, elbows up and out. Push the palms into each other as hard as you can and hold for the target time, breathing steadily. Keep the shoulders down.',
    'pseudo-planche-pushup': 'Get into a plank with the hands by your lower ribs, fingers turned out or back, and lean the shoulders forward past the hands. Do push-ups while keeping that forward lean and the shoulder blades pushed apart on every rep. Start with a small lean and increase it over time.',
    'planche-lean': 'Get into a push-up position with the fingers turned out. Keeping the arms locked and the shoulder blades pushed apart, shift your shoulders forward past your hands and hold for the target time. Lean further to make it harder.',
    'superman-raise': 'Lie face down with your arms stretched overhead. Lift the arms, chest and legs a few inches off the floor together, pause for 2 seconds, then lower. Lead with the upper back and keep looking at the floor.',
    'swimmer': 'Lie face down with arms overhead and lift the chest, arms and legs slightly off the floor. Flutter the opposite arm and leg up and down in small, quick movements without touching down. Each arm movement counts as one rep.',
    'reverse-snow-angel': 'Lie face down with your arms by your sides, palms down, and lift the chest slightly. Keeping the hands off the floor, sweep both arms out in a wide arc to overhead, then back to your hips. Each full sweep is one rep. Squeeze the shoulder blades throughout.',
    'prone-ytw': 'Lie face down with the forehead resting on the floor. Lift straight arms overhead into a Y with thumbs up and lower; then out to the sides into a T and lower; then bend the elbows and pull them to your ribs in a W. One Y + T + W = one rep. Keep it light and slow.',
    'prone-floor-pulldown': 'Lie face down with your arms overhead, hovering off the floor. Pull both elbows down to your ribs as if doing a pulldown, squeeze the back hard for 2 seconds, then reach back overhead without touching down. Each pull is one rep.',
    'back-widow': 'Lie on your back with knees bent and elbows bent at your sides, resting on the floor. Drive both elbows down into the floor to lift your upper back off it, squeeze the shoulder blades together, pause, then lower. Each lift is one rep.',
    'reverse-plank': 'Sit with legs straight and hands on the floor behind your hips, fingers pointing toward your feet. Push through the hands and heels to lift the hips until the body is straight from shoulders to heels, and hold for the target time. Open the chest and keep the hips up.',
    'dolphin-pushup': 'Start in a forearm plank, then walk the feet in until the hips are high. Shift your head forward past your hands by bending at the shoulders, then push the hips back up and away. Each forward-and-back is one rep; the forearms stay on the floor.',
    'pike-shoulder-tap': 'Get into a pike with hips high and weight over your hands. Lift one hand to tap the opposite shoulder, put it back, then tap with the other hand. Each tap counts as one rep. Keep the hips still.',
    'freestanding-handstand': 'In open space, kick up into a handstand with the arms locked and shoulders pushed tall, body in one straight line. Balance using pressure through the fingers and hold for the target time. Learn to cartwheel out safely first.',
    'freestanding-hspu': 'From a balanced freestanding handstand, bend both arms to lower your head toward the floor in front of the hands, then press back up to locked arms while keeping balance. An elite skill — start with partial range.',
    'sphinx-pushup': 'Start in a forearm plank with the hands slightly ahead of the elbows. Press through the palms to straighten both arms, lifting the elbows off the floor, then lower back down to the forearms with control. Keep the body straight throughout.',
    'tiger-bend-pushup': 'Start in a high plank. Lower into a push-up and keep going down onto your forearms, then press back up onto your hands and up to the top. Each down-and-up is one rep. Move smoothly — no crashing onto the forearms or letting the hips sag.',
    'floor-dip': 'Sit on the floor with knees bent, feet flat and hands behind you with fingers pointing toward your hips. Lift the hips off the floor, then bend the elbows to lower and straighten them to push back up. Keep the hips lifted throughout.',
    'self-resisted-curl': 'Stand or sit and curl one arm while the other hand presses down on that wrist, resisting hard through the whole movement — about 3 seconds up, 3 seconds down. Do all reps with one arm, then switch; the rep target is per arm.',
    'leg-resisted-curl': 'Sit on the floor with one knee bent. Cup the same-side hand under the thigh just above the knee and curl the leg up toward you using your arm, letting the leg hang as dead weight, then lower slowly. Do all reps on one arm, then switch; the rep target is per arm.',
    'air-squat': 'Stand with feet shoulder-width, toes slightly out. Sit down and back until the hip crease is below the knee, keeping the chest up and knees tracking over the toes, then drive up through the whole foot. Both legs work together.',
    'split-squat': 'Stand in a long staggered stance, back heel lifted. Lower straight down until the back knee nearly touches the floor, front shin roughly vertical, then push back up. Do all reps on one side, then switch; the rep target is per leg.',
    'reverse-lunge': 'Stand tall, step one foot back and lower until both knees bend about 90°, then push through the front foot to return to standing. Alternate legs or do one side at a time; the rep target is per leg.',
    'forward-lunge': 'Stand tall, step one foot forward and lower until the back knee nearly touches the floor, then push off the front foot back to standing. Alternate legs or do one side at a time; the rep target is per leg. Keep the front knee over the foot.',
    'walking-lunge': 'Lunge forward until the back knee nearly touches the floor, then push off and step straight through into a lunge on the other leg. Legs alternate with every step; each step counts as one rep. Keep the torso tall.',
    'curtsy-lunge': 'Stand tall, then step one leg diagonally behind the other, as in a curtsy, and lower until the front thigh is nearly parallel, hips facing forward. Push back to standing. Alternate legs or do one side at a time; the rep target is per leg.',
    'jump-lunge': 'Start in a lunge. Jump up, switch legs in the air, and land softly in a lunge with the other leg forward. Each landing counts as one rep.',
    'shrimp-squat': 'Stand on one leg and bend the other knee so the foot is behind you (hold it with one hand if you like). Squat down on the standing leg until the back knee touches the floor, then stand back up, leaning forward for balance. Do all reps on one leg, then switch; the rep target is per leg.',
    'pistol-squat': 'Stand on one leg with the other leg straight out in front and arms forward. Squat all the way down on the standing leg, heel flat, then stand back up without touching the free foot down. Do all reps on one leg, then switch; the rep target is per leg.',
    'calf-raise': 'Stand with feet hip-width on the floor. Rise as high as you can onto the balls of both feet, pause for a second, then lower slowly until the heels touch.',
    'frog-pump': 'Lie on your back with the soles of your feet together, knees open wide and heels close to your hips. Thrust the hips up, squeezing the glutes hard, then lower. Short range, high reps.',
    'donkey-kick': 'Start on hands and knees. Keeping one knee bent at 90°, drive that foot up toward the ceiling until the thigh is level with your back, squeeze the glute, then lower. Do all reps on one side, then switch; the rep target is per leg.',
    'side-lying-abduction': 'Lie on your side with the body straight and legs stacked. Lift the top leg to about 40° with the toes pointing slightly down and the heel leading, then lower slowly. Do all reps on one side, then switch; the rep target is per leg.',
    'side-lying-adduction': 'Lie on your side with the bottom leg straight and the top foot planted on the floor in front of the bottom knee. Lift the bottom leg a few inches, squeeze the inner thigh, then lower slowly. Do all reps on one side, then switch; the rep target is per leg.',
    'bridge-walkout': 'Lift into a glute bridge. Walk the heels out in small steps until the legs are nearly straight while keeping the hips up, then walk them back in. One out-and-back = one rep.',
    'broad-jump': 'Stand with feet hip-width. Swing your arms back, then jump forward as far as you can using both legs, landing softly on both feet with bent knees. Walk back and reset before each rep.',
    'v-up': 'Lie flat with arms overhead and legs straight. Lift the legs and torso at the same time, reaching the hands to your shins so you balance on your hips, then lower under control. Each V is one rep.',
    'flutter-kick': 'Lie on your back with the lower back pressed into the floor and both legs straight, a few inches off the ground. Kick the legs up and down in small, fast, alternating movements. Each kick counts as one rep.',
    'windshield-wiper': 'Lie on your back with arms out in a T and legs raised straight to vertical. Lower both legs together to one side under control without the shoulders lifting, bring them back up, then lower to the other side. Each side counts as one rep.',
    'hollow-rock': 'Get into a hollow-body hold — lower back pressed down, shoulders and legs lifted, arms overhead — and rock forward and back from shoulder blades to hips while keeping the shape rigid. Each rock forward and back is one rep.',
    'bw-russian-twist': 'Sit leaning back about 45° with knees bent and feet up (or down to make it easier), hands clasped. Rotate the torso to touch the floor beside one hip, then the other. Each touch counts as one rep. Turn from the ribs, not just the arms.',
    'side-plank-hip-dip': 'Get into a forearm side plank with the feet stacked. Lower the hip toward the floor, then lift it higher than the starting line. Do all reps on one side, then switch; the rep target is per side.',
    'bear-plank': 'Start on hands and toes with the knees bent at 90° and hovering an inch off the floor, back flat. Hold that position for the target time, breathing steadily.',
    'shoulder-tap': 'Get into a high plank with the feet a little wider than the hips. Lift one hand to tap the opposite shoulder, put it back, then tap with the other hand. Each tap counts as one rep. Don’t let the hips sway.',
    'floor-l-sit': 'Sit with your legs straight and hands flat on the floor beside your hips. Press down through the hands to lift both the hips and the legs off the floor, legs straight in an L, and hold for the target time. Start with one foot down or knees tucked if needed.',
    'situp': 'Lie on your back with knees bent and feet flat, arms crossed over the chest. Curl up one vertebra at a time all the way to sitting, then lower back down slowly. Don’t pull on your neck.',
    'tuck-jump': 'Stand with feet hip-width. Jump straight up and pull both knees toward your chest, then land softly on both feet and rebound into the next jump. Each jump is one rep.',
    'plank-jack': 'Start in a high plank with feet together. Jump both feet out wide and back together, like a jumping jack, while keeping the hips level. Each out-and-in counts as one rep.',
    'crab-walk': 'Sit with knees bent and hands on the floor behind you, then lift the hips. Walk forward and backward on your hands and feet, keeping the hips up, for the target time.',
  };
  list.forEach((e) => (e.how = HOW[e.id] || ''));

  /* ── Joint demands: lets notes such as "push-ups bother my wrists" steer future workouts ──
   * wrist: hands on the floor with the wrist extended (or loaded wrist flexion);  knee: deep or impact
   * knee flexion;  shoulder: overhead, dips, deep stretch;  back: lumbar extension / spinal load;
   * elbow: heavy triceps extension;  neck: curl-ups;  impact: jumping / running.            */
  const JOINTS = {
    wrist: 'pushup pushup-bottom-hold incline-pushup decline-pushup wide-pushup archer-pushup mb-pushup diamond-pushup close-grip-pushup staggered-pushup typewriter-pushup one-arm-pushup hindu-pushup dive-bomber-pushup explosive-pushup clap-pushup spiderman-pushup t-pushup pseudo-planche-pushup planche-lean pike-pushup handstand-pushup freestanding-handstand freestanding-hspu pike-shoulder-tap shoulder-tap sphinx-pushup tiger-bend-pushup floor-dip bench-dip reverse-plank floor-l-sit bear-plank mountain-climber bear-crawl burpee squat-thrust plank-jack crab-walk renegade-row db-wrist-curl reverse-wrist-curl donkey-kick bird-dog',
    knee: 'goblet-squat heel-elevated-goblet db-front-squat db-squat db-sumo-squat bulgarian-split-squat db-reverse-lunge db-walking-lunge db-step-up lateral-lunge cossack-squat sissy-squat wall-sit jump-squat bb-back-squat leg-press leg-extension db-thruster mb-wall-ball air-squat split-squat reverse-lunge forward-lunge walking-lunge curtsy-lunge jump-lunge shrimp-squat pistol-squat broad-jump tuck-jump skater-jumps burpee',
    shoulder: 'db-shoulder-press standing-db-press arnold-press machine-shoulder-press pike-pushup handstand-pushup freestanding-handstand freestanding-hspu chest-dip triceps-dip bench-dip floor-dip db-upright-row cable-upright-row pseudo-planche-pushup planche-lean dive-bomber-pushup hindu-pushup clap-pushup one-arm-pushup db-pullover db-fly',
    back: 'superman-hold superman-raise swimmer back-extension kb-swing situp lying-leg-raise flutter-kick v-up mb-v-up hanging-leg-raise windshield-wiper bw-russian-twist mb-russian-twist bb-row db-bent-row bb-back-squat',
    elbow: 'db-skullcrusher ez-skullcrusher db-overhead-ext overhead-cable-ext tate-press diamond-pushup sphinx-pushup tiger-bend-pushup triceps-dip bench-dip floor-dip close-grip-pushup',
    neck: 'crunch situp bicycle-crunch v-up heel-taps mb-v-up',
    impact: 'jump-squat jump-lunge tuck-jump broad-jump burpee skater-jumps jumping-jacks high-knees jump-rope outdoor-run interval-run treadmill-run plank-jack explosive-pushup clap-pushup',
  };
  const byId = Object.fromEntries(list.map((e) => [e.id, e]));
  list.forEach((e) => (e.joints = []));
  Object.entries(JOINTS).forEach(([j, ids]) => ids.split(' ').forEach((id) => byId[id] && byId[id].joints.push(j)));

  /* Which joint a modification takes load off (eases). Each exercise gets its own copies of shared modifications.
   * wrist: fists / forearms keep the wrist straight;  knee: a shorter range of knee bend;  impact: no jumping. */
  const EASES = { knee: ['partial', 'short'], impact: ['step-switch', 'squat-calf', 'small', 'step'] };
  list.forEach((e) => {
    if (!e.mods) return;
    e.mods = e.mods.map((m) => {
      const c = Object.assign({}, m, { eases: (m.eases || []).slice() });
      if (c.wrist && !c.eases.includes('wrist')) c.eases.push('wrist');
      Object.entries(EASES).forEach(([j, ids]) => ids.includes(c.id) && e.joints.includes(j) && !c.eases.includes(j) && c.eases.push(j));
      return c;
    });
  });

  /* Movement family: the plain word people use in notes ("push-ups", "lunges", "planks"…). */
  const FAMILIES = [
    ['push-up', /push-up/i], ['pull-up', /pull-up|chin-up/i], ['squat', /squat|pistol/i], ['lunge', /lunge/i], ['plank', /plank/i],
    ['curl', /curl/i], ['row', /\brow\b/i], ['press', /press/i], ['raise', /raise/i], ['fly', /\bfly\b|pec deck/i], ['dip', /\bdip\b/i],
    ['crunch', /crunch|sit-up|v-up/i], ['bridge', /bridge|hip thrust|frog pump/i], ['burpee', /burpee/i], ['jump', /jump|hop/i], ['run', /\brun\b/i],
    ['extension', /extension|skull crusher|kickback|pushdown/i], ['handstand', /handstand/i], ['leg raise', /leg raise|knee raise|flutter/i],
  ];
  list.forEach((e) => (e.families = FAMILIES.filter(([, re]) => re.test(e.name)).map(([f]) => f)));

  WT.BUILTIN_EXERCISES = list;
})();
