import { Router, Request, Response } from 'express';
import sharePointRoutes from '../controllers/sharepoint';
import searchRoutes from '../controllers/sheach';
import localRoutes from '../controllers/localTest';
const router = Router();

router.get('/health', (req: Request, res: Response) => {
  res.json({
    status: 'ok',
    message: 'API backend - Vectorisation SharePoint',
    timestamp: new Date().toISOString(),
  });
});

// Routes SharePoint
router.use('/sharepoint', sharePointRoutes);

// Routes Azure Search
router.use('/search', searchRoutes);

// Local ingestion & test routes (read files from local folder, vectorize, index, search)
router.use('/local', localRoutes);

export default router;