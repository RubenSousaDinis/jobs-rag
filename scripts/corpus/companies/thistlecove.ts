// Thistlecove: invented. Engineered enzymes that depolymerise polyester textiles, Cambridge MA.
import type { CompanySpec } from "../types";

const CAMBRIDGE = { locality: "Cambridge", region: "Massachusetts", country: "United States" };

export const thistlecove: CompanySpec = {
  slug: "thistlecove",
  urlSegment: "thistlecove",
  style: {
    headings: "h2",
    subheadings: "h3",
    boldInHeadings: true,
    lists: "li-p",
    paragraphAttr: true,
    spacer: true,
  },
  about: `## About Thistlecove

Thistlecove is a biotechnology company developing engineered hydrolases that depolymerise poly(ethylene terephthalate) textiles into terephthalic acid and ethylene glycol of sufficient purity to be repolymerised into virgin-equivalent fibre. Founded in 2021 on work begun in an academic laboratory in Glasgow, the company is now headquartered in Cambridge, Massachusetts, where it operates approximately 11,000 square feet of wet laboratory and pilot space.

Roughly 60 million tonnes of polyester are produced each year, and the overwhelming majority of post-consumer textile reaches landfill or incineration. Mechanical recycling cannot address blended fabrics; chemical glycolysis and methanolysis require temperatures and pressures that are difficult to justify at textile feedstock prices. An enzymatic route operating near 70 degrees Celsius and ambient pressure is a credible alternative, provided the catalyst is sufficiently active, thermostable and cheap to produce.

Thistlecove employs 51 people, of whom 38 are scientists and engineers. We are funded by a Series A of 48 million dollars and by a federal grant supporting industrial decarbonisation.`,
  benefits: `## Compensation and benefits

Thistlecove offers salary, meaningful equity in the form of incentive stock options, and the following:

- Medical, dental and vision coverage, with 100 percent of the employee premium and 80 percent of dependent premiums paid by the company
- A 401(k) plan with a 4 percent company match, vesting immediately
- 20 days of paid vacation, 11 company holidays, and a company closure between Christmas and New Year
- 16 weeks of paid parental leave for all new parents, regardless of how the child joined the family
- A commuter benefit covering public transit in full, and secure bicycle storage
- An annual allowance of 2,500 dollars for conferences, coursework or society membership
- Relocation assistance, and immigration support including H-1B and permanent residency sponsorship where applicable

Thistlecove is an equal opportunity employer and evaluates all applicants without regard to race, colour, religion, sex, sexual orientation, gender identity, national origin, age, disability or veteran status. Reasonable accommodations are available throughout the hiring process upon request.`,
  jobs: [
    {
      key: "senior-scientist-enzyme",
      title: "Senior Scientist, Enzyme Engineering",
      department: "Science",
      team: "Enzyme Engineering",
      location: "Cambridge, MA",
      address: CAMBRIDGE,
      isRemote: false,
      workplaceType: "OnSite",
      compensation: {
        tiers: [{ title: "Massachusetts", currency: "USD", min: 135000, max: 165000 }],
        equity: true,
      },
      body: `## Summary

Thistlecove is seeking a Senior Scientist to lead enzyme engineering campaigns on our polyester hydrolase platform. The successful candidate will take scientific ownership of one or more directed evolution programmes, will design and interpret the structure-guided and machine-learning-guided library work that supports them, and will be accountable for delivering variants that meet defined activity, stability and expression targets on a timeline that the company's pilot programme depends upon.

This is a senior individual contributor position with substantial scope. The person in this role will not manage a department, but will direct the day-to-day scientific work of two to four research associates, will set the technical agenda for their programme area, and will present results directly to the executive team and to the board's scientific advisers. We expect this position to be one of the three or four most scientifically consequential roles in the company over the next two years.

The role is based in our Cambridge, Massachusetts laboratories and is on-site. Enzyme engineering at the bench and in the pilot bay is not work that can be done remotely, and we have chosen not to pretend otherwise.

## Programme background

### Why polyester, and why enzymes

Poly(ethylene terephthalate) is the most widely produced synthetic fibre in the world. In textile form it is almost never pure: it appears in blends with cotton, elastane and polyamide, it carries dyes, finishes, antimicrobial treatments and flame retardants, and it arrives at a recycler as a heterogeneous stream of garments of unknown provenance. Mechanical recycling, which melts and re-extrudes, cannot separate those components and cannot restore the molecular weight lost in each cycle. Chemical depolymerisation by glycolysis or methanolysis works, but typically requires temperatures above 180 degrees Celsius, elevated pressure and significant solvent inventory, and its economics are strained when the feedstock is worth very little per tonne.

Enzymatic hydrolysis, by contrast, operates in water in the region of 65 to 75 degrees Celsius at ambient pressure. The enzyme is selective for the ester linkage, which means cotton and elastane in a blend are largely untouched and can be recovered downstream. Published cutinase variants demonstrated the principle convincingly: a well-engineered enzyme can depolymerise amorphous PET to monomer in a matter of hours.

The difficulty is that demonstrations have largely used pre-processed, amorphised, pure PET at low solids loading. Real textile is crystalline in places, dyed, blended, and must be processed at solids loadings high enough that a plant does not spend its entire margin on heating water. Those conditions are considerably harsher on an enzyme than a laboratory demonstration suggests.

### What Thistlecove has achieved so far

Our lead enzyme, internally designated TC-4, is a thermostable esterase scaffold descended from a thermophilic actinomycete, substantially remodelled. Relative to the wild-type parent, TC-4 carries 23 substitutions and one loop insertion. Its current performance, measured on our standard substrate panel, is as follows:

- Melting temperature of 84 degrees Celsius by differential scanning fluorimetry, against 61 degrees for the wild-type parent
- Specific activity on amorphous PET film of 14.2 millimoles of terephthalate released per hour per micromole of enzyme at 70 degrees Celsius
- Conversion of 88 percent on post-consumer polyester knit, pre-shredded, at 12 percent solids loading over 36 hours
- Residual activity of 55 percent after 48 hours of incubation at process temperature in the presence of the hydrolysate

The last of those figures is the problem. Conversion and thermostability are now within range of a viable process; operational stability in the presence of accumulated monomer and dye-derived species is not. A plant that must replace its catalyst every two days cannot reach the enzyme cost per tonne that the business model requires, which is under 11 dollars per tonne of textile processed.

### The targets this role owns

The programme has three numerical targets for the next 24 months, each of which this role is expected to contribute to directly:

- Residual activity of at least 80 percent after 72 hours under process conditions, including hydrolysate at 40 grams per litre terephthalic acid equivalent
- Conversion of at least 92 percent on dyed polyester-cotton blend at 18 percent solids loading within 24 hours
- Expression titre of at least 6 grams per litre in our production host, from the current 2.1 grams per litre, since enzyme cost is dominated by fermentation yield

Meeting all three with a single variant is not guaranteed, and part of the scientific judgement required here is knowing when two parallel lineages are a better use of the next six months than one.

## Project areas

The Senior Scientist will own one or two of the following four areas, by agreement, and will contribute to the others. We will discuss the allocation during the interview process and we will take your preference seriously.

### Area one: operational stability under process conditions

This is our most urgent problem and, we believe, the most interesting.

The enzyme is not losing activity because it unfolds thermally; the melting temperature is comfortably above the process temperature. It is losing activity for reasons we have only partly resolved. Candidate mechanisms under investigation include:

- Product inhibition and subsequent aggregation
  - Mono(2-hydroxyethyl) terephthalate accumulates and binds the active site; whether this is simple competitive inhibition or a trigger for partial unfolding is unresolved
  - Dynamic light scattering shows a growing population of soluble aggregates over the first 20 hours of incubation
- Chemical modification of the protein during the run
  - Oxidation of two surface methionines has been observed by mass spectrometry after extended incubation
  - Dye-derived aromatic amines in the hydrolysate from post-consumer feedstock are plausible modifying agents and have not been characterised
- Adsorption onto the solid substrate
  - A substantial fraction of enzyme is recovered from the solid phase rather than the liquor at the end of a run
  - Whether adsorbed enzyme is inactive, or merely inaccessible to our assay, is an open and consequential question

Work in this area would involve designing experiments that distinguish between these mechanisms rather than treating loss of activity as a single phenomenon, then engineering against whichever dominate. It is as much a physical biochemistry problem as a protein engineering one.

### Area two: activity on crystalline and blended substrate

Amorphous regions of PET are attacked readily; crystalline regions are not. Post-consumer textile contains both, in proportions that vary with the garment's history of washing and wear.

- Substrate accessibility
  - Characterise how crystallinity, measured by differential scanning calorimetry and X-ray diffraction, predicts conversion rate across our feedstock panel
  - Evaluate whether modest mechanical or thermal pre-treatment shifts the economics favourably, in collaboration with the process development group
- Binding and surface engineering
  - Test the contribution of appended binding modules, including carbohydrate-binding and hydrophobin-like domains, to activity on fabric rather than film
  - Engineer the enzyme surface for altered adsorption behaviour on dyed fabric
- Blends
  - Establish whether cotton and elastane components inhibit the enzyme directly, or simply reduce accessible surface area
  - Confirm that recovered cellulose remains suitable for downstream use, with our analytical group

### Area three: library design and machine learning guidance

We have moved beyond random mutagenesis for most of our campaigns, and we expect this role to sharpen how we design libraries.

- Model-guided design
  - We use a protein language model, fine-tuned on our own assay data, together with structure-based scoring from predicted and crystallographic structures
  - Approximately 7,400 variants of TC-4 have been characterised at some level, of which 1,900 have quantitative kinetic data; this is the training set and it is the company's most valuable asset
- Experimental design
  - Decide where a focused combinatorial library of a few thousand variants beats a designed set of fifty
  - Build and interpret deep mutational scans of selected regions
- Epistasis
  - Several of our stabilising substitutions are mutually incompatible, and we do not understand why in structural terms
  - Resolving this would materially accelerate every subsequent campaign

The Senior Scientist in this area would work daily with our computational biologists. You do not need to write the models yourself, though several of our scientists do, and you will be a better collaborator if you can read the code.

### Area four: expression and enzyme cost

Enzyme cost per tonne of textile is the number that decides whether this technology is deployed. It is set as much by fermentation titre as by catalytic performance.

- Host and construct engineering
  - Improve secreted titre in our current host, a Bacillus strain, through signal peptide variation, codon optimisation and chaperone co-expression
  - Evaluate a yeast alternative as a hedge, with a decision point in the first year
- Engineering for expressibility
  - Some of our most active variants express poorly, and we currently discover this late
  - Build expressibility into the design and screening cascade rather than treating it as a downstream disappointment
- Formulation
  - Evaluate immobilisation and enzyme recycling, with the process group, as an alternative route to the same cost target

## Methods and instrumentation

The following are in routine use in our laboratories. We do not expect any candidate to be expert in all of them, and we state them so that you can judge the nature of the work.

- Molecular biology and library construction: site-saturation and combinatorial library assembly, error-prone amplification, Golden Gate and Gibson assembly, high-throughput plasmid preparation
- Expression and purification: 96-deep-well expression, benchtop fermentation to 10 litres, affinity and ion exchange chromatography, size exclusion for aggregate analysis
- Screening: a plate-based fluorogenic esterase assay for primary screening at roughly 20,000 variants per week, a turbidimetric film assay for secondary screening, and a gravimetric and chromatographic fabric assay as the confirmatory tier
- Analytical chemistry: high-performance liquid chromatography for terephthalate, mono(2-hydroxyethyl) terephthalate and ethylene glycol quantification; liquid chromatography with mass spectrometry for protein modification analysis; differential scanning fluorimetry and calorimetry; dynamic light scattering
- Structural work: we maintain a collaboration for crystallography and have solved eleven structures of the TC lineage to date; cryo-electron microscopy is available through a core facility nearby
- Computational: we use structure prediction, molecular dynamics for loop flexibility questions, and in-house machine learning models; analysis is in Python, and our variant and assay data live in a laboratory information system that we built ourselves and that everyone is expected to use properly

## Required qualifications

- A doctorate in biochemistry, protein engineering, molecular biology, chemical biology or a closely related discipline, with at least four years of subsequent research experience, of which at least two are in an industrial setting
- Demonstrated ownership of a protein engineering campaign from target definition through to a variant that met a defined specification, with evidence of the decisions you made and why
- Deep practical command of enzyme kinetics: you can design an experiment that distinguishes competitive from non-competitive inhibition, and you are not satisfied by an apparent rate constant that conflates several phenomena
- Experience designing and executing directed evolution or semi-rational engineering, including the construction and quality control of libraries
- Fluency with the statistics of high-throughput screening: plate effects, false discovery, the regression to the mean that makes a hit from a primary screen look worse on confirmation
- A record of scientific writing, whether in peer-reviewed publications, patent applications or internal reports of a standard that others relied upon
- The ability to direct the work of research associates without taking it over, and the patience to teach

## Preferred qualifications

- Experience with polymer-degrading enzymes, cellulases, cutinases, lipases or any system in which the substrate is insoluble
- Familiarity with heterogeneous catalysis concepts, since an enzyme acting on a solid surface behaves in ways that solution kinetics does not predict
- Working knowledge of a machine-learning-guided design workflow, and a clear view of where such methods help and where they produce confident nonsense
- Experience with expression host engineering, particularly secreted expression in Gram-positive bacteria
- Exposure to scale-up, even indirectly: an appreciation of why a process engineer cares about shear, foam and oxygen transfer
- Prior work in a company at a comparable stage, where the equipment list was incomplete and the priorities changed

## The team

The Enzyme Engineering group is eleven people: two senior scientists, four scientists, four research associates and one automation engineer who maintains our screening platform and whose time is shared with the analytical group. The group is led by our Vice President of Science, Priya, who still runs assays herself on occasion and who will be your manager.

You will work most closely with the computational biology group of four, the analytical chemistry group of five, and process development, which is six people including two chemical engineers who run our pilot bay. The pilot bay currently operates a 200-litre hydrolysis reactor; a 2,000-litre system is being commissioned.

The company holds a scientific meeting every Tuesday at which one group presents, including negative results, and we mean that literally: a presentation consisting of three hypotheses that did not survive the data is welcome and common. Decisions of scientific direction are made in a monthly review with the executive team, and the person closest to the data is expected to argue their own case there rather than have it argued for them.

## The first year

### Months one to three

You will spend your first weeks learning the assay cascade by running it yourself, including the fabric assay, which is tedious and which teaches more about our substrate than any document could. You will read the internal history of the TC lineage, which is approximately 300 pages of reports and is the closest thing we have to an institutional memory. By the end of month three we expect you to have formed and written down an independent view of where the stability problem lies, and that view may well contradict the prevailing one.

### Months four to nine

You will design and run your first campaign. Concretely, that means a defined hypothesis, a library or designed variant set, a screening plan with its statistical power stated, and a go or no-go decision at a date agreed in advance. You will direct two research associates through this work. We expect at least one campaign in this period to fail to meet its target; what we care about is whether the failure was informative and whether you said so promptly.

### Months ten to twelve

You will own the handover of at least one variant into pilot evaluation, which means working with process development through a 200-litre run and dealing with the discovery that something true at 50 millilitres is not true at 200 litres. By the end of the first year we expect you to be the person the company asks when a question about enzyme stability arises, and to be contributing to the publication and patent pipeline.

## Publication policy

We take publication seriously, for three reasons: the work deserves to be in the literature, our scientists' careers depend on a record, and we cannot hire the people we want if we are a black box.

- Patent filing takes precedence. A manuscript is submitted after the relevant application is filed, and in practice that adds two to four months
- We have published six peer-reviewed papers since 2022, four of them with a Thistlecove scientist as first author, and we have presented at protein engineering and industrial biotechnology meetings each year
- Sequence and structure deposition accompanies publication, with the exception of lead production variants under active prosecution
- Conference attendance is supported for everyone in the group, not only for senior staff, and the research associates present their own posters

We will not promise that everything you do here can be published. Some of it is the composition of matter that the company's value rests upon. We will promise that the question is decided case by case by people who understand what is at stake on both sides, and that you will be in that conversation.

## Frequently asked questions

### Is this role at the bench?

Yes, substantially, particularly in the first year. We would expect something like half your time at the bench or at the screening platform initially, declining to perhaps a quarter as you direct more work through others. A candidate who wishes to stop doing experiments should not take this position.

### How is this different from the Scientist level?

Scope and independence. A Scientist executes a campaign well and contributes to its design. A Senior Scientist defines what the campaign should be, including the uncomfortable recommendation that a programme the company is attached to should stop. The role also carries responsibility for the development of research associates and for the quality of the group's data practices.

### What is the path from here?

Either Principal Scientist, which is a deeper individual contributor track with company-wide technical influence, or a group leadership role as the organisation grows. We have promoted two people into Senior Scientist positions internally and we expect to open a Principal role within about two years. We will not promise you a specific title on a specific date, and you should be sceptical of any company that does.

### Will I have to work weekends?

Occasionally, by the nature of the work: a 72-hour stability run started on Friday needs sampling on Sunday, and a fermentation does not pause. We plan for that, we share it across the group, and we do not treat weekend presence as a measure of commitment. The laboratory is reliably empty by seven in the evening.

### Does Thistlecove sponsor visas?

Yes. We sponsor H-1B and O-1 petitions and support permanent residency applications. Several members of the group are on sponsored status. We will discuss timelines honestly, including the uncertainty of the lottery where it applies.

### What is the equity component?

Incentive stock options, with a four-year vesting schedule and a one-year cliff, in a quantity appropriate to the level. We will tell you the number of shares, the strike price, the total outstanding share count and the preferred stock terms that sit above the common, so that you can value the grant yourself rather than be shown a large number without a denominator.

### What happens if the technology does not work?

It might not. The honest assessment is that the science is likely to work and the economics are uncertain, since they depend on feedstock logistics, fibre prices and regulation that nobody controls. We hold around three and a half years of runway at the current rate of spend. We say this in interviews because we would rather have colleagues who chose this with their eyes open.

### What is the interview process?

Five stages, over three to four weeks:

1. A 45-minute conversation with our talent partner about your experience and what you are looking for
2. A 60-minute technical discussion with Priya, focused on a campaign you have run and the decisions within it
3. A full on-site day: a 50-minute seminar on your own work to the scientific staff, followed by four individual meetings, a tour of the laboratory and pilot bay, and lunch with research associates in the group, without managers present
4. A 60-minute problem-solving session in which we present a real anonymised dataset from our stability work and discuss how you would interpret and follow it up; this is a conversation, not a test with a correct answer
5. A final conversation with our Chief Executive Officer and a reference discussion

We reimburse travel for the on-site day and we commit to a decision within five working days of it. If we decline, we will tell you why in specific terms if you would like us to.

## To apply

Please submit a curriculum vitae and a cover letter of no more than one page addressing one question: describe a protein engineering problem you worked on in which your initial hypothesis was wrong, and explain how you discovered that and what you did next. We read these carefully and they matter more to us than the publication list.`,
    },
    {
      key: "research-associate",
      title: "Research Associate II, Protein Expression",
      department: "Science",
      team: "Expression",
      location: "Cambridge, MA",
      address: CAMBRIDGE,
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "Massachusetts", currency: "USD", min: 75000, max: 90000 }] },
      body: `## Position summary

Thistlecove is seeking a Research Associate II to join our Expression group, which produces every enzyme variant the company evaluates. The group's output sets the pace of the entire engineering effort: if expression is late or inconsistent, three other groups wait.

The position reports to our Associate Director of Expression and is based on-site in Cambridge, Massachusetts.

## Principal responsibilities

### Expression and purification

- Execute expression screens in 96-deep-well format, typically four plates per week, and maintain the records that make them interpretable
- Purify variants by affinity and ion exchange chromatography, with quality control by gel electrophoresis and size exclusion
- Operate benchtop fermenters from 1 to 10 litres for variants advancing to secondary characterisation
  - Prepare media and inocula, monitor growth and induction, and sample on schedule
  - Record deviations promptly; a fermentation that behaved oddly and was not noted is a lost week

### Construct generation

- Assemble expression constructs by Golden Gate and Gibson methods from designs provided by the engineering and computational groups
- Verify constructs by sequencing and maintain the plasmid and strain repository, which currently holds about 5,200 entries

### Data and process

- Enter all results into our laboratory information system on the day they are generated
- Contribute to the improvement of protocols, and write them down when you improve them

## Required qualifications

- A bachelor's or master's degree in biochemistry, molecular biology, biotechnology or a related field
- At least two years of laboratory experience beyond coursework, in industry or in a research group, with recombinant protein expression and purification
- Hands-on competence with chromatography and with standard molecular cloning
- Meticulous record keeping. We will ask you at interview to describe how you organise your notebook, and we are serious about the question

## Preferred qualifications

- Experience with secreted expression in Bacillus or another Gram-positive host
- Familiarity with fermentation at any scale
- Comfort with basic scripting in Python or R for handling plate data

## Why this position is a good one

Research Associates at Thistlecove are authors on publications where they contributed, present at the Tuesday scientific meeting, and are included in the design discussions that precede the work they execute. Two of our current Scientists joined as Research Associates. The role is also genuinely busy, and we would rather say so than discover it with you in month two.`,
    },
    {
      key: "computational-biologist",
      title: "Computational Biologist",
      department: "Science",
      team: "Computational Biology",
      location: "Cambridge, MA",
      address: CAMBRIDGE,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## Overview

Thistlecove is seeking a Computational Biologist to strengthen the modelling and analysis that guide our enzyme engineering campaigns. We have characterised roughly 7,400 variants of our lead hydrolase lineage, with quantitative kinetic measurements on approximately 1,900 of them, across several substrates and assay formats. That dataset, and the models trained on it, determine which variants we build next. Making those predictions better is the most direct way a computational scientist can affect this company's trajectory.

The position is hybrid: three days per week on-site in Cambridge, Massachusetts, and two remote. We ask for the on-site days because the useful conversations happen beside the instrument that produced the surprising number.

## Responsibilities

### Model development

- Maintain and improve our variant effect prediction models
  - A protein language model fine-tuned on in-house assay data, currently achieving a Spearman correlation of 0.61 on held-out variants for thermostability and 0.43 for activity on fabric
  - Structure-based features from crystallographic and predicted structures
- Develop approaches that handle our real difficulty: the assay noise differs by orders of magnitude between screening tiers, and naively pooling tiers degrades the model

### Design

- Propose variant sets and library designs with the engineering group, and state the expected information gain, not only the expected improvement
- Implement active learning over design rounds, so that each campaign chooses between exploitation and exploration deliberately

### Structural and dynamic analysis

- Analyse molecular dynamics trajectories to address specific questions, principally loop flexibility near the active site and the structural basis of the epistasis we observe between stabilising substitutions
- Interpret structures as they arrive from our crystallography collaboration

### Data infrastructure

- Own the variant and assay data model within our laboratory information system, in collaboration with the automation engineer
- Build the analysis pipelines that turn plate reader output into kinetic parameters with error estimates, and make them reproducible

## Required qualifications

- A doctorate in computational biology, biophysics, bioinformatics, computer science or a related quantitative field, or a master's degree with four or more years of relevant experience
- Strong Python, including the scientific stack, and competence with at least one deep learning framework
- Demonstrated work on protein sequence or structure modelling, with results that informed experimental decisions
- Sound statistical judgement: you understand why a model with excellent cross-validation performance can fail completely on the next design round, and you know how to check for it
- The ability to present a model's limitations to experimentalists clearly and without defensiveness

## Preferred qualifications

- Experience with molecular dynamics simulation and its analysis
- Familiarity with enzyme kinetics and the specific pathologies of assays on insoluble substrates
- Experience with active learning or Bayesian optimisation in a laboratory setting, where the cost of an experiment is measured in weeks
- Contributions to open-source scientific software

## How the group works

Computational Biology is four people, reporting to our Director of Computational Science. We are embedded in the programme teams rather than operating as a service function: each computational scientist is attached to one or two engineering campaigns and attends their planning. Code lives in our internal repository with review required for anything that produces a design, and model versions are tied to the campaigns that used them, because in two years someone will ask which model proposed a variant and we intend to be able to answer.

## Interview process

A conversation with the hiring manager; a technical discussion of a modelling project you have led; an on-site day including a seminar and meetings with experimentalists you would support; and a final conversation with our Vice President of Science. We do not set take-home coding exercises; we would rather discuss code you have already written.`,
    },
    {
      key: "process-engineer",
      title: "Process Development Engineer, Scale-up",
      department: "Process Development",
      team: "Pilot Plant",
      location: "Cambridge, MA",
      address: CAMBRIDGE,
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "Massachusetts", currency: "USD", min: 110000, max: 130000 }] },
      body: `## Position summary

Thistlecove is seeking a Process Development Engineer to take enzymatic depolymerisation from the 200-litre pilot reactor we operate today towards the 2,000-litre system now being commissioned, and to produce the data package that a future commercial-scale design will rest upon.

An enzyme that performs beautifully in a 50-millilitre shake flask frequently disappoints at 200 litres. Shredded fabric does not suspend like a dissolved substrate; it floats, mats, wraps around impellers and makes a slurry whose rheology changes as the reaction proceeds. Heat transfer, mixing power and the mechanical handling of solids become the limiting considerations rather than catalysis. This role exists to understand and engineer that regime.

## Responsibilities

### Reactor operation and process characterisation

- Design and execute runs in the 200-litre and, once commissioned, the 2,000-litre reactor
  - Solids loading studies from 8 to 25 percent, with the mixing power and conversion consequences of each
  - Temperature and pH control strategy, including base addition to neutralise the acid generated as depolymerisation proceeds
  - Enzyme dosing strategy: single charge against staged addition
- Characterise mixing and mass transfer
  - Power per unit volume, tip speed and their effect on both suspension quality and enzyme integrity under shear
  - Quantify whether the loss of activity we see in the pilot bay exceeds what the same conditions produce in a stirred flask, and if so, why

### Downstream and recovery

- Develop solid-liquid separation for the residual fibre, principally cotton from blends, and characterise the recovered material
- Work with the analytical group on monomer purification, crystallisation of terephthalic acid, and the specification that a polymerisation partner would require
- Evaluate enzyme recovery and reuse, including immobilisation options

### Engineering analysis

- Maintain the mass and energy balances for the process, and the techno-economic model that converts them into dollars per tonne
- Identify, with numbers, which of the following dominates cost at scale: enzyme, heating, agitation, water, or monomer purification
- Prepare the basis of design for the next scale, and support the equipment selection and vendor conversations that follow

### Safety and compliance

- Author and maintain standard operating procedures and process hazard analyses for pilot operations
- Work with our Environment, Health and Safety lead on chemical handling, pressure equipment and waste streams

## Required qualifications

- A bachelor's or master's degree in chemical engineering, or a closely related engineering discipline
- At least four years of process development or scale-up experience in bioprocessing, specialty chemicals, pulp and paper, or another industry handling solid-liquid slurries
- Hands-on reactor experience at pilot scale: you have operated equipment yourself, not only specified it
- Competence with mass and energy balances and with techno-economic analysis
- Comfort with data analysis, in Python, in a spreadsheet, or in whatever tool you can defend

## Preferred qualifications

- Experience with enzymatic processes and an appreciation of what shear, foam and interfaces do to proteins
- Experience with solids handling: shredding, conveying, dewatering of fibrous material
- Familiarity with crystallisation and the purification of aromatic diacids
- Exposure to a process that moved from pilot to commercial scale, including the parts that went badly

## Context and expectations

Process Development is six people: three engineers, two associates and our Director of Process Development, who came from a specialty chemicals background and who will be your manager. The group sits alongside the pilot bay and works closely with the Enzyme Engineering and Analytical groups.

In the first year we expect two concrete deliverables: a characterised process at 18 percent solids loading with conversion above 90 percent on blended feedstock, and a techno-economic model credible enough to show to a prospective industrial partner. The 2,000-litre commissioning falls in the first six months and will be demanding.

Pilot work means occasional early starts and the occasional weekend sampling point. We staff for it rather than improvising, and the group shares it.`,
    },
    {
      key: "lab-operations",
      title: "Lab Operations Coordinator",
      department: "Operations",
      team: "Laboratory Operations",
      location: "Cambridge, MA",
      address: CAMBRIDGE,
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "Massachusetts", currency: "USD", min: 28, max: 33, interval: "1 HOUR" }] },
      // The one ad whose author pasted only the company blurb and the duties, as happens.
      layout: ["about", "role"],
      body: `## Position summary

Thistlecove is seeking a Laboratory Operations Coordinator to keep 11,000 square feet of wet laboratory and pilot space supplied, safe and functioning. Thirty-eight scientists depend on consumables being present and instruments being serviced.

## Responsibilities

- Receive and stock deliveries, and maintain inventory for approximately 900 catalogue items
- Place orders against approved requisitions and track them, chasing vendors when dates slip
- Manage chemical inventory and safety data sheets, including the annual reconciliation
- Coordinate hazardous and biological waste pickups, and maintain the manifests
- Schedule instrument maintenance and service visits, and escort technicians
- Monitor the autoclaves, cold storage and liquid nitrogen supply, and act when a freezer alarm sounds

## Required qualifications

- Two or more years of laboratory operations, stockroom or facilities experience
- Familiarity with chemical handling and hazardous waste rules, or the aptitude to learn them; we fund the training
- Organised and dependable, with the confidence to tell a senior scientist that an order was not placed because the requisition was incomplete
- Able to lift 50 pounds and to be on your feet for much of the day

## Schedule

Full-time, on-site, Monday to Friday, 7:30 to 16:00, which puts you ahead of the scientists. Overtime at time and a half when needed, which is rarely. Paid hourly at 28 to 33 dollars; the company's full benefits, including medical cover and the retirement match, apply to this position and are described on our careers page.`,
    },
    {
      key: "intern-summer",
      title: "Summer Intern, Analytical Chemistry",
      department: "Science",
      team: "Analytical",
      employmentType: "Intern",
      location: "Cambridge, MA",
      address: CAMBRIDGE,
      isRemote: false,
      workplaceType: "OnSite",
      compensation: { tiers: [{ title: "Massachusetts", currency: "USD", min: 25, max: 25, interval: "1 HOUR" }] },
      body: `## The internship

Thistlecove offers a twelve-week paid summer internship in our Analytical Chemistry group, running from early June to late August. The intern will work on a defined project with a named mentor, will present results at the company scientific meeting in the final week, and will be treated as a member of the group rather than an observer.

## The project

Our standard method for quantifying depolymerisation products is reversed-phase liquid chromatography with ultraviolet detection, resolving terephthalic acid, mono(2-hydroxyethyl) terephthalate and bis(2-hydroxyethyl) terephthalate. The method works. It takes eleven minutes per injection, and we run several hundred injections a week, which has made the instrument a bottleneck.

### Objectives

- Develop and validate a shortened method, with a target run time under four minutes, by evaluating column chemistry, particle size and gradient conditions
- Establish linearity, limit of quantification, repeatability and accuracy against the existing method on real hydrolysate samples
- Assess whether dye-derived species in post-consumer feedstock interfere under the faster conditions
- Document the validated method so the group can adopt it after you leave

### What the intern will learn

- Method development as a discipline, rather than the running of an inherited protocol
  - Why a shorter gradient can resolve less and still be the right choice
  - How a method is validated and what each validation parameter protects against
- Working with genuinely dirty samples, which is most of industrial analytical chemistry and almost none of undergraduate laboratory work

## Eligibility

- Currently enrolled in an undergraduate or master's programme in chemistry, biochemistry, chemical engineering or a related field, returning to study in the autumn
- Coursework in analytical chemistry, including instrumental analysis
- Hands-on chromatography experience is welcome but not required; the mentor expects to teach
- Authorised to work in the United States; we cannot sponsor a visa for this internship

## Terms

Paid at 25 dollars per hour for a 40-hour week, on-site for the full twelve weeks. We provide a transit pass and a 1,000 dollar housing stipend. Interns join the Tuesday scientific meeting and the group's journal club.

## Applying

Send a resume, an unofficial transcript and a paragraph on why this project interests you. We review from January and make offers on a rolling basis, usually filling the position by early March.`,
    },
    {
      key: "head-of-bd",
      title: "Head of Business Development",
      department: "Commercial",
      team: "Business Development",
      location: "Cambridge, MA",
      address: CAMBRIDGE,
      isRemote: true,
      workplaceType: "Hybrid",
      body: `## Position summary

Thistlecove is seeking a Head of Business Development to build the commercial relationships through which our technology reaches the market. We do not intend to own and operate recycling plants; our route is to license the enzyme and the process, supported by enzyme supply. Constructing those first agreements is this role.

## The commercial situation, stated plainly

- Two paid feasibility agreements, with a European fibre producer and a consortium of apparel brands, worth a combined 3.1 million dollars over two years
- No licence agreement and no commercial-scale deployment, and none before the pilot data package is complete, which we expect in roughly eighteen months
- Regulation is moving in our favour: extended producer responsibility for textiles, separate collection in the European Union, recycled content targets under discussion

A candidate who needs a finished product to sell should not apply.

## Responsibilities

### Partnerships and deals

- Build relationships with fibre producers, textile recyclers and apparel brands
- Lead feasibility and joint development agreements to signature, with our external counsel on licensing structures, field-of-use definitions and royalty mechanics
- Manage the two existing partnerships, which means delivering inconvenient news early

### Market and strategy

- Maintain our view of feedstock supply: where post-consumer textile is collected, sorted and priced, and who controls it
- Build and defend the commercial case that supports our Series B
- Bring market requirements back to the science and process groups in terms they can act on, such as the monomer purity specification a polymerisation partner will accept

## Required qualifications

- At least eight years in business development or commercial roles, including ownership of complex agreements from first contact to signature
- Experience in specialty chemicals, polymers, textiles, industrial biotechnology, or waste and recycling
- Demonstrated ability to negotiate licensing agreements involving intellectual property
- Sufficient technical literacy to discuss our process with a customer's engineers without a scientist present, and the judgement to bring one when it matters
- Willingness to travel approximately 30 percent, principally to Europe and Asia

Relationships in the polyester value chain, and experience commercialising a pre-revenue technology, are both preferred.

## Reporting and terms

Reports to our Chief Executive Officer and sits on the leadership team. Hybrid in Cambridge, Massachusetts, two to three days per week on-site. Compensation includes meaningful equity; the band is discussed in the first conversation.`,
    },
  ],
};
