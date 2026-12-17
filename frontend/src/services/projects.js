import { request } from './api'

export { ApiError } from './api'

export function fetchProjects() {
  return request('/projects')
}

export function createProject(nom) {
  return request('/projects', {
    method: 'POST',
    body: JSON.stringify({ nom }),
  })
}
