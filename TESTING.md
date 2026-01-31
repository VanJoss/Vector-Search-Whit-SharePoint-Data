# 🧪 Guide de Test - Backend Vector Search SharePoint

## Prérequis

✅ **Variables d'environnement configurées** (`.env`)

```env
# Azure / Microsoft Graph
AZURE_TENANT_ID=xxxx
AZURE_CLIENT_ID=xxxx
AZURE_CLIENT_SECRET=xxxx
CLIENT_ID=xxxx
CLIENT_SECRET=xxxx
TENANT_ID=xxxx

# Azure OpenAI (pour les embeddings)
AZURE_OPENAI_ENDPOINT=https://xxxx.openai.azure.com/
AZURE_OPENAI_API_KEY=xxxx
AZURE_OPENAI_EMBEDDING_DEPLOYMENT=text-embedding-3-small
AZURE_OPENAI_API_VERSION=2024-02-15-preview

# Azure Search (pour l'indexation et recherche)
AZURE_SEARCH_ENDPOINT=https://xxxx.search.windows.net
AZURE_SEARCH_ADMIN_KEY=xxxx
AZURE_SEARCH_INDEX_NAME=documents

# Optionnel
PORT=3000
SHAREPOINT_SITE_URL=https://votreorganisation.sharepoint.com/sites/votresite
```

✅ **Dépendances installées**

```bash
npm install
```

---

## 🚀 Démarrer le serveur

```bash
npm run dev
```

Vous devriez voir:

```
Server listening on port 3000
```

---

## ✅ Test 1: Health Check

**Endpoint:** `GET /`

**cURL:**

```bash
curl http://localhost:3000/
```

**Réponse attendue:**

```json
{
  "status": "ok",
  "message": "Vector backend"
}
```

---

## ✅ Test 2: Récupérer l'ID du site SharePoint

**Endpoint:** `GET /api/sharepoint/siteId?siteName=VotreNomDuSite`

**cURL:**

```bash
curl "http://localhost:3000/api/sharepoint/siteId?siteName=Documentation"
```

**Réponse attendue:**

```json
{
  "siteId": "xxxxx.sharepoint.com,12345678-xxxx-xxxx-xxxx-xxxxxxxxxxxx,67890"
}
```

**ℹ️ Important:** Notez le `siteId` pour les tests suivants.

---

## ✅ Test 3: Lister les listes SharePoint

**Endpoint:** `GET /api/sharepoint/lists/:siteId`

**cURL:**

```bash
curl "http://localhost:3000/api/sharepoint/lists/xxxxx.sharepoint.com,12345678-xxxx-xxxx-xxxx-xxxxxxxxxxxx,67890"
```

**Réponse attendue:**

```json
[
  {
    "id": "12345678-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
    "displayName": "Documents",
    "webUrl": "https://..."
  },
  ...
]
```

---

## ✅ Test 4: Lister les documents SharePoint

**Endpoint:** `GET /api/sharepoint/documents/:siteId`

**cURL:**

```bash
curl "http://localhost:3000/api/sharepoint/documents/xxxxx.sharepoint.com,12345678-xxxx-xxxx-xxxx-xxxxxxxxxxxx,67890"
```

**Réponse attendue:**

```json
[
  {
    "id": "file-id",
    "name": "Document.pdf",
    "webUrl": "https://..."
  },
  ...
]
```

---

## ✅ Test 5: Lister les pages SharePoint

**Endpoint:** `GET /api/sharepoint/pages/:siteId`

**cURL:**

```bash
curl "http://localhost:3000/api/sharepoint/pages/xxxxx.sharepoint.com,12345678-xxxx-xxxx-xxxx-xxxxxxxxxxxx,67890"
```

**Réponse attendue:**

```json
[
  {
    "id": "page-id",
    "title": "Ma Page",
    "webUrl": "https://..."
  },
  ...
]
```

---

## ✅ Test 6: Ingérer et Vectoriser (IMPORTANT)

**Endpoint:** `POST /api/sharepoint/ingest/:siteId`

⚠️ **Action:** Télécharge docs/pages → normalise → découpe en chunks → génère embeddings → indexe dans Azure Search.

**cURL:**

```bash
curl -X POST "http://localhost:3000/api/sharepoint/ingest/xxxxx.sharepoint.com,12345678-xxxx-xxxx-xxxx-xxxxxxxxxxxx,67890"
```

**Réponse attendue:**

```json
{
  "indexed": 15
}
```

**⏱️ Durée attendue:** Quelques secondes à minutes selon nombre de documents.

---

## ✅ Test 7: Recherche (Vector Search)

**Endpoint:** `POST /api/search/query`

**Body (JSON):**

```json
{
  "q": "politique d'entreprise",
  "top": 5
}
```

**cURL:**

```bash
curl -X POST http://localhost:3000/api/search/query \
  -H "Content-Type: application/json" \
  -d '{"q": "politique d'"'"'entreprise", "top": 5}'
```

**Réponse attendue:**

```json
{
  "results": [
    {
      "id": "doc-1",
      "content": "Politique d'entreprise...",
      "metadata": {
        "source": "sharepoint",
        "createdAt": "2025-12-27T..."
      }
    },
    ...
  ]
}
```

---

## 🔍 Checklist Complète

- [ ] `npm run dev` démarre sans erreur
- [ ] `GET /` retourne `{ status: 'ok' }`
- [ ] `GET /api/sharepoint/siteId?siteName=YourSite` retourne un siteId
- [ ] `GET /api/sharepoint/lists/:siteId` retourne les listes
- [ ] `GET /api/sharepoint/documents/:siteId` retourne les documents
- [ ] `GET /api/sharepoint/pages/:siteId` retourne les pages
- [ ] `POST /api/sharepoint/ingest/:siteId` indexe les docs sans erreur
- [ ] `POST /api/search/query` retourne des résultats pertinents

---

## 🐛 Dépannage

### Erreur: `Cannot find module 'dotenv'`

```bash
npm install
```

### Erreur: `AZURE_OPENAI_API_KEY is missing`

Vérifiez votre `.env` — les clés Azure ne doivent pas être vides.

### Erreur: `Aucun embedding retourné`

Vérifiez que le déploiement Azure OpenAI `text-embedding-3-small` existe.

### Erreur: `502 Bad Gateway` sur ingest

L'indexation peut être lente. Attendez 30-60s avant de relancer.

### Erreur: `Graph API (401): Authentication failed`

Cette erreur indique un problème d'authentification avec Microsoft Graph API. Voici les étapes pour résoudre :

#### ✅ Vérification 1: Type de permissions

**IMPORTANT:** Pour une authentification par client secret (sans utilisateur), vous devez utiliser des permissions de type **"Application"** (pas "Délégué").

1. Allez sur [Azure Portal](https://portal.azure.com) → **Azure Active Directory** → **App registrations**
2. Sélectionnez votre application
3. Allez dans **API permissions**
4. Vérifiez que la permission `Sites.Read.All` est de type **"Application"** (colonne "Type")
5. Si c'est "Délégué", supprimez-la et ajoutez la version "Application"

#### ✅ Vérification 2: Consentement administrateur

1. Dans **API permissions**, vérifiez que la colonne "Status" affiche **"Granted for [votre organisation]"** avec une icône verte
2. Si ce n'est pas le cas, cliquez sur **"Grant admin consent for [votre organisation]"**
3. Confirmez l'action

#### ✅ Vérification 3: Permissions requises

Assurez-vous d'avoir au minimum :
- `Sites.Read.All` (Application) - pour lire les sites SharePoint

Optionnellement, pour plus de fonctionnalités :
- `Sites.ReadWrite.All` (Application) - pour lire et écrire

#### ✅ Vérification 4: Redémarrage de l'application

Après avoir modifié les permissions :
1. **Redémarrez votre application** (arrêtez `npm run dev` et relancez-le)
2. Les tokens sont mis en cache, un redémarrage est nécessaire pour obtenir un nouveau token avec les nouvelles permissions

#### ✅ Vérification 5: Variables d'environnement

Vérifiez que votre `.env` contient bien :
```env
TENANT_ID=xxxx (ou AZURE_TENANT_ID)
CLIENT_ID=xxxx (ou AZURE_CLIENT_ID)
CLIENT_SECRET=xxxx (ou AZURE_CLIENT_SECRET)
```

#### ✅ Vérification 6: Hostname SharePoint (optionnel)

Si vous utilisez un hostname SharePoint personnalisé, ajoutez dans `.env` :
```env
SHAREPOINT_HOSTNAME=votreorganisation.sharepoint.com
```

Par défaut, le code utilise `valione.sharepoint.com`.

#### 🔍 Test de diagnostic

Pour vérifier que le token contient les bonnes permissions, vous pouvez décoder le JWT token sur [jwt.io](https://jwt.io) et vérifier la section `roles` qui doit contenir `Sites.Read.All` ou similaire.

#### 📚 Documentation Microsoft

- [Permissions d'application vs déléguées](https://learn.microsoft.com/entra/identity-platform/permissions-consent-overview)
- [Résolution des erreurs 401 avec Graph API](https://learn.microsoft.com/sharepoint/troubleshoot/lists-and-libraries/401-error-when-using-graph-api-to-access-data)

---

## 📊 Flux Complet

```
1. Récupérer siteId
   ↓
2. Ingérer (/ingest/:siteId)
   - Télécharge SharePoint
   - Normalise texte
   - Découpe en chunks
   - Génère embeddings Azure OpenAI
   - Indexe dans Azure Search
   ↓
3. Chercher (/search/query)
   - Envoie requête texte
   - Retourne docs pertinents
```

---

## 📚 Ressources

- [Microsoft Graph SharePoint](https://learn.microsoft.com/graph/api/resources/sharepoint)
- [Azure OpenAI Embeddings](https://learn.microsoft.com/azure/ai-services/openai/how-to/generate-embeddings)
- [Azure Cognitive Search](https://learn.microsoft.com/azure/search/vector-search-overview)
