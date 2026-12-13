import http from 'k6/http';
import { check } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const HEADERS = { 'Content-Type': 'application/json' };

export function login(email, password) {
  const res = http.post(
    `${BASE_URL}/auth/login`,
    JSON.stringify({ email, password }),
    { headers: HEADERS }
  );
  check(res, { 'login: status 200': (r) => r.status === 200 });
  return res.json('token');
}

export function register(name, email, password) {
  const res = http.post(
    `${BASE_URL}/auth/register`,
    JSON.stringify({ name, email, password }),
    { headers: HEADERS }
  );
  check(res, { 'register: status 201': (r) => r.status === 201 });
  return res.json('token');
}
