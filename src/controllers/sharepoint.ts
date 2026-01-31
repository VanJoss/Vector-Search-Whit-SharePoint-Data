/**
 * Routes SharePoint API
 * Endpoints pour récupérer et préparer les données SharePoint
 */
import { Router, Request, Response } from 'express';
import * as spService from '../services/sharepoint';
import { normalizeText } from '../utils/textExtractorAndNormalization';
import { chunkText } from '../utils/chunker';
import embeddingsService from '../services/embeddings';
import * as searchService from '../services/azureSearch';

const router = Router();

router.get('/siteId', async (req: Request, res: Response) => {
  try {
    const { siteName } = req.query;
    if (!siteName) {
      return res.status(400).json({ error: 'siteName query parameter required' });
    }

    console.log(`\n📡 Request: GET /api/sharepoint/siteId?siteName=${siteName}`);
    const token = await spService.getAccessToken();
    const id = await spService.getSiteId(token, String(siteName));
    res.json({ siteId: id });
  } catch (err: any) {
    console.error("❌ Error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

router.get('/documents/:siteId', async (req: Request, res: Response) => {
  try {
    const token = await spService.getAccessToken();
    const docs = await spService.getDocuments(token, req.params.siteId);
    res.json(docs);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/lists/:siteId', async (req: Request, res: Response) => {
  try {
    const token = await spService.getAccessToken();
    const lists = await spService.getLists(token, req.params.siteId);
    res.json(lists);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/lists/:siteId/items/:listId', async (req: Request, res: Response) => {
  try {
    const token = await spService.getAccessToken();
    const items = await spService.getListItems(token, req.params.siteId, req.params.listId);
    res.json(items);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/pages/:siteId', async (req: Request, res: Response) => {
  try {
    const token = await spService.getAccessToken();
    const pages = await spService.getPages(token, req.params.siteId);
    res.json(pages);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Endpoint d'ingestion: récupère, normalise, chunk, vectorise et indexe
router.post('/ingest/:siteId', async (req: Request, res: Response) => {
  try {
    const siteId = req.params.siteId;
    const token = await spService.getAccessToken();

    const documents = await spService.getDocuments(token, siteId);
    const pages = await spService.getPages(token, siteId);

    const sources = [...(documents || []), ...(pages || [])];

    const indexedDocs: any[] = [];

    for (const source of sources) {
      const text = normalizeText(source.content || source.name || source.webUrl || source.description || '');
      const chunks = chunkText(text);

      for (let i = 0; i < chunks.length; i++) {
        const emb = await embeddingsService.generateEmbedding(chunks[i], { source: 'sharepoint', chunkIndex: i });

        const doc = {
          id: `${source.id || source.webUrl}-${i}`,
          content: chunks[i],
          contentVector: emb.embedding,
          metadata: JSON.stringify(emb.metadata || {}),
        };

        indexedDocs.push(doc);
      }
    }

    // Indexer par batch
    const batch = indexedDocs.map(d => ({
      ...d,
      // Azure Search expects a key field named 'id' by convention
      '@search.action': 'upload'
    }));

    await searchService.indexDocuments(batch);

    res.json({ indexed: indexedDocs.length });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;