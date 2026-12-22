import path from 'node:path';

export interface ExtractedPage {
  page: number | null;
  text: string;
}

export interface ExtractionResult {
  pages: ExtractedPage[];
  pageCount: number | null;
  warning?: string;
}

export interface Chunk {
  index: number;
  page: number | null;
  content: string;
}

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tiff', 'heic']);
const TEXT_EXT = new Set(['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'yaml', 'yml', 'log', 'xml', 'ics']);
const HTML_EXT = new Set(['html', 'htm']);
const CODE_EXT = new Set(['ts', 'tsx', 'js', 'jsx', 'py', 'sql', 'css', 'sh']);

export function fileExtension(name: string): string {
  return path.extname(name).toLowerCase().replace('.', '');
}

export function isSupportedUpload(name: string): boolean {
  const ext = fileExtension(name);
  return (
    ['pdf', 'docx', 'xlsx', 'xls'].includes(ext) ||
    IMAGE_EXT.has(ext) ||
    TEXT_EXT.has(ext) ||
    HTML_EXT.has(ext) ||
    CODE_EXT.has(ext)
  );
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, '\n')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const MAX_TEXT = 600_000;

/** Extract plain text from an uploaded business document. Only parses — never executes content. */
export async function extractDocument(fileName: string, mime: string, buffer: Buffer): Promise<ExtractionResult> {
  const ext = fileExtension(fileName);
  try {
    if (ext === 'pdf' || mime === 'application/pdf') {
      const { extractText } = await import('unpdf');
      const res = await extractText(new Uint8Array(buffer), { mergePages: false });
      const pages: string[] = Array.isArray(res.text) ? res.text : [String(res.text ?? '')];
      return {
        pages: pages.map((t, i) => ({ page: i + 1, text: (t || '').trim() })).filter((p) => p.text),
        pageCount: pages.length,
      };
    }
    if (ext === 'docx') {
      const mammoth = await import('mammoth');
      const res = await mammoth.extractRawText({ buffer });
      const text = (res.value || '').replace(/\n{3,}/g, '\n\n').trim();
      return { pages: text ? [{ page: null, text }] : [], pageCount: null, warning: text ? undefined : 'The DOCX file contains no extractable text.' };
    }
    if (ext === 'xlsx' || ext === 'xls') {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(buffer, { type: 'buffer', cellDates: true, dense: true });
      const parts: string[] = [];
      for (const sheetName of wb.SheetNames.slice(0, 30)) {
        const sheet = wb.Sheets[sheetName];
        if (!sheet) continue;
        const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
        if (csv.trim()) parts.push(`## Sheet: ${sheetName}\n${csv.slice(0, 120_000)}`);
      }
      const text = parts.join('\n\n').trim();
      return { pages: text ? [{ page: null, text }] : [], pageCount: wb.SheetNames.length, warning: text ? undefined : 'The spreadsheet contains no data.' };
    }
    if (TEXT_EXT.has(ext) || CODE_EXT.has(ext) || mime.startsWith('text/')) {
      const text = buffer.toString('utf8').replace(/\u0000/g, '').trim();
      return { pages: text ? [{ page: null, text }] : [], pageCount: null };
    }
    if (HTML_EXT.has(ext) || mime === 'text/html') {
      const text = stripHtml(buffer.toString('utf8'));
      return { pages: text ? [{ page: null, text }] : [], pageCount: null };
    }
    if (IMAGE_EXT.has(ext) || mime.startsWith('image/')) {
      return {
        pages: [],
        pageCount: 1,
        warning:
          'OCR is not available in this build, so no text was extracted from this image. The file is stored, listed and findable by file name, folder and notes. Add a description in the document notes or upload a text version for full search.',
      };
    }
    throw new Error(`Unsupported file type: .${ext || '?'}`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown error';
    if (/Unsupported file type/.test(msg)) throw err;
    throw new Error(`Could not read this file: ${msg.slice(0, 200)}`);
  }
}

/** Split pages into overlapping chunks suitable for retrieval. */
export function chunkPages(pages: ExtractedPage[], targetChars = 1100, overlap = 150): Chunk[] {
  const chunks: Chunk[] = [];
  let index = 0;
  for (const pg of pages) {
    let text = (pg.text || '').replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
    if (!text) continue;
    if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT);
    // Prefer paragraph/sentence boundaries.
    const paragraphs = text.split(/\n{2,}|\n(?=[A-Z0-9#\-*•])/).map((p) => p.trim()).filter(Boolean);
    let buf = '';
    const flush = () => {
      const t = buf.trim();
      if (t.length >= 20) {
        chunks.push({ index: index++, page: pg.page, content: t.slice(0, 2400) });
      }
      buf = overlap > 0 && t.length > overlap ? t.slice(-overlap) + ' ' : '';
    };
    for (const para of paragraphs) {
      if (buf.length + para.length + 1 > targetChars && buf.length > 0) flush();
      if (para.length > targetChars * 1.6) {
        // Very long paragraph: hard split.
        let pos = 0;
        while (pos < para.length) {
          const slice = para.slice(pos, pos + targetChars);
          if (buf.length + slice.length > targetChars && buf.length) flush();
          buf += slice;
          pos += targetChars;
          if (pos < para.length) flush();
        }
      } else {
        buf += (buf ? '\n' : '') + para;
      }
    }
    if (buf.trim().length >= 20) {
      const t = buf.trim();
      chunks.push({ index: index++, page: pg.page, content: t.slice(0, 2400) });
    }
  }
  return chunks;
}
