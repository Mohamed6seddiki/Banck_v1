/**
 * Mock lab gateway — lightweight HTTP/poll mock service (stoppable for the
 * outage demo). Phase 2 will implement the poll endpoint. Phase 0 placeholder.
 */
import express from 'express';

const app = express();
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'mock-lab-gateway' });
});

const PORT = Number(process.env.PORT ?? 8081);
app.listen(PORT, () => {
  console.log(`[mock-lab-gateway] listening on :${PORT}`);
});
