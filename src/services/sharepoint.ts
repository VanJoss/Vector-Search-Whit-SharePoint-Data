import { getGraphToken } from '../config/credentiels';

const graphBase = 'https://graph.microsoft.com/v1.0';

/**
 * Decode JWT token to check permissions (for debugging)
 * Note: This doesn't verify the signature, just decodes the payload
 */
function decodeToken(token: string): any {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) {
      return null;
    }
    const payload = parts[1];
    const decoded = Buffer.from(payload, 'base64').toString('utf-8');
    return JSON.parse(decoded);
  } catch (err) {
    return null;
  }
}

/**
 * Log token information for debugging (without exposing sensitive data)
 */
function logTokenInfo(token: string) {
  const decoded = decodeToken(token);
  if (decoded) {
    console.log('🔑 Token info:');
    console.log(`   - App ID: ${decoded.appid || decoded.azp || 'N/A'}`);
    console.log(`   - Roles: ${decoded.roles ? decoded.roles.join(', ') : 'N/A'}`);
    console.log(`   - Expires: ${decoded.exp ? new Date(decoded.exp * 1000).toISOString() : 'N/A'}`);
    if (!decoded.roles || decoded.roles.length === 0) {
      console.log('   ⚠️ WARNING: Token has no roles! This indicates missing Application permissions.');
    }
  }
}

export async function getSiteId(token: string, siteName: string) {
  try {
    // Helper function to handle errors
    const handleError = (res: Response, data: any, context: string) => {
      console.error(`❌ Graph API Error (${context}):`, JSON.stringify(data, null, 2));
      
      if (res.status === 401) {
        const errorDetails = data.error || {};
        throw new Error(
          `Graph API (401): Authentication failed. ` +
          `Code: ${errorDetails.code || 'unknown'}, ` +
          `Message: ${errorDetails.message || 'Unauthorized'}. ` +
          `\n💡 Vérifiez que:\n` +
          `1. Les permissions sont de type "Application" (pas "Délégué")\n` +
          `2. Le consentement administrateur a été accordé\n` +
          `3. Les permissions incluent "Sites.Read.All" (Application)\n` +
          `4. L'application a été redémarrée après l'ajout des permissions\n` +
          `5. Le token contient bien les permissions dans ses claims (vérifiez sur jwt.io)`
        );
      }
      
      throw new Error(`Graph API (${res.status}): ${data.error?.message || res.statusText}`);
    };
    
    console.log(`🔍 Searching SharePoint site: "${siteName}"`);
    
    // Debug: Log token info to help diagnose permission issues
    logTokenInfo(token);
    
    // Method 1: Try search endpoint first (more reliable for app-only tokens)
    const searchUrl = `${graphBase}/sites?search=${encodeURIComponent(siteName)}`;
    console.log(`📡 Trying search URL: ${searchUrl}`);
    
    let res = await fetch(searchUrl, {
      headers: { 
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
    });
    
    const searchData = await res.json();
    
    if (res.ok) {
      if (!searchData.value || searchData.value.length === 0) {
        throw new Error(`❌ Site "${siteName}" not found. Check spelling and permissions.`);
      }
      console.log(`✅ Site found via search: ${searchData.value[0].displayName}`);
      return searchData.value[0].id;
    }
    
    // If search failed with 401, try direct access as fallback (if hostname is available)
    if (res.status === 401) {
      const hostname = process.env.SHAREPOINT_HOSTNAME;
      
      if (hostname) {
        console.log(`⚠️ Search endpoint failed (401), trying direct access with hostname...`);
        const directUrl = `${graphBase}/sites/${hostname}:/sites/${encodeURIComponent(siteName)}`;
        console.log(`📡 Trying direct URL: ${directUrl}`);
        
        res = await fetch(directUrl, {
          headers: { 
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
        });
        
        if (res.ok) {
          const data = await res.json();
          console.log(`✅ Site found via direct access: ${data.displayName || data.name}`);
          return data.id;
        }
        
        const directData = await res.json();
        handleError(res, directData, 'direct access');
      } else {
        // No hostname, can't try direct access
        handleError(res, searchData, 'search');
      }
    } else {
      // Other error from search endpoint
      handleError(res, searchData, 'search');
    }
    
    // This should never be reached, but TypeScript needs it
    throw new Error('Unexpected error');
  } catch (err) {
    console.error('Error in getSiteId:', err);
    throw err;
  }
}

export async function getDocuments(token: string, siteId: string) {
  const res = await fetch(`${graphBase}/sites/${siteId}/drives`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const drives = await res.json();
  const files: any[] = [];

  for (const drive of drives.value || []) {
    const itemsRes = await fetch(`${graphBase}/drives/${drive.id}/root/children`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const items = await itemsRes.json();
    files.push(...(items.value || []));
  }
  return files;
}

export async function getLists(token: string, siteId: string) {
  const res = await fetch(`${graphBase}/sites/${siteId}/lists`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  return data?.value || [];
}

export async function getListItems(token: string, siteId: string, listId: string) {
  const res = await fetch(`${graphBase}/sites/${siteId}/lists/${listId}/items?expand=fields`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  return data?.value || [];
}

export async function getPages(token: string, siteId: string) {
  const res = await fetch(`${graphBase}/sites/${siteId}/pages`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  return data?.value || [];
}

export async function getAccessToken() {
  return getGraphToken();
}

export default {
  getSiteId,
  getDocuments,
  getLists,
  getListItems,
  getPages,
  getAccessToken,
};
