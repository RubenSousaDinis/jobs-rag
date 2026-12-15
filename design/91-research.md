# Research 91: picking a PDF CV, read in the browser

Short, for one amendment to design 10. What good products and guides do, and what we take.

- **CV matchers take a file first** ([Jobright](https://jobright.ai/tools/resume-job-matcher),
  [Kickresume](https://www.kickresume.com/en/ai-job-matcher/), *observed* by the CPO in PRD 002). They
  upload it to their servers and rarely show the text they got. We keep the box, so the visitor sees
  and can fix what was read: the one thing a server-side upload hides.
- **GOV.UK file upload** ([component](https://design-system.service.gov.uk/components/file-upload/),
  *observed*): a visible label, short button text, and one specific error per failure ("The selected
  file must be a PDF", "…must be smaller than…", "…is password protected", "…is empty"). We take one
  error per failure, named, placed by the control that caused it. We say what to do next in each
  ("Paste the text instead") because pasting is always the way out here.
- **Label in name** ([WCAG 2.5.3](https://www.w3.org/WAI/WCAG22/Understanding/label-in-name.html)):
  the picker's accessible name is its visible text, "Choose a PDF", with the limits as its
  description. A `<label>` wrapping a hidden `<input type=file>` is not focusable in every browser;
  a real `<button>` that calls `input.click()` is, and voice control can say its name.
- **Confirming a destructive change** ([NN/g on confirmation dialogs](https://www.nngroup.com/articles/confirmation-dialog/),
  *observed*): ask only when something is lost, name what is lost, and label the buttons with the
  outcome ("Replace the text" / "Keep my text"), not "OK" / "Cancel". We ask inline, in the form, so
  the text that would be lost stays in view; `window.confirm` hides it and can't be styled or read in
  our words.
- **Text order from PDFs** ([PDF.js](https://mozilla.github.io/pdf.js/), `getTextContent`,
  *judgment* from how it works): text items come in content-stream order, which for designed,
  two-column CVs often interleaves the columns. No layout repair is in scope, so the note asking the
  visitor to check the order is shown every time, not guessed.
