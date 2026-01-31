/**
 * Configuration Azure - Gère l'initialisation des clients Azure
 * Documentation: https://learn.microsoft.com/en-us/azure/authentication-fundamentals/
 */

import { ClientSecretCredential, DefaultAzureCredential } from '@azure/identity';
import dotenv from "dotenv";

dotenv.config();
/**
 * Crée une instance d'authentification Azure
 * Utilise ClientSecretCredential pour l'authentification par service principal
 * 
 * Documentation: https://learn.microsoft.com/en-us/javascript/api/@azure/identity/clientsecretcredential?view=azure-node-latest
 */
export function getAzureCredential() {
  const tenantId = process.env.AZURE_TENANT_ID;
  const clientId = process.env.AZURE_CLIENT_ID;
  const clientSecret = process.env.AZURE_CLIENT_SECRET;

  if (!tenantId || !clientId || !clientSecret) {
    throw new Error(
      'Variables d\'environnement Azure manquantes: AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET'
    );
  }

  return new ClientSecretCredential(tenantId, clientId, clientSecret);
}

/**
 * Initialise le client Microsoft Graph
 * Documentation: https://learn.microsoft.com/en-us/graph/sdks/sdk-installation?tabs=npm
 */
export function getMicrosoftGraphClient() {
  const { Client } = require('@microsoft/microsoft-graph-client');
  const credential = getAzureCredential();

  const client = Client.initWithMiddleware({
    authProvider: {
      getAccessToken: async () => {
        const token = await credential.getToken('https://graph.microsoft.com/.default');
        return token.token;
      },
    },
  });

  return client;
}

/**
 * Recupera un token d'accès pour Microsoft Graph API
 * Documentation: https://learn.microsoft.com/en-us/graph/auth-v2-service
 */

export async function getGraphToken() {
  // Validate environment variables
  const tenantId = process.env.TENANT_ID || process.env.AZURE_TENANT_ID;
  const clientId = process.env.CLIENT_ID || process.env.AZURE_CLIENT_ID;
  const clientSecret = process.env.CLIENT_SECRET || process.env.AZURE_CLIENT_SECRET;

  if (!tenantId || !clientId || !clientSecret) {
    const missing = [];
    if (!tenantId) missing.push('TENANT_ID or AZURE_TENANT_ID');
    if (!clientId) missing.push('CLIENT_ID or AZURE_CLIENT_ID');
    if (!clientSecret) missing.push('CLIENT_SECRET or AZURE_CLIENT_SECRET');
    throw new Error(`❌ Credentials manquantes: ${missing.join(', ')}`);
  }

  const url = `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`;

  const params = new URLSearchParams();
  params.append("client_id", clientId);
  params.append("client_secret", clientSecret);
  params.append("grant_type", "client_credentials");
  params.append("scope", "https://graph.microsoft.com/.default");

  console.log(`🔐 Requesting token from: ${url}`);

  const res = await fetch(url, {
    method: "POST",
    headers: {
        "Content-Type": "application/x-www-form-urlencoded"
    },
    body: params.toString()
  });

  const data = await res.json();

  if (!res.ok) {
    console.error('❌ Azure AD Error:', data);
    const errorMsg = data.error_description || data.error || res.statusText;
    throw new Error(`Erreur Token Graph (${res.status}): ${errorMsg}`);
  }

  console.log('✅ Token récupéré avec succès');
  return data.access_token;
}

/**
 * Récupère les paramètres de configuration Azure AI Search
 * Documentation: https://learn.microsoft.com/en-us/azure/search/search-security-overview
 */
export function getAzureSearchConfig() {
  const endpoint = process.env.AZURE_SEARCH_ENDPOINT;
  const adminKey = process.env.AZURE_SEARCH_ADMIN_KEY;
  const indexName = process.env.AZURE_SEARCH_INDEX_NAME;

  if (!endpoint || !adminKey || !indexName) {
    throw new Error(
      'Variables d\'environnement Azure AI Search manquantes: AZURE_SEARCH_ENDPOINT, AZURE_SEARCH_ADMIN_KEY, AZURE_SEARCH_INDEX_NAME'
    );
  }

  return { endpoint, adminKey, indexName };
}

/**
 * Récupère les paramètres de configuration Azure OpenAI
 * Documentation: https://learn.microsoft.com/en-us/azure/ai-services/openai/how-to/create-resource
 */
export function getAzureOpenAIConfig() {
  const endpoint = process.env.AZURE_OPENAI_ENDPOINT;
  const apiKey = process.env.AZURE_OPENAI_API_KEY;
  const embeddingDeployment = process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT;
  const apiVersion = process.env.AZURE_OPENAI_API_VERSION;

  if (!endpoint || !apiKey || !embeddingDeployment || !apiVersion) {
    throw new Error(
      'Variables d\'environnement Azure OpenAI manquantes: AZURE_OPENAI_ENDPOINT, AZURE_OPENAI_API_KEY, AZURE_OPENAI_EMBEDDING_DEPLOYMENT, AZURE_OPENAI_API_VERSION'
    );
  }

  return { endpoint, apiKey, embeddingDeployment, apiVersion };
}

/**
 * Récupère l'URL du site SharePoint
 * Documentation: https://learn.microsoft.com/en-us/graph/api/resources/sharepoint?view=graph-rest-1.0
 */
export function getSharePointConfig() {
  const sitePath = process.env.SHAREPOINT_SITE_URL;

  if (!sitePath) {
    throw new Error(
      'Variable d\'environnement manquante: SHAREPOINT_SITE_URL'
    );
  }

  return { sitePath };
}