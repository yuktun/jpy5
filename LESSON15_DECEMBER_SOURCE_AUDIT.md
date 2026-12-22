# Lesson 15 teacher notes, 12 and 19 December 2026

The five PDF files in the app match the supplied originals byte for byte. The November reading and 5 December conversation handouts were already present. Their earlier source maps remain in the project. The app includes the text of the two Word handouts as classroom examples. The Word files and their embedded exercise scans stay outside the public package.

| Supplied source | Coverage | SHA-256 |
| --- | --- | --- |
| [28Nov26 働かない働きアリ.pdf](assets/worksheets/lesson15-reading-teacher-20261128.pdf) | 40 slides, unchanged | `27f40579137534661b91d62104c037ad266785b9817d355baf378f4740a1f447` |
| [5Dec26 Y5 Conversation.pdf](assets/worksheets/lesson15-conversation-teacher-20261205.pdf) | 32 slides, unchanged | `66b85164f9eec74ba9e24f8503e5c93fba4b2a1c9eb046bf14a029b4af4cd170` |
| [12Dec12 26 第15課　文法.pdf](assets/worksheets/lesson15-grammar-teacher-20261212.pdf) | 21 slides | `a069ee30c15e663597febead0e87555390f8ff548295cdd5be4442ee75afbb3f` |
| [12Dec26 conversation.pdf](assets/worksheets/lesson15-conversation-teacher-20261212.pdf) | 9 slides | `5f12974d354e94f6111ff33a295ca8e0043daf86ec3437ba264e5cf2dd337685` |
| `12月12日.docx` | 10 class examples | `83d2e328813deb220b99dba9eb08be612c6b5c34045500a5c267bb84acc3082b` |
| [12月19日　第15課　文法.pdf](assets/worksheets/lesson15-grammar-teacher-20261219.pdf) | 36 slides | `8f8890051457f541625db7c4addadb571a162555edae082cf8435890e4e1367f` |
| `12月19日.docx` | 18 class examples | `785ff4f1fbfcb9a7f9a0bbfd2bdc7ec3c1a3921c21378d00a18a9185757e7740` |

## Where to find the material

Page numbers refer to the slides in the PDF. The app supplies Chinese explanations and reading aids. Classroom examples and official textbook answers have separate labels.

| Source | Slides | Destination |
| --- | --- | --- |
| 12 Dec grammar | 1–7 | Title, three uses of という, reported speech, Ryukoku University, LED comparison and 用いる |
| 12 Dec grammar | 8–12 | たびに, classroom counterexamples, three predicate types and the difference from たびたび |
| 12 Dec grammar | 13–21 | に関する and に関して, noun modification, lecture feedback, particle choices and research titles |
| 12 Dec conversation | 1–2 | Dialogue blank ⑧, ending the Cantonese cuisine conversation, role play 5-1-2 |
| 12 Dec conversation | 3–6 | All three comprehension and five expression answers match the book. Listening cues appear with each answer. |
| 12 Dec conversation | 7–9 | Homecoming, birthday introductions and matchmaking role plays, vocabulary and source photo link |
| 19 Dec grammar | 1–12 | わけではない, scope of negation, まで, Marine Day and four warm-ups |
| 19 Dec grammar | 13–17 | のではないか, conjecture and attributed opinions |
| 19 Dec grammar | 18–27 | のだ, んだ and のである, five classroom multiple-choice versions alongside the book's free responses |
| 19 Dec grammar | 28–33 | ほどのものじゃない, modesty and degree |
| 19 Dec grammar | 34–36 | だけじゃなく, も and retained particles |

The 12 December Word document supplies four research titles and six findings for exercise 2 of に関する. The 19 December document supplies two and seven examples for exercise 2 of わけではない and three and six examples for the first two questions of のではないか. The last ３） has no response. The original model remains available. The transcribed text matches the Word paragraphs after removing numbering, whitespace and reading markup. The revision arrow and optional wording remain visible.

The teaching notes and nine ungraded questions are in `assets/ch15-teacher-december.js`. The 28 classroom responses are attached to six existing exercise IDs in `assets/ch15-textbook-exercises-data.js`. The local reference for `y1-l19-g004` follows the Japanese Study catalog wording for dropping な before に. The lesson's dialogue and scoring data are unchanged.

## Verification

Run `node scripts/test-lesson15-december.mjs` for the PDF hashes, grammar links, answers, word search, listening notes and saved drafts. Run `node scripts/test-textbook-exercises-offline.mjs` for the downloaded package. The PDF links require a connection.
