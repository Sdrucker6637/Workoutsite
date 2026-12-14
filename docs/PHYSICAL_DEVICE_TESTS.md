# Checks that need a real iPhone / Apple Watch

Automated suites cover the parsing, storage, display and isolation of everything below with mock Apple Health
data and emulated iPhone screens. These items depend on iOS, the Shortcuts app, Apple Health or touch hardware,
so they have **not** been simulated and must be checked on a device before relying on them. Tick each item off on a
device. If something fails, note the iOS / watchOS version and what the shortcut or Forge showed.

## Apple Watch heart & activity (clipboard-only)
Heart-rate and activity data reach Forge **only** through the *Forge Biometrics* shortcut, which copies text to the
clipboard, and Forge's *Paste* button. Nothing is uploaded anywhere. The existing gist is not used.

1. **Sign and install** `tools/shortcut/Forge-Biometrics.unsigned.shortcut`. iOS refuses unsigned files, so sign it
   on a Mac (`shortcuts sign`) or build it by hand from the README steps. Confirm iOS shows no network or
   "allow sharing" prompt beyond Health access (the shortcut has no network actions).
2. **Health permissions:** on first run iOS asks for read access to *Resting Heart Rate* and *Active Energy*. If
   *Workouts* is offered on this iOS version, it asks for that too.
3. **Find Health Samples options:** check that *Resting Heart Rate* and *Active Energy* can be chosen, and whether
   *Workouts* is a selectable type (iOS-version dependent).
4. **Group By Day:** confirm the Active Energy step really groups by day; if the generated setting isn't read, set it
   by hand in the Shortcuts editor. Check the Start/End dates of a grouped item.
5. **Unit strings:** paste the result into Forge (Progress → Body → Heart & activity → Paste). Every line should
   be accepted. Any rejected line in the summary shows the unit text iOS used.
6. **Clipboard size:** about a year of data (≈ 400 resting-HR readings + energy per day, ~40 KB) should paste
   whole.
7. **Older Watches (e.g. Series 3):** resting HR may be missing on some days. The card should show gaps, not invent
   values.
8. **Paste permission:** Safari and the installed home-screen app each show iOS's "Allow Paste" prompt. Check
   both, and that denying it leaves data unchanged.
9. **Informational only:** after pasting, generate a workout. Weights, sets, reps and intensity are the same as
   before the paste (the automated suites check this; on the device just confirm nothing claims otherwise).

## RENPHO / body measurements (existing gist sync, unchanged)
10. Run the existing *Forge Health Sync* shortcut once and open Forge. The weight sync should report as before,
    and the gist file should still contain only body measurements (no heart-rate or energy lines).
11. Confirm body-weight history and trends after the update match what they showed before.

## Touch and small screens
12. **iPhone SE (or Zoom display):** in a workout with rest-pause, the mini-set rows' labels ("Mini-set 1") may be
    shortened. They should stay tappable and readable. The main weight / reps numbers can clip at this width; that
    already happens on main and is not new.
13. **Technique controls:** the technique tag and the *Change* / *Skip this set* links have enlarged invisible
    touch areas. Check they are easy to hit with a thumb and that tapping just beside them doesn't trigger the
    wrong one.
14. **Turning a technique off and on mid-workout:** log a rest-pause set, tap *Skip this set*, then *Reset*. The
    mini-sets reappear with the same reps.
15. **Progress → Body:** the 90d / 1y / All range buttons (30 px tall) and the set-type picker on Progress →
    Strength (32 px) are smaller than Apple's 44 px guideline. Check they are usable.

## Food search (December 2026)
16. **Keyboard:** on an iPhone, open Food → *Search foods* and type “Starbucks sugar free vanilla protein latte”. The
    field should stay at the top while results appear, and the keyboard should stay up. Tap *Search online*: the
    keyboard should stay up, nothing should jump, and the results area should scroll under the field. Do the same
    on an iPhone SE.
17. **Rotate** the phone with the search sheet open and the keyboard up, then back. The sheet should refit, and the
    footer (*Enter from a label* / *Cancel*) should come back once the keyboard closes.
18. **Live USDA:** with the shared demo key, search online a few times. If USDA hits its limit, the sheet should
    show Open Food Facts results with a quiet note, not “Couldn’t reach USDA FoodData Central”.
19. **Starbucks values:** compare a few Starbucks items (Grande caffè latte, sugar-free vanilla protein latte, egg
    bites) with the Starbucks app and correct any that differ. A correction is saved as yours.
