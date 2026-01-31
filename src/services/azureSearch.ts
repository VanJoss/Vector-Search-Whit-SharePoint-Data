import { SearchClient, AzureKeyCredential } from '@azure/search-documents';
import { getAzureSearchConfig } from '../config/credentiels';

const { endpoint, adminKey, indexName } = getAzureSearchConfig();

// Interface pour le document indexé
interface SearchDocument {
  id: string;
  content: string;
  metadata?: string;
  contentVector?: number[];
}

const searchClient = new SearchClient(endpoint, indexName, new AzureKeyCredential(adminKey));

const API_VERSION = '2023-11-01';
const EMBEDDING_DIM = Number(process.env.AZURE_EMBEDDING_DIMENSIONS || 1536);

async function ensureIndexExists() {
  try {
    const checkUrl = `${endpoint}/indexes/${indexName}?api-version=${API_VERSION}`;
    const checkResponse = await fetch(checkUrl, {
      method: 'GET',
      headers: {
        'api-key': adminKey,
        'Content-Type': 'application/json'
      }
    });

    if (checkResponse.ok) {
      console.log(`✅ Index '${indexName}' existe déjà`);
      return { created: false };
    }
  } catch (e) {
    // if error we proceed to create
    console.log(`ℹ️ Index '${indexName}' introuvable, création en cours...`);
  }

  return await createVectorIndex();
}

async function createVectorIndex() {
  try {
    const indexDefinition = {
      name: indexName,
      fields: [
        {
          name: 'id',
          type: 'Edm.String',
          key: true,
          filterable: true,
          sortable: true
        },
        {
          name: 'content',
          type: 'Edm.String',
          searchable: true,
          filterable: false
        },
        {
          name: 'contentVector',
          type: 'Collection(Edm.Single)',
          searchable: true,
          dimensions: EMBEDDING_DIM,
          vectorSearchProfile: `vector-profile-valione-${EMBEDDING_DIM}-cosine`
        },
        {
          name: 'metadata',
          type: 'Edm.String',
          filterable: true,
          searchable: false
        }
      ],
      vectorSearch: {
        profiles: [
          {
            name: `vector-profile-valione-${EMBEDDING_DIM}-cosine`,
            algorithm: `hnsw-${EMBEDDING_DIM}-cosine`
          }
        ],
        algorithms: [
          {
            name: `hnsw-${EMBEDDING_DIM}-cosine`,
            kind: 'hnsw',
            hnswParameters: {
              metric: 'cosine', // Similarité cosinus pour mesurer la similarité entre vecteurs
              m: 16, // Nombre de connexions bidirectionnelles (augmenté pour meilleure précision)
              efConstruction: 400, // Nombre de voisins à considérer lors de la construction (équilibre qualité/performance)
              efSearch: 500 // Nombre de voisins à explorer lors de la recherche (plus élevé = meilleure précision)
            }
          }
        ]
      }
    };

    const createUrl = `${endpoint}/indexes?api-version=${API_VERSION}`;
    const response = await fetch(createUrl, {
      method: 'POST',
      headers: {
        'api-key': adminKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(indexDefinition)
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(`Erreur ${response.status}: ${JSON.stringify(errorData)}`);
    }

    const result = await response.json();
    console.log(`✅ Index '${indexName}' créé avec succès`);
    return { created: true, result };
  } catch (error: any) {
    console.error('❌ Erreur création index Azure Search:', error);
    if (String(error.message).includes('409') || String(error.message).includes('already exists')) {
      console.log(`✅ Index '${indexName}' existe déjà`);
      return { created: false };
    }
    throw error;
  }
}

export async function indexDocuments(docs: any[]) {
  if (!docs || docs.length === 0) return null;

  // Ensure index exists before uploading
  await ensureIndexExists();

  const result = await searchClient.uploadDocuments(docs);
  return result;
}

/**
 * Recherche textuelle
 * @param query 
 * @param top 
 * @returns 
 */
export async function search(query: string, top = 5) {
  const results: any[] = [];
  const searchIter = await searchClient.search(query, { top });

  for await (const r of searchIter.results) {
    results.push(r.document);
  }
  return results;
}

  /**
   * Recherche par vecteur utilisant la similarité cosinus
   * Les résultats sont automatiquement triés par score de similarité cosinus (du plus élevé au plus bas)
   * Score de similarité cosinus : 1.0 = identique, 0.0 = orthogonal, -1.0 = opposé
   */
export async function vectorSearch(embedding: number[], topK: number = 5) {
    try {
      if (!embedding || !Array.isArray(embedding)) {
        throw new Error('Embedding invalide');
      }

      if (embedding.length === 0) {
        throw new Error('Embedding vide');
      }

      if (embedding.length !== EMBEDDING_DIM) {
        console.warn(`⚠️ Dimension d'embedding (${embedding.length}) ne correspond pas à la dimension de l'index (${EMBEDDING_DIM})`);
      }

      console.log(`🔍 Recherche vectorielle avec similarité cosinus (top ${topK})...`);

      const results: any[] = [];

      // Pour SDK v12, utiliser vectorQueries avec similarité cosinus
      // Le profil de recherche vectorielle (cosine) est automatiquement utilisé depuis la définition du champ contentVector dans l'index
      const searchOptions: any = {
        vectorQueries: [
          {
            kind: 'vector',
            vector: embedding,
            // kNearestNeighborsCount doit être >= topK pour garantir les meilleurs résultats
            // Augmenter légèrement pour améliorer la précision de la similarité cosinus
            kNearestNeighborsCount: Math.max(topK, Math.min(topK + 10, 50)),
            fields: ['contentVector']
          }
        ],
        top: topK, // Retourner seulement les topK meilleurs résultats triés par similarité cosinus
        select: ['id', 'content', 'metadata']
        // Les résultats sont automatiquement triés par score de similarité cosinus (décroissant)
      };

      const searchResults = await searchClient.search('*', searchOptions);

      for await (const result of searchResults.results) {
        const doc = result.document as SearchDocument;
        // Le score est la similarité cosinus (entre -1 et 1, généralement entre 0 et 1 pour des embeddings normalisés)
        const cosineSimilarity = result.score || 0;
        
        results.push({
          id: doc.id,
          content: doc.content,
          metadata: doc.metadata ? JSON.parse(doc.metadata) : null,
          score: cosineSimilarity, // Score de similarité cosinus
          similarity: cosineSimilarity // Alias pour clarté
        });
      }

      console.log(`✅ ${results.length} résultats trouvés (similarité cosinus: ${results.length > 0 ? results[0].score?.toFixed(4) : 'N/A'})`);
      return results;
    } catch (error) {
      console.error('❌ Erreur lors de la recherche vectorielle:', error);
      throw error;
    }
  }

export default { indexDocuments, search, ensureIndexExists, createVectorIndex };
