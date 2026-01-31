/**
 * Service Embeddings - Optimisé pour la mémoire
 */

import { OpenAI } from 'openai';
import { getAzureOpenAIConfig } from '../config/credentiels';
import { v4 as uuidv4 } from 'uuid';
import { normalizeText } from '../utils/textExtractorAndNormalization';

interface EmbeddingResult {
  id: string;
  originalText: string;
  embedding: number[];
  tokenCount?: number;
  metadata: {
    source?: string;
    chunkIndex?: number;
    createdAt: string;
  };
}

interface BatchEmbeddingResult {
  totalCount: number;
  successCount: number;
  errorCount: number;
  results: EmbeddingResult[];
  errors?: Array<{ text: string; error: string }>;
}

export class EmbeddingsService {
  private client: OpenAI;
  private deploymentName: string;

  constructor() {
    const { endpoint, apiKey, embeddingDeployment, apiVersion } = getAzureOpenAIConfig();
    
    this.client = new OpenAI({
      apiKey,
      baseURL: `${endpoint}/openai/deployments/${embeddingDeployment}`,
      defaultQuery: { "api-version": apiVersion },
      defaultHeaders: { "api-key": apiKey },
    });
    this.deploymentName = embeddingDeployment;
  }

  async generateEmbedding(
    text: string,
    metadata?: { source?: string; chunkIndex?: number }
  ): Promise<EmbeddingResult> {
    try {
      const cleanedText = normalizeText(text);

      if (cleanedText.length === 0) {
        throw new Error('Le texte à vectoriser est vide après nettoyage');
      }

      const estimatedTokens = this.estimateTokenCount(cleanedText);
      if (estimatedTokens > 8191) {
        console.warn(`⚠️ Texte tronqué (${estimatedTokens} > 8191 tokens)`);
      }

      const response = await this.client.embeddings.create({
        model: this.deploymentName,
        input: cleanedText,
      });

      if (!response.data || response.data.length === 0) {
        throw new Error('Aucun embedding retourné');
      }

      const embedding = response.data[0].embedding as number[];

      return {
        id: uuidv4(),
        originalText: cleanedText,
        embedding,
        tokenCount: estimatedTokens,
        metadata: {
          source: metadata?.source,
          chunkIndex: metadata?.chunkIndex,
          createdAt: new Date().toISOString(),
        },
      };
    } catch (error) {
      console.error('❌ Erreur génération embedding:', error);
      throw error;
    }
  }

  /**
   * VERSION OPTIMISÉE - Traite par petits batches sans tout garder en mémoire
   */
  async generateEmbeddingsBatch(
    texts: string[],
    metadata?: { source?: string; chunkIndex?: number }
  ): Promise<BatchEmbeddingResult> {
    try {
      if (!texts || texts.length === 0) {
        throw new Error('Aucun texte fourni');
      }

      // OPTIMISATION: Limiter à 50 textes max par batch API
      const maxBatchSize = 50;
      if (texts.length > maxBatchSize) {
        console.warn(`⚠️ Batch trop grand (${texts.length}), limité à ${maxBatchSize}`);
        texts = texts.slice(0, maxBatchSize);
      }

      const cleanedTexts = texts.map(text => normalizeText(text));

      const response = await this.client.embeddings.create({
        model: this.deploymentName,
        input: cleanedTexts,
      });

      if (!response.data || response.data.length === 0) {
        throw new Error('Aucun embedding retourné');
      }

      const results: EmbeddingResult[] = response.data.map((item: any, index: number) => ({
        id: uuidv4(),
        originalText: cleanedTexts[index].substring(0, 200),
        embedding: item.embedding as number[],
        tokenCount: this.estimateTokenCount(cleanedTexts[index]),
        metadata: {
          source: metadata?.source,
          chunkIndex: metadata?.chunkIndex !== undefined ? metadata.chunkIndex + index : index,
          createdAt: new Date().toISOString(),
        },
      }));

      return {
        totalCount: texts.length,
        successCount: results.length,
        errorCount: 0,
        results,
      };
    } catch (error) {
      console.error('❌ Erreur batch embeddings:', error);
      throw error;
    }
  }

  /**
   * VERSION STREAMING - Traite les chunks sans tout accumuler en mémoire
   * Utilise un callback pour traiter chaque batch immédiatement
   */
  async generateEmbeddingsFromChunksStreaming(
    chunks: Array<{ id: string; content: string; metadata?: any }>,
    onBatchComplete: (results: EmbeddingResult[]) => Promise<void>
  ): Promise<{ totalCount: number; successCount: number; errorCount: number }> {
    try {
      if (!chunks || chunks.length === 0) {
        throw new Error('Aucun chunk fourni');
      }

      console.log(`🔄 Vectorisation streaming de ${chunks.length} chunks...`);

      let successCount = 0;
      let errorCount = 0;

      // OPTIMISATION: Petits batches de 20
      const batchSize = 20;
      
      for (let i = 0; i < chunks.length; i += batchSize) {
        const batch = chunks.slice(i, Math.min(i + batchSize, chunks.length));
        const textsToEmbed = batch.map(c => c.content);

        try {
          const batchResult = await this.generateEmbeddingsBatch(
            textsToEmbed,
            batch[0].metadata
          );

          // Associer les embeddings aux chunks originaux
          const results = batchResult.results.map((result, idx) => ({
            ...result,
            id: batch[idx].id,
          }));

          // IMPORTANT: Traiter immédiatement sans accumuler
          await onBatchComplete(results);
          successCount += results.length;

          console.log(`📊 ${Math.min(i + batchSize, chunks.length)}/${chunks.length} chunks`);
        } catch (batchError) {
          errorCount += batch.length;
          console.error(`❌ Erreur batch ${i}-${i + batchSize}:`, (batchError as Error).message);
        }

        // Petit délai pour éviter rate limiting
        await new Promise(resolve => setTimeout(resolve, 200));
      }

      return {
        totalCount: chunks.length,
        successCount,
        errorCount,
      };
    } catch (error) {
      console.error('❌ Erreur vectorisation chunks:', error);
      throw error;
    }
  }

  cosineSimilarity(vec1: number[], vec2: number[]): number {
    const dotProduct = vec1.reduce((sum, a, i) => sum + a * vec2[i], 0);
    const norm1 = Math.sqrt(vec1.reduce((sum, a) => sum + a * a, 0));
    const norm2 = Math.sqrt(vec2.reduce((sum, a) => sum + a * a, 0));

    if (norm1 === 0 || norm2 === 0) return 0;
    return dotProduct / (norm1 * norm2);
  }


  private estimateTokenCount(text: string): number {
    return Math.ceil(text.length / 4);
  }
}

export default new EmbeddingsService();