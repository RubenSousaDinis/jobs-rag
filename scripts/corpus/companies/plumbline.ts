// Plumbline: invented. Match analytics for lower-league and women's football clubs, Manchester.
import type { CompanySpec } from "../types";

export const plumbline: CompanySpec = {
  slug: "plumbline",
  urlSegment: "plumbline",
  style: { headings: "h2", boldInHeadings: false, lists: "li", paragraphAttr: false, spacer: false },
  about: `## About Plumbline

Plumbline builds match analysis for the clubs that can't afford a department of analysts. A fourth-tier side, a second-division women's team, a semi-professional club with one coach who also drives the minibus: they film their games on a single camera on a scaffold tower, upload the footage on Sunday night, and on Monday morning they have tracking data, set-piece breakdowns and a clip reel for every player.

We started in 2021 in a spare room above a barber's in Ancoats. Today we're 31 people, we work with 140 clubs in nine countries, and our models have watched a little over 60,000 matches. We're profitable, we own most of the company ourselves, and we intend to keep it that way.

What makes us different is boring on purpose: we answer the phone on matchdays, our prices are on the website, and if a club's camera falls off its tower in the wind, we help them fix it.`,
  benefits: `## What you get

- 28 days of holiday plus bank holidays, and your birthday off
- A personal development budget of £1,500 a year, spent however you like as long as you learn something
- 6% employer pension contribution
- Two season tickets per employee, at a club of your choice that we work with (yes, even that one)
- A Cycle to Work scheme and secure bike storage in the office
- Enhanced parental leave: 20 weeks at full pay for any parent

Plumbline is an equal opportunity employer. If you need any adjustments during the interview process, tell us and we'll make them.`,
  jobs: [
    {
      key: "senior-data-scientist",
      title: "Senior Data Scientist",
      department: "Data",
      team: "Models",
      location: "Manchester",
      address: { locality: "Manchester", region: "England", country: "United Kingdom" },
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "UK", currency: "GBP", min: 80000, max: 95000 }] },
      body: `## The role

Our product rests on two kinds of models. The first kind turns shaky single-camera footage into player positions twenty-five times a second. The second kind turns those positions into things a coach cares about: who pressed, who didn't, which runs pulled a defender out of shape, whether the left back is tiring after the hour mark.

You'll own the second kind. You'll join a team of four data scientists and two engineers, and you'll report to our Head of Data, Imogen. You'll be in the office on Tuesdays and Thursdays; the rest of the week is up to you.

## What you'll work on

- Rebuilding our expected-threat model so it works for leagues where we only have a few hundred matches, not tens of thousands
- A pressing-intensity metric that coaches trust, which means one they can check against the video in under a minute
- Uncertainty: our tracking is noisier than the broadcast-camera data the academic papers use, and our metrics should say so instead of pretending to be precise
- Working with our analysts, all of them former club analysts, to decide which new metrics are worth building at all
- Reviewing the work of two mid-level data scientists, and mentoring them if they want it

## About you

- You've spent at least five years building statistical or machine learning models that real people used to make decisions
- You write Python well enough that an engineer would be happy to maintain your code, and you're comfortable with SQL
- You know when a Bayesian hierarchical model is worth the trouble and when a well-chosen average will do
- You can explain a model's limits to a coach who left school at sixteen and has forgotten more about football than you will ever know
- You don't need to be a football fan. Several of our best people aren't

## Nice to have

- Experience with spatio-temporal or tracking data, from sport or anywhere else
- Familiarity with PyMC, Stan or NumPyro
- Some experience shipping models behind an API, not only in notebooks

## How we hire

A 30-minute call with Imogen, a take-home exercise that we pay you £300 to do (four hours, no more), a conversation about it with two of the team, and a final chat with our co-founders. We aim to finish in three weeks.`,
    },
    {
      key: "matchday-video-analyst",
      title: "Matchday Video Analyst (Part-time, weekends)",
      department: "Club Services",
      team: "Analysis",
      employmentType: "PartTime",
      location: "Manchester",
      address: { locality: "Manchester", region: "England", country: "United Kingdom" },
      isRemote: null,
      workplaceType: null,
      ageDays: 9,
      style: { headings: "plain" },
      layout: ["role"],
      body: `We're looking for someone to join our matchday desk on Saturdays and Sundays during the season, from August to May. It's a part-time role of around sixteen hours a week, almost all of it at weekends, working from our office in Ancoats.

On a matchday the desk is where everything lands. Around 140 clubs upload their footage within a few hours of the final whistle, and our models do most of the work, but not all of it. They lose track of a player in a goalmouth scramble, they mistake a substitute warming up on the touchline for a winger, they can't tell which of two identical away kits is which when the light goes. You'll watch the moments the models flag as uncertain, correct them, and make sure every club's report is right before it goes out on Monday at 7am.

You'll also be the voice clubs hear when they ring us on a Saturday. Usually it's a camera question: the battery died at half time, the tower blew over, the footage is sideways. Sometimes it's a coach who wants a clip of one tackle from the 70th minute before the team bus leaves. You'll help them, calmly, and you'll know when to escalate to the engineer on call.

You don't need any experience in a professional club. You do need a sharp eye, patience for repetitive work done carefully, and the confidence to pick up the phone. If you've coded matches for a university team, run a grassroots club's social media, or spent too many hours on a football management game, tell us about it. A good understanding of the laws of the game and of how teams line up matters more than any qualification.

We pay £15.50 an hour, with time and a half on bank holiday weekends, and we cover your travel to the office on matchdays. Training happens over two paid weekends in July. To apply, send us a CV and a few sentences about the last match you watched closely and what you noticed. No cover letter needed.`,
    },
    {
      key: "frontend-engineer",
      title: "Frontend Engineer",
      department: "Engineering",
      team: "Product",
      location: "Remote (UK)",
      address: { country: "United Kingdom" },
      isRemote: true,
      workplaceType: "Remote",
      compensation: { tiers: [{ title: "UK", currency: "GBP", min: 60000, max: 72000 }] },
      body: `## The role

Coaches open Plumbline on a laptop in a portakabin at the training ground, or on a phone on the team bus, usually with ten minutes to spare. Everything we build has to work in those ten minutes. We're looking for a frontend engineer to help us make the match report faster to read and the video player faster to use.

You'll be one of three frontend engineers in a product team of nine. We work remotely across the UK and meet in Manchester for two days every month, travel paid.

## What you'll do

- Build the new clip editor, so an analyst can cut a ten-second clip, draw a run on it and send it to a player's phone in under a minute
- Make our pitch visualisations, which are SVG and a lot of them, render quickly on a five-year-old Android phone
- Own the frontend of our offline mode, so reports open in a stadium with no signal
- Pair with our designer, Tomasz, from the first sketch to the release, and argue with him when you think he's wrong
- Join the support rota once every six weeks, during working hours only: you'll learn more about our users there than anywhere else

## What we're looking for

- Three or more years building web applications with TypeScript and React
- Care for performance you can measure: you've profiled a slow page and made it fast, and you can tell us how
- Experience with video in the browser, canvas, or SVG at scale is a big plus
- You write tests because they save you time, not because someone told you to
- You're comfortable working remotely: you write things down, and you ask when you're stuck

Our stack is TypeScript, React, Vite and a Python backend. We deploy several times a day and nobody works weekends unless they're on the matchday rota, which this role is not.`,
    },
  ],
};
