# Tests

Plain node scripts, no framework. From the Grid root:

```bash
node tests/run-all.js        # every suite + a summary
node tests/runparser.test.js # one suite
```

| Suite | What it checks |
|---|---|
| `fit.test.js` | built-in FIT reader: a Garmin-encoded fixture, compressed timestamps, big-endian, developer fields, invalid values, chained and truncated files, treadmill files, multisport |
| `runparser.test.js` | run metrics from track points: pace, pauses, splits, best efforts, pace zones (threshold pace, six zones, time in zone from splits), heart-rate histogram, elevation, cadence |
| `plan.test.js`, `calc.test.js` | BMR/TDEE/plan maths with hand-calculated answers and safety floors |
| `presets.test.js` | quick-log parser (`S1`, `2x S1`, `S1 dinner`, several at once), pasted meal rows, auto codes |
| `gym.test.js` | e1RM, PRs, plateaus, weekly muscle sets, malformed data |
| `route-test.js`, `progress.test.js` | API validation and ownership (stubbed auth and database): runs, nutrition, resume, projects, calendar, gym, habits, finance |
| `resume-pdf.test.js` | resume PDF renderer: bullets, contact links, section mapping, page geometry, escaping |

`fixtures-generator/make-fixtures.mjs` writes realistic FIT / GPX / TCX / CSV / zip files for trying the Runs importer
(`npm i @garmin/fitsdk fit-file-parser` next to it first).
