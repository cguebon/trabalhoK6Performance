import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

export function openModelTest(data) {
  // Reaproveitamento do token gerado na função setup
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${data.adminToken}`,
  };

  // Listagem de produtos
  const productsRes = http.get(`${BASE_URL}/products`, { headers: authHeaders });
  check(productsRes, {
    'open model - products: status 200': (r) => r.status === 200,
    'open model - products: duration < 500ms': (r) => r.timings.duration < 500,
  });

  sleep(0.5);

  // Busca de produtos
  const searchRes = http.get(`${BASE_URL}/search/products?q=notebook`, { headers: authHeaders });
  check(searchRes, {
    'open model - search: status 200': (r) => r.status === 200,
  });

  sleep(0.5);

  // Status da API
  const statusRes = http.get(`${BASE_URL}/status`);
  check(statusRes, {
    'open model - status: OK': (r) => r.status === 200,
  });

  sleep(0.5);
}
