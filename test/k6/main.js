import http from 'k6/http';
import { check } from 'k6';
import { login } from './helpers/auth.js';
import { closedModelTest } from './scenarios/closedModel.js';
import { openModelTest } from './scenarios/openModel.js';

// Re-exporta as funções para que os scenarios possam referenciá-las por nome
export { closedModelTest, openModelTest };

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

export const options = {
  // Thresholds: critérios de aprovação/reprovação do teste
  thresholds: {
    http_req_duration: ['p(95)<2000', 'avg<400'],
    http_req_failed: ['rate<0.05'],
    order_success_rate: ['rate>0.9'],
    order_creation_duration: ['p(95)<3000'],
    search_duration: ['avg<600'],
  },

  scenarios: {
    // Modelo fechado: carga baseada em quantidade de VUs (usuários virtuais)
    modelo_fechado: {
      executor: 'ramping-vus',
      exec: 'closedModelTest',
      startTime: '0s',
      stages: [
        { duration: '30s', target: 5 },  // ramp up
        { duration: '1m', target: 5 },   // sustain
        { duration: '30s', target: 0 },  // ramp down
      ],
    },

    // Modelo aberto: carga baseada em throughput (iterações por segundo)
    modelo_aberto: {
      executor: 'ramping-arrival-rate',
      exec: 'openModelTest',
      startTime: '2m30s',
      preAllocatedVUs: 10,
      maxVUs: 20,
      stages: [
        { duration: '30s', target: 5 },   // ramp up para 5 iter/s
        { duration: '1m', target: 10 },   // sustain em 10 iter/s
        { duration: '30s', target: 0 },   // ramp down
      ],
    },
  },
};

// Função setup: executada uma única vez antes dos VUs iniciarem
export function setup() {
  const adminEmail = __ENV.ADMIN_EMAIL || 'admin@ecommerce.local';
  const adminPassword = __ENV.ADMIN_PASSWORD || '123456';

  const adminToken = login(adminEmail, adminPassword);

  // Busca um produto disponível para uso nos testes
  const productsRes = http.get(`${BASE_URL}/products?limit=1`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  check(productsRes, { 'setup - products: status 200': (r) => r.status === 200 });

  const items = productsRes.json('items');
  const firstProductId = items && items.length > 0 ? items[0].id : 1;

  // Retorna dados que serão repassados a todas as funções de cenário
  return { adminToken, firstProductId };
}

export default function () {}
