import { Router, Request, Response } from 'express';
import * as searchService from '../services/azureSearch';
import embeddings from '../services/embeddings';

const router = Router();

router.post('/query', async (req: Request, res: Response) => {
	try {
		const { q, top } = req.body;
		if (!q) return res.status(400).json({ error: 'Missing query (q) in body' });

		const results = await searchService.search(String(q), top ? Number(top) : 5);
		res.json({ results });
	} catch (err: any) {
		res.status(500).json({ error: err.message });
	}
});

router.post('/vector/query', async (req: Request, res: Response) => {
	try {
		const { q, top } = req.body;
		if (!q) return res.status(400).json({ error: 'Missing query (q) in body' });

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
