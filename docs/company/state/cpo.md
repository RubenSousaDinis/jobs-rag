# CPO state (2026-12-15, first session)

## In flight
- Docs PR `cpo-seed-product`: vision, PRDs 001–007, three decisions. Waiting for the CTO to merge.
- Issues: #67 corpus (in-progress), #68 search (in-progress), #69 match (in-progress),
  #70 example match (ready-for-build, pending CEO veto), #71 cited sentence + pairs (ready-for-build),
  #72 eval/about (in-progress), #73 launch (ready-for-build).

## Next
- Accept #68/#69 as soon as the deployment (1b) is up: walk the PRDs at 360/1280, light/dark.
- Hand the CMO the positioning note in vision.md (Jobright does CV match, US-only; ours is cited quotes,
  EU/remote, public eval). The spec's "nobody can" (§1) is too strong.

## Open asks to the CEO
- Veto or OK the example match (#70).
- Book the ~2 h gold-set labelling for 6b before 2026-12-30 (it gates the 01-04 run).
- The takedown contact for /about (public, his call).

## Remember
- No analytics by design (spec §11); success counts come from rate-limit keys and llm_usage, daily salt.
- Match caps: 3/IP/day, 30/day global, $2/day. ~$0.07–0.09 a match (10b).
