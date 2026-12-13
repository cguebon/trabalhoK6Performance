# Trabalho – Desafio de Testes de Performance com K6

Projeto de testes de performance utilizando [K6](https://k6.io/) contra a [E-commerce Performance Lab API](https://github.com/tiagotaq/ecommerce_performance_lab_api).

---

## Pré-requisitos

- [Node.js 18+](https://nodejs.org/)
- [K6](https://k6.io/docs/get-started/installation/)

### Instalação do K6 (Windows)

```bash
winget install k6 --source winget
```

Ou via Chocolatey:

```bash
choco install k6
```

---

## Como executar

### 1. Subir a API

```bash
git clone https://github.com/tiagotaq/ecommerce_performance_lab_api.git
cd ecommerce_performance_lab_api
npm install
npm start
```

A API estará disponível em `http://localhost:3000`.

### 2. Executar os testes

```bash
k6 run test/k6/main.js
```

### Executar com variáveis de ambiente diferentes

```bash
k6 run --env BASE_URL=http://localhost:3000 --env ADMIN_EMAIL=admin@ecommerce.local --env ADMIN_PASSWORD=123456 test/k6/main.js
```

### Gerar relatório HTML (web dashboard)

```bash
k6 run --out web-dashboard=report.html test/k6/main.js
```

---

## Estrutura do projeto

```
test/k6/
├── data/
│   └── searchTerms.json         # Massa de dados para DDT
├── helpers/
│   ├── auth.js                  # Funções de login e registro
│   └── generate.js              # Geração dinâmica de dados
├── metrics/
│   └── custom.js                # Métricas customizadas
├── scenarios/
│   ├── closedModel.js           # Cenário com modelo fechado (VUs)
│   └── openModel.js             # Cenário com modelo aberto (throughput)
└── main.js                      # Ponto de entrada, options e setup
```

---

## Onde cada conceito foi aplicado

### 1. Ramp up e Ramp down (stages)

**Arquivo:** `test/k6/main.js`

Ambos os cenários utilizam `stages` para definir a subida e descida gradual de carga.

- **Modelo fechado (`modelo_fechado`)**: sobe de 0 para 5 VUs em 30s, mantém por 1 minuto e desce para 0 em 30s.
- **Modelo aberto (`modelo_aberto`)**: sobe de 0 para 5 iter/s em 30s, mantém em 10 iter/s por 1 minuto e desce para 0 em 30s.

```js
stages: [
  { duration: '30s', target: 5 },  // ramp up
  { duration: '1m',  target: 5 },  // sustain
  { duration: '30s', target: 0 },  // ramp down
],
```

---

### 2. Think Time (sleep)

**Arquivo:** `test/k6/scenarios/closedModel.js`

A função `sleep()` simula o tempo de leitura/reflexão entre as ações do usuário, tornando o teste mais próximo do comportamento real.

```js
sleep(randomBetween(1, 2));
```

Usada entre register, busca, adição ao carrinho e criação do pedido.

---

### 3. Checks

**Arquivos:** `test/k6/helpers/auth.js`, `test/k6/scenarios/closedModel.js`, `test/k6/scenarios/openModel.js`

Os checks validam as respostas das requisições. Se um check falhar, o K6 registra a falha mas não interrompe o teste.

```js
check(productsRes, {
  'products: status 200': (r) => r.status === 200,
  'products: tem itens':  (r) => r.json('items') && r.json('items').length > 0,
});
```

---

### 4. Thresholds

**Arquivo:** `test/k6/main.js`

Os thresholds definem os critérios de aprovação/reprovação do teste. Se algum threshold for violado, o K6 retorna exit code 1.

```js
thresholds: {
  http_req_duration:        ['p(95)<2000', 'avg<400'],
  http_req_failed:          ['rate<0.05'],
  order_success_rate:       ['rate>0.9'],
  order_creation_duration:  ['p(95)<3000'],
  search_duration:          ['avg<600'],
},
```

---

### 5. Geração dinâmica de dados únicos

**Arquivo:** `test/k6/helpers/generate.js`

A função `generateUser()` cria um novo usuário com e-mail único a cada iteração, combinando `Math.random()` e `Date.now()` para garantir que não haja duplicatas mesmo com múltiplos VUs rodando simultaneamente.

```js
export function generateUser() {
  const rand = Math.random().toString(36).substring(2, 8);
  const ts = Date.now();
  return {
    name:     `Perf User ${rand}`,
    email:    `perf.${rand}.${ts}@loadtest.com`,
    password: 'LoadTest@123',
  };
}
```

Usada em `closedModel.js` para registrar um novo usuário a cada iteração.

---

### 6. Reaproveitamento de dados de outra request

**Arquivo:** `test/k6/scenarios/closedModel.js`

O `id` do produto retornado pela listagem `GET /products` é extraído e usado imediatamente na requisição `POST /cart/items`, sem precisar hardcodar nenhum valor.

```js
const productsRes = http.get(`${BASE_URL}/products?limit=5`, { headers: authHeaders });
const items = productsRes.json('items');
const productId = items[0].id;  // reutiliza o dado da request anterior

http.post(`${BASE_URL}/cart/items`, JSON.stringify({ productId, quantity: 1 }), { headers: authHeaders });
```

O token de autenticação retornado pelo `setup()` também é reaproveitado em `openModel.js` via parâmetro `data`.

---

### 7. Variáveis de ambiente

**Arquivos:** `test/k6/main.js`, `test/k6/helpers/auth.js`, `test/k6/scenarios/closedModel.js`, `test/k6/scenarios/openModel.js`

As variáveis `BASE_URL`, `ADMIN_EMAIL` e `ADMIN_PASSWORD` são lidas via `__ENV` com valores padrão como fallback.

```js
const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
```

Passadas na execução:

```bash
k6 run --env BASE_URL=http://localhost:3000 test/k6/main.js
```

---

### 8. SharedArray — Data Driven Test (DDT)

**Arquivo:** `test/k6/scenarios/closedModel.js`

A `SharedArray` carrega o arquivo `data/searchTerms.json` uma única vez na memória e compartilha os dados entre todos os VUs, economizando memória e evitando leitura repetida do arquivo.

```js
const searchTerms = new SharedArray('searchTerms', function () {
  return JSON.parse(open('../data/searchTerms.json'));
});

// Uso na iteração: seleciona um termo aleatório para busca
const term = searchTerms[Math.floor(Math.random() * searchTerms.length)];
const searchRes = http.get(`${BASE_URL}/search/products?q=${term.q}`, { headers: authHeaders });
```

O arquivo `data/searchTerms.json` contém 8 combinações de termos e categorias de busca.

---

### 9. Função setup

**Arquivo:** `test/k6/main.js`

A função `setup()` é executada uma única vez antes do início dos VUs. Ela realiza o login do administrador e busca um produto disponível, retornando esses dados para todos os cenários.

```js
export function setup() {
  const adminToken = login(__ENV.ADMIN_EMAIL || 'admin@ecommerce.local', __ENV.ADMIN_PASSWORD || '123456');

  const productsRes = http.get(`${BASE_URL}/products?limit=1`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const items = productsRes.json('items');
  const firstProductId = items && items.length > 0 ? items[0].id : 1;

  return { adminToken, firstProductId };
}
```

O retorno do `setup()` é passado como argumento para as funções de cada cenário.

---

### 10. Métricas customizadas

**Arquivo:** `test/k6/metrics/custom.js`

Quatro métricas customizadas complementam as métricas nativas do K6:

```js
export const orderDuration      = new Trend('order_creation_duration', true); // tempo de criação de pedido
export const orderSuccessRate   = new Rate('order_success_rate');              // taxa de sucesso nos pedidos
export const totalOrdersCreated = new Counter('total_orders_created');         // total de pedidos criados
export const searchDuration     = new Trend('search_duration', true);          // tempo de busca de produtos
```

Usadas em `closedModel.js` para registrar métricas específicas do fluxo de compra.

---

### 11. Modelo fechado (ramping-vus)

**Arquivo:** `test/k6/main.js`

O cenário `modelo_fechado` usa o executor `ramping-vus`, que controla o número de VUs ativos ao longo do tempo. É o modelo fechado — a carga é definida pela quantidade de usuários simultâneos.

```js
modelo_fechado: {
  executor: 'ramping-vus',
  exec: 'closedModelTest',
  stages: [
    { duration: '30s', target: 5 },
    { duration: '1m',  target: 5 },
    { duration: '30s', target: 0 },
  ],
},
```

---

### 12. Modelo aberto (ramping-arrival-rate)

**Arquivo:** `test/k6/main.js`

O cenário `modelo_aberto` usa o executor `ramping-arrival-rate`, que controla o throughput (iterações por segundo), independentemente de quantos VUs são necessários para sustentá-lo. É o modelo aberto — a carga é definida pela taxa de chegada de requisições.

```js
modelo_aberto: {
  executor: 'ramping-arrival-rate',
  exec: 'openModelTest',
  preAllocatedVUs: 10,
  maxVUs: 20,
  stages: [
    { duration: '30s', target: 5  },
    { duration: '1m',  target: 10 },
    { duration: '30s', target: 0  },
  ],
},
```

---

### 13. Modularização de testes

**Estrutura de arquivos**

O projeto é dividido em módulos com responsabilidades distintas:

| Módulo | Responsabilidade |
|---|---|
| `helpers/auth.js` | Funções de login e registro |
| `helpers/generate.js` | Geração dinâmica de dados de usuário |
| `metrics/custom.js` | Definição das métricas customizadas |
| `scenarios/closedModel.js` | Lógica do cenário de modelo fechado |
| `scenarios/openModel.js` | Lógica do cenário de modelo aberto |
| `main.js` | Ponto de entrada: options, setup, re-exportação dos cenários |

Cada módulo é importado explicitamente em `main.js`:

```js
import { closedModelTest } from './scenarios/closedModel.js';
import { openModelTest }   from './scenarios/openModel.js';
export { closedModelTest, openModelTest };
```

---

## Bônus – Endpoints com SLO violado

Execute o teste e analise o relatório HTML gerado. Endpoints com `avg` de duração acima de **400ms** ou taxa de erro acima de **1%** violam o SLO definido.

Endpoints candidatos a lentidão com base no padrão da API:

- `GET /search/products` — busca com múltiplos filtros costuma ser mais lenta
- `POST /orders` — criação de pedido envolve validações de estoque e cálculos

Para identificar os endpoints individualmente, use a métrica `http_req_duration{url:...}` no relatório ou adicione tags customizadas às requisições:

```js
http.get(`${BASE_URL}/search/products?q=notebook`, {
  tags: { endpoint: 'search_products' },
});
```

---

## Repositório da API

https://github.com/tiagotaq/ecommerce_performance_lab_api
