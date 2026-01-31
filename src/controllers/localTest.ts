import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { normalizeText } from '../utils/textExtractorAndNormalization';
import { chunkText } from '../utils/chunker';
import { extractTextFromFile } from '../utils/fileExtractor';
import embeddingsService from '../services/embeddings';
import * as searchService from '../services/azureSearch';
import { log } from 'console';
import embeddings from '../services/embeddings';

const router = Router();

// POST /api/local/ingest
// body: { dirPath?: string, batchSize?: number }
router.post('/ingest', async (req: Request, res: Response) => {
  try {
    const dirPath = String(req.body?.dirPath || req.query?.dirPath || './data');
    const batchSize = Number(req.body?.batchSize || req.query?.batchSize || 50);

    if (!fs.existsSync(dirPath)) {
      return res.status(400).json({ error: `Directory not found: ${dirPath}` });
    }

    const files = (await fs.promises.readdir(dirPath)).map(f => path.join(dirPath, f));
    const docsToIndex: any[] = [];

    function makeSafeKey(raw: string) {
      // Allowed: letters, digits, underscore (_), dash (-), equal (=)  
      return raw.replace(/[^A-Za-z0-9_\-=]/g, '_'); // Replace any other char with underscore
    }

    for (const file of files) {
      const textRaw = await extractTextFromFile(file);
      const text = normalizeText(textRaw);

      console.log(`Processing file: ${file}, extracted ${text.length} characters`);
      console.log(`Sample text: ${text.slice(0, 400).replace(/\n/g, ' ')}...`);
      
      if (!text) continue;

      const chunks = chunkText(text, 800, 100);
      for (let i = 0; i < chunks.length; i++) {
        const content = chunks[i];
        const embResult = await embeddingsService.generateEmbedding(content, { source: 'local', chunkIndex: i });

        const rawId = `${path.basename(file)}-${i}`;
        const safeId = makeSafeKey(rawId);

        const doc = {
          id: safeId,
          content,
          // Azure Search index expects a vector field name (contentVector) matching the index definition
          contentVector: embResult.embedding,
          // Metadata must be a primitive (string) for the index; serialize the object
          metadata: JSON.stringify(embResult.metadata || {}),
        };

        docsToIndex.push(doc);

        if (docsToIndex.length >= batchSize) {
          await searchService.indexDocuments(docsToIndex.splice(0, docsToIndex.length));
        }
      }
    }

    // index remaining
    if (docsToIndex.length > 0) {
      await searchService.indexDocuments(docsToIndex);
    }

    res.json({ indexed: 'done' });
  } catch (err: any) {
    console.error('Error local ingest:', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/local/search
// body: { q: string, top?: number }
router.post('/search', async (req: Request, res: Response) => {
  try {
    const { q, top } = req.body;
    if (!q) return res.status(400).json({ error: 'Missing query (q) in body' });

    const results = await searchService.search(String(q), top ? Number(top) : 5);
    res.json({ results });
  } catch (err: any) {
    console.error('Error local search:', err);
    res.status(500).json({ error: err.message });
  }
});

// Convenience GET /api/local/search?q=... for quick browser testing
router.get('/search', async (req: Request, res: Response) => {
  try {
    const q = String(req.query.q || '');
    const top = req.query.top ? Number(req.query.top) : 5;
    if (!q) return res.status(400).json({ error: 'Missing query parameter q' });

    console.log(`🔎 Local search (GET) q=${q} top=${top}`);
    const results = await searchService.search(q, top);
    res.json({ results });
  } catch (err: any) {
    console.error('Error local search (GET):', err);
    res.status(500).json({ error: err.message });
  }
});

router.get('/vector/query', async (req: Request, res: Response) => {
	try {
    const q = String(req.query.q || '');
    const top = req.query.top ? Number(req.query.top) : 5;
		if (!q) return res.status(400).json({ error: 'Missing query parameter q' });

		// Embedding query
		const embResult = await embeddings.generateEmbedding(String(q));

		if (!embResult || !embResult.embedding) {
			return res.status(500).json({ error: 'Failed to get embedding for query' });
		}

		const results = await searchService.vectorSearch(embResult.embedding, top ? Number(top) : 5);
		res.json({ results });
	} catch (err: any) {
		res.status(500).json({ error: err.message });
	}
});

export default router;
