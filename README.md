# Free Questionnaire Citation Checker

Live: https://kushalpuriri7.github.io/questionnaire-citation-checker/

A free, static, client-side tool for buyers reviewing a vendor's answered security questionnaire. Drop an XLSX or CSV file; the checker detects the question, answer and citation columns (with manual mapping as a fallback) and marks each row as cited, uncited, empty answer or vague answer. It shows the percentage of answers with citations and exports a flagged CSV report.

- Your file never leaves your browser.
- Spreadsheet reading uses SheetJS Community Edition 0.20.3, bundled in vendor/ (Apache-2.0).
- Companion tool: [Vendor Security Questionnaire Builder](https://kushalpuriri7.github.io/vendor-questionnaire-builder/).

By [Kushal Puri](https://github.com/KUSHALPURIRI7), founder of [CiteTrust](https://citetrust-app.cloud.run). MIT License.
