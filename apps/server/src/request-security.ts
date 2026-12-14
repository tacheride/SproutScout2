export function isSecureRequest(request: Request, trustProxy: boolean): boolean {
  if (new URL(request.url).protocol === 'https:') return true;
  if (!trustProxy) return false;
  return request.headers.get('x-forwarded-proto')?.toLowerCase() === 'https';
}
