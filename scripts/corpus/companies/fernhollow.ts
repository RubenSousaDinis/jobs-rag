// Fernhollow: invented. Independent game studio in Montréal making a cozy narrative sailing game.
import type { CompanySpec } from "../types";

const montreal = { locality: "Montréal", region: "Quebec", country: "Canada" };

export const fernhollow: CompanySpec = {
  slug: "fernhollow",
  urlSegment: "Fernhollow",
  style: { headings: "h2", boldInHeadings: true, lists: "li-p", paragraphAttr: true, spacer: false },
  about: `## Hello from the hollow

Fernhollow is a 45-person independent studio in Mile End, Montréal, two floors above a bakery that opens at six and makes the whole building smell of cardamom buns. We're making Lanternwake, a cozy narrative sailing game where you ferry letters, seeds and the occasional grumpy goat between islands that are slowly remembering their own names. Alongside it, a team of six is finishing Tidepool Tinker, a small puzzle game about rebuilding clockwork crabs.

We started in 2019 with three friends, one borrowed couch and a prototype about a boat that sang when the wind changed. We're still owned by the people who work here, we ship on PC and consoles, and we'd rather make one game that people keep on their hard drive for ten years than ten games they forget by Tuesday.

Our studio speaks English day to day and a lot of French at lunch. French is welcome here, never required: half the team is still learning, and nobody minds a mixed-up sentence.`,
  benefits: `## Things we do for our crew

- Salary bands posted on every ad, reviewed each January against the Montréal market
- Four weeks of vacation from day one, plus the studio closes between Christmas and New Year's
- A wellness account of $750 a year: climbing gym, therapy, a new pair of winter boots, your call
- Full health and dental coverage for you and your family, with no waiting period
- Free French lessons twice a week with Mireille, our resident teacher, for anyone who wants them
- A four-day crunch-free week in the summer months (Fridays off from late June to Labour Day)
- A games library of more than 300 titles you can borrow, and a budget to add to it

Fernhollow hires people of every background, age, body and way of playing. If anything about our process gets in your way, tell us and we'll change it.`,
  jobs: [
    {
      key: "audio-programmer",
      title: "Audio Programmer",
      department: "Development",
      team: "Audio",
      location: "Montréal, QC",
      address: montreal,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "Montréal", currency: "CAD", min: 85000, max: 105000 }] },
      body: `## The short version

We want someone to finish Lanternwake with their eyes closed. We mean that literally. Before we ship, a player who cannot see the screen at all should be able to cast off from Gullhaven, read the wind, find the lighthouse on Thimble Rock, deliver a letter to the right cottage and get home before the fog rolls in, guided entirely by what they hear. You'll be the programmer who makes that true.

## Why this role exists

Last spring we ran a playtest night with a local association of players who game by ear. They loved the music. They also got completely lost about forty seconds after leaving the harbour, because our sound told them how the sea felt but not where anything was. One of them, Gaspard, has played every one of our builds since and sends us voice memos describing exactly where the soundscape lies to him. We'd like to stop making him do that.

So we're treating audio-only play as a first-class way to experience the game, not a menu option bolted on in the last month. Every system that currently tells you something with a picture (a glowing buoy, a compass needle, a dialogue choice, a map marker) needs a sound that tells you the same thing, placed in 3D space so you can steer toward it.

## What you'll build

- A spatial cue system on top of our engine's audio layer: each island, buoy, dock and character emits a distinct, positioned sound, with distance and bearing you can hear clearly through stereo headphones and through a living-room TV
- A "sonar" call the player can trigger to hear the nearest points of interest ping back in order, closest first, with the pitch telling you whether something is ahead or behind you
- Wind you can steer by: the sail's creak, rope tension and the hiss of water along the hull should tell you your heading relative to the wind as precisely as the on-screen telltales do
- Spoken narration for every menu, letter, dialogue line and inventory item, with speed and voice settings, routed so it never fights with the music
- Audio-only versions of the three puzzle moments in the game that are currently purely visual (the star-chart, the knot-tying, the tide clock), designed with our narrative and gameplay teams
- Tools so designers can place and tune cues in the editor without asking you every time

## Who we're hoping for

- You've shipped at least one game, or a substantial interactive audio project, as a programmer working on the sound side
- You write solid C++ and you're at home in a real-time audio callback: you know why you don't allocate in there and what happens when you do
- You understand spatialisation beyond "pan left, pan right": HRTFs, occlusion, distance attenuation curves, and the practical limits of TV speakers
- You've worked with middleware or written your own mixer, and you can talk about the trade-offs of both
- You test with real people early and often, and you're willing to have your clever idea dismantled by someone who has been playing by ear for twenty years
- You'll be patient with designers and artists who think in pictures; you'll help them think in sound

## Nice to have

- Experience designing for players with different abilities, in games or elsewhere
- Some DSP background: filters, convolution reverb, procedural synthesis of things like wind and water
- You've played a lot of audio games and have strong opinions about the good ones

## The team

You'll join our audio team of three: Hélène (audio director, composer, owner of the most beautiful collection of foghorn recordings in Quebec), Théo (sound designer), and a contract voice director for the narration. You'll report to Hélène and work daily with our gameplay programmers. Gaspard and two other players from that playtest night are paid consultants on the project and will test your builds every two weeks.

We work in the studio Tuesday to Thursday and from wherever you like on Monday and Friday. Compensation is CAD 85,000 to 105,000, depending on experience.

## How hiring works

A video chat with Hélène, a small paid take-home (about four hours, we pay $400) where you prototype a single positioned cue in a tiny scene we provide, a conversation about it with Théo and one gameplay programmer, then lunch at the studio with whoever is around. We try to give you an answer within two weeks.`,
    },
    {
      key: "gameplay-programmer",
      title: "Gameplay Programmer",
      department: "Development",
      team: "Gameplay",
      location: "Montréal, QC",
      address: montreal,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## The boat is the main character

In Lanternwake, you spend about eighty percent of your time at the tiller of a small cutter called the Puffin. If the Puffin doesn't feel good, nothing else matters: not the letters, not the islanders, not the soup recipes. We're looking for a gameplay programmer to help make sailing feel the way it does in a good dream, where you understand the wind without having to think about it.

## What your weeks might look like

- Tuning the sailing model with our designer Rosalie, so that tacking feels satisfying with a controller and a keyboard, and beginners never feel punished for not knowing what a jibe is
- Building the docking system, which currently works beautifully in calm water and terribly in a storm
- Writing the systems behind small, delightful things: gulls that steal your sandwich, a cat who moves to whichever side of the deck is sunniest, fishing that takes three seconds to learn
- Profiling and fixing frame drops on our lowest-spec console target, where we have less headroom than we'd like
- Reviewing code with the other three gameplay programmers, and being reviewed back, kindly

## You might be a good fit if

- You have two or more years of professional gameplay programming, or one shipped game you're proud of, commercial or not
- You write clear C++ and can find your way around a large codebase you didn't write
- You care about game feel and can describe, in words, why one jump is better than another
- You prototype quickly and throw things away without grief
- You like collaborating with designers and artists, and you see "this feels wrong but I don't know why" as an interesting problem rather than a bad bug report

## Bonus points

- Experience with physics-driven vehicles, boats especially
- You have actually sailed something, even a pedal boat on Lac aux Castors
- Some experience with save systems or tooling for designers, since both are on next year's list

The range for this role is CAD 75,000 to 95,000. We're in the studio three days a week, Tuesday to Thursday. The process is a call, a pairing session on a small sailing toy we built for interviews, and a visit to meet the team.`,
    },
    {
      key: "narrative-designer",
      title: "Narrative Designer",
      department: "Design",
      team: "Story",
      location: "Montréal, QC",
      address: montreal,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## Letters, mostly

The heart of Lanternwake is the post. Islanders write to one another, you carry the letters, and over a season you start to understand who is in love, who owes whom a goat, and why nobody on Cinder Isle will talk about the old lighthouse keeper. We're hiring a narrative designer to write and structure a big share of that: around 120 letters, the islanders who send them, and the small branching conversations at every dock.

## What you'll actually do

- Write letters, barks and dialogue in a voice that's warm, funny and occasionally heartbreaking, without ever being sugary
- Map how each island's story unfolds across the in-game seasons, in our branching tool, and keep the state tidy enough that QA doesn't cry
- Work with level designers so the geography tells part of the story: a broken bridge, a garden gone wild, a bell that nobody rings any more
- Run table reads with the team every other Friday (snacks provided, dramatic voices encouraged)
- Edit and support our two junior writers, and protect them from scope creep, including yours

## About you

- You've written for at least one released game, interactive fiction piece or tabletop campaign, and you can share samples
- You understand branching structure and can explain how you keep a web of choices from collapsing under its own weight
- You write short. A letter in our game rarely runs past 80 words, and the best ones are 30
- You're comfortable receiving notes from directors, artists and programmers, and you can tell a useful note from a passing whim
- English writing is the core of the job; if you also write well in French, our localisation lead Benoît will adore you, but it isn't a requirement

## Good to know

You'll report to Camille, our creative director, and sit with the design team. We're hybrid: in the studio Tuesdays to Thursdays, home on Mondays and Fridays. Pay is discussed openly in the first call, within our posted studio levels.

To apply, send a CV and up to three writing samples. If you like, write us a letter (under 100 words) from a lighthouse keeper to the sea. It's optional, and yes, we read every one.`,
    },
    {
      key: "senior-3d-artist",
      title: "Senior 3D Environment Artist",
      department: "Art & Design",
      team: "Environment",
      location: "Montréal, QC",
      address: montreal,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "Montréal", currency: "CAD", min: 80000, max: 98000 }] },
      body: `## Islands that feel lived in

Lanternwake has fourteen islands. Five are finished, four are greyboxes, and five are a page of sketches and a mood board full of Gaspé fishing villages, Breton harbours and the kind of kitchen garden your grandmother had. We're hiring a senior environment artist to carry islands from blockout to final, and to raise the bar for the rest of the art team as you go.

Our art style sits somewhere between a watercolour picture book and a cozy diorama: soft shapes, hand-painted textures, a limited palette per island, and lighting that does a lot of emotional work. Realism is not the goal. Charm and readability are.

## In this role, you'll

- Build hero assets and modular kits for docks, cottages, cliffs, lighthouses and boatsheds, with textures painted by hand on top of a baked base
- Dress whole islands, working with level design so paths read clearly from the water and every cove rewards a detour
- Keep things running on our lowest console target: you'll own the polygon and texture budget for each island and defend it
- Set up and refine material and shader work with our technical artist, Yannick
- Give feedback to two intermediate environment artists, run short art reviews, and help us document how the style works so new people can learn it faster

## What we're looking for

- Five or more years of environment art in games, with at least one shipped title where your work is clearly visible
- A portfolio that shows stylised work. If everything you've made is photoreal, show us the sketchbook too
- Strong modelling, UVs and hand-painted or stylised texturing; good instincts for colour and composition
- Comfort working inside a game engine (we use our own, built on top of an open-source renderer), not only in your modelling package
- A generous approach to mentoring, and the patience to explain why, not only what

## Nice extras

- Foliage and water experience; we have a great deal of both
- An interest in boats, coastlines, or old maps

Salary is CAD 80,000 to 98,000. We're in the studio three days a week. We'll ask for a portfolio review, a conversation with our art director Ines, and a short paid art test (we pay $500 and cap it at six hours).`,
    },
    {
      key: "qa-tester",
      title: "QA Tester (6-month contract)",
      department: "Development",
      team: "Quality",
      employmentType: "Contract",
      location: "Montréal, QC",
      address: montreal,
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "Hourly", currency: "CAD", min: 22, max: 25, interval: "1 HOUR" }] },
      body: `## Help us find the leaky bits

Tidepool Tinker, our little clockwork-crab puzzle game, goes into certification this spring. We need an extra pair of hands in the studio for six months, from March to August, to play it to pieces: every puzzle, every save slot, every controller unplugged at the worst possible moment. Later in the contract you'll start on Lanternwake builds too.

You'll write clear bug reports, re-test fixes, run our console compliance checklists, and tell us when a puzzle is technically working but no fun. No previous QA job needed if you're methodical and curious; show us something you've broken on purpose. This is on-site, 35 hours a week, at CAD 22 to 25 an hour.`,
    },
    {
      key: "community-manager",
      title: "Community Manager",
      department: "Publishing",
      team: "Community",
      location: "Remote (Canada)",
      address: { country: "Canada" },
      isRemote: true,
      workplaceType: "Remote",
      body: `## Keeper of the harbour

About 40,000 people wishlisted Lanternwake after our first trailer, and a few thousand of them hang out on our forum and community server, posting fan art of the goat and theories about the lighthouse keeper. We'd like someone to look after them. You'll moderate, answer questions, write our monthly devlog, run screenshot contests, and carry what players say back to the team without filtering out the uncomfortable parts.

You've managed a games community before, you write in a friendly voice that still sounds like a person, and you stay calm when a thread turns sour. This role is fully remote anywhere in Canada, with a trip to Montréal each quarter on us. Pay is CAD 55,000 to 65,000.`,
    },
    {
      key: "producer",
      title: "Producer",
      department: "Production",
      team: "Lanternwake",
      location: "Montréal, QC",
      address: montreal,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## Steering, not rowing

Lanternwake is about a year and a half from launch. The game is fun, the team is happy, and the schedule is a beautiful hand-drawn chart that nobody fully believes. We're looking for a producer who can keep a 30-person team pointed at the same lighthouse without turning the studio into a place that runs on deadlines and dread.

## What you'll take on

- Own the production plan for Lanternwake's remaining milestones, from vertical slice polish to submission on PC and consoles
- Run sprint planning and reviews for two of our three strike teams (Sailing and Islands), and keep the dependencies between them visible
- Help leads make scope decisions early, while cutting a feature is still a conversation and not a tragedy
- Coordinate with our external partners: the porting studio, the localisation vendor and our publisher's marketing calendar
- Protect the team from overtime. We have a no-crunch policy, and you'll be the person who makes it hold when it's tested
- Keep the risk list honest: certification, performance on older consoles and voice recording sessions are the three things most likely to sink a date, and each needs an owner and a plan B

## Who we're looking for

- Three or more years producing games, with at least one title shipped on console
- You've planned work for artists, designers and programmers, and you know they don't estimate in the same way
- You communicate plainly, write a status note people actually read, and are comfortable bringing bad news early
- You can say no to a director, gently and with alternatives
- Fluency in English; French is a bonus, since some of our partners are in Quebec City and prefer it

## A word on our tools

We plan in a shared task tracker and a lot of sticky notes on a very long wall. We'd rather adapt our process to you than force a methodology on the team, so if you've seen something work better elsewhere, bring it. What we won't give up is the Friday demo, where anyone can show anything, however unfinished.

## How we work

You'll report to Marc-André, our studio head, and work closely with Camille, our creative director. The team is in the studio Tuesday to Thursday. We'll talk pay in the first conversation and share our studio levels before you spend any time on interviews.`,
    },
    {
      key: "ui-ux-designer",
      title: "UI/UX Designer",
      department: "Design",
      team: "Interface",
      location: "Montréal, QC",
      address: montreal,
      isRemote: true,
      workplaceType: "Hybrid",
      compensation: { tiers: [{ title: "Montréal", currency: "CAD", min: 70000, max: 85000 }] },
      body: `## A map you'd want to frame

Lanternwake's interface is small but stubborn. There's a sea chart you draw on as you explore, a satchel full of letters that needs sorting, a logbook, a recipe book and a settings menu that has quietly grown to 61 options. Everything has to feel like it belongs in a cozy boat cabin, read clearly on a TV from across the room, and work just as well with a controller as with a mouse.

## Your role

- Own the flows for the chart, the satchel and the logbook, from paper sketches to final, animated screens in the engine
- Prototype interactions and test them with players at our monthly playtest evenings, then change them when the evidence says so
- Build and maintain a small UI kit (frames, buttons, icons, type) with our 2D artist, so new screens stop being invented from scratch
- Work closely with the audio programmer, so every menu and choice has a spoken and sound-based equivalent
- Partner with localisation on text expansion: our French strings run about 25% longer than English, and German longer still

## What you bring

- Three or more years of UI/UX work, at least part of it in games
- A portfolio that shows process: messy sketches, the versions that didn't work, and why
- Comfort implementing your own work in an engine, or a strong willingness to learn with our help
- Solid typography and layout instincts for screens viewed at both 40 centimetres and 3 metres
- Experience designing for controllers and couches, not only for mice

## Also nice

- Motion design skills for small, satisfying UI animation
- An eye for illustration, since our interface is mostly hand-drawn

## Your first months

In your first few weeks you'll play every build of Lanternwake you can find, sit in on a playtest, and pick one screen to fix with the team's help. By the end of your third month we'd like the satchel redesign shipped to our internal testers and the bones of the UI kit in place. You'll report to Rosalie, our design lead.

The salary range is CAD 70,000 to 85,000, and we're in the studio three days a week. Interviews are a portfolio walkthrough, a short paid exercise (redesign one cluttered screen, about three hours, we pay $300), and a visit to the studio.`,
    },
  ],
};
