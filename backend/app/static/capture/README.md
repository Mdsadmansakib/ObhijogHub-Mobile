# Screenshot tool

The app opens this page in a web view. Reading text, finding faces, blurring and packing all happen
on the phone. The page can only request its own files (see `app/capture_page.py`), and the finished
picture goes to the app, not to the server. The app uploads it after the person approves.

| File | Origin |
| --- | --- |
| `index.html`, `studio.css`, `studio.js`, `engine.js`, `texts.js` | this project |
| `detector.js`, `text-model.js`, `face.js`, `face-worker.js`, `lexicon.json`, `text-model/` | copied unchanged from the web project's browser extension |
| `tesseract/` | Tesseract.js 7.0.0 and language files, see `tesseract/NOTICE.md` |
| `face/` | BlazeFace, see `face/NOTICE.md` |

`tesseract/` leaves out the relaxed-SIMD build, so `engine.js` names the core file to load.
`SHA256SUMS` lists the copied files. `tests/test_capture_page.py` checks them.
