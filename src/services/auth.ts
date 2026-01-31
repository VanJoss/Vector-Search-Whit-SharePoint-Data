import { getGraphToken } from '../config/credentiels';

export async function getToken() {
  return getGraphToken();
}

export default { getToken };

