import axios from 'axios';

const baseURL = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');

const api = axios.create({
  baseURL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 30000,
});

// Session-only auth token storage (no permanent application data in localStorage)
export function getAuthToken() {
  return sessionStorage.getItem('nimbuslab_token');
}

export function setAuthToken(token) {
  if (token) {
    sessionStorage.setItem('nimbuslab_token', token);
  } else {
    sessionStorage.removeItem('nimbuslab_token');
  }
}

api.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    let message;
    if (error?.response?.data?.error) {
      message = error.response.data.error;
    } else if (error?.code === 'ECONNABORTED') {
      message = 'Request timed out while contacting the server. Please try again.';
    } else if (!error?.response) {
      message = 'Unable to reach the API server (network or CORS error). Please check your URL and try again.';
    } else {
      message = error.message || 'An unexpected error occurred.';
    }
    if (error?.response?.status === 401 && !window.location.pathname.includes('/login')) {
      setAuthToken(null);
    }
    return Promise.reject(Object.assign(new Error(message), { status: error?.response?.status, raw: error }));
  }
);

export default api;
