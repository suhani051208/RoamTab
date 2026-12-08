import { handler } from '../app.mjs';

// Vercel supplies parsed request.body; local Node supplies a readable stream.
// Both entry points use the same validations and storage operations.
export function createApi(appHandler = handler) {
return function api(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const route = url.searchParams.get('route');
  if (route !== null) req.url = '/api/' + encodeURIComponent(route);
  return appHandler(req, res);
};
}
export default createApi();
