const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000'

export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

async function request(path, options = {}) {
  const token = localStorage.getItem('cryptex-token')
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  })
  const data = await res.json().catch(() => ({}))

  if (!res.ok) {
    throw new ApiError(data?.error?.message || '', res.status)
  }
  return data
}

export function fetchProjects() {
  return request('/projects')
}

export function createProject(nom) {
  return request('/projects', {
    method: 'POST',
    body: JSON.stringify({ nom }),
  })
}
