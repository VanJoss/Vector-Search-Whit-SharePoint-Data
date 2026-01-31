import fs from 'fs';
import path from 'path';
import mammoth from 'mammoth';
import pdfParse from 'pdf-parse';
import { normalizeText } from './textExtractorAndNormalization';

/**
 * Configuration pour la lecture des fichiers volumineux
 */
const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB max
const CHUNK_SIZE = 64 * 1024; // 64 KB chunks pour streaming
const LARGE_FILE_THRESHOLD = 10 * 1024 * 1024; // 10 MB

/**
 * Extrait le texte brut d'un fichier en fonction de son extension
 * Supporte: .txt, .pdf, .md, .docx (et autres formats courants)
 * Gère les fichiers volumineux avec streaming
 * 
 * @param filePath Chemin absolu du fichier
 * @returns Texte brut extrait du fichier
 */
export async function extractTextFromFile(filePath: string): Promise<string> {
  const ext = path.extname(filePath).toLowerCase();
  
  console.log(`📄 Extracting from file: ${path.basename(filePath)} (ext: ${ext})`);

  // Vérifier que le fichier existe
  if (!fs.existsSync(filePath)) {
    throw new Error(`File not found: ${filePath}`);
  }

  // Vérifier la taille du fichier
  const stats = fs.statSync(filePath);
  if (stats.size > MAX_FILE_SIZE) {
    console.warn(`⚠️ File size ${stats.size} exceeds limit ${MAX_FILE_SIZE}, may be truncated`);
  }

  // Dispatcher par extension
  switch (ext) {
    case '.txt':
    case '.md':
    case '.markdown':
    case '.log':
    case '.csv':
      return await extractTextFromTxt(filePath);

    case '.pdf':
      return await extractTextFromPdf(filePath);

    case '.docx':
      return await extractTextFromDocx(filePath);

    case '.json':
      return await extractTextFromJson(filePath);

    case '.html':
    case '.htm':
    case '.xml':
      return await extractTextFromMarkup(filePath);

    default:
      console.warn(`⚠️ Unsupported file extension: ${ext}, attempting text extraction for ${path.basename(filePath)}`);
      // Tentative de lecture en tant que texte brut
      try {
        return await extractTextFromTxt(filePath);
      } catch {
        return '';
      }
  }
}

/**
 * Extrait texte depuis un fichier TXT/MD (avec streaming pour gros fichiers)
 */
async function extractTextFromTxt(filePath: string): Promise<string> {
  try {
    const stats = fs.statSync(filePath);
    
    // Streaming pour gros fichiers, lecture simple pour petits
    if (stats.size > LARGE_FILE_THRESHOLD) {
      console.log(`📊 Large file detected (${(stats.size / 1024 / 1024).toFixed(2)} MB), using streaming...`);
      return await readFileAsStream(filePath);
    } else {
      // Pour petit fichier, lecture simple
      const content = await fs.promises.readFile(filePath, 'utf-8');
      console.log(`✅ Extracted ${content.length} chars from text file`);
      return content;
    }
  } catch (err: any) {
    console.error(`❌ Error reading text file ${filePath}:`, err.message);
    throw err;
  }
}

/**
 * Extrait texte depuis un PDF (via pdf-parse)
 * Inspiré du worker optimisé : retry/backoff, nettoyage, logs, GC hint
 */
async function extractTextFromPdf(filePath: string): Promise<string> {
  const fileName = path.basename(filePath);

  // helper log
  const log = (step: string, message: string) => {
    const ts = new Date().toISOString();
    console.log(`[${ts}] [PDF:${fileName}] [${step}] ${message}`);
  };

  // Retry/backoff utilitaire
  async function retryWithBackoff<T>(fn: () => Promise<T>, context: string, maxRetries = 3): Promise<T> {
    let lastError: any = null;
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        return await fn();
      } catch (error: any) {
        lastError = error;
        // don't retry on auth-like 403
        if (error && (error.statusCode === 403 || error.status === 403)) {
          log('retry', `Auth error (not retrying): ${error.message || error}`);
          throw error;
        }
        if (attempt < maxRetries - 1) {
          const delay = Math.min(1000 * Math.pow(2, attempt), 10000);
          log('retry', `⚠️ ${context} failed (attempt ${attempt + 1}/${maxRetries}). Retrying in ${delay}ms: ${error.message || error}`);
          await new Promise(res => setTimeout(res, delay));
        }
      }
    }
    throw lastError || new Error('Unknown error in retryWithBackoff');
  }

  try {
    const stats = fs.statSync(filePath);
    if (stats.size > LARGE_FILE_THRESHOLD) {
      log('info', `Large PDF detected (${(stats.size / 1024 / 1024).toFixed(2)} MB), will attempt optimized parse`);
    }

    // Lecture du fichier en buffer — nécessaire pour pdf-parse
    let dataBuffer: Buffer;
    try {
      dataBuffer = await fs.promises.readFile(filePath);
    } catch (err: any) {
      log('error', `Failed to read file: ${err.message || err}`);
      throw err;
    }

    // Appel pdf-parse avec retry/backoff
    let parsed: any;
    try {
      parsed = await retryWithBackoff(() => pdfParse(dataBuffer), `pdf-parse ${fileName}`, 3);
    } catch (err: any) {
      log('error', `pdf-parse failed after retries: ${err.message || err}`);
      // libérer buffer avant de sortir
      dataBuffer = null as any;
      if (global.gc) global.gc();
      return '';
    }

    // libérer buffer le plus tôt possible
    dataBuffer = null as any;
    if (global.gc) global.gc();

    const cleanedText = normalizeText(parsed.text);
    if (!cleanedText) {
      log('warn', `⚠️ PDF appears empty after cleaning`);
      return '';
    }

    log('success', `✅ Extracted ${cleanedText.length} chars from PDF (${parsed.numpages} pages)`);
    return cleanedText;
  } catch (err: any) {
    log('fatal', `❌ PDF extraction failed: ${err.message || err}`);
    return '';
  }
}

/**
 * Extrait texte depuis un DOCX (via mammoth)
 */
async function extractTextFromDocx(filePath: string): Promise<string> {
  try {
    const stats = fs.statSync(filePath);
    
    if (stats.size > LARGE_FILE_THRESHOLD) {
      console.log(`📊 Large DOCX detected (${(stats.size / 1024 / 1024).toFixed(2)} MB), processing...`);
    }

    // Utiliser mammoth avec options optimisées
    const result = await mammoth.extractRawText({ 
      path: filePath,
      // Options pour meilleure extraction
    });
    
    if (result?.value) {
      console.log(`✅ Extracted ${result.value.length} chars from DOCX`); 
      if (result.messages && result.messages.length > 0) {
        console.warn(`⚠️ DOCX extraction warnings:`, result.messages);
      }
      return result.value;
    }
    
    console.warn(`⚠️ DOCX parser returned empty text for ${path.basename(filePath)}`);
    return '';
  } catch (err: any) {
    console.warn(`❌ DOCX extraction failed for ${path.basename(filePath)}: ${err?.message || err}`);
    return '';
  }
}

/**
 * Extrait texte depuis un JSON (pretty-print ou simple join)
 */
async function extractTextFromJson(filePath: string): Promise<string> {
  try {
    const stats = fs.statSync(filePath);
    
    let content: string;
    if (stats.size > LARGE_FILE_THRESHOLD) {
      console.log(`📊 Large JSON detected (${(stats.size / 1024 / 1024).toFixed(2)} MB), using streaming...`);
      content = await readFileAsStream(filePath);
    } else {
      content = await fs.promises.readFile(filePath, 'utf-8');
    }
    
    const json = JSON.parse(content);
    const flattened = flattenJson(json).join('\n');
    console.log(`✅ Extracted ${flattened.length} chars from JSON`);
    return flattened;
  } catch (err: any) {
    console.warn(`❌ JSON extraction failed for ${path.basename(filePath)}: ${err?.message || err}`);
    return '';
  }
}

/**
 * Extrait texte depuis HTML/XML (supprime les balises)
 */
async function extractTextFromMarkup(filePath: string): Promise<string> {
  try {
    const content = await extractTextFromTxt(filePath);
    
    // Suppression basique des balises HTML/XML
    const textOnly = content
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '') // Retirer scripts
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '') // Retirer styles
      .replace(/<[^>]+>/g, ' ') // Retirer balises
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, ' ') // Normaliser espaces
      .trim();
    
    console.log(`✅ Extracted ${textOnly.length} chars from markup file`);
    return textOnly;
  } catch (err: any) {
    console.warn(`❌ Markup extraction failed for ${path.basename(filePath)}: ${err?.message || err}`);
    return '';
  }
}

/**
 * Flatten JSON object to array of text lines
 */
function flattenJson(obj: any, prefix = '', depth = 0): string[] {
  const lines: string[] = [];
  const MAX_DEPTH = 20; // Éviter récursion infinie

  if (depth > MAX_DEPTH) {
    return [`${prefix}: [max depth reached]`];
  }

  if (obj === null || obj === undefined) {
    return [`${prefix}: null`];
  }

  if (typeof obj === 'string' || typeof obj === 'number' || typeof obj === 'boolean') {
    return prefix ? [`${prefix}: ${obj}`] : [String(obj)];
  }

  if (Array.isArray(obj)) {
    if (obj.length === 0) {
      return [`${prefix}: []`];
    }
    obj.forEach((item, idx) => {
      const newPrefix = prefix ? `${prefix}[${idx}]` : `[${idx}]`;
      lines.push(...flattenJson(item, newPrefix, depth + 1));
    });
  } else if (typeof obj === 'object') {
    const keys = Object.keys(obj);
    if (keys.length === 0) {
      return [`${prefix}: {}`];
    }
    for (const key of keys) {
      const value = obj[key];
      const newPrefix = prefix ? `${prefix}.${key}` : key;
      lines.push(...flattenJson(value, newPrefix, depth + 1));
    }
  }

  return lines;
}

/**
 * Lecture d'un gros fichier par streaming (pour TXT/MD)
 */
async function readFileAsStream(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: string[] = [];
    let totalSize = 0;
    
    const stream = fs.createReadStream(filePath, { 
      encoding: 'utf-8',
      highWaterMark: CHUNK_SIZE
    });

    stream.on('data', (chunk: string | Buffer) => {
      const text = typeof chunk === 'string' ? chunk : chunk.toString('utf-8');
      chunks.push(text);
      totalSize += text.length;
      
      // Limite de sécurité pour éviter dépassement mémoire
      if (totalSize > MAX_FILE_SIZE * 2) {
        stream.destroy();
        reject(new Error(`File content exceeds memory limit`));
      }
    });

    stream.on('end', () => {
      const text = chunks.join('');
      console.log(`✅ Streamed ${text.length} chars from large file`);
      resolve(text);
    });

    stream.on('error', (err) => {
      console.error(`❌ Stream error:`, err);
      reject(err);
    });
  });
}

export default {
  extractTextFromFile,
};
