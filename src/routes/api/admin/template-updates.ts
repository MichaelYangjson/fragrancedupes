import { createFileRoute } from '@tanstack/react-router';
import { getTemplateUpdates } from '@/server/template-updates';

export const Route = createFileRoute('/api/admin/template-updates')({
  server: {
    handlers: { GET: ({ request }) => getTemplateUpdates(request) },
  },
});
