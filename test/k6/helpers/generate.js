export function generateUser() {
  const rand = Math.random().toString(36).substring(2, 8);
  const ts = Date.now();
  return {
    name: `Perf User ${rand}`,
    email: `perf.${rand}.${ts}@loadtest.com`,
    password: 'LoadTest@123',
  };
}
