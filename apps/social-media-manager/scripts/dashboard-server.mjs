import http from 'node:http';
import { handleDashboardRequest, refreshStatusFile } from './dashboard-api.mjs';

const PORT = Number(process.env.DASHBOARD_PORT || process.env.PORT || 4173);

const server = http.createServer((req, res) => {
  handleDashboardRequest(req, res, PORT);
});

server.listen(PORT, '127.0.0.1', () => {
  refreshStatusFile();
  console.log(`[Resonance Loops Dashboard] http://127.0.0.1:${PORT}/`);
});
