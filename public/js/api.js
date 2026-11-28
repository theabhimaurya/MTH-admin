let onUnauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  onUnauthorizedHandler = fn;
}

export async function api(path, options = {}) {
  const config = {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    credentials: 'same-origin',
    ...options
  };
  if (config.body && typeof config.body !== 'string') {
    config.body = JSON.stringify(config.body);
  }

  const res = await fetch(path, config);
  if (res.status === 401 && path !== '/api/auth/login') {
    if (onUnauthorizedHandler) onUnauthorizedHandler();
    throw new Error('कृपया पुनः लॉगिन करें।');
  }

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    throw new Error(data?.error || 'अनुरोध पूरा नहीं हो सका।');
  }
  return data;
}
