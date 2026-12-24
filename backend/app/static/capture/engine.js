// On-device tools for the screenshot page: reading text, finding faces, suggesting abuse types,
// pixelating and packing the PNG. Adapted from the web project's captureEngine.ts, so the pictures
// from both apps have the same format.

export function validHttpUrl(value) {
    try {
        const u = new URL(value.trim());
        return /^https?:$/.test(u.protocol) ? u.href : null;
    }
    catch {
        return null;
    }
}
export function contextFor(order, flagged, count = 4) {
    const wanted = Math.max(3, Math.min(5, Number(count) || 4));
    const chosen = new Set();
    const flaggedSet = new Set(flagged);
    for (const id of flagged) {
        const at = order.indexOf(id);
        if (at < 0)
            continue;
        let before = Math.ceil(wanted / 2);
        let after = wanted - before;
        const availBefore = at;
        const availAfter = order.length - at - 1;
        if (availBefore < before) {
            after += before - availBefore;
            before = availBefore;
        }
        if (availAfter < after) {
            before = Math.min(availBefore, before + after - availAfter);
            after = availAfter;
        }
        for (let i = at - before; i <= at + after; i++) {
            if (i !== at && i >= 0 && i < order.length && !flaggedSet.has(order[i]))
                chosen.add(order[i]);
        }
    }
    return order.filter(id => chosen.has(id));
}
export function parseConversationLines(raw) {
    const lines = raw
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean);
    return lines.map((line, index) => {
        const match = /^([^:ঃ]{1,40})[:ঃ]\s+(.+)$/.exec(line);
        if (match && !/^https?$/i.test(match[1].trim())) {
            return { id: `m-${index + 1}`, author: match[1].trim(), text: match[2].trim() };
        }
        return { id: `m-${index + 1}`, author: '', text: line };
    });
}
let detectorPromise = null;

/** Word lists plus the small text model. The word lists alone still cover every type. */
export function loadDetector() {
    detectorPromise ??= (async () => {
        const [{ createDetector }, lexicon] = await Promise.all([import('./detector.js'), asset('lexicon.json')]);
        let model = null;
        try {
            const [{ createTextModel }, meta, weights] = await Promise.all([
                import('./text-model.js'),
                asset('text-model/model.json'),
                asset('text-model/model.bin', 'arrayBuffer'),
            ]);
            model = createTextModel(meta, new Int8Array(weights));
        }
        catch {
            // Keep going with the word lists.
        }
        return createDetector(lexicon, model);
    })().catch(error => {
        detectorPromise = null;
        throw error;
    });
    return detectorPromise;
}

async function asset(path, kind = 'json') {
    const response = await fetch(new URL(path, import.meta.url));
    if (!response.ok)
        throw new Error(`${path} is unavailable`);
    return response[kind]();
}

let scriptPromise = null;
let workerPromise = null;

function loadTesseract() {
    scriptPromise ??= new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = new URL('tesseract/tesseract.min.js', import.meta.url).href;
        script.onload = () => (window.Tesseract ? resolve() : reject(new Error('OCR did not start')));
        script.onerror = () => reject(new Error('OCR files are unavailable'));
        document.head.append(script);
    }).catch(error => {
        scriptPromise = null;
        throw error;
    });
    return scriptPromise;
}

function getOcrWorker() {
    workerPromise ??= (async () => {
        await loadTesseract();
        const base = new URL('tesseract/', import.meta.url).href;
        return window.Tesseract.createWorker(['ben', 'eng'], 1, {
            workerPath: base + 'worker.min.js',
            corePath: base + 'core/tesseract-core-simd-lstm.wasm.js',
            langPath: base + 'lang',
            workerBlobURL: false,
            gzip: false,
            cacheMethod: 'none',
        });
    })().catch(error => {
        workerPromise = null;
        throw error;
    });
    return workerPromise;
}

function groupOcrLines(lines) {
    const groups = [];
    for (const line of lines) {
        const last = groups.at(-1)?.at(-1);
        const height = last ? Math.max(last.y1 - last.y0, line.y1 - line.y0) : 0;
        if (last && line.y0 - last.y1 < height * 0.6 && Math.abs(line.x0 - last.x0) < height * 1.5) {
            groups.at(-1).push(line);
        }
        else {
            groups.push([line]);
        }
    }
    return groups;
}
export async function readText(source, region = null, singleBlock = false) {
    const box = region || { x: 0, y: 0, w: source.width, h: source.height };
    const scale = Math.max(1, Math.min(2, 2400 / Math.max(box.w, 1), Math.sqrt(16e6 / Math.max(box.w * box.h, 1))));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(box.w * scale));
    canvas.height = Math.max(1, Math.round(box.h * scale));
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, box.x, box.y, box.w, box.h, 0, 0, canvas.width, canvas.height);
    const worker = await getOcrWorker();
    await worker.setParameters({ tessedit_pageseg_mode: singleBlock ? '6' : '3', preserve_interword_spaces: '1' });
    const { data } = await worker.recognize(canvas, {}, { text: true, blocks: true });
    const lines = (data.blocks || [])
        .flatMap(b => b.paragraphs || [])
        .flatMap(p => p.lines || [])
        .map(l => ({
        text: (l.text || '').replace(/\s+/g, ' ').trim(),
        confidence: l.confidence ?? 0,
        x0: l.bbox.x0, y0: l.bbox.y0, x1: l.bbox.x1, y1: l.bbox.y1,
    }))
        .filter(l => l.text.length >= 2)
        .sort((a, b) => a.y0 - b.y0);
    return groupOcrLines(lines)
        .map(group => {
        const minX = Math.min(...group.map(l => l.x0));
        const minY = Math.min(...group.map(l => l.y0));
        const maxX = Math.max(...group.map(l => l.x1));
        const maxY = Math.max(...group.map(l => l.y1));
        return {
            text: group.map(l => l.text).join(' '),
            confidence: Math.round(group.reduce((sum, l) => sum + l.confidence, 0) / group.length),
            rect: {
                x: box.x + minX / scale,
                y: box.y + minY / scale,
                w: (maxX - minX) / scale,
                h: (maxY - minY) / scale,
            },
        };
    })
        .filter(p => p.confidence >= 30);
}
export async function findFaces(source) {
    const [graph, buffer, bitmap] = await Promise.all([
        asset('face/blazeface.json'),
        asset('face/blazeface.bin', 'arrayBuffer'),
        createImageBitmap(source),
    ]);
    const worker = new Worker(new URL('face-worker.js', import.meta.url), { type: 'module' });
    try {
        return await new Promise((resolve, reject) => {
            worker.onmessage = event => (event.data.error ? reject(new Error(event.data.error)) : resolve(event.data.faces));
            worker.onerror = event => reject(new Error(event.message || 'Face finder failed'));
            worker.postMessage({ graph, buffer, bitmap, width: source.width, height: source.height }, [buffer, bitmap]);
        });
    }
    finally {
        worker.terminate();
    }
}
export function pixelateRect(ctx, rect, block = 18) {
    const cw = ctx.canvas.width;
    const ch = ctx.canvas.height;
    const x = Math.max(0, Math.floor(rect.x));
    const y = Math.max(0, Math.floor(rect.y));
    const w = Math.min(cw - x, Math.ceil(rect.w));
    const h = Math.min(ch - y, Math.ceil(rect.h));
    if (w < 2 || h < 2)
        return;
    const cell = Math.max(16, block);
    const img = ctx.getImageData(x, y, w, h);
    const data = img.data;
    for (let by = 0; by < h; by += cell) {
        for (let bx = 0; bx < w; bx += cell) {
            const bw = Math.min(cell, w - bx);
            const bh = Math.min(cell, h - by);
            let r = 0, g = 0, b = 0, n = 0;
            for (let py = by; py < by + bh; py++) {
                for (let px = bx; px < bx + bw; px++) {
                    const i = (py * w + px) * 4;
                    r += data[i];
                    g += data[i + 1];
                    b += data[i + 2];
                    n++;
                }
            }
            const ar = Math.round(r / n), ag = Math.round(g / n), ab = Math.round(b / n);
            for (let py = by; py < by + bh; py++) {
                for (let px = bx; px < bx + bw; px++) {
                    const i = (py * w + px) * 4;
                    data[i] = ar;
                    data[i + 1] = ag;
                    data[i + 2] = ab;
                    data[i + 3] = 255;
                }
            }
        }
    }
    ctx.putImageData(img, x, y);
}
// ----- PNG iTXt packaging & SHA-256 (compatible with apps/extension/lib/evidence.js) -----
export const CAPTURE_KEYWORD = 'ObhijogHub-Capture';
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const crcTable = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++)
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        table[n] = c >>> 0;
    }
    return table;
})();
function crc32(bytes) {
    let crc = 0xffffffff;
    for (const b of bytes)
        crc = crcTable[(crc ^ b) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
}
export function addTextChunk(png, keyword, text) {
    if (!PNG_SIGNATURE.every((b, i) => png[i] === b))
        throw new Error('Not a PNG file');
    const encoder = new TextEncoder();
    const keyBytes = encoder.encode(keyword);
    const textBytes = encoder.encode(text);
    const data = new Uint8Array(keyBytes.length + 5 + textBytes.length);
    data.set(keyBytes, 0);
    data.set(textBytes, keyBytes.length + 5);
    const type = encoder.encode('iTXt');
    const chunk = new Uint8Array(12 + data.length);
    const view = new DataView(chunk.buffer);
    view.setUint32(0, data.length);
    chunk.set(type, 4);
    chunk.set(data, 8);
    view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
    const iend = png.length - 12;
    if (new TextDecoder().decode(png.subarray(iend + 4, iend + 8)) !== 'IEND') {
        throw new Error('PNG has no IEND chunk at the end');
    }
    const out = new Uint8Array(png.length + chunk.length);
    out.set(png.subarray(0, iend));
    out.set(chunk, iend);
    out.set(png.subarray(iend), iend + chunk.length);
    return out;
}
export function renderTextCaptureCanvas(flagged, context, meta) {
    const width = 960;
    const pad = 36;
    const maxWidth = width - pad * 2;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = 1200;
    const ctx = canvas.getContext('2d');
    const wrap = (text, font) => {
        ctx.font = font;
        const words = text.split(/\s+/).flatMap(word => word.match(/.{1,60}/gu) || ['']);
        const lines = [];
        let line = '';
        for (const word of words) {
            const test = line ? `${line} ${word}` : word;
            if (ctx.measureText(test).width > maxWidth - 24 && line) {
                lines.push(line);
                line = word;
            }
            else {
                line = test;
            }
        }
        if (line)
            lines.push(line);
        return lines.length ? lines : [''];
    };
    const blocks = [];
    for (const m of flagged) {
        blocks.push({
            kind: 'flagged',
            header: m.sender || 'Flagged message',
            lines: wrap(m.text, '18px system-ui, sans-serif'),
            footer: m.labels.length ? `Suggested: ${m.labels.join(', ')}` : undefined,
        });
    }
    for (const c of context) {
        blocks.push({
            kind: 'context',
            header: c.sender || 'Context message',
            lines: wrap(c.text, '16px system-ui, sans-serif'),
        });
    }
    let height = 140;
    for (const b of blocks) {
        height += 34 + b.lines.length * 26 + (b.footer ? 24 : 0) + 20;
    }
    canvas.height = Math.max(420, Math.min(16000, height + 40));
    ctx.fillStyle = '#f6fbfa';
    ctx.fillRect(0, 0, width, canvas.height);
    ctx.fillStyle = '#083d43';
    ctx.fillRect(0, 0, width, 88);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('ObhijogHub · Approved Text Capture', pad, 38);
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillStyle = '#c8f1ec';
    ctx.fillText(`Captured: ${meta.capturedAt}${meta.pageUrl ? ` · ${meta.pageUrl.slice(0, 80)}` : ''}`, pad, 66);
    let y = 114;
    for (const b of blocks) {
        const boxH = 30 + b.lines.length * 26 + (b.footer ? 24 : 0) + 12;
        ctx.fillStyle = b.kind === 'flagged' ? '#fff4f2' : '#ffffff';
        ctx.strokeStyle = b.kind === 'flagged' ? '#c83a2b' : '#c9d9d7';
        ctx.lineWidth = b.kind === 'flagged' ? 2 : 1;
        ctx.fillRect(pad, y, maxWidth, boxH);
        ctx.strokeRect(pad, y, maxWidth, boxH);
        ctx.fillStyle = b.kind === 'flagged' ? '#8f1f14' : '#315457';
        ctx.font = 'bold 14px system-ui, sans-serif';
        ctx.fillText(b.header, pad + 14, y + 22);
        ctx.fillStyle = '#102427';
        ctx.font = b.kind === 'flagged' ? '18px system-ui, sans-serif' : '16px system-ui, sans-serif';
        let ly = y + 48;
        for (const l of b.lines) {
            ctx.fillText(l, pad + 14, ly);
            ly += 26;
        }
        if (b.footer) {
            ctx.fillStyle = '#5a6d70';
            ctx.font = '13px system-ui, sans-serif';
            ctx.fillText(b.footer, pad + 14, ly);
        }
        y += boxH + 14;
    }
    return canvas;
}
