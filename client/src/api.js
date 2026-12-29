const KEY = 'roombook-access-key';

export const savedKey = () => {
  try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; }
};
export const saveKey = (value) => {
  try { localStorage.setItem(KEY, value); } catch { /* trình duyệt chặn lưu trữ thì chỉ dùng trong phiên này */ }
};

export class ApiError extends Error {
  constructor(message, status = 0, fields = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

export async function api(path, { method = 'GET', body, key, signal } = {}) {
  const timeout = AbortSignal.timeout(10_000);
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: {
        ...(body && { 'content-type': 'application/json' }),
        ...(key && { 'x-access-key': key }),
      },
      body: body && JSON.stringify(body),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError('Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.');
  }
  if (res.status === 204) return null;
  // Lúc app chết, Nginx trả trang HTML 502 nên không phải lúc nào cũng đọc được JSON.
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const fallback = res.status === 429 ? 'Bạn thao tác nhanh quá, chờ vài giây rồi thử lại.' : 'Máy chủ đang gặp sự cố, thử lại sau ít phút.';
    throw new ApiError(data?.error ?? fallback, res.status, data?.fields);
  }
  if (data === null) throw new ApiError('Máy chủ trả về dữ liệu lạ, thử lại sau ít phút.', res.status);
  return data;
}
