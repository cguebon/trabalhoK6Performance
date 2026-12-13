import http from 'k6/http';
import { check, sleep } from 'k6';
import { SharedArray } from 'k6/data';
import { register, login } from '../helpers/auth.js';
import { generateUser } from '../helpers/generate.js';
import { orderDuration, orderSuccessRate, totalOrdersCreated, searchDuration } from '../metrics/custom.js';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

// Leitura de dados de teste via SharedArray (Data Driven Test)
const searchTerms = new SharedArray('searchTerms', function () {
  return JSON.parse(open('../data/searchTerms.json'));
});

export function closedModelTest() {
  const headers = { 'Content-Type': 'application/json' };

  // Geração dinâmica de dados únicos para o novo usuário
  const user = generateUser();
  register(user.name, user.email, user.password);

  // Reaproveitamento: usa as credenciais recém-criadas para obter o token de autenticação
  const token = login(user.email, user.password);
  if (!token) return;

  const authHeaders = { ...headers, Authorization: `Bearer ${token}` };

  // Think time entre ações
  sleep(randomBetween(1, 2));

  // Busca com dado do SharedArray (DDT)
  const term = searchTerms[Math.floor(Math.random() * searchTerms.length)];
  const searchStart = Date.now();
  const searchRes = http.get(`${BASE_URL}/search/products?q=${term.q}`, { headers: authHeaders });
  searchDuration.add(Date.now() - searchStart);
  check(searchRes, {
    'search: status 200': (r) => r.status === 200,
  });

  sleep(randomBetween(1, 2));

  // Listagem de produtos para reutilizar o ID na próxima request
  const productsRes = http.get(`${BASE_URL}/products?limit=5`, { headers: authHeaders });
  check(productsRes, {
    'products: status 200': (r) => r.status === 200,
    'products: tem itens': (r) => r.json('items') && r.json('items').length > 0,
  });

  // Reaproveitamento do ID do produto retornado pela request anterior
  const items = productsRes.json('items');
  if (!items || items.length === 0) return;
  const productId = items[Math.floor(Math.random() * items.length)].id;

  sleep(randomBetween(1, 3));

  // Adiciona produto ao carrinho
  const cartRes = http.post(
    `${BASE_URL}/cart/items`,
    JSON.stringify({ productId, quantity: 1 }),
    { headers: authHeaders }
  );
  const cartOk = check(cartRes, {
    'cart: item adicionado': (r) => r.status === 200 || r.status === 201,
  });
  if (!cartOk) return;

  sleep(randomBetween(1, 2));

  // Criação do pedido com métrica customizada de duração
  const orderStart = Date.now();
  const orderRes = http.post(`${BASE_URL}/orders`, null, { headers: authHeaders });
  orderDuration.add(Date.now() - orderStart);

  const orderOk = check(orderRes, {
    'order: status 201': (r) => r.status === 201,
  });
  orderSuccessRate.add(orderOk);
  if (orderOk) totalOrdersCreated.add(1);

  sleep(randomBetween(1, 2));
}

function randomBetween(min, max) {
  return Math.random() * (max - min) + min;
}
