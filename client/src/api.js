async function call(method, path, body) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body && { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error("Can't reach the server. Is it running?");
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  const detail = data?.detail;
  throw new Error(typeof detail === 'string' ? detail : detail?.[0]?.msg ?? `The server answered ${response.status}`);
}

export const api = {
  state: () => call('GET', '/state'),
  createTicket: (ticket) => call('POST', '/tickets', ticket),
  patchTicket: (id, fields) => call('PATCH', `/tickets/${id}`, fields),
  deleteTicket: (id) => call('DELETE', `/tickets/${id}`),
  dayOff: (member, date, kind) => call('PUT', '/days-off', { member, date, kind }),
  holiday: (date, on) => call('PUT', '/holidays', { date, on }),
  carry: (sprint) => call('POST', `/sprints/${sprint}/carry`),
  clear: (sprint) => call('POST', `/sprints/${sprint}/clear`),
  notes: (sprint, notes) => call('PUT', `/sprints/${sprint}/notes`, notes),
  push: (version, fields) => call('POST', '/push', { version, fields }),
  undo: () => call('POST', '/undo'),
};
