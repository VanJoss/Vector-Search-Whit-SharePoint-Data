# Backend Vector Search SharePoint → Azure AI Search

Backend **Node.js + Express + TypeScript** pour extraire, vectoriser et indexer des documents SharePoint avec **Azure OpenAI Embeddings** et **Azure AI Search**. Recherche textuelle et vectorielle (similarité cosinus) sur le contenu indexé.

---

## Table des matières

- [Vue d'ensemble](#vue-densemble)
- [Architecture & technologies](#architecture--technologies)
- [Structure du projet](#structure-du-projet)
- [Configuration](#configuration)
- [Installation & démarrage](#installation--démarrage)
- [API REST](#api-rest)
- [Services & utilitaires](#services--utilitaires)
- [Flux de données](#flux-de-données)
- [Tests & dépannage](#tests--dépannage)
- [Dépendances](#dépendances)

---

## Vue d'ensemble

L’application permet de :

1. **Se connecter à SharePoint** via Microsoft Graph API (authentification par client secret).
2. **Récupérer** sites, listes, documents et pages d’un site SharePoint.
3. **Ingérer** des sources (SharePoint ou fichiers locaux) : normalisation du texte, découpage en chunks, génération d’embeddings (Azure OpenAI), indexation dans Azure AI Search.
4. **Rechercher** par requête textuelle ou par **recherche vectorielle** (similarité cosinus) dans l’index.

Deux modes d’ingestion sont disponibles :

- **SharePoint** : ingestion des documents et pages d’un site (métadonnées + contenu disponible via Graph).
- **Local** : ingestion de fichiers depuis un dossier local (PDF, DOCX, TXT, MD, JSON, HTML, etc.).

---

## Architecture & technologies

| Composant        | Technologie / service                          |
|------------------|-------------------------------------------------|
| Runtime         | Node.js                                        |
| Framework HTTP  | Express                                        |
| Langage         | TypeScript (ES2020, CommonJS)                  |
| Auth Microsoft  | Azure AD (Client Secret) → Microsoft Graph    |
| Embeddings      | Azure OpenAI (ex. `text-embedding-3-small`)    |
| Index & recherche | Azure AI Search (vecteurs + texte)          |
| Fichiers locaux | pdf-parse, mammoth (DOCX), streaming pour gros fichiers |

- **Index Azure Search** : champs `id`, `content`, `contentVector` (Collection(Edm.Single)), `metadata` ; profil vectoriel HNSW avec métrique **cosine**.
- **Dimension des embeddings** : configurable via `AZURE_EMBEDDING_DIMENSIONS` (défaut 1536).

---

## Structure du projet

```
Vector Search - SharePoint/
├── src/
│   ├── index.ts                    # Point d'entrée Express, montage des routes /api
│   ├── config/
│   │   └── credentiels.ts          # Configuration Azure (credential, Graph token, Search, OpenAI, SharePoint)
│   ├── controllers/
│   │   ├── sharepoint.ts           # Routes SharePoint : siteId, documents, listes, pages, ingest
│   │   ├── sheach.ts               # Routes recherche : /query (texte), /vector/query (vecteur)
│   │   └── localTest.ts            # Routes locales : ingest dossier, search (GET/POST), vector/query
│   ├── routes/
│   │   └── index.ts                # Agrégation des routes /api (health, sharepoint, search, local)
│   ├── services/
│   │   ├── auth.ts                 # Récupération du token Graph (délègue à credentiels)
│   │   ├── sharepoint.ts           # Appels Microsoft Graph (siteId, drives, lists, pages)
│   │   ├── embeddings.ts           # Génération d'embeddings Azure OpenAI (simple + batch + streaming)
│   │   └── azureSearch.ts          # Création d'index vectoriel, indexDocuments, search, vectorSearch
│   ├── utils/
│   │   ├── chunker.ts              # Découpage du texte en chunks (taille + overlap)
│   │   ├── fileExtractor.ts       # Extraction de texte selon type (PDF, DOCX, TXT, MD, JSON, HTML…)
│   │   └── textExtractorAndNormalization.ts  # Normalisation (espaces, retours à la ligne)
│   └── data/                       # Dossier par défaut pour l'ingestion locale (ex. PDFs)
├── .env.example                    # Modèle des variables d'environnement
├── .gitignore
├── package.json
├── tsconfig.json
├── postman_collection.json         # Collection Postman pour tester l'API
├── TESTING.md                      # Guide de test détaillé (endpoints, cURL, dépannage)
└── README.md                       # Ce fichier
```

---

## Configuration

Copier `.env.example` vers `.env` et renseigner les valeurs.

### Variables obligatoires

| Variable | Description |
|----------|-------------|
| `AZURE_TENANT_ID` | Tenant Azure AD (ou `TENANT_ID`) |
| `AZURE_CLIENT_ID` | ID de l’application Azure AD (ou `CLIENT_ID`) |
| `AZURE_CLIENT_SECRET` | Secret client (ou `CLIENT_SECRET`) |
| `AZURE_OPENAI_ENDPOINT` | URL du service Azure OpenAI |
| `AZURE_OPENAI_API_KEY` | Clé API Azure OpenAI |
| `AZURE_OPENAI_EMBEDDING_DEPLOYMENT` | Nom du déploiement d’embeddings (ex. `text-embedding-3-small`) |
| `AZURE_OPENAI_API_VERSION` | Version de l’API (ex. `2024-04-01-preview`) |
| `AZURE_SEARCH_ENDPOINT` | URL Azure AI Search (ex. `https://xxx.search.windows.net`) |
| `AZURE_SEARCH_ADMIN_KEY` | Clé admin du service Search |
| `AZURE_SEARCH_INDEX_NAME` | Nom de l’index (ex. `documents`) |

### Variables optionnelles

| Variable | Description |
|---------|-------------|
| `AZURE_EMBEDDING_DIMENSIONS` | Dimension des vecteurs (défaut 1536) |
| `SHAREPOINT_SITE_URL` | URL du site SharePoint |
| `SHAREPOINT_HOSTNAME` | Hostname SharePoint (ex. `votreorg.sharepoint.com`) pour accès direct au site |
| `PORT` | Port du serveur (défaut 3000) |

---

## Installation & démarrage

```bash
npm install
cp .env.example .env
# Éditer .env avec vos clés Azure / SharePoint
npm run dev    # Développement (ts-node-dev, rechargement auto)
npm run build  # Compilation TypeScript → dist/
npm start      # Production (node dist/index.js)
```

Le serveur écoute sur `http://localhost:3000` (ou la valeur de `PORT`).

---

## API REST

Base URL : `http://localhost:3000` (ou votre `PORT`).

### Racine

| Méthode | Chemin | Description |
|---------|--------|-------------|
| GET | `/` | Health check : `{ "status": "ok", "message": "Vector backend" }` |

### Santé API

| Méthode | Chemin | Description |
|---------|--------|-------------|
| GET | `/api/health` | Statut API + timestamp |

### SharePoint (`/api/sharepoint`)

| Méthode | Chemin | Description |
|---------|--------|-------------|
| GET | `/api/sharepoint/siteId?siteName=...` | Retourne l’ID du site SharePoint pour le nom donné |
| GET | `/api/sharepoint/documents/:siteId` | Liste les documents (drives/root) du site |
| GET | `/api/sharepoint/lists/:siteId` | Liste les listes du site |
| GET | `/api/sharepoint/lists/:siteId/items/:listId` | Éléments d’une liste |
| GET | `/api/sharepoint/pages/:siteId` | Liste les pages du site |
| POST | `/api/sharepoint/ingest/:siteId` | Ingère documents + pages du site : normalise → chunks → embeddings → index |

### Recherche (`/api/search`)

| Méthode | Chemin | Body | Description |
|---------|--------|------|-------------|
| POST | `/api/search/query` | `{ "q": "texte", "top": 5 }` | Recherche **textuelle** dans l’index |
| POST | `/api/search/vector/query` | `{ "q": "texte", "top": 5 }` | Requête **vectorielle** : embedding de `q` puis recherche par similarité cosinus |

### Local (tests / ingestion fichiers) (`/api/local`)

| Méthode | Chemin | Body / Query | Description |
|---------|--------|--------------|-------------|
| POST | `/api/local/ingest` | `{ "dirPath": "./data", "batchSize": 50 }` | Ingère tous les fichiers du dossier (extraction → chunks → embeddings → index) |
| POST | `/api/local/search` | `{ "q": "texte", "top": 5 }` | Recherche textuelle |
| GET | `/api/local/search?q=...&top=5` | - | Même recherche en GET |
| GET | `/api/local/vector/query?q=...&top=5` | - | Recherche vectorielle (embedding de `q` puis vectorSearch) |

---

## Services & utilitaires

### `config/credentiels.ts`

- **getAzureCredential()** : `ClientSecretCredential` pour Azure (TENANT_ID, CLIENT_ID, CLIENT_SECRET).
- **getMicrosoftGraphClient()** : Client Graph avec token via credential.
- **getGraphToken()** : Token OAuth2 client_credentials pour `https://graph.microsoft.com/.default` (supporte TENANT_ID/CLIENT_ID/CLIENT_SECRET ou préfixe AZURE_).
- **getAzureSearchConfig()** : `{ endpoint, adminKey, indexName }`.
- **getAzureOpenAIConfig()** : `{ endpoint, apiKey, embeddingDeployment, apiVersion }`.
- **getSharePointConfig()** : `{ sitePath }` depuis `SHAREPOINT_SITE_URL`.

### `services/auth.ts`

- **getToken()** : délègue à `getGraphToken()` pour l’accès Graph.

### `services/sharepoint.ts`

- **getAccessToken()** : token Graph.
- **getSiteId(token, siteName)** : résolution du site par recherche ou par hostname.
- **getDocuments(token, siteId)** : liste des éléments à la racine des drives du site.
- **getLists(token, siteId)** : listes du site.
- **getListItems(token, siteId, listId)** : éléments d’une liste.
- **getPages(token, siteId)** : pages du site.

### `services/embeddings.ts`

- **EmbeddingsService** : client OpenAI configuré pour Azure (baseURL + api-version).
- **generateEmbedding(text, metadata)** : un texte → un embedding + métadonnées.
- **generateEmbeddingsBatch(texts, metadata)** : batch (limité à 50).
- **generateEmbeddingsFromChunksStreaming(chunks, onBatchComplete)** : envoi par lots avec callback.
- **cosineSimilarity(vec1, vec2)** : similarité cosinus (utilitaire).

### `services/azureSearch.ts`

- **ensureIndexExists()** / **createVectorIndex()** : création de l’index si absent (champs id, content, contentVector, metadata ; HNSW cosine).
- **indexDocuments(docs)** : envoi des documents vers l’index.
- **search(query, top)** : recherche **textuelle**.
- **vectorSearch(embedding, topK)** : recherche **vectorielle** par similarité cosinus.

### `utils/chunker.ts`

- **chunkText(text, size?, overlap?)** : découpe le texte en segments (défaut 800 caractères, overlap 100).

### `utils/fileExtractor.ts`

- **extractTextFromFile(filePath)** : selon l’extension, appelle extracteurs TXT/MD, PDF, DOCX, JSON, HTML/XML ; gère gros fichiers (streaming, seuils 10 Mo / 50 Mo).

### `utils/textExtractorAndNormalization.ts`

- **normalizeText(input)** : nettoie espaces, retours à la ligne ; accepte chaîne ou objet (valeurs jointes).

---

## Flux de données

### Ingestion SharePoint

1. `GET /api/sharepoint/siteId?siteName=...` → récupération de `siteId`.
2. `POST /api/sharepoint/ingest/:siteId` :
   - Récupération des documents et pages (Graph).
   - Pour chaque source : texte = `content` ou `name` ou `webUrl` ou `description`.
   - Normalisation → découpage en chunks → génération d’embeddings → envoi vers Azure Search.

### Ingestion locale

1. `POST /api/local/ingest` avec `dirPath` (ex. `./data`) :
   - Lecture des fichiers du dossier → extraction de texte (PDF, DOCX, TXT, etc.).
   - Normalisation → chunks → embeddings → indexation par lots.

### Recherche

- **Texte** : `POST /api/search/query` ou `POST /api/local/search` → recherche full-text dans l’index.
- **Vecteur** : `POST /api/search/vector/query` → embedding de la requête (Azure OpenAI) puis `vectorSearch` (cosine) dans Azure AI Search.

---

## Tests & dépannage

- **Guide pas à pas** : voir [TESTING.md](./TESTING.md) (health, siteId, listes, documents, pages, ingest, search, checklist, dépannage Graph 401, permissions Application, consentement admin).
- **Postman** : importer `postman_collection.json` et définir `baseUrl` (ex. `http://localhost:3000`) et, si besoin, `siteName`, `siteId`.

Erreurs fréquentes :

- **Variables d’environnement manquantes** : vérifier `.env` (Azure, OpenAI, Search, optionnellement SharePoint).
- **401 Graph** : permissions de type **Application** (ex. `Sites.Read.All`), consentement administrateur, redémarrage de l’app après modification des permissions.
- **Embedding / index** : vérifier le déploiement Azure OpenAI et la dimension des embeddings (`AZURE_EMBEDDING_DIMENSIONS` si différent de 1536).

---

## Dépendances

- **express** : serveur HTTP.
- **dotenv** : chargement de `.env`.
- **@azure/identity** : credentials Azure.
- **@azure/search-documents** : client Azure AI Search.
- **@microsoft/microsoft-graph-client** : client Microsoft Graph.
- **openai** : client OpenAI (utilisé pour Azure OpenAI).
- **axios** : requêtes HTTP (utilisé dans le projet si besoin).
- **pdf-parse** : extraction de texte PDF.
- **mammoth** : extraction de texte DOCX.
- **uuid** : génération d’identifiants.

Les types et la compilation sont gérés par **TypeScript**, **ts-node-dev** (dev) et **@types/** associés.

---

## Résumé

Ce backend permet d’**indexer** des contenus issus de **SharePoint** (sites, listes, documents, pages) ou d’un **dossier local**, de les **vectoriser** avec Azure OpenAI et de les **rechercher** par texte ou par similarité vectorielle (cosine) dans **Azure AI Search**. Pour les détails des tests et du dépannage, se référer à [TESTING.md](./TESTING.md).
